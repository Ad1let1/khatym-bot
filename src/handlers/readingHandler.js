const { normalizeId, includesUser, findMatchingId } = require('../utils/jid');
const {
    stripEmojiModifiers,
    isValidReaction,
    findPastMsgDate,
    parseQuotedTaskDate
} = require('../services/khatym');

function createReadingHandler({ store, clock, tasks, config }) {
    function decrementStrike(db, senderId) {
        if (!db.strikes) return;
        const strikeId = findMatchingId(Object.keys(db.strikes), senderId);
        if (strikeId && db.strikes[strikeId] > 0) {
            db.strikes[strikeId]--;
        }
    }

    function incrementStrike(db, senderId) {
        if (!db.strikes) db.strikes = {};
        const strikeId = findMatchingId(Object.keys(db.strikes), senderId);
        if (strikeId) {
            db.strikes[strikeId]++;
        } else {
            const userKey = findMatchingId(db.users_1, senderId) || senderId;
            db.strikes[userKey] = 1;
        }
    }

    async function handleReaction(senderId, targetMsgId, emoji) {
        try {
            const db = store.db;

            console.log(`\n=== 🛠 DEBUG: handleReaction ===`);
            console.log(`1. senderId: ${senderId}`);
            console.log(`2. targetMsgId: ${targetMsgId}`);
            console.log(`3. emoji (raw): ${emoji}`);
            console.log(`4. expected msgId_1: ${db.today.msgId_1}`);
            console.log(`5. isGroup1Task: ${db.today.msgId_1 === targetMsgId}`);
            console.log(`6. isInUsers1: ${includesUser(db.users_1, senderId)}`);
            console.log(`================================\n`);

            // ═══════════════════════════════════════════════════════
            // 🔍 DEBUG: Детальная информация о реакции
            // ═══════════════════════════════════════════════════════
            const inGroup1 = includesUser(db.users_1, senderId);
            const strippedEmoji = emoji ? stripEmojiModifiers(emoji) : null;
            const validReaction = isValidReaction(emoji, config.VALID_REACTIONS_BASE);
            console.log(`\n${'═'.repeat(55)}`);
            console.log(`🔔 РЕАКЦИЯ КЕЛДІ`);
            console.log(`${'─'.repeat(55)}`);
            console.log(`  📨 Хабарлама ID (target):  ${targetMsgId}`);
            console.log(`  📋 Күтілетін msgId_1:      ${db.today.msgId_1}`);
            console.log(`  🆔 Кім қойды (senderId):   ${senderId}`);
            console.log(`  🔢 Нормализованный ID:     ${normalizeId(senderId)}`);
            console.log(`  👥 users_1 ішінде бар ма:  ${inGroup1}`);
            console.log(`  😀 Эмодзи (raw):           ${emoji ? `"${emoji}" (codepoints: ${[...emoji].map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase()).join(' ')})` : '(жойылды)'}`);
            console.log(`  😀 Эмодзи (stripped):      ${strippedEmoji ? `"${strippedEmoji}"` : '(жойылды)'}`);
            console.log(`  ✅ Жарамды реакция ма:     ${validReaction}`);
            console.log(`  📊 read_1 саны:            ${db.today.read_1.length}/${db.users_1.length}`);
            console.log(`${'═'.repeat(55)}\n`);
            // ═══════════════════════════════════════════════════════

            // --- Тіркелу хабарламасына реакция ---
            if (targetMsgId === db.regMsgId_1) {
                if (emoji && validReaction) {
                    if (clock.getAlmatyDateStr() === config.START_DATE) {
                        if (!includesUser(db.users_1, senderId)) {
                            db.users_1.push(senderId);
                            console.log(`Тіркелді (1-пара): ${senderId}`);
                        }
                    }
                } else if (!emoji && clock.getAlmatyDateStr() === config.START_DATE) {
                    const matchId = findMatchingId(db.users_1, senderId);
                    if (matchId) db.users_1 = db.users_1.filter(u => u !== matchId);
                }
                store.save();
                return;
            }

            // --- Бүгінгі тапсырмаға реакция ма? ---
            const isGroup1Task = (db.today.msgId_1 === targetMsgId);
            let isLateTask = false;
            let lateDate = null;

            if (!isGroup1Task) {
                // pastMsgIds_1 ішінен іздеу (ескі толық кілтпен де, жаңа қысқа ID-мен де)
                lateDate = findPastMsgDate(db.pastMsgIds_1, targetMsgId);
                if (lateDate) {
                    isLateTask = true;
                    console.log(`📌 pastMsgIds_1-ден табылды: targetMsgId=${targetMsgId} -> ${lateDate}`);
                } else {
                    console.log(`⏭️ targetMsgId=${targetMsgId} — бұл бізге қатысты емес хабарлама, өткіземіз.`);
                    return;
                }
            }

            if (emoji) {
                if (!validReaction) {
                    console.log(`⏭️ Жарамсыз реакция: "${emoji}" (stripped: "${strippedEmoji}"), өткіземіз.`);
                    return;
                }
                if (isLateTask) {
                    if (!inGroup1) { console.log(`⏭️ ${senderId} users_1 тобында жоқ, өткіземіз.`); return; }
                    if (db.history_1[lateDate] && includesUser(db.history_1[lateDate], senderId)) return;
                    if (!db.late_1[lateDate]) db.late_1[lateDate] = [];
                    if (!includesUser(db.late_1[lateDate], senderId)) {
                        db.late_1[lateDate].push(senderId);
                        decrementStrike(db, senderId);
                        console.log(`🟧 Кешігіп оқыды: ${senderId} -> ${lateDate}`);
                    }
                } else if (isGroup1Task) {
                    if (!inGroup1) { console.log(`⏭️ ${senderId} users_1 тобында жоқ, өткіземіз.`); return; }
                    if (!includesUser(db.today.read_1, senderId)) {
                        db.today.read_1.push(senderId);
                        console.log(`✅ Оқыды деп белгіленді: ${senderId} (read_1: ${db.today.read_1.length}/${db.users_1.length})`);
                    }
                }
            } else {
                // Реакция жойылды
                if (isLateTask) {
                    if (db.late_1[lateDate]) {
                        const matchId = findMatchingId(db.late_1[lateDate], senderId);
                        if (matchId) {
                            const idx = db.late_1[lateDate].indexOf(matchId);
                            if (idx > -1) {
                                db.late_1[lateDate].splice(idx, 1);
                                incrementStrike(db, senderId);
                            }
                        }
                    }
                } else {
                    const matchId = findMatchingId(db.today.read_1, senderId);
                    if (matchId) {
                        const idx = db.today.read_1.indexOf(matchId);
                        if (idx > -1) db.today.read_1.splice(idx, 1);
                    }
                }
            }
            store.save();

            // --- Барлығы оқып бітті ме? Ерте дедлайн жабу ---
            if (emoji && !isLateTask) {
                await tasks.checkAllReadAndCloseEarly();
            }
        } catch (e) {
            console.error("Реакцияны өңдеуде қате:", e);
        }
    }

    /**
     * Обрабатывает ответ "+" на цитируемое сообщение с заданием:
     * либо засчитывает сегодняшнее чтение вовремя, либо закрывает прошлый долг (late_1).
     * Возвращает true, если цитируемый текст содержал дату задания.
     */
    async function handlePlusReply(senderId, quotedText) {
        const taskDate = parseQuotedTaskDate(quotedText);
        if (!taskDate) return false;

        const db = store.db;
        if (includesUser(db.users_1, senderId)) {
            if (db.history_1[taskDate] && includesUser(db.history_1[taskDate], senderId)) return true;
            if (taskDate === db.today.date && includesUser(db.today.read_1, senderId)) return true;

            // Ағымдағы тапсырма (дедлайн әлі өтпеген) — уақытында оқыды деп есептейміз
            if (taskDate === db.today.date && db.today.msgId_1) {
                db.today.read_1.push(senderId);
                // Бұрын қате түрде кешігу ретінде жазылған болса — алып тастаймыз
                if (db.late_1[taskDate]) {
                    const lateMatch = findMatchingId(db.late_1[taskDate], senderId);
                    if (lateMatch) db.late_1[taskDate] = db.late_1[taskDate].filter(u => u !== lateMatch);
                }
                store.save();
                console.log(`✅ Жауап (+) арқылы уақытында оқыды: ${senderId} -> ${taskDate} (read_1: ${db.today.read_1.length}/${db.users_1.length})`);
                await tasks.checkAllReadAndCloseEarly();
                return true;
            }

            if (!db.late_1[taskDate]) db.late_1[taskDate] = [];
            if (!includesUser(db.late_1[taskDate], senderId)) {
                db.late_1[taskDate].push(senderId);
                decrementStrike(db, senderId);
                store.save();
                console.log(`🟧 Жауап арқылы кешігіп оқыды: ${senderId} -> ${taskDate}`);
            }
        }
        return true;
    }

    return {
        handleReaction,
        handlePlusReply
    };
}

module.exports = {
    createReadingHandler
};
