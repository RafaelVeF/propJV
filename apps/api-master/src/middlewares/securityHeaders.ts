import type { Request, Response, NextFunction } from 'express';

/**
 * En-têtes de sécurité des réponses de l'API (équivalent minimal de helmet,
 * sans dépendance supplémentaire). L'API ne renvoie que du JSON : on interdit
 * tout chargement de ressource et tout affichage dans un cadre.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('Cache-Control', 'no-store');
    next();
}
