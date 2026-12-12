import { Router } from 'express';
import { requireAdmin, type AuthRequest } from '../middlewares/requireAuth.js';
import { getMongoDb } from '../mongo.js';
import { toAdminInstance } from '../services/instanceMonitoring.js';
import { AdminDataError, browseAdminTable, createAdminRow, deleteAdminRow, getUserDeletionPreview, listAdminAudit, listAdminAuditTables, listAdminTables, updateAdminRow } from '../services/adminData.js';
import { AdminPaletteError, archiveAdminColorSkin, createAdminColorSkin, listAdminColorSkins, updateAdminColorSkin } from '../services/adminColorSkins.js';
import { getAdminDiagnostics } from '../services/adminDiagnostics.js';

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

router.get('/diagnostics', async (_req, res) => {
  res.json(await getAdminDiagnostics());
});

router.get('/palettes', async (_req, res) => {
  try { res.json({ palettes: await listAdminColorSkins() }); }
  catch { res.status(503).json({ message: 'Catalogue de palettes indisponible. Appliquez la migration 005_dynamic_color_palettes.sql.' }); }
});

router.post('/palettes', async (req: AuthRequest, res) => {
  try { res.status(201).json(await createAdminColorSkin(req.body, req.user!.userId)); }
  catch (error) { paletteFailure(res, error); }
});

router.put('/palettes/:id', async (req: AuthRequest, res) => {
  try { res.json(await updateAdminColorSkin(Number(req.params.id), req.body, req.user!.userId)); }
  catch (error) { paletteFailure(res, error); }
});

router.delete('/palettes/:id', async (req: AuthRequest, res) => {
  try { res.json(await archiveAdminColorSkin(Number(req.params.id), req.user!.userId)); }
  catch (error) { paletteFailure(res, error); }
});

const paletteFailure = (res: import('express').Response, error: unknown) => {
  if (error instanceof AdminPaletteError) { res.status(error.status).json({ message: error.message }); return; }
  const code = (error as { code?: string })?.code;
  if (code === 'ER_DUP_ENTRY') { res.status(409).json({ message: 'Ce nom technique existe déjà.' }); return; }
  if (code === 'ER_NO_SUCH_TABLE' || code === 'ER_BAD_FIELD_ERROR') { res.status(503).json({ message: 'Appliquez la migration 005_dynamic_color_palettes.sql pour activer le gestionnaire de palettes.' }); return; }
  if (code === 'ER_ROW_IS_REFERENCED_2' || code === 'ER_NO_REFERENCED_ROW_2') {
    res.status(409).json({ message: 'Cette palette est encore référencée par des données de jeu.' }); return;
  }
  res.status(503).json({ message: 'Enregistrement de la palette indisponible.' });
};

router.get('/data/tables', async (_req, res) => {
  try { res.json({ tables: await listAdminTables() }); }
  catch { res.status(503).json({ message: 'Lecture des tables indisponible.' }); }
});

router.get('/audit/tables', async (_req, res) => {
  try { res.json({ tables: await listAdminAuditTables() }); }
  catch { res.status(503).json({ message: 'Liste des tables indisponible.' }); }
});

router.get('/audit', async (req, res) => {
  try {
    res.json(await listAdminAudit(Number(req.query.page ?? 1),
      typeof req.query.table === 'string' ? req.query.table : '',
      typeof req.query.action === 'string' ? req.query.action : ''));
  } catch (error) { dataFailure(res, error); }
});

router.get('/data/tables/:table', async (req, res) => {
  const table = String(req.params.table ?? '');
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : '';
  const direction = typeof req.query.direction === 'string' ? req.query.direction : 'desc';
  const page = Number(req.query.page ?? 1);
  if (search.length > 100 || sort.length > 100 || !['asc', 'desc'].includes(direction) ||
      !Number.isSafeInteger(page) || page < 1 || page > 2000) {
    res.status(400).json({ message: 'Filtres invalides.' }); return;
  }
  try {
    const data = await browseAdminTable(table, { search, sort, direction, page });
    if (!data) { res.status(404).json({ message: 'Table indisponible.' }); return; }
    res.json(data);
  } catch { res.status(503).json({ message: 'Lecture des données indisponible.' }); }
});

const dataFailure = (res: import('express').Response, error: unknown) => {
  if (error instanceof AdminDataError) { res.status(error.status).json({ message: error.message }); return; }
  const code = (error as { code?: string })?.code;
  if (code === 'ER_NO_SUCH_TABLE' || code === 'ER_TABLEACCESS_DENIED_ERROR') {
    res.status(503).json({ message: 'Journal d’audit indisponible : appliquez la migration 002 et vérifiez les droits TiDB.' }); return;
  }
  if (code === 'ER_DUP_ENTRY') { res.status(409).json({ message: 'Cette valeur existe déjà.' }); return; }
  if (code === 'ER_NO_REFERENCED_ROW_2' || code === 'ER_ROW_IS_REFERENCED_2') {
    res.status(409).json({ message: 'Cette opération contredit une référence existante.' }); return;
  }
  res.status(503).json({ message: 'Opération indisponible. Aucune autre action nécessaire.' });
};

router.post('/data/tables/:table/rows', async (req: AuthRequest, res) => {
  try { res.status(201).json(await createAdminRow(String(req.params.table), req.body?.fields, req.user!)); }
  catch (error) { dataFailure(res, error); }
});

router.patch('/data/tables/:table/rows', async (req: AuthRequest, res) => {
  try { res.json(await updateAdminRow(String(req.params.table), req.body?.key, req.body?.fields, req.user!, req.body?.version)); }
  catch (error) { dataFailure(res, error); }
});

router.post('/data/tables/users/rows/deletion-preview', async (req: AuthRequest, res) => {
  try { res.json(await getUserDeletionPreview(req.body?.key, req.body?.version, req.user!)); }
  catch (error) { dataFailure(res, error); }
});

router.delete('/data/tables/:table/rows', async (req: AuthRequest, res) => {
  try { res.json(await deleteAdminRow(String(req.params.table), req.body?.key, req.body?.version, req.user!)); }
  catch (error) { dataFailure(res, error); }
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
