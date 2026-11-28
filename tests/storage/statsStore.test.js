const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createDefaultDb, normalizeDb, createStatsStore } = require('../../src/storage/statsStore');

async function waitForFile(filePath, predicate, timeoutMs = 1500) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (fs.existsSync(filePath)) {
            try {
                const raw = fs.readFileSync(filePath, 'utf8');
                if (predicate(raw)) return raw;
            } catch {
                // ignore partial write while retrying
            }
        }
        await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`Timed out waiting for ${filePath}`);
}

describe('storage/statsStore', () => {
    let tempDir;

    beforeEach(() => {
        tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'khatym-bot-store-'));
    });

    afterEach(() => {
        fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('createDefaultDb returns a fresh copy of the full schema', () => {
        const db1 = createDefaultDb();
        const db2 = createDefaultDb();
        assert.notEqual(db1, db2);
        assert.notEqual(db1.users_1, db2.users_1);
        assert.deepEqual(db1, {
            khatymCount_1: 1,
            khatymCount_5: 1,
            history_1: {},
            history_5: {},
            late_1: {},
            pastMsgIds_1: {},
            users_1: [],
            users_5: [],
            strikes: {},
            regMsgId_1: null,
            regMsgId_5: null,
            today: {
                date: '',
                msgId_1: null,
                msgId_5: null,
                read_1: [],
                read_5: []
            },
            lid_map: {},
            lastDm: {}
        });
    });

    it('normalizeDb backfills missing or null fields while preserving existing data', () => {
        const normalized = normalizeDb({
            khatymCount_1: 4,
            users_1: ['77001111111@c.us'],
            today: null,
            strikes: null,
            late_1: undefined,
            lid_map: null
        });

        assert.equal(normalized.khatymCount_1, 4);
        assert.deepEqual(normalized.users_1, ['77001111111@c.us']);
        assert.deepEqual(normalized.today, { date: '', msgId_1: null, msgId_5: null, read_1: [], read_5: [] });
        assert.deepEqual(normalized.strikes, {});
        assert.deepEqual(normalized.late_1, {});
        assert.deepEqual(normalized.pastMsgIds_1, {});
        assert.deepEqual(normalized.lid_map, {});
        assert.deepEqual(normalized.lastDm, {});
        assert.equal(normalized.regMsgId_1, null);
        assert.equal(normalized.regMsgId_5, null);
    });

    it('uses default schema when stats file does not exist', () => {
        const filePath = path.join(tempDir, 'nonexistent.json');
        const store = createStatsStore(filePath);
        const loaded = store.load();
        assert.deepEqual(loaded, createDefaultDb());
        assert.equal(store.db, loaded);
    });

    it('loads existing JSON file and normalizes missing keys', () => {
        const filePath = path.join(tempDir, 'stats.json');
        fs.writeFileSync(filePath, JSON.stringify({
            khatymCount_1: 3,
            users_1: ['77001111111@c.us'],
            history_1: { '2026-02-16': ['77001111111@c.us'] }
        }));

        const store = createStatsStore(filePath);
        store.load();
        assert.equal(store.db.khatymCount_1, 3);
        assert.deepEqual(store.db.users_1, ['77001111111@c.us']);
        assert.deepEqual(store.db.late_1, {});
        assert.deepEqual(store.db.lid_map, {});
    });

    it('falls back to default schema and logs error when JSON is corrupted', (t) => {
        const filePath = path.join(tempDir, 'corrupt.json');
        fs.writeFileSync(filePath, '{ invalid json !!!');

        const errSpy = t.mock.method(console, 'error', () => {});
        const store = createStatsStore(filePath);
        const loaded = store.load();

        assert.deepEqual(loaded, createDefaultDb());
        assert.equal(errSpy.mock.calls.length, 1);
        assert.match(errSpy.mock.calls[0].arguments[0], /Файлды оқуда қате/);
    });

    it('persists mutated state to disk via save() and reloads cleanly in a new store instance', async () => {
        const filePath = path.join(tempDir, 'persisted.json');
        const store = createStatsStore(filePath);
        store.load();

        store.db.users_1.push('77005555555@c.us');
        store.db.today.date = '2026-03-10';
        store.db.today.msgId_1 = 'MSG_42';
        await store.save();

        const raw = await waitForFile(filePath, (txt) => txt.includes('MSG_42'));
        const parsed = JSON.parse(raw);
        assert.deepEqual(parsed.users_1, ['77005555555@c.us']);
        assert.equal(parsed.today.date, '2026-03-10');
        assert.equal(parsed.today.msgId_1, 'MSG_42');

        const store2 = createStatsStore(filePath);
        store2.load();
        assert.deepEqual(store2.db.users_1, ['77005555555@c.us']);
        assert.equal(store2.db.today.msgId_1, 'MSG_42');
    });

    it('serializes rapid concurrent save() calls atomically with no leftover temp files', async () => {
        const filePath = path.join(tempDir, 'concurrent.json');
        const store = createStatsStore(filePath);
        store.load();

        const saves = [];
        for (let i = 1; i <= 15; i++) {
            store.db.khatymCount_1 = i;
            store.db.users_1 = [`7700000000${i}@c.us`];
            saves.push(store.save());
        }
        await Promise.all(saves);

        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        assert.equal(parsed.khatymCount_1, 15);
        assert.deepEqual(parsed.users_1, ['770000000015@c.us']);

        const leftoverTmp = fs.readdirSync(tempDir).filter((name) => name.endsWith('.tmp'));
        assert.deepEqual(leftoverTmp, []);
    });

    it('logs an error when save() fails to write to an invalid path', async (t) => {
        const badPath = path.join(tempDir, 'missing-dir', 'stats.json');
        const errSpy = t.mock.method(console, 'error', () => {});
        const store = createStatsStore(badPath);
        await store.save();

        assert.equal(errSpy.mock.calls.length, 1);
        assert.match(errSpy.mock.calls[0].arguments[0], /Базаны сақтау мүмкін болмады/);
    });
});
