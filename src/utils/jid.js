function toBaileysJid(jid) {
    if (!jid) return jid;
    if (jid.includes('@g.us')) return jid;
    let bJid = jid.replace('@c.us', '@s.whatsapp.net').replace('@lid', '@s.whatsapp.net');
    if (!bJid.includes('@')) {
        bJid = `${bJid}@s.whatsapp.net`;
    }
    return bJid;
}

function fromBaileysJid(jid) {
    if (!jid) return jid;
    if (jid.includes('@g.us')) return jid;
    const parts = jid.split('@');
    const number = parts[0].split(':')[0];
    return `${number}@c.us`;
}

function cleanUserId(userId) {
    return fromBaileysJid(userId);
}

/**
 * Определяет, является ли JID скрытым LID.
 * LID — это числовой ID длиной ≥15 цифр (обычно ровно 15),
 * может приходить как "123456789012345@lid", "123456789012345@s.whatsapp.net",
 * или просто числовая строка без суффикса.
 */
function isLidJid(jid) {
    if (!jid) return false;
    if (jid.includes('@g.us')) return false;
    // Явный суффикс @lid
    if (jid.includes('@lid')) return true;
    // Извлекаем числовую часть (до @ и до :)
    const numPart = jid.split('@')[0].split(':')[0];
    // LID: ≥15 цифр, обычные номера: 10-13 цифр
    return /^\d{15,}$/.test(numPart);
}

/**
 * Нормализует ID пользователя до чистого номера (без суффиксов).
 * Используется для «мягкого» сравнения ID из Baileys (@s.whatsapp.net)
 * с ID из базы (@c.us) — сравниваем только цифры.
 */
function normalizeId(id) {
    if (!id) return '';
    // Убираем device suffix (77001234567:123@s.whatsapp.net -> 77001234567)
    return id.split('@')[0].split(':')[0];
}

/**
 * Проверяет, содержится ли userId в массиве userList,
 * сравнивая только числовую часть ID (без @c.us / @s.whatsapp.net).
 */
function includesUser(userList, userId) {
    const normalizedTarget = normalizeId(userId);
    return userList.some(u => normalizeId(u) === normalizedTarget);
}

/**
 * Находит и возвращает ID из массива, совпадающий по числовой части.
 * Нужно чтобы push/splice работали с тем же форматом, что в массиве.
 */
function findMatchingId(userList, userId) {
    const normalizedTarget = normalizeId(userId);
    return userList.find(u => normalizeId(u) === normalizedTarget);
}

module.exports = {
    toBaileysJid,
    fromBaileysJid,
    cleanUserId,
    isLidJid,
    normalizeId,
    includesUser,
    findMatchingId
};
