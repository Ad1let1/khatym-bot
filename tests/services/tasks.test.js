const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { config } = require('../../src/config');
const { createDefaultDb } = require('../../src/storage/statsStore');
const { createClock } = require('../../src/utils/date');
const { createTaskService } = require('../../src/services/tasks');

function createHarness(initialDb = {}, simulatedDate = '2026-02-16') {
    const db = { ...createDefaultDb(), ...initialDb };
    let saves = 0;
    const store = {
        get db() { return db; },
        getDb: () => db,
        save: () => { saves++; }
    };
    const sent = [];
    const whatsapp = {
        sendMessage: async (jid, content, opts) => {
            sent.push({ method: 'sendMessage', jid, content, opts });
            return { key: { id: `MSG_${sent.length}` } };
        },
        safeSendWithMentions: async (jid, text, mentions) => {
            sent.push({ method: 'safeSendWithMentions', jid, text, mentions });
        }
    };
    const clock = createClock({ initialSimulatedDate: simulatedDate });
    const testConfig = { ...config, GROUP_ID: 'GROUP@g.us' };
    const tasks = createTaskService({ whatsapp, store, clock, config: testConfig });

    return { db, store, whatsapp, clock, tasks, sent, getSaves: () => saves };
}

describe('services/tasks', () => {
    it('sendRegistrationMessages sends message and stores regMsgId_1', async (t) => {
        t.mock.method(console, 'log', () => {});
        const { db, tasks, sent, getSaves } = createHarness();

        await tasks.sendRegistrationMessages();

        assert.equal(sent.length, 1);
        assert.equal(sent[0].jid, 'GROUP@g.us');
        assert.match(sent[0].content.text, /ХАТЫМҒА ТІРКЕЛУ/);
        assert.equal(db.regMsgId_1, 'MSG_1');
        assert.equal(getSaves(), 1);
    });

    it('sendMorningTask archives previous msgId_1, resets today, and sends milestones', async (t) => {
        t.mock.method(console, 'log', () => {});
        // 2026-02-26 is working day #9 -> juz 30 (last day milestone!)
        const { db, tasks, sent } = createHarness({
            today: { date: '2026-02-25', msgId_1: 'OLD_MSG', msgId_5: null, read_1: ['77001@c.us'], read_5: [] }
        });

        await tasks.sendMorningTask('2026-02-26');

        assert.equal(db.pastMsgIds_1['OLD_MSG'], '2026-02-25');
        assert.equal(db.today.date, '2026-02-26');
        assert.equal(db.today.msgId_1, 'MSG_1');
        assert.deepEqual(db.today.read_1, []);
        assert.equal(sent.length, 2); // morning task + juz 30 milestone
        assert.match(sent[0].content.text, /\*30-пара\*/);
        assert.match(sent[1].content.text, /соңғы күні/);
    });

    it('sendWarning skips when no active task or no users', async () => {
        const h1 = createHarness({ users_1: ['77001@c.us'] });
        await h1.tasks.sendWarning(3);
        assert.equal(h1.sent.length, 0);

        const h2 = createHarness({
            users_1: [],
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: [], read_5: [] }
        });
        await h2.tasks.sendWarning(3);
        assert.equal(h2.sent.length, 0);
    });

    it('sendWarning mentions debtors when some have not read', async () => {
        const { tasks, sent } = createHarness({
            users_1: ['77001@c.us', '77002@c.us'],
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: ['77001@c.us'], read_5: [] }
        });

        await tasks.sendWarning(3, false);

        assert.equal(sent.length, 1);
        assert.equal(sent[0].method, 'safeSendWithMentions');
        assert.deepEqual(sent[0].mentions, ['77002@c.us']);
        assert.match(sent[0].text, /1\/2/);
    });

    it('sendWarning closes deadline early if all participants already read', async () => {
        const { db, tasks, sent } = createHarness({
            users_1: ['77001@c.us'],
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: ['77001@c.us'], read_5: [] }
        });

        await tasks.sendWarning(3, false);

        assert.equal(sent.length, 1);
        assert.match(sent[0].content.text, /Дедлайн жабылды/);
        assert.equal(db.today.msgId_1, null);
        assert.equal(db.pastMsgIds_1['M1'], '2026-02-16');
        assert.deepEqual(db.history_1['2026-02-16'], ['77001@c.us']);
    });

    it('sendDeadline does nothing when no active task, and increments strikes & sends Saturday weekly stats', async () => {
        const inactive = createHarness({ users_1: ['77001@c.us'] });
        await inactive.tasks.sendDeadline('2026-02-21');
        assert.equal(inactive.sent.length, 0);

        // 2026-02-21 is Saturday
        const { db, tasks, sent } = createHarness({
            users_1: ['77001@c.us', '77002@c.us'],
            today: { date: '2026-02-21', msgId_1: 'SAT_MSG', msgId_5: null, read_1: ['77001@c.us'], read_5: [] }
        });

        await tasks.sendDeadline('2026-02-21');

        assert.equal(db.strikes['77002@c.us'], 1);
        assert.equal(db.strikes['77001@c.us'], undefined);
        assert.equal(db.today.msgId_1, null);
        assert.equal(db.pastMsgIds_1['SAT_MSG'], '2026-02-21');
        // 1: deadline message with missed mention, 2: Saturday weekly stats
        assert.equal(sent.length, 2);
        assert.deepEqual(sent[0].mentions, ['77002@c.us']);
        assert.match(sent[1].text, /АПТАЛЫҚ ЕСЕП/);
    });

    it('sendDeadline triggers khatm stats on juz 30 and resets participant strikes', async () => {
        // 2026-02-26 is working day #9 -> juz 30
        const { db, tasks, sent } = createHarness({
            users_1: ['77001@c.us', '77002@c.us'],
            strikes: { '77001@c.us': 2, '77002@c.us': 3 },
            today: { date: '2026-02-26', msgId_1: 'J30_MSG', msgId_5: null, read_1: ['77001@c.us', '77002@c.us'], read_5: [] }
        });

        await tasks.sendDeadline('2026-02-26');

        assert.equal(db.khatymCount_1, 2);
        assert.equal(db.strikes['77001@c.us'], undefined);
        assert.equal(db.strikes['77002@c.us'], undefined);
        assert.equal(sent.length, 2);
        assert.match(sent[0].content.text, /барлық қатысушылар өз параларын толық оқып бітірді/);
        assert.match(sent[1].text, /№1 ХАТЫМДЫ/);
    });

    it('sendKhatmStats does not increment khatymCount_1 or clear strikes if sending fails', async () => {
        const db = {
            ...createDefaultDb(),
            khatymCount_1: 3,
            users_1: ['77001@c.us'],
            strikes: { '77001@c.us': 2 }
        };
        let saves = 0;
        const store = { get db() { return db; }, save: () => { saves++; } };
        const whatsapp = {
            sendMessage: async () => {},
            safeSendWithMentions: async () => { throw new Error('Network error'); }
        };
        const tasks = createTaskService({
            whatsapp,
            store,
            clock: createClock({ initialSimulatedDate: '2026-02-26' }),
            config: { ...config, GROUP_ID: 'GROUP@g.us' }
        });

        await assert.rejects(() => tasks.sendKhatmStats('GROUP_1', '2026-02-26'), /Network error/);
        assert.equal(db.khatymCount_1, 3);
        assert.equal(db.strikes['77001@c.us'], 2);
        assert.equal(saves, 0);
    });

    it('checkAllReadAndCloseEarly does nothing until every valid user has read', async (t) => {
        t.mock.method(console, 'log', () => {});
        const { db, tasks, sent } = createHarness({
            users_1: ['77001@c.us', '77002@c.us'],
            today: { date: '2026-02-16', msgId_1: 'M1', msgId_5: null, read_1: ['77001@c.us'], read_5: [] }
        });

        await tasks.checkAllReadAndCloseEarly();
        assert.equal(sent.length, 0);
        assert.equal(db.today.msgId_1, 'M1');

        db.today.read_1.push('77002:9@s.whatsapp.net');
        await tasks.checkAllReadAndCloseEarly();
        assert.equal(sent.length, 1);
        assert.equal(db.today.msgId_1, null);
        assert.equal(db.pastMsgIds_1['M1'], '2026-02-16');
    });

    it('checkRamadanCountdown sends only on threshold dates', async (t) => {
        t.mock.method(console, 'log', () => {});
        const onThreshold = createHarness({}, '2027-01-08'); // 30 days before 2027-02-07
        await onThreshold.tasks.checkRamadanCountdown();
        assert.equal(onThreshold.sent.length, 1);
        assert.match(onThreshold.sent[0].content.text, /РАМАЗАНҒА КЕРІ САНАҚ/);
        assert.match(onThreshold.sent[0].content.text, /\*1 ай\*/);

        const offThreshold = createHarness({}, '2027-01-09'); // 29 days
        await offThreshold.tasks.checkRamadanCountdown();
        assert.equal(offThreshold.sent.length, 0);
    });
});
