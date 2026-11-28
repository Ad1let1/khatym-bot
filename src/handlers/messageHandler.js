const { toBaileysJid, cleanUserId } = require('../utils/jid');

function unwrapMessage(message) {
    let actualMessage = message;
    if (actualMessage?.ephemeralMessage) actualMessage = actualMessage.ephemeralMessage.message;
    if (actualMessage?.viewOnceMessageV2) actualMessage = actualMessage.viewOnceMessageV2.message;
    return actualMessage;
}

function extractMessageText(actualMessage) {
    return actualMessage?.conversation
        || actualMessage?.extendedTextMessage?.text
        || actualMessage?.imageMessage?.caption
        || actualMessage?.videoMessage?.caption
        || '';
}

function extractQuotedText(actualMessage) {
    const quotedMsg = actualMessage?.extendedTextMessage?.contextInfo?.quotedMessage;
    let quotedActual = quotedMsg;
    if (quotedActual?.ephemeralMessage) quotedActual = quotedActual.ephemeralMessage.message;
    return quotedActual?.conversation
        || quotedActual?.extendedTextMessage?.text
        || quotedActual?.imageMessage?.caption
        || '';
}

function createMessageHandler({ whatsapp, lidResolver, readingHandler, commandHandler, config }) {
    async function handleReactionsEvent(reactions) {
        console.log('\n=============================================');
        console.log('🔥 RAW EVENT: messages.reaction');
        console.log(JSON.stringify(reactions, null, 2));
        console.log('=============================================\n');

        const sock = whatsapp.getSocket();

        for (const reaction of reactions) {
            try {
                // reaction.key — бұл реакция қойылған ХАБАРЛАМА (target message)
                // reaction.key.id — сол хабарламаның ID-сі
                const targetMsgId = reaction.key.id;

                // reaction.reaction.text — эмодзи (бос строка = реакция жойылды)
                const emoji = reaction.reaction?.text || '';

                // Реакцияны КІМ қойды?
                //   1) reaction.reaction.key.participant (group chat)
                //   2) reaction.reaction.key.remoteJid (private chat / fallback)
                //   3) Кейде Baileys versions-та reaction.reaction.key.fromMe болса — sock.user.id
                let reactorJid = reaction.reaction?.key?.participant
                    || reaction.reaction?.key?.remoteJid;

                // Егер fromMe болса — бот өзінің реакциясы
                if (!reactorJid && reaction.reaction?.key?.fromMe) {
                    reactorJid = sock.user?.id;
                }

                if (!reactorJid) {
                    console.log('⚠️ messages.reaction: reactorJid анықталмады!');
                    console.log('  Толық reaction объектісі:', JSON.stringify(reaction, null, 2));
                    continue;
                }

                // LID → нақты номерге резолвинг
                const resolvedJid = await lidResolver.resolveRealJid(reactorJid, reaction.key.remoteJid || config.GROUP_ID);
                const senderId = cleanUserId(resolvedJid);
                console.log(`📥 messages.reaction event: reactor=${reactorJid} -> resolved=${resolvedJid} -> cleaned=${senderId}, target=${targetMsgId}`);
                await readingHandler.handleReaction(senderId, targetMsgId, emoji || null);
            } catch (e) {
                console.error('messages.reaction өңдеуде қате:', e);
            }
        }
    }

    async function handleMessagesUpsert(m) {
        if (m.type !== 'notify') return;

        const sock = whatsapp.getSocket();

        for (const msg of m.messages) {
            if (!msg.message) continue;

            const chatId = msg.key.remoteJid;
            const botJid = cleanUserId(sock.user.id);

            // LID резолвинг — rawSenderJid-ді нақты номерге аударамыз
            let rawSenderJid = msg.key.participant || msg.key.remoteJid;
            if (!msg.key.fromMe && rawSenderJid) {
                rawSenderJid = await lidResolver.resolveRealJid(rawSenderJid, chatId);
            }
            const senderId = msg.key.fromMe ? botJid : cleanUserId(rawSenderJid);

            const actualMessage = unwrapMessage(msg.message);

            if (actualMessage?.reactionMessage) {
                const reaction = actualMessage.reactionMessage;
                const targetMsgId = reaction.key.id;
                const emoji = reaction.text;
                // messages.upsert арқылы келген реакция:
                // msg.key.participant = реакцияны қойған адам (group chat)
                // msg.key.remoteJid = fallback (private chat)
                const reactorJid = msg.key.participant || msg.key.remoteJid;

                console.log('\n=============================================');
                console.log('🔥 RAW EVENT: messages.upsert (reaction)');
                console.log(`reactorJid: ${reactorJid}`);
                console.log(`targetMsgId: ${targetMsgId}`);
                console.log(`emoji: ${emoji}`);
                console.log('=============================================\n');

                // LID → нақты номер резолвинг
                const resolvedReactorJid = await lidResolver.resolveRealJid(reactorJid, chatId);
                const reactSenderId = cleanUserId(resolvedReactorJid);
                console.log(`📥 Реакция (upsert): reactor=${reactorJid} -> resolved=${resolvedReactorJid} -> cleaned=${reactSenderId}, target=${targetMsgId}, emoji=${emoji || '(removed)'}`);
                await readingHandler.handleReaction(reactSenderId, targetMsgId, emoji || null);
                return;
            }

            const messageText = extractMessageText(actualMessage);
            if (!messageText) continue;

            const quotedText = extractQuotedText(actualMessage);

            if (quotedText && messageText.trim() === '+') {
                const handled = await readingHandler.handlePlusReply(senderId, quotedText);
                if (handled) return;
            }

            const reply = async (text, mentions = []) => {
                const safeMentions = mentions.map(toBaileysJid);
                await whatsapp.sendMessage(chatId, {
                    text: text,
                    mentions: safeMentions.length > 0 ? safeMentions : undefined
                }, { quoted: msg });
            };

            const result = await commandHandler.handleCommand({
                messageText,
                msg,
                chatId,
                reply
            });
            if (result && result.stopBatch) return;
        }
    }

    return {
        handleReactionsEvent,
        handleMessagesUpsert
    };
}

module.exports = {
    unwrapMessage,
    extractMessageText,
    extractQuotedText,
    createMessageHandler
};
