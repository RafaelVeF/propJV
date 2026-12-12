import type { AdminDiagnosticsResponse, DiagnosticDependency } from '@prop-hunt/shared';
import { pool } from '../db.js';
import { getMongoDb } from '../mongo.js';

async function checkTiDb(): Promise<DiagnosticDependency> {
  const startedAt = performance.now();
  try {
    await pool.query({ sql: 'SELECT 1', timeout: 4000 });
    const latencyMs = Math.round(performance.now() - startedAt);
    return {
      name: 'TiDB', latencyMs,
      health: latencyMs >= 1000 ? 'degraded' : 'online',
      message: latencyMs >= 1000 ? 'Répond, mais avec un délai élevé.' : 'Connexion opérationnelle.',
    };
  } catch {
    return { name: 'TiDB', health: 'offline', latencyMs: null, message: 'Connexion indisponible.' };
  }
}

async function checkMongoDb(): Promise<DiagnosticDependency> {
  const startedAt = performance.now();
  try {
    const db = await getMongoDb();
    await db.command({ ping: 1 }, { timeoutMS: 3000 });
    const latencyMs = Math.round(performance.now() - startedAt);
    return {
      name: 'MongoDB', latencyMs,
      health: latencyMs >= 1000 ? 'degraded' : 'online',
      message: latencyMs >= 1000 ? 'Répond, mais avec un délai élevé.' : 'Connexion opérationnelle.',
    };
  } catch {
    return { name: 'MongoDB', health: 'offline', latencyMs: null, message: 'Connexion indisponible.' };
  }
}

export async function getAdminDiagnostics(): Promise<AdminDiagnosticsResponse> {
  const checkedAt = new Date().toISOString();
  const dependencies = await Promise.all([checkTiDb(), checkMongoDb()]);
  return {
    checkedAt,
    api: { health: 'online', uptimeSec: Math.floor(process.uptime()) },
    dependencies,
  };
}
