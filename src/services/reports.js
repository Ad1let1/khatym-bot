const { START_DATE, REMINDER_QUOTES } = require('../config');
const { includesUser } = require('../utils/jid');
const { formatDateToKazakh, getWeekDates, getLastWorkingDates } = require('../utils/date');

function buildRegistrationMessage() {
    return `📢 *ХАТЫМҒА ТІРКЕЛУ*\n` +
        `───────────────\n` +
        `📘 *1-ПАРА ТОБЫ*\n\n` +
        `Күн сайын 1 парадан оқып, 30 күнде Хатым ету тобына қосылғыңыз келсе, осы хабарламаға 👍 (лайк) немесе ✅ басыңыз!\n\n` +
        `⚠️ *Маңызды:*\n` +
        `Тіркелу тек бүгін жүреді.`;
}

function buildMorningTaskMessage({ dateStr, juz1, pages }) {
    return `🌅 *Ассаламу алейкум уа рахматуллаһи уа баракатуһ!*\n` +
        `📅 Күн: *${formatDateToKazakh(dateStr)}*\n` +
        `───────────────\n` +
        `📖 Бүгінгі бөлік: *${juz1}-пара*\n` +
        `📄 Беттер: ${pages.start} — ${pages.end}\n\n` +
        `✅ Оқып біткен соң, осы хатқа реакция (👍 немесе ✅) қойыңыз!`;
}

function buildMorningMilestoneMessages({ count, juz1, khatymCount }) {
    const messages = [];

    if (juz1 === 30) {
        messages.push("🎉 Бүгін Хатымның соңғы күні! Жігерленіп, аяқтап тастайық!");
    }

    // Хатымның жартысы (экватор)
    if (juz1 === 15) {
        messages.push(
            `🌗 *Жарты жолдан өттік!*\n` +
            `15/30 пара оқылды! Жартысы артта қалды!\n` +
            `Қалған 15 параны да бірге аяқтайық, ИншаАллаһ! 💪🤲`
        );
    }

    // Дөңгелек оқу күндері (50, 100, 150, 200...)
    if (count > 0 && count % 50 === 0) {
        messages.push(
            `🎉 *МЕРЕЙТОЙ!*\n` +
            `Бүгін біздің *${count}-ші* оқу күніміз!\n` +
            `Алла Тағала барлық оқыған Құранымызды қабыл етсін! 🤲\n` +
            `Алға, тоқтамай жалғастырамыз! 🚀`
        );
    }

    // Хатм номерін атап өту (5, 10, 15...)
    if (juz1 === 1 && khatymCount > 1 && (khatymCount - 1) % 5 === 0) {
        messages.push(
            `🏆 *СубханАллаһ!*\n` +
            `Бұл біздің *${khatymCount}-ші ХАТЫМЫМЫЗ* басталды!\n` +
            `Алла барлық оқығанымызды қабыл етсін! 🤲`
        );
    }

    return messages;
}

function buildEarlyCloseMessage() {
    return `✅ *МашаАллаһ!*\n` +
        `Бүгін барлық қатысушылар тапсырманы ерте аяқтады!\n` +
        `Дедлайн жабылды. Алла разы болсын! 🤲`;
}

function selectDailyQuote(nowMs = Date.now(), quotes = REMINDER_QUOTES) {
    const quoteIndex = Math.floor(nowMs / 86400000) % quotes.length;
    return quotes[quoteIndex];
}

function buildWarningMessage({ isSatSpecial, readCount, totalUsers, debtors, quote }) {
    const readPercent = totalUsers > 0 ? Math.round((readCount / totalUsers) * 100) : 0;

    let text = "";
    if (isSatSpecial) {
        text = `🤲 *Кешкі еске салу*\n\n` +
            `${quote}\n\n` +
            `📊 Бүгін: *${readCount}/${totalUsers}* оқып бітірді (${readPercent}%)\n` +
            `───────────────\n\n` +
            `Сенбілік параны оқуға Жексенбі кешке дейін уақыт бар!\n` +
            `Сіздерді күтіп отырмыз:\n\n`;
    } else {
        text = `🤲 *Кешкі еске салу*\n\n` +
            `${quote}\n\n` +
            `📊 Бүгін: *${readCount}/${totalUsers}* оқып бітірді (${readPercent}%)\n` +
            `───────────────\n\n` +
            `Бүгінгі параны оқуға әлі уақыт бар!\n` +
            `Сіздерді күтіп отырмыз:\n\n`;
    }

    for (const uid of debtors) {
        text += `@${uid.split('@')[0]} `;
    }
    text += "\n\n";
    text += `💡 _Тіпті аздап оқысаңыз да — сауабы зор!_`;
    return text;
}

