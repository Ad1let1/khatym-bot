const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    toBaileysJid,
    fromBaileysJid,
    cleanUserId,
    isLidJid,
    normalizeId,
    includesUser,
    findMatchingId
} = require('../../src/utils/jid');

describe('utils/jid', () => {
    describe('toBaileysJid', () => {
        it('converts @c.us and @lid suffixes to @s.whatsapp.net', () => {
            assert.equal(toBaileysJid('77001234567@c.us'), '77001234567@s.whatsapp.net');
            assert.equal(toBaileysJid('193801926762726@lid'), '193801926762726@s.whatsapp.net');
        });

        it('appends @s.whatsapp.net for bare numbers', () => {
            assert.equal(toBaileysJid('77001234567'), '77001234567@s.whatsapp.net');
        });

        it('preserves group JIDs and already-formatted Baileys JIDs', () => {
            assert.equal(toBaileysJid('120363417953392825@g.us'), '120363417953392825@g.us');
            assert.equal(toBaileysJid('77001234567@s.whatsapp.net'), '77001234567@s.whatsapp.net');
        });

        it('returns falsy values unchanged', () => {
            assert.equal(toBaileysJid(''), '');
            assert.equal(toBaileysJid(null), null);
            assert.equal(toBaileysJid(undefined), undefined);
        });
    });

    describe('fromBaileysJid / cleanUserId', () => {
        it('strips device suffix and converts to @c.us', () => {
            assert.equal(fromBaileysJid('77001234567:42@s.whatsapp.net'), '77001234567@c.us');
            assert.equal(fromBaileysJid('77001234567@s.whatsapp.net'), '77001234567@c.us');
            assert.equal(cleanUserId('77001234567'), '77001234567@c.us');
        });

        it('preserves group JIDs and falsy inputs', () => {
            assert.equal(fromBaileysJid('120363@g.us'), '120363@g.us');
            assert.equal(fromBaileysJid(null), null);
            assert.equal(cleanUserId(''), '');
        });
    });

    describe('isLidJid', () => {
        it('detects explicit @lid suffix regardless of length', () => {
            assert.equal(isLidJid('12345@lid'), true);
            assert.equal(isLidJid('193801926762726:1@lid'), true);
        });

        it('detects 15+ digit numeric IDs with or without suffix', () => {
            assert.equal(isLidJid('123456789012345@s.whatsapp.net'), true);
            assert.equal(isLidJid('1234567890123456:2@s.whatsapp.net'), true);
            assert.equal(isLidJid('123456789012345'), true);
        });

        it('returns false for standard phone numbers, group JIDs, and falsy inputs', () => {
            assert.equal(isLidJid('77001234567@s.whatsapp.net'), false);
            assert.equal(isLidJid('77001234567890@s.whatsapp.net'), false); // 14 digits
            assert.equal(isLidJid('120363417953392825@g.us'), false);
            assert.equal(isLidJid(''), false);
            assert.equal(isLidJid(null), false);
        });
    });

    describe('normalizeId / includesUser / findMatchingId', () => {
        it('normalizes phone IDs by stripping @domain and :device', () => {
            assert.equal(normalizeId('77001234567:89@s.whatsapp.net'), '77001234567');
            assert.equal(normalizeId('77001234567@c.us'), '77001234567');
            assert.equal(normalizeId(''), '');
            assert.equal(normalizeId(undefined), '');
        });

        it('matches users across different JID formats', () => {
            const list = ['77001111111@c.us', '77002222222@c.us'];
            assert.equal(includesUser(list, '77001111111:12@s.whatsapp.net'), true);
            assert.equal(includesUser(list, '77003333333@c.us'), false);
            assert.equal(findMatchingId(list, '77002222222@s.whatsapp.net'), '77002222222@c.us');
            assert.equal(findMatchingId(list, '77009999999@c.us'), undefined);
        });
    });
});
