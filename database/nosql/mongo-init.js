// Script d'initialisation idempotent des collections et index MongoDB (Base : propjv par défaut)
const resolvedDbName = db.getName() && db.getName() !== 'test' ? db.getName() : 'propjv';
const targetDb = db.getSiblingDB(resolvedDbName);
const existingCollections = new Set(targetDb.getCollectionNames());

function ensureCollection(name) {
  if (!existingCollections.has(name)) {
    targetDb.createCollection(name);
    existingCollections.add(name);
  }
}

// 1. Serveurs actifs (GET /api/servers + POST /api/internal/servers/heartbeat)
ensureCollection('active_servers');
targetDb.active_servers.createIndex({ serverId: 1 }, { unique: true });
targetDb.active_servers.createIndex(
  { lastHeartbeat: 1 },
  { expireAfterSeconds: 20 }
);
targetDb.active_servers.createIndex({ status: 1, updatedAt: -1, lastHeartbeat: -1 });

// 2. Télémétrie des parties (POST /api/internal/matches/report + GET /api/stats/*)
ensureCollection('match_telemetry');
targetDb.match_telemetry.createIndex({ matchId: 1 }, { unique: true });
targetDb.match_telemetry.createIndex({ 'players.userId': 1 });
targetDb.match_telemetry.createIndex({ playedAt: -1 });

// 3. Logs serveur (POST /api/internal/servers/log)
ensureCollection('server_logs');
targetDb.server_logs.createIndex({ level: 1, timestamp: -1 });
targetDb.server_logs.createIndex({ serverId: 1, timestamp: -1 });
targetDb.server_logs.createIndex(
  { timestamp: 1 },
  { expireAfterSeconds: 1209600 } // 14 jours (14 * 86400s)
);

print(`Collections et index PropJV initialisés avec succès sur la base "${resolvedDbName}".`);
