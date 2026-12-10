import { Router } from 'express';
import { requireAdmin, type AuthRequest } from '../middlewares/requireAuth.js';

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
