const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createDefaultDb } = require('../../src/storage/statsStore');
const { createClock } = require('../../src/utils/date');
const { createCommandHandler } = require('../../src/handlers/commandHandler');

function createHarness(initialDb = {}, simulatedDate = '2026-02-16') {
    const db = { ...createDefaultDb(), ...initialDb };
    let saves = 0;
    const store = {
        get db() { return db; },
        save: () => { saves++; }
    };
    const clock = createClock({ initialSimulatedDate: simulatedDate });
    const calls = {
        sendMorningTask: [],
        sendWarning: [],
        sendDeadline: [],
        sendWeeklyStats: [],
        sendRegistrationMessages: 0,
        sendKhatmStats: []
    };
    const tasks = {
        sendMorningTask: async (d) => { calls.sendMorningTask.push(d); },
        sendWarning: async (h, sat) => { calls.sendWarning.push({ h, sat }); },
        sendDeadline: async (d) => { calls.sendDeadline.push(d); },
        sendWeeklyStats: async (chatId, d) => { calls.sendWeeklyStats.push({ chatId, d }); },
        sendRegistrationMessages: async () => { calls.sendRegistrationMessages++; },
        sendKhatmStats: async (groupType, d) => { calls.sendKhatmStats.push({ groupType, d }); }
    };

    const handler = createCommandHandler({ store, clock, tasks });
    const replies = [];
    const reply = (text, mentions) => replies.push({ text, mentions });

    const run = (messageText, msg = { message: {} }, chatId = 'CHAT@g.us', actualMessage = undefined) =>
        handler.handleCommand({ messageText, msg, actualMessage, chatId, reply });

    return { db, clock, calls, replies, run, getSaves: () => saves };
}

