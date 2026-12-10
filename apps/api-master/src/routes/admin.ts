import { Router } from 'express';
import { requireAdmin, type AuthRequest } from '../middlewares/requireAuth.js';
import { getMongoDb } from '../mongo.js';
import { toAdminInstance } from '../services/instanceMonitoring.js';

const router: Router = Router();

// Every present and future admin endpoint passes through the same DB-backed guard.
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
router.use(requireAdmin);

router.get('/session', (req: AuthRequest, res) => {
  res.json({ success: true, user: { username: req.user!.username } });
});

export default router;

router.get('/instances', async (_req, res) => {
  try {
    const db = await getMongoDb();
    const projection = { serverId: 1, name: 1, status: 1, playersCount: 1, updatedAt: 1, metrics: 1, metricHistory: 1 };
    const [stored, legacy] = await Promise.all(['admin_instances', 'active_servers'].map(collection =>
      db.collection(collection).find({}, { projection }).sort({ updatedAt: -1 }).limit(101).maxTimeMS(3000).toArray()));
    const merged = new Map(legacy.map(doc => [String(doc.serverId), doc]));
    stored.forEach(doc => merged.set(String(doc.serverId), doc));
    const docs = [...merged.values()].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    const now = Date.now();
    res.json({ instances: docs.slice(0, 100).map(doc => toAdminInstance(doc, now)), generatedAt: new Date(now).toISOString(), truncated: docs.length > 100 });
  } catch {
    res.status(503).json({ success: false, message: 'La supervision est indisponible. Réessayez dans quelques instants.' });
  }
});
