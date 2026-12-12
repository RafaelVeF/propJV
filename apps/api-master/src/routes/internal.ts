import { Router, Request, Response } from 'express';
import { DEFAULT_MAP_ID, type InstanceSample } from '@prop-hunt/shared';
import type { RowDataPacket } from 'mysql2';
import { pool } from '../db.js';
import { getMongoDb } from '../mongo.js';
import { requireInternalSecret } from '../middlewares/requireInternalSecret.js';
import { metricsSchema } from '../services/instanceMonitoring.js';
import { resolveSession } from '../services/sessions.js';
import {
    normalizeIncomingMapInternalName,
    persistMatchReport,
    type IncomingMatchReportBody
} from '../services/matchReportService.js';

const router: Router = Router();

// Toutes les routes internes exigent le header x-internal-secret
router.use(requireInternalSecret);

interface HeartbeatBody {
    metrics?: unknown;
    serverId?: string;
    name?: string;
    host?: string;
    port?: number;
    map?: string;
    status?: 'WAITING' | 'IN_GAME' | 'FULL' | 'OFFLINE' | string;
    playersCount?: number;
    maxPlayers?: number;
}

interface ServerLogBody {
    service?: string;
    serverId?: string;
    level?: 'INFO' | 'WARN' | 'ERROR' | string;
    event?: string;
    userId?: number | null;
    details?: Record<string, unknown>;
}

// 1. POST /api/internal/servers/heartbeat : Upsert dans MongoDB active_servers
router.post('/servers/heartbeat', async (req: Request, res: Response): Promise<void> => {
    try {
        const body = (req.body || {}) as HeartbeatBody;
        const serverId = typeof body.serverId === 'string' ? body.serverId.trim() : '';

        if (!serverId) {
            res.status(400).json({ success: false, message: 'serverId requis.' });
            return;
        }

        const now = new Date();
        const metrics = body.metrics === undefined ? null : metricsSchema.safeParse(body.metrics);
        if (metrics && !metrics.success) {
            res.status(400).json({ success: false, message: 'Métriques invalides.' });
            return;
        }
        const payload = {
            serverId,
            name: body.name || serverId,
            host: body.host || 'localhost',
            port: Number(body.port) || 8080,
            map: body.map ? normalizeIncomingMapInternalName(body.map) : DEFAULT_MAP_ID,
            status: body.status || 'WAITING',
            playersCount: Math.max(0, Math.floor(Number(body.playersCount) || 0)),
            maxPlayers: Math.max(1, Math.floor(Number(body.maxPlayers) || 16)),
            lastHeartbeat: now,
            updatedAt: now,
            metrics: metrics?.success ? metrics.data : null,
        };

        const db = await getMongoDb();
        await db.collection('active_servers').updateOne(
            { serverId },
            { $set: payload },
            { upsert: true }
        );
        // Separate from the public directory's 20-second TTL; _id makes upserts unique.
        await db.collection<{ _id: string; metricHistory?: InstanceSample[] }>('admin_instances').updateOne(
            { _id: serverId },
            { $set: payload, ...(metrics?.success ? {
                $push: { metricHistory: { $each: [{ at: now.toISOString(), metrics: { ...metrics.data, rooms: [] } }], $slice: -75 } }
            } : {}) },
            { upsert: true }
        );

        res.json({ success: true, serverId, lastHeartbeat: payload.lastHeartbeat });
    } catch (error) {
        console.error('[Internal] Erreur heartbeat serveur :', (error as Error).message);
        res.status(500).json({
            success: false,
            message: 'Impossible d\'enregistrer le heartbeat serveur.',
        });
    }
});

