import { Request, Response, NextFunction } from 'express';
import { resolveSession, type SessionUser } from '../services/sessions.js';

// On étend l'interface Request d'Express pour y stocker le joueur lu en base
export interface AuthRequest extends Request {
    user?: SessionUser;
}

/**
 * Exige une session valide.
 *
 * L'utilisateur est lu dans la base (user_sessions + users) à chaque requête :
 * le contenu du jeton (userId, username) n'est jamais utilisé pour identifier
 * le joueur.
 */
export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ success: false, message: "Accès non autorisé. Token manquant." });
        return;
    }

    const token = authHeader.slice('Bearer '.length).trim();

    try {
        const user = token ? await resolveSession(token) : null;
        if (!user) {
            res.status(401).json({ success: false, message: "Session invalide ou expirée." });
            return;
        }
        req.user = user;
        next();
    } catch (error) {
        console.error('[Auth] Erreur de lecture de la session :', (error as Error).message);
        res.status(503).json({ success: false, message: "Vérification de la session impossible pour le moment." });
    }
};

/** Exige une session valide ET le drapeau admin_flag en base. */
export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    await requireAuth(req, res, () => {
        if (!req.user?.isAdmin) {
            res.status(403).json({ success: false, message: 'Accès refusé. Droits administrateur requis.' });
            return;
        }
        next();
    });
};
