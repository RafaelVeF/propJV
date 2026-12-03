import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    persistMatchReport,
    type SqlConnectionLike,
    type MongoDbLike
} from '../src/services/matchReportService.js';

interface RecordedQuery {
    sql: string;
    values: unknown[] | undefined;
}

function createMockSqlConnection() {
    const queries: RecordedQuery[] = [];
    let committed = false;
    let rolledBack = false;
    let released = false;

    const conn: SqlConnectionLike = {
        async beginTransaction() {},
        async commit() {
            committed = true;
        },
        async rollback() {
            rolledBack = true;
        },
        release() {
            released = true;
        },
        async query<T = unknown>(sql: string, values?: unknown[]): Promise<[T, unknown]> {
            queries.push({ sql, values });
            const normalized = sql.replace(/\s+/g, ' ').trim();

            if (normalized.startsWith('SELECT map_id AS id, internal_name FROM maps WHERE internal_name = ?')) {
                const requested = values?.[0];
                const mapCatalog: Record<string, number> = {
                    map_01_32p: 2,
                    map_01_32p_bureaux: 30001,
                    map_01_32p_salle_de_tp: 30002,
                    map_01_32p_salle_examen: 30003,
                };
                if (typeof requested === 'string' && mapCatalog[requested] !== undefined) {
                    return [[{ id: mapCatalog[requested], internal_name: requested }] as unknown as T, []];
                }
                return [[] as unknown as T, []];
            }

            if (normalized.startsWith('INSERT INTO matches ')) {
                return [{ insertId: 777 } as unknown as T, []];
            }

            if (normalized === 'SELECT prop_id AS id, internal_name FROM props') {
                return [[
                    { id: 10, internal_name: 'prop_chair' },
                    { id: 30045, internal_name: 'decor_office_chair' },
                ] as unknown as T, []];
            }

            if (normalized === 'SELECT seeker_class_id AS id, internal_name FROM seeker_classes') {
                return [[
                    { id: 5, internal_name: 'seeker_recruit' },
                ] as unknown as T, []];
            }

            if (normalized.startsWith('SELECT user_id FROM users WHERE user_id IN')) {
                return [[{ user_id: 2 }, { user_id: 3 }, { user_id: 4 }] as unknown as T, []];
            }

            return [{ affectedRows: 1 } as unknown as T, []];
        }
    };

    return { conn, queries, getState: () => ({ committed, rolledBack, released }) };
}

