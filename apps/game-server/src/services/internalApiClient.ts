import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type {
    MatchReportPayload,
    ServerHeartbeatPayload,
    ServerLogPayload
} from '@prop-hunt/shared';
import {
    normalizeMapInternalName,
    normalizePropInternalName
} from '../systems/telemetryTracker.js';

export type {
    MatchReportPayload,
    ServerHeartbeatPayload,
    ServerLogPayload
};

function getApiBaseUrl(): string {
    let url = process.env.API_MASTER_URL || 'http://localhost:3000';
    while (url.endsWith('/')) {
        url = url.slice(0, -1);
    }
    return url;
}

/** Secret partagé avec l'API. Aucune valeur par défaut : le serveur refuse de démarrer sans. */
function getInternalSecret(): string {
    return process.env.INTERNAL_API_SECRET?.trim() ?? '';
}

interface InternalResult {
    ok: boolean;
    /** 0 = erreur réseau (API injoignable) */
    status: number;
    text: string;
}

async function postInternal(
    path: string,
    body: unknown,
    label: string,
    logSuccess = false
): Promise<boolean> {
    return (await postInternalRaw(path, body, label, logSuccess)).ok;
}

async function postInternalRaw(
    path: string,
    body: unknown,
    label: string,
    logSuccess = false
): Promise<InternalResult> {
    const secret = getInternalSecret();
    if (!secret) {
        console.error(`[InternalAPI] ${label} ignoré : INTERNAL_API_SECRET non configuré dans .env.`);
        return { ok: false, status: 0, text: '' };
    }

    const url = `${getApiBaseUrl()}/api/internal${path}`;
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-internal-secret': secret,
            },
            body: JSON.stringify(body),
        });

        const responseText = await response.text().catch(() => '');

        if (!response.ok) {
            console.error(
                `[InternalAPI] Échec ${label} (HTTP ${response.status} ${response.statusText}) sur ${url} : ${responseText.slice(0, 500)}`
            );
            return { ok: false, status: response.status, text: responseText };
        }

        if (logSuccess) {
            console.log(
                `[InternalAPI] Succès ${label} (HTTP ${response.status}) sur ${url} : ${responseText.slice(0, 300)}`
            );
        }
        return { ok: true, status: response.status, text: responseText };
    } catch (error) {
        console.error(
            `[InternalAPI] Erreur réseau sur ${label} (${url}) :`,
            error instanceof Error ? error.message : String(error)
        );
        return { ok: false, status: 0, text: '' };
    }
}

export async function sendServerHeartbeat(payload: ServerHeartbeatPayload): Promise<boolean> {
    return postInternal(
        '/servers/heartbeat',
        {
            ...payload,
            map: normalizeMapInternalName(payload.map),
        },
        'heartbeat'
    );
}

export async function sendServerLog(payload: ServerLogPayload): Promise<boolean> {
    return postInternal(
        '/servers/log',
        {
            service: 'game-server',
            ...payload,
        },
        `log:${payload.event}`
    );
}

export async function sendMatchReport(payload: MatchReportPayload): Promise<boolean> {
    const sanitizedPayload: MatchReportPayload = {
        ...payload,
        mapInternalName: normalizeMapInternalName(payload.mapInternalName),
        players: payload.players.map((p) => ({
            ...p,
            finalPropInternalName: normalizePropInternalName(p.finalPropInternalName),
            propsUsed: p.propsUsed
                .map((prop) => normalizePropInternalName(prop))
                .filter((prop): prop is string => prop !== null),
        })),
    };
    const report = { ...sanitizedPayload, reportId: payload.reportId ?? randomUUID() };
    const result = await postInternalRaw('/matches/report', report, 'match-report', true);
    if (result.ok) return true;

    if (shouldRetryReport(result.status)) {
        try {
            await savePendingReport(report);
            console.warn(`[InternalAPI] Rapport ${report.reportId} mis en attente : il sera renvoyé quand l'API répondra.`);
        } catch (error) {
            console.error('[InternalAPI] Impossible de sauvegarder le rapport en attente :', (error as Error).message);
        }
    }
    return false;
}

// ---------------------------------------------------------------------------
// Rapports de partie : file d'attente sur disque (continuité de service)
//
// Si l'API ne répond pas à la fin d'une partie, le rapport est écrit dans
// PENDING_REPORTS_DIR puis renvoyé toutes les minutes. Chaque rapport porte un
// reportId unique : l'API ignore un rapport déjà reçu, les pièces ne sont donc
// jamais créditées deux fois.
// ---------------------------------------------------------------------------

export function getPendingReportsDir(): string {
    return process.env.PENDING_REPORTS_DIR?.trim()
        || path.resolve(process.cwd(), 'data', 'pending-reports');
}

/** Faut-il garder le rapport pour un nouvel essai ? (API injoignable, surchargée ou en erreur) */
export function shouldRetryReport(status: number): boolean {
    return status === 0 || status === 408 || status === 429 || status >= 500;
}

async function savePendingReport(payload: MatchReportPayload & { reportId: string }): Promise<void> {
    const dir = getPendingReportsDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${payload.reportId}.json`), JSON.stringify(payload), 'utf8');
}

/** Renvoie les rapports en attente. Retourne le nombre de rapports encore en attente. */
export async function flushPendingReports(): Promise<number> {
    const dir = getPendingReportsDir();
    let files: string[];
    try {
        files = (await fs.readdir(dir)).filter(f => f.endsWith('.json'));
    } catch {
        return 0;
    }

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fullPath = path.join(dir, file);
        try {
            const report = JSON.parse(await fs.readFile(fullPath, 'utf8')) as MatchReportPayload;
            const result = await postInternalRaw('/matches/report', report, `match-report:retry:${file}`, true);
            if (result.ok || !shouldRetryReport(result.status)) {
                // Envoyé, ou refusé définitivement (rapport invalide) : on le retire de la file
                await fs.unlink(fullPath);
            } else {
                // L'API est toujours indisponible : inutile d'essayer les suivants maintenant
                return files.length - i;
            }
        } catch (error) {
            console.error(`[InternalAPI] Rapport en attente illisible (${file}) :`, (error as Error).message);
            await fs.rename(fullPath, `${fullPath}.invalide`).catch(() => undefined);
        }
    }
    return 0;
}

// ---------------------------------------------------------------------------
// Noms des invités
// ---------------------------------------------------------------------------

const usernameCache = new Map<string, { taken: boolean; at: number }>();
const USERNAME_CACHE_MS = 5 * 60 * 1000;

/**
 * Le nom appartient-il à un compte inscrit ? (pour empêcher un invité de s'en servir)
 * Si l'API ne répond pas, on considère le nom libre : seule la règle « pas deux fois
 * le même nom dans le salon » s'applique alors.
 */
export async function isRegisteredUsername(name: string): Promise<boolean> {
    const key = name.toLowerCase();
    const cached = usernameCache.get(key);
    if (cached && Date.now() - cached.at < USERNAME_CACHE_MS) return cached.taken;

    const result = await postInternalRaw('/usernames/check', { username: name }, 'username-check');
    if (!result.ok) return false;
    try {
        const taken = (JSON.parse(result.text) as { taken?: unknown }).taken === true;
        usernameCache.set(key, { taken, at: Date.now() });
        return taken;
    } catch {
        return false;
    }
}