function buildDeadlineMessage({ taskDate, missed }) {
    if (missed.length > 0) {
        let text = `🛑 *ДЕДЛАЙН ЖАБЫЛДЫ*\n` +
            `📅 Күн: ${formatDateToKazakh(taskDate)}\n` +
            `───────────────\n\n` +
            `Өкінішке орай, мына қатысушылар үлгермеді:\n`;
        for (const uid of missed) {
            text += `@${uid.split('@')[0]} `;
        }
        text += "\n";
        return { text, hasMissed: true };
    }

    return {
        text: "✅ *МашаАллаһ!* Бүгін барлық қатысушылар өз параларын толық оқып бітірді! Алла қабыл етсін!",
        hasMissed: false
    };
}

function buildRamadanCountdownMessage({ emoji, timeText, urgency }) {
    return `${emoji} *РАМАЗАНҒА КЕРІ САНАҚ*\n` +
        `───────────────\n\n` +
        `Рамазанға ${timeText} қалды!\n\n` +
        `${urgency}\n\n` +
        `📖 Құранды үзбей оқып, Рамазанға дайын жүрекпен кірейік!`;
}

function buildWeeklyStatsReport(db, dateStr) {
    const weekDates = getWeekDates(dateStr);
    let text = `📊 *АПТАЛЫҚ ЕСЕП*\n` +
        `📅 ${formatDateToKazakh(weekDates[0])} — ${formatDateToKazakh(weekDates[weekDates.length - 1])}\n` +
        `───────────────\n\n`;

    const validUsers = db.users_1.filter(u => u);
    if (validUsers.length === 0) {
        text += `📘 *ОҚЫҒАНДАР ТІЗІМІ*\n_Әзірге қатысушылар жоқ_\n\n`;
    } else {
        let visualList = "";
        const best = [];
        const good = [];
        const weak = [];

        for (const uid of validUsers) {
            let marks = "";
            let presentCount = 0;
            let lateCount = 0;
            const userName = `@${uid.split('@')[0]}`;

            for (const d of weekDates) {
                const reads = (d === db.today.date) ? db.today.read_1 : (db.history_1[d] || []);
                if (includesUser(reads, uid)) { marks += "✅"; presentCount++; }
                else if (db.late_1[d] && includesUser(db.late_1[d], uid)) { marks += "🟧"; lateCount++; }
                else { marks += "❌"; }
            }
            const lateLabel = lateCount > 0 ? `+${lateCount}⏳` : '';
            visualList += `${userName}: ${marks} (${presentCount}${lateLabel}/6)\n`;

            const totalDone = presentCount + lateCount;
            if (totalDone === 6) best.push(userName);
            else if (totalDone >= 4) good.push(userName);
            else {
                weak.push({ name: userName, missed: 6 - totalDone });
            }
        }

        weak.sort((a, b) => b.missed - a.missed);
        const weakText = weak.map(w => `${w.name} ${w.missed} рет қалды`).join('\n');

        text += `${visualList}\n`;
        text += `🏆 *Үздіктер (6 күн толық оқығандар):*\n${best.length > 0 ? best.join(', ') : 'Жоқ'}\n\n`;
        text += `👍 *Жақсы нәтиже (4-5 күн):*\n${good.length > 0 ? good.join(', ') : 'Жоқ'}\n\n`;
        text += `⚠️ *Көбірек назар аудару керек (3+ күн қалып қойғандар):*\n${weakText || 'Жоқ'}\n`;
        text += "----------------------\n";
    }

    text += `\n✅ Уақытында | 🟧 Кешігіп оқыды | ❌ Оқымады\n`;
    text += `\n💡 *Қарызды жабу:* ❌ белгісі бар күннің таңғы тапсырмасына *+* деп жауап жазыңыз!\n`;
    text += `\n⚠️ *Ескерту!* Кім Хатым біткенде ең көп кешіккен/оқымаған болса, осы бағдарламаның ақысын төлейді!!!`;

    return text;
}

