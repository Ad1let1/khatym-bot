const { LID_CACHE_TTL } = require('../config');
const { isLidJid } = require('../utils/jid');

/**
 * ──────────────────────────────────────────────────────────
 * LID (Linked Device ID) → Реальный номер телефона маппинг.
 * ──────────────────────────────────────────────────────────
 * Когда пользователь ставит реакцию с WhatsApp Web / ПК,
 * Baileys может вернуть скрытый 15-значный LID вместо номера.
 */
function createLidResolver({
    getSocket,
    getDb,
    ttlMs = LID_CACHE_TTL,
    metadataTimeoutMs = 5000
}) {
    // Кэш: lid -> { realJid, timestamp }
    const lidCache = new Map();

    /**
     * Резолвит rawJid в реальный номер телефона.
     * Использует встроенный Baileys API (signalRepository.lidMapping)
     * для чтения маппингов LID ↔ PN из локальных файлов auth_info_baileys/.
     *
     * @param {string} rawJid — входящий JID (может быть LID или обычный)
     * @param {string} groupId — ID группы (используется как fallback)
     * @returns {Promise<string>} — реальный JID или исходный, если не удалось резолвить
     */
    async function resolveRealJid(rawJid, groupId) {
        if (!rawJid || !isLidJid(rawJid)) return rawJid;

        const lidNum = rawJid.split('@')[0].split(':')[0];
        const db = getDb();

        // 1. Проверяем ручной маппинг (db.lid_map)
        if (db.lid_map && db.lid_map[lidNum]) {
            console.log(`🔗 LID табылды (db.lid_map): ${lidNum} -> ${db.lid_map[lidNum]}`);
            return db.lid_map[lidNum];
        }

        // 2. Проверяем временный кэш
        const cached = lidCache.get(lidNum);
        if (cached && (Date.now() - cached.timestamp < ttlMs)) {
            console.log(`🔗 LID кэштен табылды: ${lidNum} → ${cached.realJid}`);
            return cached.realJid;
        }

        const sock = getSocket();

        // 3. Baileys встроенный API: getPNForLID (auth_info_baileys/ файлдарынан оқиды)
        try {
            const lidJid = `${lidNum}@lid`;
            console.log(`🔍 LID резолвинг: ${rawJid} — Baileys lidMapping API арқылы...`);
            const pnJid = await sock.signalRepository.lidMapping.getPNForLID(lidJid);
            if (pnJid) {
                console.log(`✅ LID резолвинг сәтті (Baileys API): ${rawJid} → ${pnJid}`);
                lidCache.set(lidNum, { realJid: pnJid, timestamp: Date.now() });
                return pnJid;
            }
            console.log(`⚠️ Baileys lidMapping API: ${lidJid} үшін маппинг табылмады.`);
        } catch (err) {
            console.error(`❌ Baileys lidMapping API қатесі (${rawJid}):`, err.message);
        }

        // 4. Fallback: groupMetadata (ескі әдіс, таймаутпен)
        let timeoutId;
        try {
            console.log(`🔍 LID резолвинг fallback: ${rawJid} — groupMetadata сұрау жіберілуде...`);
            const metadata = await Promise.race([
                sock.groupMetadata(groupId),
                new Promise((_, reject) => {
                    timeoutId = setTimeout(() => reject(new Error("Timeout groupMetadata")), metadataTimeoutMs);
                })
            ]);

            for (const participant of metadata.participants) {
                const pLid = participant.lid;
                if (pLid) {
                    const pLidNum = pLid.split('@')[0].split(':')[0];
                    if (pLidNum === lidNum) {
                        const realJid = participant.id;
                        console.log(`✅ LID резолвинг сәтті (groupMetadata): ${rawJid} → ${realJid}`);
                        lidCache.set(lidNum, { realJid, timestamp: Date.now() });
                        return realJid;
                    }
                }
            }
            console.log(`⚠️ LID ${lidNum} groupMetadata-дан да табылмады.`);
        } catch (err) {
            console.error(`❌ groupMetadata fallback қатесі (${rawJid}):`, err.message);
        } finally {
            clearTimeout(timeoutId);
        }

        console.log(`⚠️ LID ${lidNum} ешбір әдіспен резолвингті мүмкін болмады. Исходный LID қайтарылады.`);
        return rawJid;
    }

    return {
        resolveRealJid,
        cache: lidCache
    };
}

module.exports = {
    createLidResolver
};
