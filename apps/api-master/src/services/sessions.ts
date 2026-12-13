import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { RowDataPacket } from 'mysql2';
import { queryWithRetry } from '../db.js';
import { getJwtSecret } from '../config/secrets.js';

/**
 * Sessions de connexion stockées en base (table user_sessions).
 *
 * Le jeton remis au client est un JWT qui ne sert qu'à transporter un identifiant
 * de session aléatoire (`sid`). À chaque requête, l'API retrouve la session en
 * base et lit l'utilisateur dans la table users : l'identité ne vient jamais du
 * contenu du jeton. Un jeton fabriqué avec un faux `userId` ne correspond à
 * aucune session, et une session révoquée (déconnexion) cesse aussitôt de marcher.
 */

export const SESSION_DURATION_HOURS = 12;

export interface SessionUser {
    userId: number;
    username: string;
    isAdmin: boolean;
    sessionHash: string;
}

interface SessionRow extends RowDataPacket {
    user_id: number;
    username: string;
    admin_flag: number | boolean | null;
}

/** Interface minimale de la base, pour pouvoir tester sans TiDB. */
export interface SessionStore {
    query<T>(sql: string, params?: unknown[]): Promise<[T, unknown]>;
}

const defaultStore: SessionStore = {
    query: <T>(sql: string, params?: unknown[]) =>
        queryWithRetry(sql, params) as unknown as Promise<[T, unknown]>
};

export function hashSessionId(sessionId: string): string {
    return crypto.createHash('sha256').update(sessionId, 'utf8').digest('hex');
}

/** Crée une session en base et renvoie le jeton à remettre au client. */
export async function createSession(
    user: { userId: number; username: string },
    userAgent: string | undefined,
    store: SessionStore = defaultStore,
    secret: string = getJwtSecret()
): Promise<string> {
    const sessionId = crypto.randomBytes(32).toString('base64url');
    await store.query(
        `INSERT INTO user_sessions (session_hash, user_id, expires_at, user_agent)
         VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR), ?)`,
        [hashSessionId(sessionId), user.userId, SESSION_DURATION_HOURS, (userAgent ?? '').slice(0, 255) || null]
    );

    // Ménage occasionnel des sessions expirées depuis plus de 7 jours
    if (crypto.randomInt(20) === 0) {
        store.query(`DELETE FROM user_sessions WHERE expires_at < DATE_SUB(NOW(), INTERVAL 7 DAY)`)
            .catch(() => undefined);
    }

    // userId et username restent dans le jeton pour l'affichage côté client uniquement :
    // le serveur ne les lit jamais.
    return jwt.sign(
        { sid: sessionId, userId: user.userId, username: user.username },
        secret,
        { algorithm: 'HS256', expiresIn: `${SESSION_DURATION_HOURS}h` }
    );
}

/** Extrait l'identifiant de session d'un jeton signé, ou null. */
export function readSessionId(token: string, secret: string = getJwtSecret()): string | null {
    try {
        const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
        if (typeof decoded !== 'object' || decoded === null) return null;
        const sid = (decoded as { sid?: unknown }).sid;
        return typeof sid === 'string' && sid.length >= 32 ? sid : null;
    } catch {
        return null;
    }
}

/** Retrouve l'utilisateur d'une session valide (non expirée, non révoquée), ou null. */
export async function resolveSession(
    token: string,
    store: SessionStore = defaultStore,
    secret: string = getJwtSecret()
): Promise<SessionUser | null> {
    const sessionId = readSessionId(token, secret);
    if (!sessionId) return null;

    const sessionHash = hashSessionId(sessionId);
    const [rows] = await store.query<SessionRow[]>(
        `SELECT u.user_id, u.username, u.admin_flag
         FROM user_sessions s
         INNER JOIN users u ON u.user_id = s.user_id
         WHERE s.session_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW()
         LIMIT 1`,
        [sessionHash]
    );
    const row = rows[0];
    if (!row) return null;

    return {
        userId: Number(row.user_id),
        username: row.username,
        isAdmin: Number(row.admin_flag) === 1 || row.admin_flag === true,
        sessionHash
    };
}

/** Révoque une session (déconnexion). */
export async function revokeSession(sessionHash: string, store: SessionStore = defaultStore): Promise<void> {
    await store.query(
        `UPDATE user_sessions SET revoked_at = NOW() WHERE session_hash = ? AND revoked_at IS NULL`,
        [sessionHash]
    );
}

/** Révoque toutes les sessions d'un joueur (déconnexion de tous les appareils). */
export async function revokeAllSessions(userId: number, store: SessionStore = defaultStore): Promise<void> {
    await store.query(
        `UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL`,
        [userId]
    );
}

/** Vérifie au démarrage que la migration 001 a été appliquée. */
export async function assertSecurityMigrationApplied(store: SessionStore = defaultStore): Promise<void> {
    await store.query(`SELECT 1 FROM user_sessions LIMIT 1`);
    await store.query(`SELECT report_id FROM matches LIMIT 1`);
}
