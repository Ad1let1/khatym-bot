const fs = require('fs');
const { STATS_FILE } = require('../config');

function createDefaultDb() {
    return {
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
    };
}

function normalizeDb(loaded) {
    const db = { ...createDefaultDb(), ...loaded };
    if (!db.today) db.today = { date: '', msgId_1: null, msgId_5: null, read_1: [], read_5: [] };
    if (!db.users_1) db.users_1 = [];
    if (!db.users_5) db.users_5 = [];
    if (!db.strikes) db.strikes = {};
    if (!db.late_1) db.late_1 = {};
    if (!db.pastMsgIds_1) db.pastMsgIds_1 = {};
    if (!Object.prototype.hasOwnProperty.call(db, 'regMsgId_1')) db.regMsgId_1 = null;
    if (!Object.prototype.hasOwnProperty.call(db, 'regMsgId_5')) db.regMsgId_5 = null;
    if (!db.lid_map) db.lid_map = {};
    if (!db.lastDm) db.lastDm = {};
    return db;
}

function createStatsStore(filePath = STATS_FILE) {
    let db = createDefaultDb();
    let writeChain = Promise.resolve();

    function load() {
        if (fs.existsSync(filePath)) {
            try {
                const loaded = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                db = normalizeDb(loaded);
            } catch (err) {
                console.error("Файлды оқуда қате шықты, жаңасын құрудамыз.", err);
            }
        }
        return db;
    }

    function save() {
        const payload = JSON.stringify(db, null, 2);
        const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;

        writeChain = writeChain.then(async () => {
            try {
                await fs.promises.writeFile(tmpPath, payload, 'utf8');
                await fs.promises.rename(tmpPath, filePath);
            } catch (err) {
                console.error("❌ Қате: Базаны сақтау мүмкін болмады:", err);
                await fs.promises.unlink(tmpPath).catch(() => {});
            }
        });

        return writeChain;
    }

    return {
        get db() {
            return db;
        },
        getDb: () => db,
        load,
        save
    };
}

module.exports = {
    createDefaultDb,
    normalizeDb,
    createStatsStore
};
