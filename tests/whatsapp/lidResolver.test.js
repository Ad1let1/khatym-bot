const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createLidResolver } = require('../../src/whatsapp/lidResolver');

describe('whatsapp/lidResolver', () => {
    it('returns non-LID JIDs and falsy inputs without touching socket', async () => {
        let called = false;
        const resolver = createLidResolver({
            getSocket: () => {
                called = true;
                return {};
            },
            getDb: () => ({ lid_map: {} })
        });

        assert.equal(await resolver.resolveRealJid('77001234567@s.whatsapp.net', 'GROUP@g.us'), '77001234567@s.whatsapp.net');
        assert.equal(await resolver.resolveRealJid('', 'GROUP@g.us'), '');
        assert.equal(await resolver.resolveRealJid(null, 'GROUP@g.us'), null);
        assert.equal(called, false);
    });

    it('prioritizes manual db.lid_map over cache and socket APIs', async (t) => {
        t.mock.method(console, 'log', () => {});
        let apiCalls = 0;
        const resolver = createLidResolver({
            getSocket: () => ({
                signalRepository: {
                    lidMapping: {
                        getPNForLID: async () => {
                            apiCalls++;
                            return '77009999999@s.whatsapp.net';
                        }
                    }
                }
            }),
            getDb: () => ({ lid_map: { '193801926762726': '77001111111@c.us' } })
        });

        const resolved = await resolver.resolveRealJid('193801926762726@lid', 'GROUP@g.us');
        assert.equal(resolved, '77001111111@c.us');
        assert.equal(apiCalls, 0);
    });

    it('resolves via Baileys lidMapping API, caches within TTL, and re-queries after TTL expires', async (t) => {
        t.mock.method(console, 'log', () => {});
        let apiCalls = 0;
        const resolver = createLidResolver({
            getSocket: () => ({
                signalRepository: {
                    lidMapping: {
                        getPNForLID: async (lidJid) => {
                            apiCalls++;
                            assert.equal(lidJid, '193801926762726@lid');
                            return '77001111111@s.whatsapp.net';
                        }
                    }
                }
            }),
            getDb: () => ({ lid_map: {} }),
            ttlMs: 5000
        });

        const first = await resolver.resolveRealJid('193801926762726@s.whatsapp.net', 'GROUP@g.us');
        const second = await resolver.resolveRealJid('193801926762726@lid', 'GROUP@g.us');
        assert.equal(first, '77001111111@s.whatsapp.net');
        assert.equal(second, '77001111111@s.whatsapp.net');
        assert.equal(apiCalls, 1);

        // Expire cache entry
        resolver.cache.get('193801926762726').timestamp = 0;
        const third = await resolver.resolveRealJid('193801926762726@lid', 'GROUP@g.us');
        assert.equal(third, '77001111111@s.whatsapp.net');
        assert.equal(apiCalls, 2);
    });

    it('falls back to groupMetadata when lidMapping returns null or throws', async (t) => {
        t.mock.method(console, 'log', () => {});
        t.mock.method(console, 'error', () => {});
        const resolver = createLidResolver({
            getSocket: () => ({
                signalRepository: {
                    lidMapping: {
                        getPNForLID: async () => { throw new Error('API unavailable'); }
                    }
                },
                groupMetadata: async () => ({
                    participants: [
                        { lid: '999999999999999@lid', id: '77009999999@s.whatsapp.net' },
                        { lid: '193801926762726:3@lid', id: '77002222222@s.whatsapp.net' }
                    ]
                })
            }),
            getDb: () => ({ lid_map: {} })
        });

        const resolved = await resolver.resolveRealJid('193801926762726@lid', 'GROUP@g.us');
        assert.equal(resolved, '77002222222@s.whatsapp.net');
    });

    it('returns original rawJid when groupMetadata misses or times out', async (t) => {
        t.mock.method(console, 'log', () => {});
        t.mock.method(console, 'error', () => {});

        const timeoutResolver = createLidResolver({
            getSocket: () => ({
                signalRepository: { lidMapping: { getPNForLID: async () => null } },
                groupMetadata: () => new Promise(() => {})
            }),
            getDb: () => ({ lid_map: {} }),
            metadataTimeoutMs: 20
        });

        const timedOut = await timeoutResolver.resolveRealJid('193801926762726@lid', 'GROUP@g.us');
        assert.equal(timedOut, '193801926762726@lid');

        const missResolver = createLidResolver({
            getSocket: () => ({
                signalRepository: { lidMapping: { getPNForLID: async () => null } },
                groupMetadata: async () => ({ participants: [] })
            }),
            getDb: () => ({ lid_map: {} })
        });

        const missed = await missResolver.resolveRealJid('193801926762726@lid', 'GROUP@g.us');
        assert.equal(missed, '193801926762726@lid');
    });
});
