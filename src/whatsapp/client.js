const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const { AUTH_DIR } = require('../config');
const { toBaileysJid } = require('../utils/jid');

function createWhatsAppClient({ authDir = AUTH_DIR, onOpen, onLoggedOut } = {}) {
    let sock = null;
    let reactionListener = null;
    let messageUpsertListener = null;

    function setEventHandlers({ onReactions, onMessagesUpsert }) {
        reactionListener = onReactions || null;
        messageUpsertListener = onMessagesUpsert || null;
    }

    function getSocket() {
        return sock;
    }

    function isConnected() {
        return Boolean(sock);
    }

    async function sendMessage(jid, content, options) {
        return sock.sendMessage(jid, content, options);
    }

    async function safeSendWithMentions(targetJid, text, mentionUserIds) {
        try {
            const safeMentions = mentionUserIds.map(toBaileysJid);
            if (safeMentions.length > 0) {
                await sock.sendMessage(targetJid, { text: text, mentions: safeMentions });
            } else {
                console.log('📤 Mentions-сіз жіберілуде...');
                await sock.sendMessage(targetJid, { text: text });
            }
        } catch (e) {
            console.log(`⚠️ Қате safeSendWithMentions: ${e.message}`);
            await sock.sendMessage(targetJid, { text: text }).catch(() => { });
        }
    }

    async function connect() {
        const { state, saveCreds } = await useMultiFileAuthState(authDir);
        const { version, isLatest } = await fetchLatestBaileysVersion();
        console.log(`using WA v${version.join('.')}, isLatest: ${isLatest}`);

        sock = makeWASocket({
            version,
            logger: pino({ level: 'silent' }),
            printQRInTerminal: true,
            auth: state,
            generateHighQualityLinkPreview: true
        });

        sock.ev.on('creds.update', saveCreds);

        sock.ev.on('connection.update', (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                qrcode.generate(qr, { small: true });
                console.log('Пожалуйста, отсканируйте QR-код выше!');
            }

            if (connection === 'close') {
                const shouldReconnect = lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut;
                console.log('❌ WhatsApp байланысы үзілді! Себебі:', lastDisconnect.error);

                if (shouldReconnect) {
                    console.log('🔄 Қайта қосылу басталды...');
                    setTimeout(connect, 5000);
                } else {
                    console.log('🔴 Сессия жарамсыз. auth_info_baileys папкасын өшіріп, QR-кодты қайта сканерлеңіз.');
                    if (onLoggedOut) onLoggedOut();
                }
            } else if (connection === 'open') {
                console.log('✅ Khatym Bot (Baileys) сәтті іске қосылды!');
                if (onOpen) onOpen();
            }
        });

        // Baileys реакцияларды осы оқиға арқылы жібереді
        sock.ev.on('messages.reaction', async (reactions) => {
            if (reactionListener) {
                await reactionListener(reactions);
            }
        });

        sock.ev.on('messages.upsert', async (m) => {
            if (messageUpsertListener) {
                await messageUpsertListener(m);
            }
        });

        return sock;
    }

    return {
        connect,
        setEventHandlers,
        getSocket,
        isConnected,
        sendMessage,
        safeSendWithMentions
    };
}

module.exports = {
    createWhatsAppClient
};
