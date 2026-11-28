const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createDefaultDb } = require('../../src/storage/statsStore');
const {
    buildMorningTaskMessage,
    buildMorningMilestoneMessages,
    selectDailyQuote,
    buildWarningMessage,
    buildDeadlineMessage,
    buildWeeklyStatsReport,
    buildKhatmStatsReport,
    buildStatusReport,
    buildDailyStatReport,
    buildHelpMessage
} = require('../../src/services/reports');

describe('services/reports', () => {
    it('buildMorningTaskMessage formats date, juz, and page range', () => {
        const text = buildMorningTaskMessage({
            dateStr: '2026-02-16',
            juz1: 21,
            pages: { start: 402, end: 421 }
        });
        assert.match(text, /Күн: \*16\.02\.2026\*/);
        assert.match(text, /\*21-пара\*/);
        assert.match(text, /402 — 421/);
    });

    it('buildMorningMilestoneMessages emits expected celebrations on special days', () => {
        assert.equal(buildMorningMilestoneMessages({ count: 1, juz1: 22, khatymCount: 1 }).length, 0);

        const lastDay = buildMorningMilestoneMessages({ count: 9, juz1: 30, khatymCount: 1 });
        assert.equal(lastDay.length, 1);
        assert.match(lastDay[0], /соңғы күні/);

        const halfAndFifty = buildMorningMilestoneMessages({ count: 50, juz1: 15, khatymCount: 2 });
        assert.equal(halfAndFifty.length, 2);
        assert.match(halfAndFifty[0], /Жарты жолдан өттік/);
        assert.match(halfAndFifty[1], /\*50-ші\*/);

        const khatm6 = buildMorningMilestoneMessages({ count: 160, juz1: 1, khatymCount: 6 });
        assert.equal(khatm6.length, 1);
        assert.match(khatm6[0], /СубханАллаһ/);
        assert.match(khatm6[0], /\*6-ші ХАТЫМЫМЫЗ\*/);

        // khatymCount 5 does not match (khatymCount - 1) % 5 === 0
        assert.equal(buildMorningMilestoneMessages({ count: 130, juz1: 1, khatymCount: 5 }).length, 0);
    });

    it('selectDailyQuote rotates deterministically by UTC day', () => {
        const quotes = ['Q0', 'Q1', 'Q2'];
        assert.equal(selectDailyQuote(0, quotes), 'Q0');
        assert.equal(selectDailyQuote(86400000, quotes), 'Q1');
        assert.equal(selectDailyQuote(86400000 * 3, quotes), 'Q0');
    });

    it('buildWarningMessage distinguishes weekday vs Saturday special wording', () => {
        const regular = buildWarningMessage({
            isSatSpecial: false,
            readCount: 1,
            totalUsers: 4,
            debtors: ['77001111111@c.us', '77002222222@c.us'],
            quote: 'QUOTE'
        });
        assert.match(regular, /\*1\/4\* оқып бітірді \(25%\)/);
        assert.match(regular, /Бүгінгі параны оқуға әлі уақыт бар!/);
        assert.match(regular, /@77001111111 @77002222222/);

        const sat = buildWarningMessage({
            isSatSpecial: true,
            readCount: 0,
            totalUsers: 2,
            debtors: ['77001111111@c.us'],
            quote: 'QUOTE'
        });
        assert.match(sat, /Сенбілік параны оқуға Жексенбі кешке дейін уақыт бар!/);
    });

    it('buildDeadlineMessage handles missed users vs all completed', () => {
        const withMissed = buildDeadlineMessage({
            taskDate: '2026-02-16',
            missed: ['77001111111@c.us']
        });
        assert.equal(withMissed.hasMissed, true);
        assert.match(withMissed.text, /ДЕДЛАЙН ЖАБЫЛДЫ/);
        assert.match(withMissed.text, /16\.02\.2026/);
        assert.match(withMissed.text, /@77001111111/);

        const allDone = buildDeadlineMessage({ taskDate: '2026-02-16', missed: [] });
        assert.equal(allDone.hasMissed, false);
        assert.match(allDone.text, /МашаАллаһ/);
    });

    it('buildWeeklyStatsReport categorizes best, good, weak, late marks, and today override', () => {
        const db = createDefaultDb();
        db.users_1 = ['77001@c.us', '77002@c.us', '77003@c.us'];
        db.today = { date: '2026-02-21', msgId_1: 'M', msgId_5: null, read_1: ['77001@c.us'], read_5: [] };
        db.history_1 = {
            '2026-02-16': ['77001@c.us', '77002@c.us'],
            '2026-02-17': ['77001@c.us', '77002@c.us'],
            '2026-02-18': ['77001@c.us', '77002@c.us'],
            '2026-02-19': ['77001@c.us'],
            '2026-02-20': ['77001@c.us']
        };
        db.late_1 = {
            '2026-02-19': ['77002@c.us'], // 3 on-time + 1 late = 4 -> good
            '2026-02-16': ['77003@c.us']  // 0 on-time + 1 late = 1 -> weak (5 missed)
        };

        const report = buildWeeklyStatsReport(db, '2026-02-21');
        assert.match(report, /16\.02\.2026 — 21\.02\.2026/);
        assert.match(report, /@77001: ✅✅✅✅✅✅ \(6\/6\)/);
        assert.match(report, /@77002: ✅✅✅🟧❌❌ \(3\+1⏳\/6\)/);
        assert.match(report, /@77003: 🟧❌❌❌❌❌ \(0\+1⏳\/6\)/);
        assert.match(report, /Үздіктер \(6 күн толық оқығандар\):\*\n@77001/);
        assert.match(report, /Жақсы нәтиже \(4-5 күн\):\*\n@77002/);
        assert.match(report, /@77003 5 рет қалды/);
    });

    it('buildWeeklyStatsReport handles empty user list gracefully', () => {
        const db = createDefaultDb();
        const report = buildWeeklyStatsReport(db, '2026-02-21');
        assert.match(report, /Әзірге қатысушылар жоқ/);
    });

    it('buildKhatmStatsReport clamps dates to START_DATE, detects tied losers, and notes next start day', () => {
        const db = createDefaultDb();
        db.users_1 = ['77001@c.us', '77002@c.us', '77003@c.us', '77004@c.us'];
        // Period 2026-02-16..2026-02-21 (6 working days clamped to START_DATE='2026-02-16')
        const week = ['2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21'];
        for (const d of week) {
            db.history_1[d] = ['77001@c.us'];
        }
        // user2 read 5 on time + 1 late -> lateFinishers
        for (const d of week.slice(0, 5)) db.history_1[d].push('77002@c.us');
        db.late_1['2026-02-21'] = ['77002@c.us'];
        // user3 & user4 missed all 6 -> tied losers
        const { text, userList } = buildKhatmStatsReport(db, '2026-02-21', 1, '2026-02-16');

        assert.deepEqual(userList, db.users_1);
        assert.match(text, /№1 ХАТЫМДЫ/);
        assert.match(text, /Кезең: 16\.02\.2026 — 21\.02\.2026/);
        assert.match(text, /Толық 6 күнді үзбей оқығандар:\*\n@77001/);
        assert.match(text, /Барлығын оқығандар \(кешігіп\):\*\n@77002 \(1 рет кешікті\)/);
        assert.match(text, /ақысын төлейді:\*\n@77003, @77004/);
        // Next day after Sat 2026-02-21 is Sunday -> "дүйсенбі күні"
        assert.match(text, /\*дүйсенбі күні\* басталады/);

        // Next day after Mon 2026-02-23 is Tuesday -> "ертең"
        const weekdayRes = buildKhatmStatsReport(db, '2026-02-23', 2, '2026-02-16');
        assert.match(weekdayRes.text, /\*ертең\* басталады/);
    });

    it('buildKhatmStatsReport handles dateStr before START_DATE safely without throwing', () => {
        const db = createDefaultDb();
        const { text } = buildKhatmStatsReport(db, '2026-02-10', 1, '2026-02-16');
        assert.match(text, /Кезең: 10\.02\.2026 — 10\.02\.2026/);
    });

    it('buildStatusReport, buildDailyStatReport, and buildHelpMessage render expected data', () => {
        const db = createDefaultDb();
        db.users_1 = ['77001@c.us', '77002@c.us'];
        db.today.read_1 = ['77001:5@s.whatsapp.net'];

        const status = buildStatusReport(db, '2026-02-16');
        assert.match(status, /Күн: 2026-02-16/);
        assert.match(status, /Оқығандар: 1\/2/);
        assert.match(status, /❌ \*Оқымағандар:\*\n@77002/);

        const daily = buildDailyStatReport(db, '2026-02-16');
        assert.match(daily, /16\.02\.2026/);
        assert.match(daily, /Оқығандар \(1\)/);
        assert.match(daily, /Оқымағандар \(1\)/);

        const help = buildHelpMessage();
        assert.match(help, /!force_task/);
        assert.match(help, /!link_lid/);
    });
});