function buildKhatmStatsReport(db, dateStr, khatymNum, startDate = START_DATE) {
    let text = "";
    const userList = db.users_1.filter(u => u);
    const historyObj = db.history_1;
    const totalDays = 30;
    const title = "ҚҰРАН ХАТЫМ";

    let khatymDates = getLastWorkingDates(dateStr, totalDays);
    const startDateObj = new Date(startDate + 'T00:00:00');
    khatymDates = khatymDates.filter(d => new Date(d + 'T00:00:00') >= startDateObj);
    const actualDays = khatymDates.length > 0 ? khatymDates.length : 1;
    const periodStart = khatymDates.length > 0 ? khatymDates[0] : dateStr;
    const periodEnd = khatymDates.length > 0 ? khatymDates[khatymDates.length - 1] : dateStr;

    text += `🎉 *АЛЛАҺУ ӘКБАР!*\n` +
        `🏆 *${title}* ортақ\n` +
        `*№${khatymNum} ХАТЫМДЫ* толық аяқтады! 🤲\n` +
        `───────────────\n` +
        `📅 Кезең: ${formatDateToKazakh(periodStart)} — ${formatDateToKazakh(periodEnd)}\n\n`;

    const best = [];
    const lateFinishers = [];
    const weak = [];
    let maxMissed = 0;

    for (const uid of userList) {
        let presentCount = 0;
        let lateCount = 0;
        const userName = `@${uid.split('@')[0]}`;

        for (const d of khatymDates) {
            const reads = historyObj[d] || [];
            if (includesUser(reads, uid)) presentCount++;
            else if (db.late_1[d] && includesUser(db.late_1[d], uid)) lateCount++;
        }

        const missedDays = actualDays - presentCount - lateCount;

        if (missedDays === 0 && lateCount === 0) {
            best.push(userName);
        } else if (missedDays === 0 && lateCount > 0) {
            lateFinishers.push({ name: userName, late: lateCount });
        } else {
            weak.push({ name: userName, missed: missedDays, uid: uid });
            if (missedDays > maxMissed) maxMissed = missedDays;
        }
    }

    weak.sort((a, b) => a.missed - b.missed);
    const weakText = weak.map(w => `${w.name} ${w.missed} рет қалды`).join('\n');
    const lateText = lateFinishers.map(l => `${l.name} (${l.late} рет кешікті)`).join(', ');

    text += `🥇 *Толық ${actualDays} күнді үзбей оқығандар:*\n${best.length > 0 ? best.join(', ') : 'Жоқ'}\n\n`;
    if (lateFinishers.length > 0) {
        text += `🟧 *Барлығын оқығандар (кешігіп):*\n${lateText}\n\n`;
    }
    text += `🥈 *Кешігіп оқығандар:*\n${weakText || 'Жоқ'}\n` +
        `───────────────\n\n`;
    text += `⚠️ *ЕСКЕРТУ!*\nКім Хатым біткенде ең көп кешіккен/оқымаған болса, бағдарламаның ақысын төлейді!\n\n`;

    if (maxMissed > 0) {
        const losers = weak.filter(w => w.missed === maxMissed).map(w => w.name);
        text += `💸 *Мына қатысушы(лар) бағдарламаны қолдану ақысын төлейді:*\n`;
        text += losers.join(', ') + "\n\n";
    }

    const currentDate = new Date(dateStr + 'T00:00:00');
    currentDate.setDate(currentDate.getDate() + 1);
    const isTomorrowSunday = (currentDate.getDay() === 0);
    const nextStartText = isTomorrowSunday ? "дүйсенбі күні" : "ертең";

    text += `🤲 Алла Тағала оқыған Құранымызды қабыл етсін! Келесі жаңа Хатым *${nextStartText}* басталады (ИншаАллаһ)!`;

    return { text, userList };
}

function buildStatusReport(db, dateStr) {
    const read = db.today.read_1;
    const missed = db.users_1.filter(u => !includesUser(read, u));
    let text = `📅 Күн: ${dateStr}\n👥 Оқығандар: ${read.length}/${db.users_1.length}\n───────────────\n\n`;
    text += `✅ *Оқығандар:*\n`;
    for (const uid of read) text += `@${uid.split('@')[0]} `;
    text += `\n\n❌ *Оқымағандар:*\n`;
    for (const uid of missed) text += `@${uid.split('@')[0]} `;
    return text;
}

