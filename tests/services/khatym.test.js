const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    getJuz1,
    getJuz5,
    getPagesForJuz,
    stripEmojiModifiers,
    isValidReaction,
    findPastMsgDate,
    parseQuotedTaskDate,
    getRamadanCountdown
} = require('../../src/services/khatym');

describe('services/khatym', () => {
    describe('getJuz1 & getJuz5', () => {
        it('cycles through juz 1..30 starting from START_JUZ_1 (21)', () => {
            assert.equal(getJuz1(0), 21);
            assert.equal(getJuz1(9), 30);
            assert.equal(getJuz1(10), 1);
            assert.equal(getJuz1(29), 20);
            assert.equal(getJuz1(30), 21);
        });

        it('computes 5-juz blocks including wrap-around past 30', () => {
            assert.deepEqual(getJuz5(0), { start: 1, end: 5, list: [1, 2, 3, 4, 5] });
            assert.deepEqual(getJuz5(5), { start: 26, end: 30, list: [26, 27, 28, 29, 30] });
            assert.deepEqual(getJuz5(6), { start: 1, end: 5, list: [1, 2, 3, 4, 5] });
            assert.deepEqual(getJuz5(0, 28), { start: 28, end: 2, list: [28, 29, 30, 1, 2] });
        });
    });

    describe('getPagesForJuz', () => {
        it('returns exact page boundaries for juz 1, middle juzs, and juz 30', () => {
            assert.deepEqual(getPagesForJuz(1), { start: 1, end: 21 });
            assert.deepEqual(getPagesForJuz(2), { start: 22, end: 41 });
            assert.deepEqual(getPagesForJuz(15), { start: 282, end: 301 });
            assert.deepEqual(getPagesForJuz(29), { start: 562, end: 581 });
            assert.deepEqual(getPagesForJuz(30), { start: 582, end: 604 });
        });
    });

    describe('stripEmojiModifiers & isValidReaction', () => {
        it('strips Fitzpatrick skin tones and variation selectors', () => {
            assert.equal(stripEmojiModifiers('👍🏽'), '👍');
            assert.equal(stripEmojiModifiers('👍🏻'), '👍');
            assert.equal(stripEmojiModifiers('❤️'), '❤');
            assert.equal(stripEmojiModifiers(''), '');
            assert.equal(stripEmojiModifiers(null), null);
        });

        it('accepts valid base reactions with or without modifiers and rejects others', () => {
            assert.equal(isValidReaction('👍'), true);
            assert.equal(isValidReaction('👍🏿'), true);
            assert.equal(isValidReaction('❤️'), true);
            assert.equal(isValidReaction('❤'), true);
            assert.equal(isValidReaction('✅'), true);
            assert.equal(isValidReaction('➕'), true);
            assert.equal(isValidReaction('🔥'), false);
            assert.equal(isValidReaction(''), false);
            assert.equal(isValidReaction(null), false);
        });
    });

    describe('findPastMsgDate', () => {
        const pastMsgIds = {
            SHORT_ID_1: '2026-03-01',
            'true_120363@g.us_LEGACYMSG99_7700123@c.us': '2026-02-20',
            'true_120363@g.us_LEGACY_MSG_99_7700123@c.us': '2026-02-21'
        };

        it('finds direct short message IDs', () => {
            assert.equal(findPastMsgDate(pastMsgIds, 'SHORT_ID_1'), '2026-03-01');
        });

        it('finds legacy composite Baileys keys with or without underscores in message ID', () => {
            assert.equal(findPastMsgDate(pastMsgIds, 'LEGACYMSG99'), '2026-02-20');
            assert.equal(findPastMsgDate(pastMsgIds, 'LEGACY_MSG_99'), '2026-02-21');
        });

        it('returns null when map is missing or target ID is not found', () => {
            assert.equal(findPastMsgDate(pastMsgIds, 'UNKNOWN'), null);
            assert.equal(findPastMsgDate(null, 'SHORT_ID_1'), null);
            assert.equal(findPastMsgDate({}, 'SHORT_ID_1'), null);
        });
    });

    describe('parseQuotedTaskDate', () => {
        it('extracts YYYY-MM-DD from Kazakh morning task text', () => {
            const quoted = '🌅 *Ассаламу алейкум*\n📅 Күн: *25.03.2026*\n📖 Бүгінгі бөлік: *10-пара*';
            assert.equal(parseQuotedTaskDate(quoted), '2026-03-25');
        });

        it('returns null for non-matching or empty text', () => {
            assert.equal(parseQuotedTaskDate('Сәлем!'), null);
            assert.equal(parseQuotedTaskDate('Күн: 25.03.2026'), null); // missing asterisks
            assert.equal(parseQuotedTaskDate(''), null);
            assert.equal(parseQuotedTaskDate(null), null);
        });
    });

    describe('getRamadanCountdown', () => {
        it('returns formatted countdown on exact threshold days', () => {
            assert.deepEqual(getRamadanCountdown('2027-01-24', '2027-02-07'), {
                daysLeft: 14,
                emoji: '🌙',
                urgency: 'Рамазанға дайындалу уақыты жақындады!',
                timeText: '*14 күн*'
            });

            assert.deepEqual(getRamadanCountdown('2027-01-08', '2027-02-07'), {
                daysLeft: 30,
                emoji: '🌙',
                urgency: 'Рамазанға дайындалу уақыты жақындады!',
                timeText: '*1 ай*'
            });

            assert.deepEqual(getRamadanCountdown('2026-12-24', '2027-02-07'), {
                daysLeft: 45,
                emoji: '🌙',
                urgency: 'Рамазанға дайындалу уақыты жақындады!',
                timeText: '*1 ай 15 күн*'
            });

            assert.deepEqual(getRamadanCountdown('2026-12-09', '2027-02-07'), {
                daysLeft: 60,
                emoji: '📅',
                urgency: 'Құран оқуды тоқтатпайық!',
                timeText: '*2 ай*'
            });
        });

        it('returns null for non-threshold days and on/after Ramadan', () => {
            assert.equal(getRamadanCountdown('2027-01-25', '2027-02-07'), null); // 13 days
            assert.equal(getRamadanCountdown('2027-02-07', '2027-02-07'), null); // 0 days
            assert.equal(getRamadanCountdown('2027-02-10', '2027-02-07'), null); // past
        });
    });
});
