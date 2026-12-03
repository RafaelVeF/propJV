import type { CharacterColorId, VisitProgress, VisitProgressResponse, VisitProgressSaveResponse } from '@prop-hunt/shared';
import { API_ORIGIN, getToken } from './authService';

/**
 * Progression de la visite libre sur le compte du joueur (API /api/visit/progress).
 * Sans connexion, rien n'est envoyé : la visite repart de zéro à chaque fois, comme avant.
 */

async function visitFetch<T>(method: 'GET' | 'PUT' | 'DELETE', body?: unknown, keepalive = false): Promise<T> {
    const token = getToken();
    if (!token) throw new Error('Non connecté');
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    const response = await fetch(`${API_ORIGIN}/api/visit/progress`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        keepalive
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message || `Erreur serveur (${response.status})`);
    return data as T;
}

export function isVisitProgressSaved(): boolean {
    return Boolean(getToken());
}

export async function loadVisitProgress(): Promise<VisitProgress | null> {
    const data = await visitFetch<VisitProgressResponse>('GET');
    return data.progress ?? null;
}

/** keepalive : la requête part même si la page se ferme (sortie de la visite) */
/** Renvoie les skins débloqués par cette sauvegarde (canards trouvés) */
export async function saveVisitProgress(progress: VisitProgress, keepalive = false): Promise<CharacterColorId[]> {
    const data = await visitFetch<VisitProgressSaveResponse>('PUT', progress, keepalive);
    return Array.isArray(data?.newlyUnlockedColors) ? data.newlyUnlockedColors : [];
}

export async function resetVisitProgress(): Promise<void> {
    await visitFetch('DELETE');
}
