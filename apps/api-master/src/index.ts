import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { GAME_NAME } from '@prop-hunt/shared';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import friendsRoutes from './routes/friends.js';
import achievementsRoutes from './routes/achievements.js';
import internalRoutes from './routes/internal.js';
import statsRoutes from './routes/stats.js';
import serversRoutes from './routes/servers.js';
import visitRoutes from './routes/visit.js';
import shopRoutes from './routes/shop.js';
import lockerRoutes from './routes/locker.js';
import paletteRoutes from './routes/palettes.js';
import { pool } from './db.js';
import { initMongo } from './mongo.js';
import { getInternalApiSecret, getJwtSecret, MissingSecretError } from './config/secrets.js';
import { assertSecurityMigrationApplied } from './services/sessions.js';
import { securityHeaders } from './middlewares/securityHeaders.js';
import { shortCache } from './middlewares/shortCache.js';

dotenv.config();

// Secrets obligatoires : sans eux, le service refuse de démarrer
try {
  getJwtSecret();
  getInternalApiSecret();
} catch (error) {
  if (error instanceof MissingSecretError) {
    console.error(`[Sécurité] ${error.message}`);
    process.exit(1);
  }
  throw error;
}

const app = express();
const PORT = process.env.PORT || 3000;
const allowedOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:5174')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

// nginx tourne sur la même machine : on lui fait confiance pour l'adresse IP du client
// (nécessaire pour que les limites de tentatives comptent par joueur et non pour tout le monde)
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '1mb' }));

// Limite générale par adresse IP sur toute l'API (en plus des limites plus strictes de
// connexion / inscription / amis) : empêche un script de marteler la base de données.
// Les routes internes (serveur de jeu, protégées par secret) et la supervision n'en ont pas.
app.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.path.startsWith('/api/internal') || req.path === '/health' || req.path === '/api/health',
  message: { success: false, message: 'Trop de requêtes, réessayez dans une minute.' }
}));

// Routes montées APRÈS la limite générale (sinon elles n'étaient pas limitées).
// Le catalogue de palettes est public : réponse gardée 30 s en mémoire, et vidée dès que
// l'administration crée, modifie ou archive une palette.
const palettesCache = shortCache(30 * 1000);
app.use('/api/admin/palettes', (req, res, next) => {
  if (req.method !== 'GET') {
    res.on('finish', () => { if (res.statusCode < 400) palettesCache.clear(); });
  }
  next();
});
app.use('/api/admin', adminRoutes);
app.use('/api/palettes', palettesCache, paletteRoutes);

// Statistiques communautaires : publiques et coûteuses (classements, agrégations MongoDB)
app.use('/api/stats/global', shortCache(60 * 1000));

// Activation des routes d'authentification (/auth et /api/auth pour compatibilité)
app.use('/auth', authRoutes);
app.use('/api/auth', authRoutes);

// Activation des routes d'amis (/friends et /api/friends pour compatibilité)
app.use('/friends', friendsRoutes);
app.use('/api/friends', friendsRoutes);

// Activation des routes de gestion des succès (/achievements et /api/achievements)
app.use('/achievements', achievementsRoutes);
app.use('/api/achievements', achievementsRoutes);

// Progression de la visite libre (JPO) sur le compte du joueur
app.use('/api/visit', visitRoutes);

// Routes internes sécurisées (game-server -> api-master)
app.use('/api/internal', internalRoutes);

// Activation des routes de statistiques
app.use('/api/stats', statsRoutes);

// Activation de la boutique (/shop et /api/shop)
app.use('/shop', shopRoutes);
app.use('/api/shop', shopRoutes);

// Activation du casier et équipement (/locker et /api/locker)
app.use('/locker', lockerRoutes);
app.use('/api/locker', lockerRoutes);

// Activation de la route publique des serveurs actifs (MongoDB active_servers)
app.use('/servers', serversRoutes);
app.use('/api/servers', serversRoutes);

// Test des connexions aux bases de données au démarrage
pool.getConnection()
  .then(async connection => {
    console.log("[TiDB] Connecté avec succès à TiDB !");
    connection.release();
    try {
      await assertSecurityMigrationApplied();
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'ER_NO_SUCH_TABLE' || code === 'ER_BAD_FIELD_ERROR') {
        console.error("[Sécurité] Migration manquante : exécutez database/sql/migrations/001_securite.sql sur TiDB, puis relancez l'API.");
        process.exit(1);
      }
      console.error("[TiDB] Vérification de la migration 001 impossible :", (err as Error).message);
    }
  })
  .catch(err => {
    console.error("[TiDB] Erreur de connexion à TiDB :", err.message);
  });

void initMongo();

// Supervision : /health (et /api/health, joignable à travers nginx).
// "ok" seulement si la base TiDB répond : un processus vivant mais sans base ne sert à rien.
app.get(['/health', '/api/health'], async (_req, res) => {
  let database: 'ok' | 'down' = 'down';
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    database = 'ok';
  } catch {
    database = 'down';
  }
  res.status(database === 'ok' ? 200 : 503).json({
    status: database === 'ok' ? 'ok' : 'degraded',
    app: GAME_NAME,
    service: 'api-master',
    database,
    uptimeSec: Math.round(process.uptime()),
  });
});

app.listen(PORT, () => {
  console.log(`[API Master] Running on http://localhost:${PORT} (${GAME_NAME})`);
});
