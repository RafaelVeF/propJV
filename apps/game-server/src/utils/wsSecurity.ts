/** Lit la liste WS_ALLOWED_ORIGINS (séparée par des virgules). */
export function parseAllowedOrigins(raw: string | undefined): string[] {
    return (raw ?? '')
        .split(',')
        .map(o => o.trim().replace(/\/+$/, '').toLowerCase())
        .filter(Boolean);
}

/**
 * Une page web ne peut ouvrir une connexion au jeu que depuis une origine autorisée.
 * - Liste vide : tout est accepté (développement).
 * - Pas d'en-tête Origin : client hors navigateur (tests, outils) ; il ne peut pas
 *   profiter de la session d'un joueur, on l'accepte.
 */
export function isOriginAllowed(origin: string | undefined, allowed: string[]): boolean {
    if (allowed.length === 0) return true;
    if (!origin) return true;
    return allowed.includes(origin.trim().replace(/\/+$/, '').toLowerCase());
}
