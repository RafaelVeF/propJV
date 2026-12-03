import {
    DEFAULT_MAP_ID,
    isHumanPropName,
    type MatchReportPayload,
    type MatchReportPlayerPayload,
    type TelemetryEvent,
    type WinningTeam
} from '@prop-hunt/shared';
import type { ResultSetHeader, RowDataPacket } from 'mysql2';

export interface IncomingMatchReportPlayer extends Partial<MatchReportPlayerPayload> {
    /** Rétro-compatibilité éventuelle avec d'anciens payloads */
    finalProp?: string | null;
}

export interface IncomingMatchReportBody extends Partial<Omit<MatchReportPayload, 'players' | 'events'>> {
    /** Rétro-compatibilité éventuelle avec d'anciens payloads */
    mapName?: string;
    players?: IncomingMatchReportPlayer[];
    events?: Array<Partial<TelemetryEvent> & { type?: string }>;
}

interface IdNameRow extends RowDataPacket {
    id: number;
    internal_name: string;
}

interface ExistingUserRow extends RowDataPacket {
    user_id: number;
}

export interface SqlConnectionLike {
    beginTransaction(): Promise<void>;
    commit(): Promise<void>;
    rollback(): Promise<void>;
    release(): void;
    query<T = unknown>(sql: string, values?: unknown[]): Promise<[T, unknown]>;
}

export interface MongoTelemetryCollectionLike {
    insertOne(doc: Record<string, unknown>): Promise<unknown>;
}

export interface MongoDbLike {
    collection(name: string): MongoTelemetryCollectionLike;
}

export interface MatchReportDependencies {
    getSqlConnection: () => Promise<SqlConnectionLike>;
    getMongoDb: () => Promise<MongoDbLike>;
    warn?: (...args: unknown[]) => void;
    error?: (...args: unknown[]) => void;
}

export interface MatchReportPersistResult {
    matchId: number;
    mapInternalName: string;
    persistedPlayersCount: number;
    telemetryStored: boolean;
    /** Rapport déjà reçu (même reportId) : rien n'a été recrédité */
    duplicate?: boolean;
}

// Plafonds d'un rapport de partie. Même avec le secret interne, un rapport ne peut
// pas créditer plus que ce que le barème du serveur de jeu permet en une partie.
export const REPORT_LIMITS = {
    maxPlayers: 32,
    maxEvents: 5000,
    maxDurationSec: 2 * 60 * 60,
    // 10 participation + 25 victoire + 10 survie + 15 taunts + 15 temps (chasseur : 10 destructions)
    // + 15 par élimination, au plus une élimination par autre joueur
    maxCurrencyBase: 75,
    currencyPerElimination: 15,
    maxScore: 50_000,
    maxStat: 100_000,
} as const;

/** Ramène les valeurs d'un joueur dans des bornes possibles pour une partie. */
export function clampReportPlayer<T extends Partial<MatchReportPlayerPayload>>(p: T, playersCount: number, durationSec: number): T {
    const int = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
    const maxEliminations = Math.max(0, playersCount - 1);
    const eliminations = int(p.eliminations, maxEliminations);
    return {
        ...p,
        survivalTimeSec: int(p.survivalTimeSec, durationSec),
        eliminations,
        scoreEarned: int(p.scoreEarned, REPORT_LIMITS.maxScore),
        currencyEarned: int(
            p.currencyEarned,
            REPORT_LIMITS.maxCurrencyBase + eliminations * REPORT_LIMITS.currencyPerElimination
        ),
        transformationsCount: int(p.transformationsCount, REPORT_LIMITS.maxStat),
        tauntsUsed: int(p.tauntsUsed, REPORT_LIMITS.maxStat),
        propsDestroyed: int(p.propsDestroyed, REPORT_LIMITS.maxStat),
        damageDealt: int(p.damageDealt, REPORT_LIMITS.maxStat),
        damageTaken: int(p.damageTaken, REPORT_LIMITS.maxStat),
        shotsFired: int(p.shotsFired, REPORT_LIMITS.maxStat),
        shotsHit: int(p.shotsHit, REPORT_LIMITS.maxStat),
    };
}

