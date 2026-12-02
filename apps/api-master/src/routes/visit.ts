import { Router, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../db.js';
import { requireAuth, AuthRequest } from '../middlewares/requireAuth.js';
import { parseStoredVisitProgress, sanitizeVisitProgress } from '../services/visitProgressLogic.js';
import type { VisitProgressResponse } from '@prop-hunt/shared';

/**
 * Progression de la visite libre (JPO) sur le compte du joueur :
 * GET    /api/visit/progress  → progression enregistrée (null si aucune)
 * PUT    /api/visit/progress  → enregistre { flags, visited }
 * DELETE /api/visit/progress  → réinitialise (PNJ du bureau 7)
 */
const router: Router = Router();

interface ProgressRow extends RowDataPacket {
  progress: unknown;
}

function currentUserId(req: AuthRequest): number | null {
  const userId = Number((req.user as any)?.userId);
  return userId && !Number.isNaN(userId) ? userId : null;
}

router.get('/progress', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = currentUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
    return;
  }
  try {
    const [rows] = await pool.query<ProgressRow[]>(
      'SELECT progress FROM users_visit_progress WHERE user_id = ? LIMIT 1',
      [userId]
    );
    const response: VisitProgressResponse = {
      success: true,
      progress: rows[0] ? parseStoredVisitProgress(rows[0].progress) : null
    };
    res.json(response);
  } catch (error) {
    console.error('Erreur GET /visit/progress :', error);
    res.status(500).json({ success: false, message: 'Erreur interne lors de la lecture de la progression.' });
  }
});

router.put('/progress', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = currentUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
    return;
  }
  const progress = sanitizeVisitProgress(req.body);
  if (!progress) {
    res.status(400).json({ success: false, message: 'Progression de visite invalide.' });
    return;
  }
  try {
    await pool.query(
      `INSERT INTO users_visit_progress (user_id, progress) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE progress = VALUES(progress)`,
      [userId, JSON.stringify(progress)]
    );
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur PUT /visit/progress :', error);
    res.status(500).json({ success: false, message: "Erreur interne lors de l'enregistrement de la progression." });
  }
});

router.delete('/progress', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = currentUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
    return;
  }
  try {
    await pool.query('DELETE FROM users_visit_progress WHERE user_id = ?', [userId]);
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur DELETE /visit/progress :', error);
    res.status(500).json({ success: false, message: 'Erreur interne lors de la réinitialisation de la progression.' });
  }
});

export default router;
