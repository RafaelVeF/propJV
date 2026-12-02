import { createLocalAchievementStore } from '../game/tour/QuestTracker';
import { reportVisitAchievements } from './achievementsService';
import { getToken } from './authService';

/**
 * Les succès de la visite libre sont débloqués hors ligne (localStorage). Dès que le joueur est
 * connecté, on les envoie au serveur pour qu'ils apparaissent dans le menu Succès (catégorie Visite)
 * et que leurs récompenses puissent être réclamées. L'envoi est idempotent : un succès déjà
 * enregistré est simplement ignoré par le serveur.
 */
let pending: Promise<string[]> | null = null;

export function syncVisitAchievements(): Promise<string[]> {
    if (!getToken()) return Promise.resolve([]);
    const ids = createLocalAchievementStore().load();
    if (ids.length === 0) return Promise.resolve([]);
    if (pending) return pending;
    pending = reportVisitAchievements(ids)
        .then((res) => res.newlyUnlocked ?? [])
        .catch((err: unknown) => {
            console.warn('[Succès] Envoi des succès de visite impossible :', (err as Error).message);
            return [];
        })
        .finally(() => {
            pending = null;
        });
    return pending;
}