/** reportId accepté : lettres, chiffres et tirets (UUID), sinon ignoré */
export function sanitizeReportId(raw: unknown): string | null {
    return typeof raw === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(raw) ? raw : null;
}

const PARIS_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
});

export function toMysqlDateTime(isoOrDate: string | Date | undefined, fallback: Date): string {
    const parsed = isoOrDate ? new Date(isoOrDate) : fallback;
    const d = Number.isNaN(parsed.getTime()) ? fallback : parsed;
    const parts = PARIS_DATETIME_FORMATTER.formatToParts(d);
    const get = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((p) => p.type === type)?.value ?? '00';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

export function normalizeIncomingMapInternalName(raw?: string | null): string {
    const cleaned = (typeof raw === 'string' ? raw : '')
        .trim()
        .split('#')[0]
        .replace(/\.(tmj|json)$/i, '')
        .trim();
    return cleaned && !/^\d+$/.test(cleaned) ? cleaned : DEFAULT_MAP_ID;
}

export function sanitizeIncomingPropInternalName(
    raw: unknown,
    warn: (...args: unknown[]) => void,
    context: string
): string | null {
    if (raw === null || raw === undefined) return null;
    const trimmed = String(raw).trim();
    if (!trimmed || isHumanPropName(trimmed)) return null;
    if (/^\d+$/.test(trimmed)) {
        warn(`[Internal] Identifiant numérique volatile "${trimmed}" ignoré (${context}) : internal_name attendu.`);
        return null;
    }
    return trimmed;
}

export async function persistMatchReport(
    body: IncomingMatchReportBody,
    deps: MatchReportDependencies
): Promise<MatchReportPersistResult> {
    const warn = deps.warn ?? console.warn;
    const logError = deps.error ?? console.error;

    const serverId = typeof body.serverId === 'string' && body.serverId.trim()
        ? body.serverId.trim()
        : 'srv-local-01';
    const rawMapName = body.mapInternalName ?? body.mapName;
    const mapInternalName = normalizeIncomingMapInternalName(rawMapName);
    const winningTeam: WinningTeam =
        body.winningTeam === 'HIDER' || body.winningTeam === 'SEEKER' || body.winningTeam === 'DRAW'
            ? body.winningTeam
            : 'DRAW';
    const durationSec = Math.min(
        REPORT_LIMITS.maxDurationSec,
        Math.max(0, Math.round(Number(body.durationSec) || 0))
    );
    const rawPlayers = Array.isArray(body.players) ? body.players.slice(0, REPORT_LIMITS.maxPlayers) : [];
    const players = rawPlayers.map((p) => clampReportPlayer(p, rawPlayers.length, durationSec));
    const events = Array.isArray(body.events) ? body.events.slice(0, REPORT_LIMITS.maxEvents) : [];
    // Partie avec commandes de triche de l'hôte : enregistrée, mais sans stats ni pièces
    const unranked = body.unranked === true;
    const reportId = sanitizeReportId(body.reportId);

    const now = new Date();
    const endDate = body.endTime ? new Date(body.endTime) : now;
    const startDate = body.startTime
        ? new Date(body.startTime)
        : new Date(endDate.getTime() - durationSec * 1000);

    const startMysql = toMysqlDateTime(startDate, new Date(now.getTime() - durationSec * 1000));
    const endMysql = toMysqlDateTime(endDate, now);

    const connection = await deps.getSqlConnection();
    let matchId = 0;
    let persistedPlayersCount = 0;
    let resolvedMapInternalName = mapInternalName;

    try {
        // Rapport déjà reçu (renvoi après une coupure) : on ne crédite pas deux fois
        if (reportId) {
            const [dupRows] = await connection.query<Array<RowDataPacket & { match_id: number }>>(
                `SELECT match_id FROM matches WHERE report_id = ? LIMIT 1`,
                [reportId]
            );
            if (dupRows.length > 0) {
                return {
                    matchId: Number(dupRows[0].match_id),
                    mapInternalName,
                    persistedPlayersCount: 0,
                    telemetryStored: false,
                    duplicate: true,
                };
            }
        }

        await connection.beginTransaction();

        // 1. Résolution de map_id via internal_name (avec repli propre si la carte n'est pas encore synchronisée)
        const [mapRows] = await connection.query<IdNameRow[]>(
            `SELECT map_id AS id, internal_name FROM maps WHERE internal_name = ? LIMIT 1`,
            [mapInternalName]
        );
        let matchedMap = mapRows[0];

        if (!matchedMap && mapInternalName !== DEFAULT_MAP_ID) {
            const [defaultMapRows] = await connection.query<IdNameRow[]>(
                `SELECT map_id AS id, internal_name FROM maps WHERE internal_name = ? LIMIT 1`,
                [DEFAULT_MAP_ID]
            );
            matchedMap = defaultMapRows[0];
        }

        if (!matchedMap) {
            const [fallbackMaps] = await connection.query<IdNameRow[]>(
                `SELECT map_id AS id, internal_name FROM maps ORDER BY map_id ASC LIMIT 1`
            );
            matchedMap = fallbackMaps[0];
        }

        if (!matchedMap?.id) {
            throw new Error(
                'Aucune carte configurée dans la table SQL maps (exécutez catalog_sync.sql).'
            );
        }

        if (matchedMap.internal_name !== mapInternalName) {
            warn(
                `[Internal] Carte inconnue "${mapInternalName}" reçue : repli sur "${matchedMap.internal_name}" (map_id=${matchedMap.id}).`
            );
        }
        const mapId = Number(matchedMap.id);
        resolvedMapInternalName = matchedMap.internal_name;

        // 2. Insertion de la partie dans matches
        const [matchInsert] = await connection.query<ResultSetHeader>(
            `INSERT INTO matches (server_id, start_time, end_time, duration_seconds, winning_team, map_id, report_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [serverId, startMysql, endMysql, durationSec, winningTeam, mapId, reportId]
        );
        matchId = Number(matchInsert.insertId);

        // Pré-chargement des catalogues props et seeker_classes indexés par internal_name
        const [propRows] = await connection.query<IdNameRow[]>(
            `SELECT prop_id AS id, internal_name FROM props`
        );
        const propIdByName = new Map<string, number>();
        for (const r of propRows) {
            propIdByName.set(r.internal_name, Number(r.id));
        }

        const [classRows] = await connection.query<IdNameRow[]>(
            `SELECT seeker_class_id AS id, internal_name FROM seeker_classes`
        );
        const classIdByName = new Map<string, number>();
        for (const r of classRows) {
            classIdByName.set(r.internal_name, Number(r.id));
        }

        // Filtrage des joueurs authentifiés (userId SQL valide)
        const authPlayers = unranked ? [] : players.filter(
            (p): p is IncomingMatchReportPlayer & { userId: number } =>
                typeof p.userId === 'number' && Number.isInteger(p.userId) && p.userId > 0
        );
        if (unranked) {
            warn(`[Internal] Match #${matchId} non classé (commandes de l'hôte utilisées) : stats et pièces ignorées.`);
        }

        if (!unranked && authPlayers.length === 0 && players.length > 0) {
            warn(
                `[Internal] Match #${matchId} reçu avec ${players.length} joueur(s) mais aucun userId SQL authentifié (tous invités ou JWT non résolu côté game-server).`
            );
        }

        const validUserIds = new Set<number>();
        if (authPlayers.length > 0) {
            const ids = Array.from(new Set(authPlayers.map((p) => p.userId)));
            const [existingUsers] = await connection.query<ExistingUserRow[]>(
                `SELECT user_id FROM users WHERE user_id IN (?)`,
                [ids]
            );
            for (const u of existingUsers) {
                validUserIds.add(Number(u.user_id));
            }
        }

        // 3. Persistance des performances par joueur authentifié
        const processedUserIds = new Set<number>();
        for (const p of authPlayers) {
            if (!validUserIds.has(p.userId) || processedUserIds.has(p.userId)) {
                continue;
            }
            processedUserIds.add(p.userId);

            const role: 'HIDER' | 'SEEKER' = p.role === 'SEEKER' ? 'SEEKER' : 'HIDER';
            const isWin = winningTeam === role;
            const isSurvivor = role === 'HIDER' ? Boolean(p.survived) : null;
            const survivalTimeSec = Math.max(0, Math.round(Number(p.survivalTimeSec) || 0));
            const scoreEarned = Math.max(0, Math.round(Number(p.scoreEarned) || 0));
            const currencyEarned = Math.max(0, Math.round(Number(p.currencyEarned) || 0));
            const eliminations = Math.max(0, Math.round(Number(p.eliminations) || 0));
            const transformationsCount = Math.max(0, Math.round(Number(p.transformationsCount) || 0));
            const tauntsUsed = Math.max(0, Math.round(Number(p.tauntsUsed) || 0));
            const propsDestroyed = Math.max(0, Math.round(Number(p.propsDestroyed) || 0));
            const damageDealt = Math.max(0, Math.round(Number(p.damageDealt) || 0));
            const damageTaken = Math.max(0, Math.round(Number(p.damageTaken) || 0));
            const shotsFired = Math.max(0, Math.round(Number(p.shotsFired) || 0));
            const shotsHit = Math.max(0, Math.round(Number(p.shotsHit) || 0));

            let finalPropId: number | null = null;
            if (role === 'HIDER') {
                const candidateProp = sanitizeIncomingPropInternalName(
                    p.finalPropInternalName ?? p.finalProp,
                    warn,
                    `match #${matchId}, userId=${p.userId}`
                );
                if (candidateProp) {
                    const resolvedPropId = propIdByName.get(candidateProp);
                    if (resolvedPropId !== undefined) {
                        finalPropId = resolvedPropId;
                    } else {
                        warn(
                            `[Internal] Prop inconnu "${candidateProp}" reçu pour userId=${p.userId} (match #${matchId}) : final_prop_id enregistré à NULL sans bloquer la partie.`
                        );
                    }
                }
            }

            let seekerClassId: number | null = null;
            if (role === 'SEEKER') {
                const requestedClass = typeof p.seekerClass === 'string' && p.seekerClass.trim()
                    ? p.seekerClass.trim()
                    : 'seeker_recruit';
                seekerClassId =
                    classIdByName.get(requestedClass) ??
                    classIdByName.get('seeker_recruit') ??
                    null;
                if (seekerClassId === null) {
                    warn(
                        `[Internal] Classe seeker "${requestedClass}" introuvable pour userId=${p.userId} (match #${matchId}) : seeker_class_id enregistré à NULL.`
                    );
                }
            }

            // 3a. Insertion dans matches_users
            await connection.query(
                `INSERT INTO matches_users (
                    match_id, user_id, role, score_earned, currency_earned,
                    is_survivor, survival_time_seconds, eliminations,
                    transformations_count, taunts_used, props_destroyed,
                    damage_dealt, damage_taken, shots_fired, shots_hit,
                    final_prop_id, seeker_class_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    matchId,
                    p.userId,
                    role,
                    scoreEarned,
                    currencyEarned,
                    isSurvivor,
                    survivalTimeSec,
                    eliminations,
                    transformationsCount,
                    tauntsUsed,
                    propsDestroyed,
                    damageDealt,
                    damageTaken,
                    shotsFired,
                    shotsHit,
                    finalPropId,
                    seekerClassId,
                ]
            );

            // 3b. Mise à jour cumulative de users_stats
            const hiderWinInc = isWin && role === 'HIDER' ? 1 : 0;
            const seekerWinInc = isWin && role === 'SEEKER' ? 1 : 0;
            const winFlag = isWin ? 1 : 0;

            await connection.query(
                `INSERT INTO users_stats (
                    user_id, total_score, hider_wins, seeker_wins, matches_played,
                    total_playtime_seconds, total_eliminations, taunts_used_total,
                    props_transformed_total, props_destroyed_total,
                    damage_dealt_total, damage_taken_total,
                    win_streak_current, win_streak_best
                ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    total_score = total_score + VALUES(total_score),
                    hider_wins = hider_wins + VALUES(hider_wins),
                    seeker_wins = seeker_wins + VALUES(seeker_wins),
                    matches_played = matches_played + 1,
                    total_playtime_seconds = total_playtime_seconds + VALUES(total_playtime_seconds),
                    total_eliminations = total_eliminations + VALUES(total_eliminations),
                    taunts_used_total = taunts_used_total + VALUES(taunts_used_total),
                    props_transformed_total = props_transformed_total + VALUES(props_transformed_total),
                    props_destroyed_total = props_destroyed_total + VALUES(props_destroyed_total),
                    damage_dealt_total = damage_dealt_total + VALUES(damage_dealt_total),
                    damage_taken_total = damage_taken_total + VALUES(damage_taken_total),
                    win_streak_best = GREATEST(win_streak_best, IF(? = 1, win_streak_current + 1, 0)),
                    win_streak_current = IF(? = 1, win_streak_current + 1, 0)`,
                [
                    p.userId,
                    scoreEarned,
                    hiderWinInc,
                    seekerWinInc,
                    durationSec,
                    eliminations,
                    tauntsUsed,
                    transformationsCount,
                    propsDestroyed,
                    damageDealt,
                    damageTaken,
                    winFlag,
                    winFlag,
                    winFlag,
                    winFlag,
                ]
            );

            // 3c. Crédit des pièces + trace d'audit currency_transactions
            if (currencyEarned > 0) {
                await connection.query(
                    `UPDATE users SET currency_balance = currency_balance + ? WHERE user_id = ?`,
                    [currencyEarned, p.userId]
                );

                await connection.query(
                    `INSERT INTO currency_transactions (user_id, amount, transaction_reference, reference_id)
                     VALUES (?, ?, 'MATCH_REWARD', ?)`,
                    [p.userId, currencyEarned, matchId]
                );
            }

            persistedPlayersCount += 1;
        }

        await connection.commit();
    } catch (sqlError) {
        await connection.rollback();
        throw sqlError;
    } finally {
        connection.release();
    }

    // 4. Insertion du document complet dans MongoDB match_telemetry (avec le matchId SQL généré)
    let telemetryStored = false;
    try {
        const db = await deps.getMongoDb();
        await db.collection('match_telemetry').insertOne({
            matchId,
            serverId,
            unranked,
            map: resolvedMapInternalName,
            durationSec,
            winnerTeam: winningTeam,
            playedAt: Number.isNaN(endDate.getTime()) ? now : endDate,
            players: players.map((p) => {
                const cleanedPropsUsed = Array.isArray(p.propsUsed)
                    ? p.propsUsed
                        .map((item) => sanitizeIncomingPropInternalName(item, warn, `telemetry match #${matchId}`))
                        .filter((item): item is string => item !== null)
                    : [];
                const cleanedFinalProp = sanitizeIncomingPropInternalName(
                    p.finalPropInternalName ?? p.finalProp,
                    warn,
                    `telemetry finalProp match #${matchId}`
                );

                return {
                    userId: p.userId ?? null,
                    username: p.username ?? 'Invité',
                    role: p.role === 'SEEKER' ? 'SEEKER' : 'HIDER',
                    survived: Boolean(p.survived),
                    survivalTimeSec: Math.max(0, Math.round(Number(p.survivalTimeSec) || 0)),
                    scoreEarned: Math.max(0, Math.round(Number(p.scoreEarned) || 0)),
                    currencyEarned: Math.max(0, Math.round(Number(p.currencyEarned) || 0)),
                    transformationsCount: Math.max(0, Math.round(Number(p.transformationsCount) || 0)),
                    propsUsed: cleanedPropsUsed,
                    finalPropInternalName: cleanedFinalProp,
                    tauntsUsed: Math.max(0, Math.round(Number(p.tauntsUsed) || 0)),
                    eliminations: Math.max(0, Math.round(Number(p.eliminations) || 0)),
                    propsDestroyed: Math.max(0, Math.round(Number(p.propsDestroyed) || 0)),
                    shotsFired: Math.max(0, Math.round(Number(p.shotsFired) || 0)),
                    shotsHit: Math.max(0, Math.round(Number(p.shotsHit) || 0)),
                    damageDealt: Math.max(0, Math.round(Number(p.damageDealt) || 0)),
                    damageTaken: Math.max(0, Math.round(Number(p.damageTaken) || 0)),
                };
            }),
            events,
        });
        telemetryStored = true;
    } catch (mongoError) {
        logError(
            `[Internal] Échec insertion MongoDB match_telemetry (matchId=${matchId}) :`,
            (mongoError as Error).message
        );
    }

    return {
        matchId,
        mapInternalName: resolvedMapInternalName,
        persistedPlayersCount,
        telemetryStored,
    };
}
