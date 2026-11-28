const {
    START_JUZ_1,
    START_JUZ_5,
    RAMADAN_DATE,
    RAMADAN_THRESHOLDS,
    VALID_REACTIONS_BASE
} = require('../config');

function getJuz1(count, startJuz1 = START_JUZ_1) {
    return ((startJuz1 - 1 + count) % 30) + 1;
}

function getJuz5(count, startJuz5 = START_JUZ_5) {
    const start = ((startJuz5 - 1 + count * 5) % 30) + 1;
    const pages = [];
    for (let i = 0; i < 5; i++) {
        const p = ((start - 1 + i) % 30) + 1;
        pages.push(p);
    }
    return { start: pages[0], end: pages[4], list: pages };
}

function getPagesForJuz(j) {
    if (j === 1) return { start: 1, end: 21 };
    const start = 22 + (j - 2) * 20;
    const end = (j === 30) ? 604 : start + 19;
    return { start, end };
}

/**
 * Очищает эмодзи от модификаторов цвета кожи (Fitzpatrick scale)
 * и variation selectors, оставляя базовый символ.
 * 👍🏽 -> 👍, ❤️ -> ❤
 */
function stripEmojiModifiers(emoji) {
    if (!emoji) return emoji;
    // Remove skin tone modifiers (U+1F3FB..U+1F3FF) and variation selectors (U+FE0E, U+FE0F)
    return emoji.replace(/[\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F]/gu, '');
}

/**
 * Проверяет, является ли эмодзи допустимой реакцией.
 * Очищает от skin tone модификаторов и variation selectors.
 */
function isValidReaction(emoji, validReactions = VALID_REACTIONS_BASE) {
    if (!emoji) return false;
    const stripped = stripEmojiModifiers(emoji);
    return validReactions.includes(stripped);
}

/**
 * Ищет targetMsgId в pastMsgIds_1, учитывая что старые записи могут
 * храниться в формате полного Baileys ключа (true_groupId_msgId_senderJid).
 */
function findPastMsgDate(pastMsgIds, targetMsgId) {
    if (!pastMsgIds) return null;
    // 1. Прямое совпадение (новый формат — короткий ID)
    if (pastMsgIds[targetMsgId]) {
        return pastMsgIds[targetMsgId];
    }
    // 2. Поиск в старых ключах формата "true_groupJid_MSGID_senderJid"
    for (const fullKey of Object.keys(pastMsgIds)) {
        if (fullKey.includes('_')) {
            const parts = fullKey.split('_');
            // parts: ["true", groupJid, msgId..., senderJid]
            if (parts.length >= 3) {
                const embeddedId = (parts.length >= 4 && parts[parts.length - 1].includes('@'))
                    ? parts.slice(2, -1).join('_')
                    : parts.slice(2).join('_');
                if (embeddedId === targetMsgId || parts[2] === targetMsgId) {
                    return pastMsgIds[fullKey];
                }
            }
        }
    }
    return null;
}

/**
 * Извлекает дату задания (YYYY-MM-DD) из цитируемого утреннего сообщения.
 */
function parseQuotedTaskDate(quotedText) {
    if (!quotedText) return null;
    const dateMatch = quotedText.match(/Күн: \*(\d{2})\.(\d{2})\.(\d{4})\*/);
    if (!dateMatch) return null;
    return `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
}

/**
 * Вычисляет данные обратного отсчета до Рамадана, если до него осталось
 * одно из пороговых значений дней; иначе возвращает null.
 */
function getRamadanCountdown(todayStr, ramadanDate = RAMADAN_DATE, thresholds = RAMADAN_THRESHOLDS) {
    const today = new Date(todayStr + 'T00:00:00');
    const ramadan = new Date(ramadanDate + 'T00:00:00');
    const daysLeft = Math.ceil((ramadan - today) / 86400000);

    if (daysLeft <= 0) return null;
    if (!thresholds.includes(daysLeft)) return null;

    let emoji;
    let urgency;
    if (daysLeft <= 45) {
        emoji = '🌙';
        urgency = 'Рамазанға дайындалу уақыты жақындады!';
    } else {
        emoji = '📅';
        urgency = 'Құран оқуды тоқтатпайық!';
    }

    const months = Math.floor(daysLeft / 30);
    const remainDays = daysLeft % 30;
    let timeText;
    if (months > 0 && remainDays > 0) {
        timeText = `*${months} ай ${remainDays} күн*`;
    } else if (months > 0) {
        timeText = `*${months} ай*`;
    } else {
        timeText = `*${daysLeft} күн*`;
    }

    return { daysLeft, emoji, urgency, timeText };
}

module.exports = {
    getJuz1,
    getJuz5,
    getPagesForJuz,
    stripEmojiModifiers,
    isValidReaction,
    findPastMsgDate,
    parseQuotedTaskDate,
    getRamadanCountdown
};