describe('handlers/commandHandler', () => {
    it('!help and !команды return admin command documentation', async () => {
        const { replies, run } = createHarness();
        await run('!help');
        await run('!команды');
        assert.equal(replies.length, 2);
        assert.match(replies[0].text, /БОТ КОМАНДАЛАРЫ/);
        assert.equal(replies[0].text, replies[1].text);
    });

    it('!setdate and !resetdate update and clear simulated clock date', async () => {
        const { clock, replies, run } = createHarness({}, null);

        await run('!setdate invalid');
        assert.equal(clock.getSimulatedDate(), null);
        assert.match(replies[0].text, /Қате формат/);

        await run('!setdate 2026-03-25');
        assert.equal(clock.getSimulatedDate(), '2026-03-25');
        assert.equal(clock.getAlmatyDateStr(), '2026-03-25');
        assert.match(replies[1].text, /2026-03-25/);

        await run('!resetdate');
        assert.equal(clock.getSimulatedDate(), null);
        assert.match(replies[2].text, /өшірілді/);
    });

    it('!link_lid validates arguments, maps LID, and migrates stale LID entries', async () => {
        const h1 = createHarness();
        await h1.run('!link_lid 12345');
        assert.equal(h1.replies.length, 1);
        assert.match(h1.replies[0].text, /Қате! Үлгі/);
        assert.equal(h1.getSaves(), 0);

        const h2 = createHarness({
            users_1: ['193801926762726@c.us', '77002222222@c.us'],
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: ['193801926762726@c.us'], read_5: [] }
        });
        await h2.run('!link_lid 193801926762726@lid 77001111111');
        assert.equal(h2.db.lid_map['193801926762726'], '77001111111@c.us');
        assert.deepEqual(h2.db.users_1, ['77002222222@c.us']);
        assert.deepEqual(h2.db.today.read_1, ['77001111111@c.us']);
        assert.equal(h2.getSaves(), 1);
    });

    it('!force_task guards against Sunday and open tasks unless confirmed', async () => {
        // Sunday 2026-02-22
        const sun = createHarness({}, '2026-02-22');
        await sun.run('!force_task');
        assert.match(sun.replies[0].text, /жексенбі/);
        assert.equal(sun.calls.sendMorningTask.length, 0);

        // Open task without confirm
        const open = createHarness({
            users_1: ['77001@c.us'],
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: [], read_5: [] }
        }, '2026-02-17');
        await open.run('!force_task');
        assert.match(open.replies[0].text, /!force_task confirm/);
        assert.equal(open.calls.sendMorningTask.length, 0);

        // Confirmed override
        await open.run('!force_task confirm');
        assert.deepEqual(open.calls.sendMorningTask, ['2026-02-17']);
    });

    it('delegates !force_warning, !force_deadline, !force_weekly, !send_reg, and !month', async () => {
        const { calls, replies, run } = createHarness({}, '2026-02-18');
        await run('!force_warning');
        await run('!force_deadline');
        await run('!force_weekly', { message: {} }, 'CUSTOM_CHAT@g.us');
        await run('!send_reg');
        await run('!month');

        assert.deepEqual(calls.sendWarning, [{ h: 2, sat: undefined }]);
        assert.deepEqual(calls.sendDeadline, ['2026-02-18']);
        assert.deepEqual(calls.sendWeeklyStats, [{ chatId: 'CUSTOM_CHAT@g.us', d: '2026-02-18' }]);
        assert.equal(calls.sendRegistrationMessages, 1);
        assert.deepEqual(calls.sendKhatmStats, [{ groupType: 'GROUP_1', d: '2026-03-21' }]);
        assert.equal(replies.length, 2);
    });

    it('!status, !daily_stat, and !all_ids report current participants and reads', async () => {
        const { replies, run } = createHarness({
            users_1: ['77001@c.us', '77002@c.us'],
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: ['77001@c.us'], read_5: [] }
        });

        await run('!status');
        await run('!daily_stat');
        await run('!all_ids');

        assert.match(replies[0].text, /1\/2/);
        assert.deepEqual(replies[0].mentions, ['77001@c.us', '77002@c.us']);
        assert.match(replies[1].text, /Оқығандар \(1\)/);
        assert.match(replies[2].text, /77001@c\.us\n77002@c\.us/);
    });

    it('manages users via !add_new (including ephemeral), !add_id, !add_ids, !remove_id, and !remove_all', async () => {
        const { db, replies, run, getSaves } = createHarness({
            history_1: { '2026-02-16': [] },
            today: { date: '2026-02-17', msgId_1: 'M1', msgId_5: null, read_1: [], read_5: [] }
        });

        // !add_new with 0 mentions stops early with 1 error reply and does not save
        await run('!add_new', { message: {} });
        assert.equal(replies.length, 1);
        assert.match(replies[0].text, /Қате!/);
        assert.equal(getSaves(), 0);

        // !add_new inside ephemeralMessage extracts mentions and backfills history & today
        await run('!add_new @u1', {
            message: {
                ephemeralMessage: {
                    message: {
                        extendedTextMessage: { contextInfo: { mentionedJid: ['77001@s.whatsapp.net'] } }
                    }
                }
            }
        });
        assert.deepEqual(db.users_1, ['77001@c.us']);
        assert.deepEqual(db.history_1['2026-02-16'], ['77001@c.us']);
        assert.deepEqual(db.today.read_1, ['77001@c.us']);

        await run('!add_id 77002');
        await run('!add_id 77002@s.whatsapp.net'); // duplicate (normalized)
        assert.match(replies[replies.length - 1].text, /онсыз да бар/);

        await run('!add_ids 77003 77004');
        assert.equal(db.users_1.length, 4);
        assert.equal(db.history_1['2026-02-16'].length, 3);

        // !remove_id accepts bare number and removes normalized match
        await run('!remove_id 77002');
        assert.equal(db.users_1.includes('77002@c.us'), false);

        await run('!remove_all');
        assert.deepEqual(db.users_1, []);
        assert.deepEqual(db.today.read_1, []);
    });

    it('handles !mark_read, !mark_read_all, !unmark_ids, !mark_late, !forgive_past, and !fill_week cleanly', async () => {
        const { db, replies, run } = createHarness({
            users_1: ['77001@c.us', '77002@c.us'],
            strikes: { '77001@c.us': 2, '77002@c.us': 1 },
            history_1: {
                '2026-02-14': ['77001@c.us'],
                '2026-02-16': []
            },
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: [], read_5: [] }
        });

        // !mark_read missing date arg returns early without writing history_1['undefined']
        const countBefore = replies.length;
        await run('!mark_read 77001');
        assert.equal(replies.length, countBefore + 1);
        assert.match(replies[replies.length - 1].text, /Қате! Үлгі/);
        assert.equal(db.history_1['undefined'], undefined);

        // !mark_read normalizes bare numbers
        await run('!mark_read 77001 today');
        await run('!mark_read 77002@s.whatsapp.net 2026-02-15');
        assert.deepEqual(db.today.read_1, ['77001@c.us']);
        assert.deepEqual(db.history_1['2026-02-15'], ['77002@c.us']);

        await run('!mark_read_all today');
        assert.deepEqual(db.today.read_1, ['77001@c.us', '77002@c.us']);

        // !unmark_ids missing args returns early with single error reply
        const unmarkBefore = replies.length;
        await run('!unmark_ids today');
        assert.equal(replies.length, unmarkBefore + 1);
        assert.match(replies[replies.length - 1].text, /Ошибка! Формат/);

        // !unmark_ids works with bare number
        await run('!unmark_ids today 77002');
        assert.deepEqual(db.today.read_1, ['77001@c.us']);

        await run('!unmark_ids 2026-02-99 77001@c.us');
        assert.match(replies[replies.length - 1].text, /нет записей/);

        // !mark_late missing args returns early without writing late_1['undefined']
        await run('!mark_late 77001');
        assert.equal(db.late_1['undefined'], undefined);

        // !mark_late when user already read on time returns early without adding to late_1 or changing strikes
        await run('!mark_late 77001@c.us 2026-02-14');
        assert.match(replies[replies.length - 1].text, /уақытында оқып қойған/);
        assert.equal(db.late_1['2026-02-14'], undefined);
        assert.equal(db.strikes['77001@c.us'], 2);

        // Valid !mark_late with bare number adds normalized ID and decrements strike
        await run('!mark_late 77002 2026-02-14');
        assert.deepEqual(db.late_1['2026-02-14'], ['77002@c.us']);
        assert.equal(db.strikes['77002@c.us'], 0);

        // !forgive_past fills past dates but skips today (2026-02-16)
        await run('!forgive_past');
        assert.deepEqual(db.history_1['2026-02-14'], ['77001@c.us', '77002@c.us']);
        assert.deepEqual(db.history_1['2026-02-16'], []);

        await run('!fill_week');
        assert.deepEqual(db.history_1['2026-03-30'], ['77001@c.us', '77002@c.us']);
        assert.deepEqual(db.history_1['2026-04-04'], ['77001@c.us', '77002@c.us']);
    });
});
