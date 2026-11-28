const { cleanUserId, normalizeId, includesUser, findMatchingId } = require('../utils/jid');
const { formatDateToKazakh } = require('../utils/date');
const {
    buildHelpMessage,
    buildStatusReport,
    buildDailyStatReport
} = require('../services/reports');

function unwrapContent(message) {
    let content = message;
    if (content?.ephemeralMessage) content = content.ephemeralMessage.message;
    if (content?.viewOnceMessageV2) content = content.viewOnceMessageV2.message;
    return content;
}

function createCommandHandler({ store, clock, tasks }) {
    function handleAddNew(msg, actualMessage, reply) {
        const db = store.db;
        const content = actualMessage || unwrapContent(msg?.message);
        const mentionedJids = content?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        if (mentionedJids.length === 0) {
            reply(`⚠️ Қате! Адамдарды белгілеңіз. Мысалы: !add_new @Адам1 @Адам2`);
            return;
        }

        for (const jid of mentionedJids) {
            const uid = cleanUserId(jid);
            if (!includesUser(db.users_1, uid)) db.users_1.push(uid);
            for (const date in db.history_1) {
                if (!includesUser(db.history_1[date], uid)) db.history_1[date].push(uid);
            }
            if (db.today.date && !includesUser(db.today.read_1, uid)) {
                db.today.read_1.push(uid);
            }
        }
        store.save();
        reply(`✅ Сәтті орындалды! Белгіленген ${mentionedJids.length} адам 1-пара тобына қосылды және олардың осыған дейінгі барлық қарыздары жабылды.`);
    }

    function handleLinkLid(messageText, reply) {
        const db = store.db;
        const parts = messageText.trim().split(/\s+/);
        if (parts.length < 3) {
            reply("⚠️ Қате! Үлгі: !link_lid 123456789012345 77001234567");
            return;
        }
        const lidRaw = parts[1];
        const realRaw = parts[2];
        const lidNum = lidRaw.replace(/\D/g, '');
        const realId = cleanUserId(realRaw);

        if (!db.lid_map) db.lid_map = {};
        db.lid_map[lidNum] = realId;

        // Егер бұл LID users_1 ішінде қалып қойса, оны өшіреміз
        const lidAsUser = lidNum + '@c.us';
        if (includesUser(db.users_1, lidAsUser)) {
            db.users_1 = db.users_1.filter(u => normalizeId(u) !== lidNum);
        }
        if (includesUser(db.today.read_1, lidAsUser)) {
            db.today.read_1 = db.today.read_1.filter(u => normalizeId(u) !== lidNum);
            if (!includesUser(db.today.read_1, realId)) {
                db.today.read_1.push(realId);
            }
        }

        store.save();
        reply(`✅ LID ${lidNum} сәтті нақты нөмірге (${realId}) байланыстырылды!\nЕнді сіздің реакцияларыңыз дұрыс есептеледі.`);
    }

    async function handleForceTask(messageText, reply) {
        const db = store.db;
        const forceDateStr = clock.getAlmatyDateStr();
        const isSunday = new Date(forceDateStr + 'T00:00:00').getDay() === 0;
        const hasOpenTask = !!db.today.msgId_1;
        const confirmed = messageText === '!force_task confirm';

        if (isSunday) {
            reply(`⛔ *Бүгін жексенбі — демалыс күні!*\n` +
                `Жексенбіде таңғы тапсырма жіберілмейді.\n` +
                `Сенбілік тапсырманың дедлайны бүгін 23:59-да жабылады.`);
            return;
        }
        if (hasOpenTask && !confirmed) {
            reply(`⚠️ *Назар аударыңыз!*\n` +
                `Әлі жабылмаған тапсырма бар: *${formatDateToKazakh(db.today.date)}* ` +
                `(оқығандар: ${db.today.read_1.length}/${db.users_1.length}).\n\n` +
                `Жаңа тапсырма жіберсеңіз, ол ескі тапсырманың орнын басады ` +
                `және бүгінгі белгілер жоғалуы мүмкін.\n\n` +
                `Сенімді болсаңыз: *!force_task confirm*`);
            return;
        }
        reply('⏳ Тапсырма жіберілуде...');
        await tasks.sendMorningTask(forceDateStr);
    }

    function handleMarkRead(messageText, reply) {
        const db = store.db;
        const parts = messageText.trim().split(/\s+/);
        if (parts.length < 3) {
            reply("⚠️ Қате! Үлгі: !mark_read ID 2026-04-04");
            return;
        }
        const uid = cleanUserId(parts[1]);
        const dateStr = parts[2];
        if (dateStr === 'today') {
            if (!includesUser(db.today.read_1, uid)) db.today.read_1.push(uid);
            reply(`✅ ${uid} -> Бүгінге (today) "оқыды" деп белгіленді!`);
        } else {
            if (!db.history_1[dateStr]) db.history_1[dateStr] = [];
            if (!includesUser(db.history_1[dateStr], uid)) db.history_1[dateStr].push(uid);
            reply(`✅ ${uid} -> ${dateStr} күніне "оқыды" деп белгіленді!`);
        }
        store.save();
    }

    function handleAddIds(messageText, reply) {
        const db = store.db;
        const parts = messageText.trim().split(/\s+/);
        const newIds = parts.slice(1);
        let addedCount = 0;
        for (const id of newIds) {
            const cleanId = cleanUserId(id.trim());
            if (cleanId && !includesUser(db.users_1, cleanId)) {
                db.users_1.push(cleanId);
                for (const date in db.history_1) {
                    if (!includesUser(db.history_1[date], cleanId)) db.history_1[date].push(cleanId);
                }
                addedCount++;
            }
        }
        store.save();
        reply(`✅ Успешно добавлено ${addedCount} новых ID в базу.`);
    }

    function handleMarkReadAll(messageText, reply) {
        const db = store.db;
        const parts = messageText.trim().split(/\s+/);
        const dateArg = parts[1] || 'today';
        const targetDate = (dateArg === 'today') ? (db.today.date || clock.getAlmatyDateStr()) : dateArg;
        let addedCount = 0;
        if (dateArg === 'today') {
            for (const uid of db.users_1) {
                if (!includesUser(db.today.read_1, uid)) {
                    db.today.read_1.push(uid);
                    addedCount++;
                }
            }
        } else {
            if (!db.history_1[targetDate]) db.history_1[targetDate] = [];
            for (const uid of db.users_1) {
                if (!includesUser(db.history_1[targetDate], uid)) {
                    db.history_1[targetDate].push(uid);
                    addedCount++;
                }
            }
        }
        store.save();
        reply(`✅ Все участники (${db.users_1.length} чел.) отмечены как "прочитавшие" за ${targetDate}.\nОбновлено записей: ${addedCount}`);
    }

    function handleUnmarkIds(messageText, reply) {
        const db = store.db;
        const parts = messageText.trim().split(/\s+/);
        if (parts.length < 3) {
            reply("⚠️ Ошибка! Формат: !unmark_ids <today или дата> <ID1> <ID2> ...");
            return;
        }
        const dateArg = parts[1];
        const targetIds = parts.slice(2);
        let removedCount = 0;
        if (dateArg === 'today') {
            for (const uid of targetIds) {
                const matchId = findMatchingId(db.today.read_1, uid.trim());
                if (matchId) {
                    const idx = db.today.read_1.indexOf(matchId);
                    if (idx > -1) {
                        db.today.read_1.splice(idx, 1);
                        removedCount++;
                    }
                }
            }
            reply(`✅ Снята отметка "прочитал" за сегодня (today) для ${removedCount} ID.`);
        } else {
            if (db.history_1[dateArg]) {
                for (const uid of targetIds) {
                    const matchId = findMatchingId(db.history_1[dateArg], uid.trim());
                    if (matchId) {
                        const idx = db.history_1[dateArg].indexOf(matchId);
                        if (idx > -1) {
                            db.history_1[dateArg].splice(idx, 1);
                            removedCount++;
                        }
                    }
                }
                reply(`✅ Снята отметка "прочитал" за ${dateArg} для ${removedCount} ID.`);
            } else {
                reply(`⚠️ За дату ${dateArg} в истории нет записей.`);
            }
        }
        store.save();
    }

    function handleForgivePast(reply) {
        const db = store.db;
        let updateCount = 0;
        const todayStr = db.today.date || clock.getAlmatyDateStr();
        for (const dateStr in db.history_1) {
            if (dateStr === todayStr) continue;
            for (const uid of db.users_1) {
                if (!includesUser(db.history_1[dateStr], uid)) {
                    db.history_1[dateStr].push(uid);
                    updateCount++;
                }
            }
        }
        store.save();
        reply(`✅ Барлық қатысушылардың өткен күндердегі қарыздары толық жабылды!\nӨзгертілген жазба саны: ${updateCount}.\n⚠️ Бүгінгі (${todayStr}) тапсырмаға тиіскен жоқпын.`);
    }

    function handleMarkLate(messageText, reply) {
        const db = store.db;
        const parts = messageText.trim().split(/\s+/);
        if (parts.length < 3) {
            reply("⚠️ Қате! Үлгі: !mark_late ID 2026-05-26");
            return;
        }
        const uid = cleanUserId(parts[1]);
        const dateStr = parts[2];
        if (db.history_1[dateStr] && includesUser(db.history_1[dateStr], uid)) {
            reply(`⚠️ Бұл адам ${dateStr} күнін уақытында оқып қойған.`);
            return;
        }
        if (!db.late_1[dateStr]) db.late_1[dateStr] = [];
        if (!includesUser(db.late_1[dateStr], uid)) {
            db.late_1[dateStr].push(uid);
            if (db.strikes) {
                const strikeId = findMatchingId(Object.keys(db.strikes), uid);
                if (strikeId && db.strikes[strikeId] > 0) db.strikes[strikeId]--;
            }
            reply(`🟧 ${uid} -> ${dateStr} күніне "кешігіп оқыды" деп белгіленді!`);
        } else {
            reply(`⚠️ Бұл адам ${dateStr} күніне кешігіп оқыды деп онсыз да белгіленген.`);
        }
        store.save();
    }

    async function handleCommand({ messageText, msg, actualMessage, chatId, reply }) {
        const db = store.db;

        if (messageText.startsWith('!add_new')) {
            handleAddNew(msg, actualMessage, reply);
        }

        if (messageText === '!help' || messageText === '!команды') {
            reply(buildHelpMessage());
        }

        if (messageText.startsWith('!setdate ')) {
            const newDate = messageText.split(' ')[1];
            if (/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
                clock.setSimulatedDate(newDate);
                reply(`⏱ *Уақыт машинасы қосылды!*\nЕнді бот үшін бүгінгі күн: *${clock.getSimulatedDate()}*\n\nТест үшін !force_task немесе !force_weekly жіберіп көріңіз.`);
            } else {
                reply(`⚠️ Қате формат! Былай жазыңыз: !setdate ЖЖЖЖ-АА-КК (мысалы: !setdate 2026-03-25)`);
            }
        }

        if (messageText === '!resetdate') {
            clock.resetSimulatedDate();
            reply(`⏱ *Уақыт машинасы өшірілді.*\nБот нақты уақытқа оралды: *${clock.getAlmatyDateStr()}*`);
        }

        if (messageText.startsWith('!link_lid ')) {
            handleLinkLid(messageText, reply);
            return;
        }

        if (messageText === '!force_task' || messageText === '!force_task confirm') {
            await handleForceTask(messageText, reply);
            return;
        }

        if (messageText === '!force_warning') {
            await tasks.sendWarning(2);
            reply("✅ Warning топқа жіберілді!");
        }

        if (messageText === '!force_deadline') {
            await tasks.sendDeadline(clock.getAlmatyDateStr());
        }

        if (messageText === '!force_weekly') {
            await tasks.sendWeeklyStats(chatId, clock.getAlmatyDateStr());
            reply("✅ Апталық есеп жіберілді!");
        }

        if (messageText === '!send_reg') {
            await tasks.sendRegistrationMessages();
        }

        if (messageText === '!month') {
            await tasks.sendKhatmStats('GROUP_1', '2026-03-21');
        }

        if (messageText === '!status') {
            const dateStr = db.today.date || clock.getAlmatyDateStr();
            reply(buildStatusReport(db, dateStr), db.users_1);
        }

        if (messageText === '!all_ids') {
            reply("📋 *ҚАТЫСУШЫЛАРДЫҢ ID ТІЗІМІ:*\n" + db.users_1.join('\n'));
        }

        if (messageText.startsWith('!remove_id ')) {
            const targetRaw = messageText.trim().split(/\s+/)[1];
            if (!targetRaw) return;
            const targetNorm = normalizeId(targetRaw);
            db.users_1 = db.users_1.filter(u => normalizeId(u) !== targetNorm);
            store.save();
            reply(`✅ Адам базадан өшірілді.`);
        }

        if (messageText.startsWith('!add_id ')) {
            const rawId = messageText.trim().split(/\s+/)[1];
            if (!rawId) return;
            const uid = cleanUserId(rawId);
            if (!includesUser(db.users_1, uid)) {
                db.users_1.push(uid);
                reply(`✅ Өзіңіз (немесе адам) базаға сәтті қосылды: ${uid}`);
            } else {
                reply(`⚠️ Бұл ID базада онсыз да бар.`);
            }
            store.save();
        }

        if (messageText.startsWith('!mark_read ')) {
            handleMarkRead(messageText, reply);
        }

        if (messageText === '!remove_all') {
            db.users_1 = [];
            db.today.read_1 = [];
            store.save();
            reply('🗑️ Список участников 1-й группы полностью очищен.');
        }

        if (messageText.startsWith('!add_ids ')) {
            handleAddIds(messageText, reply);
        }

        if (messageText.startsWith('!mark_read_all')) {
            handleMarkReadAll(messageText, reply);
        }

        if (messageText.startsWith('!unmark_ids ')) {
            handleUnmarkIds(messageText, reply);
        }

        if (messageText === '!forgive_past') {
            handleForgivePast(reply);
        }

        if (messageText === '!fill_week') {
            const missingDates = ['2026-03-30', '2026-03-31', '2026-04-01', '2026-04-02', '2026-04-03', '2026-04-04'];
            for (const d of missingDates) {
                db.history_1[d] = [...db.users_1];
            }
            store.save();
            reply("✅ Осы аптаның тарихы қалпына келтірілді және барлық адамға 'оқыды' деп жабылды!");
        }

        if (messageText.startsWith('!mark_late ')) {
            handleMarkLate(messageText, reply);
        }

        if (messageText === '!daily_stat') {
            const dateStr = db.today.date || clock.getAlmatyDateStr();
            reply(buildDailyStatReport(db, dateStr), db.users_1);
        }
    }

    return {
        handleCommand
    };
}

module.exports = {
    createCommandHandler
};