describe('Service persistMatchReport (/api/internal/matches/report)', () => {
    it('1. Résout map_id et final_prop_id via internal_name (y compris IDs TiDB non séquentiels)', async () => {
        const { conn, queries, getState } = createMockSqlConnection();
        const telemetryDocs: Record<string, unknown>[] = [];
        const warnings: string[] = [];

        const mongoDb: MongoDbLike = {
            collection() {
                return {
                    async insertOne(doc) {
                        telemetryDocs.push(doc);
                        return { insertedId: 'ok' };
                    }
                };
            }
        };

        const result = await persistMatchReport(
            {
                serverId: 'srv-local-01',
                mapInternalName: 'map_01_32p#Salle de TP',
                durationSec: 180,
                winningTeam: 'HIDER',
                players: [
                    {
                        playerId: 'p1',
                        userId: 2,
                        username: 'Alice',
                        role: 'HIDER',
                        survived: true,
                        survivalTimeSec: 180,
                        scoreEarned: 530,
                        currencyEarned: 57,
                        eliminations: 0,
                        transformationsCount: 2,
                        propsUsed: ['prop_chair', 'decor_office_chair'],
                        finalPropInternalName: 'decor_office_chair',
                        seekerClass: null,
                        tauntsUsed: 1,
                        propsDestroyed: 0,
                        damageDealt: 0,
                        damageTaken: 0,
                        shotsFired: 0,
                        shotsHit: 0,
                    },
                    {
                        playerId: 'p2',
                        userId: 3,
                        username: 'Bob',
                        role: 'SEEKER',
                        survived: true,
                        survivalTimeSec: 180,
                        scoreEarned: 30,
                        currencyEarned: 10,
                        eliminations: 0,
                        transformationsCount: 0,
                        propsUsed: [],
                        finalPropInternalName: null,
                        seekerClass: 'seeker_recruit',
                        tauntsUsed: 0,
                        propsDestroyed: 0,
                        damageDealt: 40,
                        damageTaken: 0,
                        shotsFired: 5,
                        shotsHit: 2,
                    }
                ],
                events: []
            },
            {
                getSqlConnection: async () => conn,
                getMongoDb: async () => mongoDb,
                warn: (...args) => warnings.push(args.map(String).join(' ')),
            }
        );

        assert.equal(result.matchId, 777);
        assert.equal(result.mapInternalName, 'map_01_32p_salle_de_tp');
        assert.equal(result.persistedPlayersCount, 2);
        assert.equal(result.telemetryStored, true);
        assert.deepEqual(warnings, []);
        assert.deepEqual(getState(), { committed: true, rolledBack: false, released: true });

        const matchInsert = queries.find((q) => q.sql.includes('INSERT INTO matches ('))!;
        assert.equal(matchInsert.values?.[5], 30002, 'map_id résolu via internal_name (map_01_32p_salle_de_tp)');

        const muInserts = queries.filter((q) => q.sql.includes('INSERT INTO matches_users'));
        assert.equal(muInserts.length, 2);
        assert.equal(muInserts[0].values?.[15], 30045, 'final_prop_id résolu pour decor_office_chair');
        assert.equal(muInserts[0].values?.[16], null);
        assert.equal(muInserts[1].values?.[15], null);
        assert.equal(muInserts[1].values?.[16], 5, 'seeker_class_id résolu pour seeker_recruit');

        assert.equal(telemetryDocs.length, 1);
        assert.equal(telemetryDocs[0].map, 'map_01_32p_salle_de_tp');
    });

    it('2. Ne fait pas planter le match si un prop inconnu ou numérique volatile est reçu (carte valide)', async () => {
        const { conn, queries, getState } = createMockSqlConnection();
        const warnings: string[] = [];

        const mongoDb: MongoDbLike = {
            collection() {
                return { async insertOne() { return {}; } };
            }
        };

        const result = await persistMatchReport(
            {
                serverId: 'srv-local-01',
                mapInternalName: 'map_01_32p#Salle Examen',
                durationSec: 90,
                winningTeam: 'SEEKER',
                players: [
                    {
                        playerId: 'p_unknown_prop',
                        userId: 2,
                        username: 'Alice',
                        role: 'HIDER',
                        survived: false,
                        survivalTimeSec: 45,
                        scoreEarned: 45,
                        currencyEarned: 13,
                        eliminations: 0,
                        transformationsCount: 1,
                        propsUsed: ['decor_objet_non_synchro', '1042', 'prop_human'],
                        finalPropInternalName: 'decor_objet_non_synchro',
                        seekerClass: null,
                        tauntsUsed: 0,
                        propsDestroyed: 0,
                        damageDealt: 0,
                        damageTaken: 100,
                        shotsFired: 0,
                        shotsHit: 0,
                    },
                    {
                        playerId: 'p_numeric_prop',
                        userId: 4,
                        username: 'Charlie',
                        role: 'HIDER',
                        survived: false,
                        survivalTimeSec: 30,
                        scoreEarned: 30,
                        currencyEarned: 12,
                        eliminations: 0,
                        transformationsCount: 1,
                        propsUsed: ['1005'],
                        finalPropInternalName: '1005',
                        seekerClass: null,
                        tauntsUsed: 0,
                        propsDestroyed: 0,
                        damageDealt: 0,
                        damageTaken: 100,
                        shotsFired: 0,
                        shotsHit: 0,
                    }
                ],
                events: []
            },
            {
                getSqlConnection: async () => conn,
                getMongoDb: async () => mongoDb,
                warn: (...args) => warnings.push(args.map(String).join(' ')),
            }
        );

        assert.equal(result.matchId, 777);
        assert.equal(result.mapInternalName, 'map_01_32p_salle_examen');
        assert.equal(result.persistedPlayersCount, 2);
        assert.deepEqual(getState(), { committed: true, rolledBack: false, released: true });

        const matchInsert = queries.find((q) => q.sql.includes('INSERT INTO matches ('))!;
        assert.equal(matchInsert.values?.[5], 30003, 'map_id résolu pour map_01_32p_salle_examen');

        const muInserts = queries.filter((q) => q.sql.includes('INSERT INTO matches_users'));
        assert.equal(muInserts[0].values?.[15], null, 'prop inconnu -> final_prop_id NULL sans crash');
        assert.equal(muInserts[1].values?.[15], null, 'ID numérique volatile rejeté -> final_prop_id NULL');
        assert.ok(warnings.some((w) => w.includes('Prop inconnu "decor_objet_non_synchro"')));
        assert.ok(warnings.some((w) => w.includes('Identifiant numérique volatile')));
    });

    it('3. Rejette une carte inconnue avec avertissement explicite sans repli silencieux vers map_01_32p', async () => {
        const { conn, queries, getState } = createMockSqlConnection();
        const warnings: string[] = [];

        const mongoDb: MongoDbLike = {
            collection() {
                return { async insertOne() { return {}; } };
            }
        };

        await assert.rejects(
            () =>
                persistMatchReport(
                    {
                        serverId: 'srv-local-01',
                        mapInternalName: 'map_inconnue_future',
                        durationSec: 90,
                        winningTeam: 'SEEKER',
                        players: [],
                        events: [],
                    },
                    {
                        getSqlConnection: async () => conn,
                        getMongoDb: async () => mongoDb,
                        warn: (...args) => warnings.push(args.map(String).join(' ')),
                    }
                ),
            /Carte inconnue "map_inconnue_future"/
        );

        assert.deepEqual(getState(), { committed: false, rolledBack: true, released: true });
        assert.equal(queries.filter((q) => q.sql.includes('INSERT INTO matches')).length, 0);
        assert.ok(warnings.some((w) => w.includes('map_inconnue_future')));
    });
});
