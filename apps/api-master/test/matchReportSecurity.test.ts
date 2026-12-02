import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { persistMatchReport, type MongoDbLike, type SqlConnectionLike } from '../src/services/matchReportService.js';

/** Fausse base minimale : une carte, un compte (userId 2), et des parties déjà reçues (reportId). */
function fakeDb(existingReportIds: Record<string, number> = {}) {
    const queries: Array<{ sql: string; values?: unknown[] }> = [];
    const conn: SqlConnectionLike = {
        async beginTransaction() {},
        async commit() {},
        async rollback() {},
        release() {},
        async query<T = unknown>(sql: string, values?: unknown[]): Promise<[T, unknown]> {
            queries.push({ sql, values });
            const n = sql.replace(/\s+/g, ' ').trim();
            if (n.startsWith('SELECT match_id FROM matches WHERE report_id')) {
                const id = existingReportIds[String(values?.[0])];
                return [(id ? [{ match_id: id }] : []) as unknown as T, []];
            }
            if (n.startsWith('SELECT map_id AS id')) return [[{ id: 1, internal_name: 'map_01_32p' }] as unknown as T, []];
            if (n.startsWith('INSERT INTO matches ')) return [{ insertId: 900 } as unknown as T, []];
            if (n.startsWith('SELECT user_id FROM users')) return [[{ user_id: 2 }] as unknown as T, []];
            return [[] as unknown as T, []];
        }
    };
    const mongo: MongoDbLike = { collection: () => ({ insertOne: async () => ({}) }) };
    return { deps: { getSqlConnection: async () => conn, getMongoDb: async () => mongo, warn: () => {} }, queries };
}

const player = (over: Record<string, unknown> = {}) => ({
    playerId: 'p1', userId: 2, username: 'Alice', role: 'HIDER' as const, survived: true,
    survivalTimeSec: 60, scoreEarned: 400, currencyEarned: 50, eliminations: 0,
    transformationsCount: 1, propsUsed: [], finalPropInternalName: null, seekerClass: null,
    tauntsUsed: 0, propsDestroyed: 0, damageDealt: 0, damageTaken: 0, shotsFired: 0, shotsHit: 0, ...over
});

describe('Sécurité - rapports de partie', () => {
    it('1. un rapport forgé ne peut pas créditer des milliers de pièces', async () => {
        const { deps, queries } = fakeDb();
        await persistMatchReport({ mapInternalName: 'map_01_32p', durationSec: 60, winningTeam: 'HIDER',
            players: [player({ currencyEarned: 1_000_000, scoreEarned: 1e9 })] }, deps);
        const credit = queries.find(q => q.sql.includes('UPDATE users SET currency_balance'));
        assert.equal(credit?.values?.[0], 75, 'plafonné au barème maximal d\'une partie');
    });

    it('2. un rapport renvoyé (même reportId) n\'est pas crédité deux fois', async () => {
        const { deps, queries } = fakeDb({ 'abcd1234-0000-0000-0000-000000000000': 42 });
        const result = await persistMatchReport({ reportId: 'abcd1234-0000-0000-0000-000000000000', mapInternalName: 'map_01_32p',
            durationSec: 60, winningTeam: 'HIDER', players: [player()] }, deps);
        assert.equal(result.duplicate, true);
        assert.equal(result.matchId, 42);
        assert.ok(!queries.some(q => q.sql.includes('INSERT INTO matches ')), 'aucune nouvelle partie');
        assert.ok(!queries.some(q => q.sql.includes('currency_balance')), 'aucun crédit');
    });

    it('3. le reportId est enregistré avec la partie', async () => {
        const { deps, queries } = fakeDb();
        await persistMatchReport({ reportId: 'ffff0000-1111-2222-3333-444444444444', mapInternalName: 'map_01_32p',
            durationSec: 60, winningTeam: 'HIDER', players: [player()] }, deps);
        const insert = queries.find(q => q.sql.includes('INSERT INTO matches ('));
        assert.equal(insert?.values?.[6], 'ffff0000-1111-2222-3333-444444444444');
    });

    it('4. partie non classée (commandes de l\'hôte) : ni stats ni pièces', async () => {
        const { deps, queries } = fakeDb();
        const result = await persistMatchReport({ unranked: true, mapInternalName: 'map_01_32p', durationSec: 60,
            winningTeam: 'HIDER', players: [player()] }, deps);
        assert.equal(result.persistedPlayersCount, 0);
        assert.ok(!queries.some(q => q.sql.includes('users_stats')));
        assert.ok(!queries.some(q => q.sql.includes('currency_balance')));
    });
});
