import mysql from 'mysql2/promise';
import type { QueryResult, FieldPacket } from 'mysql2/promise';
import dotenv from 'dotenv';

// Variables d'environnement chargées
dotenv.config();

export const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    charset: 'utf8mb4',
    ssl: {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true
    },
    connectionLimit: 10,
    // Pas de `maxIdle` / `idleTimeout` : avec maxIdle < connectionLimit, mysql2 lance un minuteur
    // permanent à la création du pool, et tout processus qui importe ce fichier (dont les tests
    // unitaires) ne se termine plus. Le keep-alive TCP et le retry ci-dessous suffisent.
    enableKeepAlive: true,       // évite que TiDB ou le réseau coupe la connexion
    keepAliveInitialDelay: 10_000,
    connectTimeout: 10_000
});

const RETRYABLE_CODES = new Set(['ECONNRESET', 'PROTOCOL_CONNECTION_LOST', 'ETIMEDOUT', 'EPIPE']);

/**
 * Lecture avec un retry si la connexion du pool était déjà morte.
 * Seules les lectures (SELECT / SHOW) sont rejouées : rejouer une écriture
 * qui a peut-être déjà abouti risquerait de la dupliquer.
 */
export async function queryWithRetry<T extends QueryResult>(
    sql: string,
    params?: unknown[],
    retries = 1
): Promise<[T, FieldPacket[]]> {
    try {
        return await pool.query<T>(sql, params);
    } catch (err) {
        const code = (err as { code?: string } | null)?.code;
        const isRead = /^\s*(SELECT|SHOW)\b/i.test(sql);
        if (retries > 0 && isRead && code && RETRYABLE_CODES.has(code)) {
            return queryWithRetry<T>(sql, params, retries - 1);
        }
        throw err;
    }
}