// 2. POST /api/internal/servers/log : Insertion dans MongoDB server_logs
router.post('/servers/log', async (req: Request, res: Response): Promise<void> => {
    try {
        const body = (req.body || {}) as ServerLogBody;
        const event = typeof body.event === 'string' ? body.event.trim() : '';

        if (!event) {
            res.status(400).json({ success: false, message: 'Champ event requis.' });
            return;
        }

        const logDoc: Record<string, unknown> = {
            timestamp: new Date(),
            service: body.service || 'game-server',
            serverId: body.serverId || 'unknown',
            level: body.level || 'INFO',
            event,
            details: body.details ?? {},
        };

        if (typeof body.userId === 'number' && Number.isInteger(body.userId) && body.userId > 0) {
            logDoc.userId = body.userId;
        }

        const db = await getMongoDb();
        await db.collection('server_logs').insertOne(logDoc);

        res.status(201).json({ success: true });
    } catch (error) {
        console.error('[Internal] Erreur insertion server_logs :', (error as Error).message);
        res.status(500).json({
            success: false,
            message: 'Impossible d\'enregistrer le log serveur.',
        });
    }
});

// POST /api/internal/usernames/check : le nom appartient-il à un compte inscrit ?
// (le serveur de jeu l'utilise pour empêcher un invité de prendre le nom d'un joueur)
router.post('/usernames/check', async (req: Request, res: Response): Promise<void> => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    if (!username || username.length > 50) {
        res.status(400).json({ success: false, message: 'username requis.' });
        return;
    }
    try {
        const [rows] = await pool.query<RowDataPacket[]>(
            `SELECT 1 FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`,
            [username]
        );
        res.json({ success: true, taken: rows.length > 0 });
    } catch (error) {
        console.error('[Internal] Erreur vérification du pseudo :', (error as Error).message);
        res.status(500).json({ success: false, message: 'Vérification impossible.' });
    }
});

// POST /api/internal/sessions/resolve : le serveur de jeu vérifie le jeton d'un joueur.
// Remplace l'appel à GET /api/auth/me, qui comptait dans la limite par IP de l'API : un client
// malveillant pouvait épuiser ce quota (toutes les requêtes viennent de l'IP du serveur de jeu)
// et faire passer les joueurs connectés pour des invités. Les routes internes ne sont pas
// soumises à cette limite et exigent le secret partagé.
router.post('/sessions/resolve', async (req: Request, res: Response): Promise<void> => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!token || token.length > 2048) {
        res.status(400).json({ success: false, message: 'token requis.' });
        return;
    }
    try {
        const user = await resolveSession(token);
        if (!user) {
            res.status(401).json({ success: false, message: 'Session invalide ou expirée.' });
            return;
        }
        const [rows] = await pool.query<RowDataPacket[]>(
            'SELECT settings FROM users WHERE user_id = ? LIMIT 1',
            [user.userId]
        );
        res.json({
            success: true,
            user: { userId: user.userId, username: user.username, settings: rows[0]?.settings ?? null }
        });
    } catch (error) {
        console.error('[Internal] Erreur vérification de session :', (error as Error).message);
        res.status(503).json({ success: false, message: 'Vérification impossible.' });
    }
});

// 3. POST /api/internal/matches/report : Transaction MySQL/TiDB + Insertion MongoDB match_telemetry
router.post('/matches/report', async (req: Request, res: Response): Promise<void> => {
    const body = (req.body || {}) as IncomingMatchReportBody;

    try {
        const result = await persistMatchReport(body, {
            getSqlConnection: () => pool.getConnection(),
            getMongoDb: () => getMongoDb(),
        });

        if (result.duplicate) {
            res.status(200).json({ success: true, matchId: result.matchId, duplicate: true });
            return;
        }

        console.log(
            `[Internal] Match #${result.matchId} (${result.mapInternalName}) enregistré (SQL: ${result.persistedPlayersCount} joueur(s) auth, MongoDB: ${result.telemetryStored ? 'OK' : 'KO'})`
        );

        res.status(201).json({
            success: true,
            matchId: result.matchId,
            persistedPlayersCount: result.persistedPlayersCount,
            telemetryStored: result.telemetryStored,
        });
    } catch (sqlError) {
        console.error('[Internal] Rollback SQL sur /api/internal/matches/report :', sqlError);
        res.status(500).json({
            success: false,
            message: 'Échec de la transaction SQL lors de l\'enregistrement de la partie.',
        });
    }
});

export default router;
