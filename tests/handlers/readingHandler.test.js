const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { config } = require('../../src/config');
const { createDefaultDb } = require('../../src/storage/statsStore');
const { createClock } = require('../../src/utils/date');
const { createReadingHandler } = require('../../src/handlers/readingHandler');

function createHarness(initialDb = {}, simulatedDate = '2026-02-16') {
    const db = { ...createDefaultDb(), ...initialDb };
    let saves = 0;
    let earlyCloseCalls = 0;
    const store = {
        get db() { return db; },
        save: () => { saves++; }
    };
    const clock = createClock({ initialSimulatedDate: simulatedDate });
    const tasks = {
        checkAllReadAndCloseEarly: async () => { earlyCloseCalls++; }
    };
    const handler = createReadingHandler({ store, clock, tasks, config });

    return {
        db,
        clock,
        handler,
        getSaves: () => saves,
        getEarlyCloseCalls: () => earlyCloseCalls
    };
}

describe('handlers/readingHandler', () => {
    describe('handleReaction — registration message', () => {
        it('adds user on valid reaction on START_DATE, deduplicates, and removes on null reaction', async (t) => {
            t.mock.method(console, 'log', () => {});
            const { db, handler, getSaves, getEarlyCloseCalls } = createHarness(
                { regMsgId_1: 'REG_1', users_1: [] },
                config.START_DATE
            );

            await handler.handleReaction('77001111111@c.us', 'REG_1', '👍🏽');
            assert.deepEqual(db.users_1, ['77001111111@c.us']);

            // Duplicate with different JID format should not add twice
            await handler.handleReaction('77001111111@s.whatsapp.net', 'REG_1', '✅');
            assert.deepEqual(db.users_1, ['77001111111@c.us']);

            // Reaction removal on START_DATE removes user
            await handler.handleReaction('77001111111@s.whatsapp.net', 'REG_1', null);
            assert.deepEqual(db.users_1, []);
            assert.equal(getSaves(), 3);
            assert.equal(getEarlyCloseCalls(), 0);
        });

        it('ignores registration changes when current date is not START_DATE', async (t) => {
            t.mock.method(console, 'log', () => {});
            const { db, handler } = createHarness(
                { regMsgId_1: 'REG_1', users_1: ['77001111111@c.us'] },
                '2026-02-17'
            );

            await handler.handleReaction('77002222222@c.us', 'REG_1', '👍');
            await handler.handleReaction('77001111111@c.us', 'REG_1', null);
            assert.deepEqual(db.users_1, ['77001111111@c.us']);
        });
    });

    describe('handleReaction — today task & unrelated messages', () => {
        it('marks valid member on today task, deduplicates, checks early close, and handles removal', async (t) => {
            t.mock.method(console, 'log', () => {});
            const { db, handler, getSaves, getEarlyCloseCalls } = createHarness({
                users_1: ['77001111111@c.us', '77002222222@c.us'],
                today: { date: '2026-02-16', msgId_1: 'TODAY_1', msgId_5: null, read_1: [], read_5: [] }
            });

            await handler.handleReaction('77001111111@s.whatsapp.net', 'TODAY_1', '👍🏽');
            assert.deepEqual(db.today.read_1, ['77001111111@s.whatsapp.net']);
            assert.equal(getEarlyCloseCalls(), 1);

            // Normalized duplicate does not add again
            await handler.handleReaction('77001111111@c.us', 'TODAY_1', '✅');
            assert.equal(db.today.read_1.length, 1);

            // Reaction removal removes user and does NOT trigger early close check
            await handler.handleReaction('77001111111@c.us', 'TODAY_1', null);
            assert.deepEqual(db.today.read_1, []);
            assert.equal(getEarlyCloseCalls(), 2);
            assert.equal(getSaves(), 3);
        });

        it('ignores non-members, invalid emojis, and unrelated message IDs', async (t) => {
            t.mock.method(console, 'log', () => {});
            const { db, handler, getSaves, getEarlyCloseCalls } = createHarness({
                users_1: ['77001111111@c.us'],
                today: { date: '2026-02-16', msgId_1: 'TODAY_1', msgId_5: null, read_1: [], read_5: [] }
            });

            await handler.handleReaction('77009999999@c.us', 'TODAY_1', '👍'); // non-member
            await handler.handleReaction('77001111111@c.us', 'TODAY_1', '🔥'); // invalid emoji
            await handler.handleReaction('77001111111@c.us', 'OTHER_MSG', '👍'); // unrelated msg

            assert.deepEqual(db.today.read_1, []);
            assert.equal(getSaves(), 0);
            assert.equal(getEarlyCloseCalls(), 0);
        });
    });

    describe('handleReaction — past task (late reading)', () => {
        it('records late read via short or underscore-containing legacy key, decrements strike with floor 0, and restores strike on removal', async (t) => {
            t.mock.method(console, 'log', () => {});
            const { db, handler, getEarlyCloseCalls } = createHarness({
                users_1: ['77001111111@c.us', '77002222222@c.us'],
                strikes: { '77001111111@c.us': 1 },
                history_1: { '2026-02-14': ['77002222222@c.us'] },
                pastMsgIds_1: {
                    'true_120363@g.us_OLD_14_7700@c.us': '2026-02-14',
                    OLD_15: '2026-02-15'
                }
            });

            // User2 already read 2026-02-14 on time -> ignored
            await handler.handleReaction('77002222222@c.us', 'OLD_14', '✅');
            assert.equal(db.late_1['2026-02-14'], undefined);

            // User1 marks late on 2026-02-14 -> strike 1 -> 0
            await handler.handleReaction('77001111111@s.whatsapp.net', 'OLD_14', '👍');
            assert.deepEqual(db.late_1['2026-02-14'], ['77001111111@s.whatsapp.net']);
            assert.equal(db.strikes['77001111111@c.us'], 0);

            // Another late mark on 2026-02-15 does not decrement strike below 0
            await handler.handleReaction('77001111111@c.us', 'OLD_15', '👍');
            assert.equal(db.strikes['77001111111@c.us'], 0);

            // Removing late reaction removes from late_1 and restores strike (0 -> 1)
            await handler.handleReaction('77001111111@c.us', 'OLD_14', null);
            assert.deepEqual(db.late_1['2026-02-14'], []);
            assert.equal(db.strikes['77001111111@c.us'], 1);
            assert.equal(getEarlyCloseCalls(), 0);
        });
    });

    describe('handlePlusReply', () => {
        it('returns false if quoted text has no task date', async () => {
            const { handler, getSaves } = createHarness();
            assert.equal(await handler.handlePlusReply('77001@c.us', 'Random quote'), false);
            assert.equal(getSaves(), 0);
        });

        it('counts on-time "+" reply for active today task, cleans accidental late_1 entry, and checks early close', async (t) => {
            t.mock.method(console, 'log', () => {});
            const { db, handler, getEarlyCloseCalls } = createHarness({
                users_1: ['77001111111@c.us'],
                today: { date: '2026-02-16', msgId_1: 'TODAY_1', msgId_5: null, read_1: [], read_5: [] },
                late_1: { '2026-02-16': ['77001111111@c.us'] }
            });

            const handled = await handler.handlePlusReply('77001111111@c.us', '📅 Күн: *16.02.2026*');
            assert.equal(handled, true);
            assert.deepEqual(db.today.read_1, ['77001111111@c.us']);
            assert.deepEqual(db.late_1['2026-02-16'], []);
            assert.equal(getEarlyCloseCalls(), 1);
        });

        it('closes past debt via "+" reply and decrements strike', async (t) => {
            t.mock.method(console, 'log', () => {});
            const { db, handler, getSaves } = createHarness({
                users_1: ['77001111111@c.us'],
                strikes: { '77001111111@c.us': 2 },
                today: { date: '2026-02-18', msgId_1: 'TODAY_1', msgId_5: null, read_1: [], read_5: [] }
            });

            const handled = await handler.handlePlusReply('77001111111@s.whatsapp.net', '📅 Күн: *16.02.2026*');
            assert.equal(handled, true);
            assert.deepEqual(db.late_1['2026-02-16'], ['77001111111@s.whatsapp.net']);
            assert.equal(db.strikes['77001111111@c.us'], 1);
            assert.equal(getSaves(), 1);
        });

        it('skips when already in history_1, already in today.read_1, or sender is non-member', async () => {
            const { db, handler, getSaves } = createHarness({
                users_1: ['77001111111@c.us'],
                history_1: { '2026-02-14': ['77001111111@c.us'] },
                today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: ['77001111111@c.us'], read_5: [] }
            });

            assert.equal(await handler.handlePlusReply('77001111111@c.us', '📅 Күн: *14.02.2026*'), true);
            assert.equal(await handler.handlePlusReply('77001111111@c.us', '📅 Күн: *16.02.2026*'), true);
            assert.equal(await handler.handlePlusReply('77009999999@c.us', '📅 Күн: *15.02.2026*'), true);
            assert.equal(db.late_1['2026-02-15'], undefined);
            assert.equal(getSaves(), 0);
        });
    });
});
