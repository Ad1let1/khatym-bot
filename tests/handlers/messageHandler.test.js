const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    unwrapMessage,
    extractMessageText,
    extractQuotedText,
    createMessageHandler
} = require('../../src/handlers/messageHandler');

describe('handlers/messageHandler', () => {
    describe('pure message extractors', () => {
        it('unwrapMessage unwraps ephemeralMessage and viewOnceMessageV2 wrappers', () => {
            const inner = { conversation: 'hello' };
            assert.deepEqual(unwrapMessage({ ephemeralMessage: { message: inner } }), inner);
            assert.deepEqual(unwrapMessage({ viewOnceMessageV2: { message: inner } }), inner);
            assert.deepEqual(
                unwrapMessage({ ephemeralMessage: { message: { viewOnceMessageV2: { message: inner } } } }),
                inner
            );
        });

        it('extractMessageText reads conversation, extendedText, image/video captions, or empty', () => {
            assert.equal(extractMessageText({ conversation: 'hi' }), 'hi');
            assert.equal(extractMessageText({ extendedTextMessage: { text: 'ext' } }), 'ext');
            assert.equal(extractMessageText({ imageMessage: { caption: 'img' } }), 'img');
            assert.equal(extractMessageText({ videoMessage: { caption: 'vid' } }), 'vid');
            assert.equal(extractMessageText({}), '');
        });

        it('extractQuotedText extracts quoted text including ephemeral quoted messages', () => {
            const msg = {
                extendedTextMessage: {
                    text: '+',
                    contextInfo: {
                        quotedMessage: {
                            ephemeralMessage: {
                                message: { extendedTextMessage: { text: 'Күн: *16.02.2026*' } }
                            }
                        }
                    }
                }
            };
            assert.equal(extractQuotedText(msg), 'Күн: *16.02.2026*');
            assert.equal(extractQuotedText({ conversation: 'no quote' }), '');
        });
    });

    describe('handleReactionsEvent', () => {
        it('resolves LID reactor, supports fromMe fallback, maps empty text to null, and skips missing reactorJid', async (t) => {
            t.mock.method(console, 'log', () => {});
            const reactionCalls = [];
            const handler = createMessageHandler({
                whatsapp: {
                    getSocket: () => ({ user: { id: '77009999999:1@s.whatsapp.net' } }),
                    sendMessage: async () => {}
                },
                lidResolver: {
                    resolveRealJid: async (jid) =>
                        jid === '193801926762726@lid' ? '77001111111@s.whatsapp.net' : jid
                },
                readingHandler: {
                    handleReaction: async (senderId, targetMsgId, emoji) => {
                        reactionCalls.push({ senderId, targetMsgId, emoji });
                    }
                },
                commandHandler: { handleCommand: async () => ({ stopBatch: false }) },
                config: { GROUP_ID: 'GROUP@g.us' }
            });

            await handler.handleReactionsEvent([
                {
                    key: { id: 'M1', remoteJid: 'GROUP@g.us' },
                    reaction: { text: '👍', key: { participant: '193801926762726@lid' } }
                },
                {
                    key: { id: 'M2', remoteJid: 'GROUP@g.us' },
                    reaction: { text: '', key: { fromMe: true } }
                },
                {
                    key: { id: 'M3', remoteJid: 'GROUP@g.us' },
                    reaction: { text: '👍', key: {} }
                }
            ]);

            assert.deepEqual(reactionCalls, [
                { senderId: '77001111111@c.us', targetMsgId: 'M1', emoji: '👍' },
                { senderId: '77009999999@c.us', targetMsgId: 'M2', emoji: null }
            ]);
        });
    });

    describe('handleMessagesUpsert', () => {
        it('ignores non-notify updates and routes reactions, "+" replies, and commands', async (t) => {
            t.mock.method(console, 'log', () => {});
            const reactionCalls = [];
            const plusCalls = [];
            const commandCalls = [];
            const sentReplies = [];
            const lidResolutions = [];

            const handler = createMessageHandler({
                whatsapp: {
                    getSocket: () => ({ user: { id: '77009999999:1@s.whatsapp.net' } }),
                    sendMessage: async (chatId, payload, opts) => {
                        sentReplies.push({ chatId, payload, opts });
                    }
                },
                lidResolver: {
                    resolveRealJid: async (jid) => {
                        lidResolutions.push(jid);
                        return jid === '193801926762726@lid' ? '77001111111@s.whatsapp.net' : jid;
                    }
                },
                readingHandler: {
                    handleReaction: async (senderId, targetMsgId, emoji) => {
                        reactionCalls.push({ senderId, targetMsgId, emoji });
                    },
                    handlePlusReply: async (senderId, quotedText) => {
                        plusCalls.push({ senderId, quotedText });
                        return true;
                    }
                },
                commandHandler: {
                    handleCommand: async ({ messageText, chatId, reply }) => {
                        commandCalls.push({ messageText, chatId });
                        await reply('ok', ['77001111111@c.us']);
                    }
                },
                config: { GROUP_ID: 'GROUP@g.us' }
            });

            // Ignored when type !== 'notify'
            await handler.handleMessagesUpsert({ type: 'append', messages: [{ message: { conversation: '!help' }, key: {} }] });
            assert.equal(commandCalls.length, 0);

            // Multi-message batch: fromMe command, reactionMessage, quoted '+', !link_lid, and trailing command ALL process
            await handler.handleMessagesUpsert({
                type: 'notify',
                messages: [
                    {
                        key: { remoteJid: '77009999999@s.whatsapp.net', fromMe: true, id: 'CMD1' },
                        message: { conversation: '!status' }
                    },
                    {
                        key: { remoteJid: 'GROUP@g.us', participant: '193801926762726@lid', fromMe: false, id: 'R1' },
                        message: {
                            ephemeralMessage: {
                                message: {
                                    reactionMessage: { key: { id: 'TARGET_1' }, text: '✅' }
                                }
                            }
                        }
                    },
                    {
                        key: { remoteJid: 'GROUP@g.us', participant: '193801926762726@lid', fromMe: false, id: 'P1' },
                        message: {
                            extendedTextMessage: {
                                text: ' + ',
                                contextInfo: { quotedMessage: { conversation: '📅 Күн: *16.02.2026*' } }
                            }
                        }
                    },
                    {
                        key: { remoteJid: 'GROUP@g.us', participant: '77002222222@s.whatsapp.net', fromMe: false, id: 'CMD2' },
                        message: { conversation: '!link_lid 123' }
                    },
                    {
                        key: { remoteJid: 'GROUP@g.us', participant: '77002222222@s.whatsapp.net', fromMe: false, id: 'CMD3' },
                        message: { conversation: '!force_task' }
                    },
                    {
                        key: { remoteJid: 'GROUP@g.us', participant: '77002222222@s.whatsapp.net', fromMe: false, id: 'CMD4' },
                        message: { conversation: '!daily_stat' }
                    }
                ]
            });

            assert.deepEqual(commandCalls, [
                { messageText: '!status', chatId: '77009999999@s.whatsapp.net' },
                { messageText: '!link_lid 123', chatId: 'GROUP@g.us' },
                { messageText: '!force_task', chatId: 'GROUP@g.us' },
                { messageText: '!daily_stat', chatId: 'GROUP@g.us' }
            ]);
            assert.deepEqual(sentReplies[0].payload.mentions, ['77001111111@s.whatsapp.net']);
            assert.equal(sentReplies[0].opts.quoted.key.id, 'CMD1');
            assert.deepEqual(plusCalls, [{ senderId: '77001111111@c.us', quotedText: '📅 Күн: *16.02.2026*' }]);
            assert.deepEqual(reactionCalls, [{ senderId: '77001111111@c.us', targetMsgId: 'TARGET_1', emoji: '✅' }]);
            assert.equal(lidResolutions.includes('77009999999@s.whatsapp.net'), false);
        });
    });
});