function buildDailyStatReport(db, dateStr) {
    const read = db.today.read_1;
    const missed = db.users_1.filter(u => !includesUser(read, u));
    let text = `📊 *КҮНДЕЛІКТІ ЕСЕП*\n📅 ${formatDateToKazakh(dateStr)}\n───────────────\n\n`;
    text += `✅ *Оқығандар (${read.length}):*\n`;
    for (const uid of read) text += `@${uid.split('@')[0]} `;
    text += `\n\n❌ *Оқымағандар (${missed.length}):*\n`;
    for (const uid of missed) text += `@${uid.split('@')[0]} `;
    return text;
}

function buildHelpMessage() {
    return `🛠 *БОТ КОМАНДАЛАРЫ (АДМИН)* 🛠\n` +
        `_Бұл командаларды кез келген чатта (Топта немесе Жеке чатта/Избранное) жазуға болады. Жауап осы чатқа келеді._\n\n` +
        `*Тапсырмалар мен Есептер:*\n` +
        `▫️ *!force_task* — Таңғы тапсырманы қазір мәжбүрлі түрде негізгі топқа жіберу (жексенбіде жұмыс істемейді; ашық тапсырма болса — *!force_task confirm*)\n` +
        `▫️ *!force_warning* — Кешкі ескертуді негізгі топқа жіберу\n` +
        `▫️ *!force_deadline* — Дедлайнды жабу (негізгі топқа жіберіледі)\n` +
        `▫️ *!force_weekly* — Апталық есепті *осы чатқа* жіберу\n` +
        `▫️ *!daily_stat* — Бүгінгі оқыған/оқымағандардың тізімін *осы чатқа* шығару\n` +
        `▫️ *!status* — Қысқаша статистика (Қанша адам оқыды)\n` +
        `▫️ *!all_ids* — Базадағы барлық адамдардың тізімі мен ID-лері\n\n` +
        `*Адамдарды басқару:*\n` +
        `▫️ *!add_new @Адам* — Адамды базаға қосып, өткен қарыздарының бәрін жабу\n` +
        `▫️ *!add_id 7701...* — Адамды номері (ID) арқылы үнсіз қосу\n` +
        `▫️ *!remove_id 7701...* — Адамды базадан үнсіз өшіру\n` +
        `▫️ *!add_ids ID1 ID2...* — Бірнеше ID-ді бірден қосу\n` +
        `▫️ *!remove_all* — 1-пара тобындағы барлық адамды өшіру (Тазалау)\n\n` +
        `*Қарыздар мен Белгілеулер:*\n` +
        `▫️ *!mark_read ID today* (немесе Күн) — Адамды оқыды деп белгілеу\n` +
        `▫️ *!mark_read_all today* — Барлық адамды оқыды деп белгілеу\n` +
        `▫️ *!unmark_ids today ID* — Адамнан 'оқыды' белгісін алып тастау\n` +
        `▫️ *!forgive_past* — Барлық адамның өткен қарыздарын жабу (Бүгіннен басқа)\n\n` +
        `*Техникалық (LID/Веб-версия үшін):*\n` +
        `▫️ *!link_lid LID НӨМІР* — Жасырын LID-ді нақты нөмірге байлау (мысалы: !link_lid 19380... 7701...)\n\n` +
        `*Уақыт машинасы (Тест үшін):*\n` +
        `▫️ *!setdate ЖЖЖЖ-АА-КК* — Бот үшін бүгінгі күнді өзгерту (Мысалы: !setdate 2026-03-25)\n` +
        `▫️ *!resetdate* — Нақты уақытқа қайту\n\n` +
        `💡 _Кешігіп оқу үшін:_ Ескі тапсырма хабарламасына (reply) *+* деп жауап беру керек.`;
}

module.exports = {
    buildRegistrationMessage,
    buildMorningTaskMessage,
    buildMorningMilestoneMessages,
    buildEarlyCloseMessage,
    selectDailyQuote,
    buildWarningMessage,
    buildDeadlineMessage,
    buildRamadanCountdownMessage,
    buildWeeklyStatsReport,
    buildKhatmStatsReport,
    buildStatusReport,
    buildDailyStatReport,
    buildHelpMessage
};
