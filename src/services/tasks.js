const { includesUser, findMatchingId } = require('../utils/jid');
const { getWorkingDaysCount } = require('../utils/date');
const { getJuz1, getPagesForJuz, getRamadanCountdown } = require('./khatym');
const {
    buildRegistrationMessage,
    buildMorningTaskMessage,
    buildMorningMilestoneMessages,
    buildEarlyCloseMessage,
    selectDailyQuote,
    buildWarningMessage,
    buildDeadlineMessage,
    buildRamadanCountdownMessage,
    buildWeeklyStatsReport,
    buildKhatmStatsReport
} = require('./reports');

function createTaskService({ whatsapp, store, clock, config }) {
    const groupId = config.GROUP_ID;

    async function sendWeeklyStats(targetJid, dateStr) {
        const db = store.db;
        const text = buildWeeklyStatsReport(db, dateStr);
        await whatsapp.safeSendWithMentions(targetJid, text, db.users_1);
    }

    async function sendKhatmStats(_groupType, dateStr) {
        const db = store.db;
        const khatymNum = db.khatymCount_1;
        const { text, userList } = buildKhatmStatsReport(db, dateStr, khatymNum, config.START_DATE);

        await whatsapp.safeSendWithMentions(groupId, text, userList);

        db.khatymCount_1 = khatymNum + 1;
        for (const uid of userList) {
            if (db.strikes) {
                const strikeId = findMatchingId(Object.keys(db.strikes), uid);
                if (strikeId) delete db.strikes[strikeId];
            }
        }
        store.save();
    }

    async function finalizeClosedDay(dateStr) {
        const db = store.db;
        const count = getWorkingDaysCount(dateStr, config.START_DATE);
        const juz1 = getJuz1(count, config.START_JUZ_1);

        if (juz1 === 30) await sendKhatmStats('GROUP_1', dateStr);

        const dObj = new Date(dateStr + 'T00:00:00');
        if (dObj.getDay() === 6) {
            await sendWeeklyStats(groupId, dateStr);
        }

        if (db.today.msgId_1) {
            if (!db.pastMsgIds_1) db.pastMsgIds_1 = {};
            db.pastMsgIds_1[db.today.msgId_1] = dateStr;
        }
        db.today.msgId_1 = null;
        store.save();
    }

    async function closeEarly(dateStr) {
        const db = store.db;
        db.history_1[dateStr] = [...db.today.read_1];

        await whatsapp.sendMessage(groupId, {
            text: buildEarlyCloseMessage()
        });

        await finalizeClosedDay(dateStr);
    }

    async function sendRegistrationMessages() {
        try {
            const db = store.db;
            const msg1 = await whatsapp.sendMessage(groupId, {
                text: buildRegistrationMessage()
            });
            db.regMsgId_1 = msg1.key.id;
            store.save();
            console.log("Тіркелу хабарламалары жіберілді.");
        } catch (e) {
            console.error("Тіркелу жіберуде қате:", e);
        }
    }

    async function sendMorningTask(dateStr) {
        try {
            const db = store.db;
            const count = getWorkingDaysCount(dateStr, config.START_DATE);
            const juz1 = getJuz1(count, config.START_JUZ_1);
            const pages = getPagesForJuz(juz1);

            if (db.today && db.today.msgId_1 && db.today.date) {
                if (!db.pastMsgIds_1) db.pastMsgIds_1 = {};
                db.pastMsgIds_1[db.today.msgId_1] = db.today.date;
            }

            db.today = {
                date: dateStr,
                msgId_1: null,
                msgId_5: null,
                read_1: [],
                read_5: []
            };
            store.save();

            const msg1 = await whatsapp.sendMessage(groupId, {
                text: buildMorningTaskMessage({ dateStr, juz1, pages })
            });
            db.today.msgId_1 = msg1.key.id;
            store.save();
            console.log(`Тапсырма ${dateStr} күніне жіберілді.`);

            const milestones = buildMorningMilestoneMessages({
                count,
                juz1,
                khatymCount: db.khatymCount_1
            });
            for (const milestoneText of milestones) {
                await whatsapp.sendMessage(groupId, { text: milestoneText });
            }
        } catch (e) {
            console.error("Тапсырма жіберуде қате шықты:", e);
        }
    }

    async function sendWarning(_hour, isSatSpecial = false) {
        const db = store.db;
        if (!db.today.msgId_1) return;

        try {
            const validUsers1 = db.users_1.filter(u => u);
            const debtors1 = validUsers1.filter(u => !includesUser(db.today.read_1, u));
            const totalUsers = validUsers1.length;

            if (totalUsers === 0) return;

            if (debtors1.length === 0) {
                const dateStr = db.today.date || clock.getAlmatyDateStr();
                await closeEarly(dateStr);
                return;
            }

            const todayQuote = selectDailyQuote(clock.nowMs(), config.REMINDER_QUOTES);
            const text = buildWarningMessage({
                isSatSpecial,
                readCount: db.today.read_1.length,
                totalUsers,
                debtors: debtors1,
                quote: todayQuote
            });

            if (debtors1.length > 0) {
                await whatsapp.safeSendWithMentions(groupId, text, debtors1);
            }
        } catch (e) {
            console.error("Ескерту жіберуде қате шықты:", e);
        }
    }

    async function sendDeadline(dateStr) {
        const db = store.db;
        if (!db.today.msgId_1) return;

        try {
            const taskDate = db.today.date || dateStr;
            db.history_1[taskDate] = [...db.today.read_1];

            const missed1 = db.users_1.filter(u => !includesUser(db.today.read_1, u));

            for (const uid of missed1) {
                if (!db.strikes) db.strikes = {};
                if (!db.strikes[uid]) db.strikes[uid] = 0;
                db.strikes[uid]++;
            }

            const { text, hasMissed } = buildDeadlineMessage({ taskDate, missed: missed1 });
            if (hasMissed) {
                await whatsapp.safeSendWithMentions(groupId, text, missed1);
            } else {
                await whatsapp.sendMessage(groupId, { text });
            }

            await finalizeClosedDay(taskDate);
        } catch (e) {
            console.error("Дедлайн өңдеуде қате шықты:", e);
        }
    }

    /**
     * Егер барлық қатысушылар ағымдағы тапсырманы оқып бітірсе — дедлайнды ерте жабады.
     * Реакция арқылы да, "+" жауабы арқылы да белгіленгенде шақырылады.
     */
    async function checkAllReadAndCloseEarly() {
        const db = store.db;
        if (!db.today.msgId_1) return;
        const validUsers1 = db.users_1.filter(u => u);
        if (validUsers1.length === 0) return;
        const allRead1 = validUsers1.every(u => includesUser(db.today.read_1, u));
        if (!allRead1) return;

        try {
            const dateStr = db.today.date || clock.getAlmatyDateStr();
            await closeEarly(dateStr);
            console.log("🎉 Барлығы оқып бітті. Дедлайн ерте жабылды!");
        } catch (e) {
            console.error("Ерте дедлайн жабуда қате шықты:", e);
        }
    }

    /**
     * Рамазанға кері санақ.
     * Белгілі threshold-тарда топқа мотивациялық хабарлама жібереді.
     */
    async function checkRamadanCountdown() {
        try {
            const todayStr = clock.getAlmatyDateStr();
            const countdown = getRamadanCountdown(todayStr, config.RAMADAN_DATE, config.RAMADAN_THRESHOLDS);
            if (!countdown) return;

            await whatsapp.sendMessage(groupId, {
                text: buildRamadanCountdownMessage(countdown)
            });
            console.log(`🌙 Рамазан кері санағы: ${countdown.daysLeft} күн қалды`);
        } catch (e) {
            console.error('Рамазан кері санақ қатесі:', e);
        }
    }

    return {
        sendRegistrationMessages,
        sendMorningTask,
        sendWarning,
        sendDeadline,
        checkAllReadAndCloseEarly,
        checkRamadanCountdown,
        sendWeeklyStats,
        sendKhatmStats
    };
}

module.exports = {
    createTaskService
};
