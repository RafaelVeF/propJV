import type { Request, Response, NextFunction } from 'express';

/**
 * Cache mémoire très court pour une route GET publique sans paramètre.
 *
 * Évite qu'un visiteur (ou un script) déclenche à chaque appel les mêmes requêtes coûteuses
 * sur TiDB / MongoDB. Une seule réponse est gardée, et seulement si elle est un succès (200) :
 * la chaîne de requête n'entre pas dans la clé, donc impossible de remplir la mémoire en
 * variant l'URL. `clear()` vide le cache (à appeler après une modification des données).
 */
export function shortCache(ttlMs: number) {
    let entry: { expiresAt: number; body: unknown } | null = null;

    const middleware = (req: Request, res: Response, next: NextFunction): void => {
        if (req.method !== 'GET') {
            next();
            return;
        }
        if (entry && entry.expiresAt > Date.now()) {
            res.setHeader('Cache-Control', 'no-store');
            res.json(entry.body);
            return;
        }
        const sendJson = res.json.bind(res);
        res.json = ((body?: unknown) => {
            if (res.statusCode === 200) {
                entry = { expiresAt: Date.now() + ttlMs, body };
            }
            return sendJson(body);
        }) as Response['json'];
        next();
    };

    return Object.assign(middleware, { clear: () => { entry = null; } });
}
