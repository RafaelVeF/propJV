import { WebSocketServer, WebSocket } from 'ws';
import http from 'node:http';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
    MessageType,
    PlayerRole,
    normalizeCharacterColorId,
    normalizeCharacterHatId,
    type CharacterColorId,
    type CharacterHatId,
    type Player,
    type NetworkMessage,
    type PlayerMovePayload,
    type TransformPropPayload,
    type PropLockPayload,
    type PropPrecisionModePayload,
    PRECISION_MODE_SPEED_MULTIPLIER,
    type PropCloneData,
    type PropCloneDestroyedPayload,
    type PropCloneSpawnedPayload,
    type PropCloneStatePayload,
    PROP_CLONE_MAX_DEPLOYED,
    findPickupableClone,
    type PropWhistlePayload,
    type HunterEmotePayload,
    type HunterEmoteDefinition,
    DEFAULT_HUNTER_EMOTES,
    type HunterShootPayload,
    type HunterZapAimPayload,
    type CreateRoomPayload,
    type JoinRoomPayload,
    type RoomSettingsPayload,
    type RoomSettingsUpdatedPayload,
    type RoomVisibility,
    type PublicRoomInfo,
    type RoomsListPayload,
    type ShotFiredPayload,
    type GrenadeExplodedPayload,
    type MineExplodedPayload,
    type MineRemovedPayload,
    type ZapStatePayload,
    type PlayerDiedPayload,
    type PlayerHitPayload,
    type RoundStartPayload,
    type SpectatorPlayer,
    type KickPlayerPayload,
    Rectangle,
    DEFAULT_PROPS,
    GAMEPLAY_CONFIG,
    GamePhase,
    WeaponType,
    WEAPONS,
    isAlive,
    isHumanPropName,
    parseDecorLayout,
    pickRoomVariants,
    getDecorObjects,
    getDecorColliders,
    getDecorSolidColliders,
    getDecorTableColliders,
    findSubMap,
    getDefaultSubMapName,
    findCatalogProp,
    buildPropCatalog,
    type DecorLayout,
    type MapLayoutPayload,
    type MapVoteCastPayload,
    type MapVoteOption,
    PLAYABLE_MAPS,
    DEFAULT_MAP_ID,
    getMapInternalName,
    MAP_VOTE_DURATION_SECONDS,
    MAP_VOTE_REVEAL_MS,
    MAP_VOTE_SHOW_CHOSEN_MS,
    MAP_LOAD_TIMEOUT_MS,
    type MapLoadedPayload,
    buildMapVoteOptions,
    countMapVotes,
    resolveMapVote,
    type SpawnPoint
} from '@prop-hunt/shared';
import { GameLoop } from './GameLoop.js';
import { InstanceMonitor } from './systems/instanceMonitor.js';
const instanceMonitor = new InstanceMonitor();
import { handleChatMessage } from './systems/chat.js';
import { AbuseCounter, ConnectionLimiter, readPositiveIntEnv, TokenBucket, WS_RATE_LIMITS } from './systems/rateLimit.js';
import { updatePlayerPosition } from './systems/movement.js';
import { findFittingVariant } from './systems/propFit.js';
import { parseTiledCollisions } from './utils/mapLoader.js';
import { makeGuestNameUnique, resolvePlayerName, sanitizeGuestName } from './utils/playerIdentity.js';
import { fetchAuthenticatedPlayerIdentity } from './services/playerIdentityService.js';
import { GAME_CONFIG } from './config/game.js';
import { DEFAULT_MAP_CONFIG, getHunterWaitingPoint, getMapConfig } from './config/maps.js';
import { RoundManager } from './RoundManager.js';
import {
    HunterArsenal,
    resolvePistolShot,
    resolveMeleeHit,
    resolveZapBeam,
    computeGrenadeLanding,
    computeMineLanding,
    shouldMineDetonate,
    findPickableMine,
    resolveExplosion,
    explosionHitsDecorProp,
    getAttackOrigin
} from './systems/combat.js';
import { canDeployPropClone, nextPropCloneCooldown } from './systems/clone.js';
import {
    MatchTelemetryTracker,
    type TelemetryInitPlayer,
    type WinningTeam
} from './systems/telemetryTracker.js';
import {
    sendServerHeartbeat,
    sendServerLog,
    sendMatchReport,
    flushPendingReports,
    isRegisteredUsername
} from './services/internalApiClient.js';
import { isOriginAllowed, parseAllowedOrigins } from './utils/wsSecurity.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

// Chargement de secours des variables d'environnement depuis apps/api-master/.env si absent (développement local)
if (!process.env.INTERNAL_API_SECRET?.trim()) {
    dotenv.config({ path: path.resolve(__dirname, '../../api-master/.env') });
}

// Le serveur de jeu n'a plus besoin de JWT_SECRET : il ne vérifie plus les jetons lui-même,
// il demande à l'API qui lit la session en base. Seul le secret interne reste obligatoire.
if ((process.env.INTERNAL_API_SECRET?.trim().length ?? 0) < 32) {
    console.error('[GameServer] INTERNAL_API_SECRET manquant ou trop court (32 caractères minimum). Arrêt.');
    process.exit(1);
}

const SERVER_PORT = Number(process.env.PORT) || 8080;
const SERVER_ID = process.env.SERVER_ID?.trim() || 'srv-local-01';
const SERVER_NAME = process.env.SERVER_NAME?.trim() || 'Serveur Local #1 - FR';
const SERVER_HOST = process.env.SERVER_HOST?.trim() || 'localhost';
/** Carte par défaut (salons qui n'ont pas encore voté, Freeplay, heartbeat) */
const CURRENT_MAP = DEFAULT_MAP_ID;
const MAX_PLAYERS = 32;
const MAX_ROOM_PLAYERS = 12;

/** Taille maximale d'un message WebSocket (le plus gros message client fait quelques centaines d'octets) */
const WS_MAX_PAYLOAD_BYTES = 64 * 1024;
/** Origines web autorisées à ouvrir une connexion (ex. https://propjv.exemple.fr). Vide = toutes, avec un avertissement. */
const WS_ALLOWED_ORIGINS = parseAllowedOrigins(process.env.WS_ALLOWED_ORIGINS);
if (WS_ALLOWED_ORIGINS.length === 0) {
    console.warn('[GameServer] WS_ALLOWED_ORIGINS non défini : toutes les origines sont acceptées (à définir en production).');
}

// Serveur HTTP partagé : /health pour la supervision, et le WebSocket du jeu sur le même port
const httpServer = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url?.split('?')[0] === '/health') {
        let activeMatches = 0;
        rooms.forEach((room) => {
            const phase = room.roundManager.getPhase();
            if (phase === GamePhase.HIDING || phase === GamePhase.HUNTING) activeMatches += 1;
        });
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({
            status: 'ok',
            service: 'game-server',
            serverId: SERVER_ID,
            players: clients.size,
            rooms: rooms.size,
            activeMatches,
            uptimeSec: Math.round(process.uptime())
        }));
        return;
    }
    res.writeHead(426, { 'Content-Type': 'text/plain' });
    res.end('Connexion WebSocket attendue.');
});

/**
 * Connexions simultanées : au total et par adresse IP (un seul ordinateur ne peut pas
 * ouvrir des centaines de connexions pour saturer le serveur).
 */
const connectionLimiter = new ConnectionLimiter(
    readPositiveIntEnv(process.env.WS_MAX_CONNECTIONS, 200),
    readPositiveIntEnv(process.env.WS_MAX_CONNECTIONS_PER_IP, 20)
);

/** Adresse IP du client, sans le préfixe IPv4 dans IPv6 (::ffff:) */
function getClientIp(req: http.IncomingMessage): string {
    const raw = req.socket.remoteAddress ?? 'inconnue';
    return raw.startsWith('::ffff:') ? raw.slice('::ffff:'.length) : raw;
}

/** Messages qui créent un salon et appellent l'API (vérification du jeton) : limités plus fortement */
const ROOM_MESSAGE_TYPES = new Set<string>([MessageType.CREATE_ROOM, MessageType.JOIN_ROOM]);

const wss = new WebSocketServer({
    server: httpServer,
    maxPayload: WS_MAX_PAYLOAD_BYTES,
    verifyClient: (info: { origin?: string }) => isOriginAllowed(info.origin, WS_ALLOWED_ORIGINS)
});
httpServer.listen(SERVER_PORT, () => {
    console.log(`[GameServer] Serveur WebSocket (${SERVER_ID}) démarré sur le port ${SERVER_PORT} (supervision : /health)`);
});

// Suivi des clients connectés (ID attribué dès la connexion, mais sans salon par défaut)
const clients = new Map<WebSocket, string>();            // ws -> playerId
const clientRooms = new Map<WebSocket, string>();        // ws -> roomKey (uniquement si dans un salon)
const clientNames = new Map<string, string>();           // playerId -> name
const clientUserIds = new Map<string, number | null>();         // playerId -> userId SQL (null si invité)
const clientHunterColors = new Map<string, CharacterColorId>(); // playerId -> couleur Hunter active
const clientPropColors = new Map<string, CharacterColorId>();   // playerId -> couleur Prop (Canard) active
const clientDroneColors = new Map<string, CharacterColorId>();  // playerId -> couleur Drone Hunter active
const clientHunterHats = new Map<string, CharacterHatId>();     // playerId -> chapeau Hunter actif
const clientPropHats = new Map<string, CharacterHatId>();       // playerId -> chapeau Prop actif
const lastSpeedAnomalyLog = new Map<string, number>();          // playerId -> timestamp dernier log WARN

/**
 * Identité d'un joueur : demandée à l'API, qui retrouve la session en base.
 * Le serveur de jeu ne lit jamais le contenu du jeton lui-même. Si l'API ne
 * répond pas, le joueur est traité en invité (pas de stats, pas de pièces) :
 * on ne fait jamais confiance à un jeton non vérifié par la base.
 */
async function resolvePlayerAuth(
    token?: string | null
): Promise<{
    userId: number | null;
    username?: string;
    hunterColor?: CharacterColorId;
    propColor?: CharacterColorId;
    droneColor?: CharacterColorId;
    hunterHat?: CharacterHatId;
    propHat?: CharacterHatId;
}> {
    if (typeof token !== 'string' || !token.trim()) return { userId: null };

    const apiOrigin = process.env.API_ORIGIN?.trim()
        || process.env.API_MASTER_URL?.trim()
        || 'http://localhost:3000';
    const databaseIdentity = await fetchAuthenticatedPlayerIdentity(token, apiOrigin);
    return databaseIdentity ?? { userId: null };
}

async function refreshClientIdentity(
    playerId: string,
    token?: string | null
): Promise<void> {
    const auth = await resolvePlayerAuth(token);
    clientUserIds.set(playerId, auth.userId);
    clientNames.set(playerId, auth.username || `Player_${playerId.substring(0, 4)}`);
    const useAccountPrefs = auth.userId !== null;
    // Les invités n'ont accès qu'aux couleurs de base et sans équipement.
    clientHunterColors.set(playerId, useAccountPrefs ? (auth.hunterColor ?? 'base') : 'base');
    clientPropColors.set(playerId, useAccountPrefs ? (auth.propColor ?? 'base') : 'base');
    clientDroneColors.set(playerId, useAccountPrefs ? (auth.droneColor ?? 'base') : 'base');
    clientHunterHats.set(playerId, useAccountPrefs ? (auth.hunterHat ?? 'none') : 'none');
    clientPropHats.set(playerId, useAccountPrefs ? (auth.propHat ?? 'none') : 'none');
}

function getNearestSeekerDistance(room: GameRoom, origin: { x: number; y: number }): number | null {
    let minDist: number | null = null;
    room.players.forEach((p) => {
        if (p.role === PlayerRole.HUNTER && isAlive(p)) {
            const d = Math.hypot(p.x - origin.x, p.y - origin.y);
            if (minDist === null || d < minDist) {
                minDist = d;
            }
        }
    });
    return minDist !== null ? Math.round(minDist) : null;
}

interface GameRoom {
    key: string;
    isFreeplay: boolean;
    roomName: string;
    maxPlayers: number;
    visibility: RoomVisibility;
    roundManager: RoundManager;
    telemetryTracker: MatchTelemetryTracker;
    players: Map<string, Player>;
    playerInputs: Map<string, { vx: number; vy: number }>;
    playerRegenTimers: Map<string, number>;
    /** Joueurs en mode God (0 dégât, traverse les obstacles) */
    godPlayers: Set<string>;
    /** Moment de la journée figé par l'hôte (/daytime), null = cycle normal */
    frozenDayTime: number | null;
    /** Vitesse du cycle jour/nuit choisie par l'hôte (/timespeed), 1 = normale */
    dayTimeSpeed: number;
    /** Multiplicateurs de vitesse personnalisés (/speed) */
    playerSpeeds: Map<string, number>;
    /** Armes de chaque chasseur (munitions, délais), recréées à chaque manche */
    arsenals: Map<string, HunterArsenal>;
    /** Grenades lancées qui n'ont pas encore explosé */
    pendingGrenades: PendingGrenade[];
    /** Faisceaux Zap continus actuellement actifs par chasseur */
    activeZaps: Map<string, ActiveZap>;
    /** Mines posées sur la carte */
    activeMines: ActiveMine[];
    /** Clones (leurres) posés par les Props */
    activeClones: Map<string, PropCloneData>;
    /** Cooldown de pose de clone par joueur (timestamp nextAvailableAt) */
    propCloneCooldowns: Map<string, number>;
    /** Disposition de la manche : variante tirée pour chaque salle + sous-carte jouée */
    decor: MapLayoutPayload;
    /** Carte jouée (choisie par le vote) */
    mapId: string;
    /** Sous-carte jouée (null = toute la carte sans fermeture) */
    subMapName: string | null;
    /** Vote de carte en cours pendant le compte à rebours (null hors vote) */
    vote: {
        options: MapVoteOption[];
        votes: Map<string, string>;
        open: boolean;
        /** Après le vote : fin du vote, joueurs ayant chargé la carte, minuteur de lancement */
        closedAt: number;
        loaded: Set<string>;
        startTimer: ReturnType<typeof setInterval> | null;
    } | null;
    /** Rectangles de collision (pied) des objets de décor : ils bloquent les déplacements */
    decorColliders: Rectangle[];
    /** Les mêmes sans les tables : ce qui bloque un joueur transformé en siège (il se range contre les tables) */
    decorSolidColliders: Rectangle[];
    /** Tables seules */
    decorTableColliders: Rectangle[];
    /** Murs de la carte + fermetures de la sous-carte jouée */
    movementObstacles: Rectangle[];
    /** Compteur de tests de collision effectués sur le dernier tick */
    lastTickCollisionChecks: number;
    /** Active ou désactive la grille spatiale (pour le benchmark avant/après) */
    useSpatialGrid: boolean;
    /**
     * Chasseurs en salle d'attente pendant la cachette, avec le point d'apparition
     * qu'ils rejoignent au début de la chasse
     */
    waitingHunters: Map<string, SpawnPoint>;
}

interface PendingGrenade {
    id: string;
    hunterId: string;
    x: number;
    y: number;
    explodeAt: number;
}

interface ActiveZap {
    hunterId: string;
    aimX: number;
    aimY: number;
    endsAt: number;
    damageAcc: number;
    lastHitId: string | null;
    hitAnyProp: boolean;
    hitAnyDecorProp: boolean;
    hitAnyClone: boolean;
}

interface ActiveMine {
    id: string;
    hunterId: string;
    x: number;
    y: number;
    armedAt: number;
}

const rooms = new Map<string, GameRoom>();

// Coordonnées de spawn autoritaires (utilisées si la sous-carte n'en définit pas)
const SPAWN_HUNTER = { x: 250, y: 250 };
const SPAWN_PROP = { x: 600, y: 600 };

/** Point d'apparition d'un rôle : un des spawns de la sous-carte jouée, sinon le point par défaut */
function getSpawnPoint(room: GameRoom, role: PlayerRole.HUNTER | PlayerRole.PROP): SpawnPoint {
    const subMap = findSubMap(getRoomMap(room).layout.subMaps, room.subMapName);
    const candidates = role === PlayerRole.HUNTER ? subMap?.spawns.hunter : subMap?.spawns.prop;
    if (candidates && candidates.length > 0) {
        return candidates[randomInt(candidates.length)];
    }
    return role === PlayerRole.HUNTER ? SPAWN_HUNTER : SPAWN_PROP;
}

/**
 * Début de la chasse : les chasseurs quittent la salle d'attente pour leur point d'apparition.
 * Un joueur passé prop entre-temps (/swap) rejoint un point d'apparition de prop.
 */
function releaseWaitingHunters(room: GameRoom): void {
    room.waitingHunters.forEach((spawn, playerId) => {
        const p = room.players.get(playerId);
        if (!p || p.role === PlayerRole.SPECTATOR) return;
        const target = p.role === PlayerRole.HUNTER ? spawn : getSpawnPoint(room, PlayerRole.PROP);
        p.x = target.x;
        p.y = target.y;
        room.playerInputs.set(playerId, { vx: 0, vy: 0 });
    });
    room.waitingHunters.clear();
}

function broadcastToRoom(roomKey: string, message: NetworkMessage, excludeWs?: WebSocket) {
    const dataString = JSON.stringify(message);
    clients.forEach((_, clientWs) => {
        if (
            clientWs !== excludeWs &&
            clientRooms.get(clientWs) === roomKey &&
            clientWs.readyState === WebSocket.OPEN
        ) {
            clientWs.send(dataString);
        }
    });
}

/** Diffuse un message de chat aux joueurs ayant le même rôle dans une manche. */
function broadcastToPlayersWithRole(
    roomKey: string,
    players: Map<string, Player>,
    role: PlayerRole,
    message: NetworkMessage
) {
    const dataString = JSON.stringify(message);
    clients.forEach((playerId, clientWs) => {
        if (
            clientRooms.get(clientWs) === roomKey &&
            clientWs.readyState === WebSocket.OPEN &&
            players.get(playerId)?.role === role
        ) {
            clientWs.send(dataString);
        }
    });
}

/** Envoie un message à un seul joueur d'un salon */
function sendToPlayer(roomKey: string, playerId: string, message: NetworkMessage) {
    const dataString = JSON.stringify(message);
    clients.forEach((clientPlayerId, clientWs) => {
        if (
            clientPlayerId === playerId &&
            clientRooms.get(clientWs) === roomKey &&
            clientWs.readyState === WebSocket.OPEN
        ) {
            clientWs.send(dataString);
        }
    });
}

/**
 * Recrée l'état "en jeu" d'un joueur pour une nouvelle manche (ou le retour au salon).
 * Indispensable car un joueur mort a été remplacé par un SpectatorPlayer sans prop.
 */
function buildRoundPlayer(
    previous: Player,
    role: PlayerRole.HUNTER | PlayerRole.PROP,
    spawn: { x: number; y: number },
    seekerMaxHp: number = GAME_CONFIG.SEEKER_DEFAULT_MAX_HP
): Player {
    const base = {
        id: previous.id,
        name: previous.name,
        x: spawn.x,
        y: spawn.y,
        lastHitTimestamp: 0,
        hunterColor: previous.hunterColor ?? clientHunterColors.get(previous.id) ?? 'base',
        propColor: previous.propColor ?? clientPropColors.get(previous.id) ?? 'base',
        droneColor: previous.droneColor ?? clientDroneColors.get(previous.id) ?? 'base',
        hunterHat: previous.hunterHat ?? clientHunterHats.get(previous.id) ?? 'none',
        propHat: previous.propHat ?? clientPropHats.get(previous.id) ?? 'none'
    };
    if (role === PlayerRole.HUNTER) {
        return {
            ...base,
            role: PlayerRole.HUNTER,
            health: seekerMaxHp,
            maxHealth: seekerMaxHp,
            ammo: WEAPONS[WeaponType.PISTOL].magazineSize
        };
    }
    // Les props commencent chaque manche sous forme humaine
    const humanProp = DEFAULT_PROPS[0];
    return {
        ...base,
        role: PlayerRole.PROP,
        health: humanProp.health,
        maxHealth: humanProp.health,
        isLocked: false,
        isPrecisionMode: false,
        currentProp: humanProp,
        variantIndex: 0,
        currentSpriteKey: humanProp.internalName
    };
}

function stopHunterZap(room: GameRoom, hunterId: string) {
    if (!room.activeZaps.delete(hunterId)) return;
    broadcastToRoom(room.key, {
        type: MessageType.ZAP_STATE,
        payload: {
            hunterId,
            active: false,
            originX: 0,
            originY: 0,
            impactX: 0,
            impactY: 0
        } satisfies ZapStatePayload
    });
}

function clearRoomCombatEntities(room: GameRoom) {
    room.pendingGrenades = [];
    room.activeMines = [];
    room.activeClones.clear();
    room.propCloneCooldowns.clear();
    Array.from(room.activeZaps.keys()).forEach(id => stopHunterZap(room, id));
}

function removeHunterMines(room: GameRoom, hunterId: string) {
    room.activeMines = room.activeMines.filter(m => m.hunterId !== hunterId);
}

function countHunterMines(room: GameRoom, hunterId: string): number {
    return room.activeMines.reduce((acc, m) => acc + (m.hunterId === hunterId ? 1 : 0), 0);
}

function countPlayerClones(room: GameRoom, ownerId: string): number {
    let count = 0;
    room.activeClones.forEach((clone) => {
        if (clone.ownerId === ownerId) count += 1;
    });
    return count;
}

function sendPropCloneState(room: GameRoom, playerId: string, now: number = Date.now()) {
    const nextAt = room.propCloneCooldowns.get(playerId) ?? 0;
    sendToPlayer(room.key, playerId, {
        type: MessageType.PROP_CLONE_STATE,
        payload: {
            deployedCount: countPlayerClones(room, playerId),
            maxDeployed: PROP_CLONE_MAX_DEPLOYED,
            cooldownRemainingMs: Math.max(0, nextAt - now)
        } satisfies PropCloneStatePayload
    });
}

function destroyPropClone(room: GameRoom, cloneId: string, now: number = Date.now()) {
    const clone = room.activeClones.get(cloneId);
    if (!clone) return;
    room.activeClones.delete(cloneId);
    broadcastToRoom(room.key, {
        type: MessageType.PROP_CLONE_DESTROYED,
        payload: {
            cloneId,
            ownerId: clone.ownerId,
            x: clone.x,
            y: clone.y
        } satisfies PropCloneDestroyedPayload
    });
    sendPropCloneState(room, clone.ownerId, now);
}

function removePlayerClones(room: GameRoom, ownerId: string, now: number = Date.now()) {
    const ids: string[] = [];
    room.activeClones.forEach((clone, id) => {
        if (clone.ownerId === ownerId) ids.push(id);
    });
    ids.forEach((id) => destroyPropClone(room, id, now));
}

function sendWeaponState(room: GameRoom, hunterId: string, now: number = Date.now()) {
    const arsenal = room.arsenals.get(hunterId);
    if (!arsenal) return;
    arsenal.setDeployedMines(countHunterMines(room, hunterId));
    sendToPlayer(room.key, hunterId, {
        type: MessageType.WEAPON_STATE,
        payload: arsenal.getState(now)
    });
}

/**
 * Tire une nouvelle disposition des objets de décor pour le salon (une variante par salle)
 * et l'envoie à tous ses joueurs.
 */
function rollDecor(room: GameRoom) {
    const map = getRoomMap(room);
    const subMap = findSubMap(map.layout.subMaps, room.subMapName);
    const roomVariants = pickRoomVariants(map.layout, secureRandom);
    const objects = getDecorObjects(map.layout, roomVariants);
    room.decor = { mapId: map.id, roomVariants, subMap: subMap?.name ?? null };
    room.decorColliders = getDecorColliders(objects);
    room.decorSolidColliders = getDecorSolidColliders(objects);
    room.decorTableColliders = getDecorTableColliders(objects);
    room.movementObstacles = subMap && subMap.closures.length > 0 ? map.obstacles.concat(subMap.closures) : map.obstacles;
    const summary = Object.entries(roomVariants).map(([name, v]) => `${name}=V${v}`).join(', ');
    if (summary) {
        console.log(`[GameServer][${room.key}] Carte : ${map.id} / ${subMap?.name ?? 'entière'} · décor : ${summary} (${objects.length} objets)`);
    }
    broadcastToRoom(room.key, { type: MessageType.MAP_LAYOUT, payload: room.decor });
}

/** Nombre aléatoire dans [0, 1[ tiré par un générateur cryptographique (tirages de décor et de carte) */
function secureRandom(): number {
    return randomInt(0, 2 ** 32) / 2 ** 32;
}

/** Carte chargée d'un salon (la carte par défaut si la sienne est introuvable) */
function getRoomMap(room: GameRoom): LoadedMap {
    return loadedMaps.get(room.mapId) ?? loadedMaps.get(CURRENT_MAP) ?? EMPTY_MAP;
}

/** Ouvre le vote de carte (quand tous les joueurs sont prêts) */
function startMapVote(room: GameRoom) {
    const options = buildMapVoteOptions([...loadedMaps.values()].map(m => ({
        id: m.id,
        name: m.name,
        subMaps: m.layout.subMaps.map(s => s.name)
    })));
    room.vote = { options, votes: new Map(), open: true, closedAt: 0, loaded: new Set(), startTimer: null };
    broadcastToRoom(room.key, {
        type: MessageType.MAP_VOTE_START,
        payload: { options, durationSeconds: MAP_VOTE_DURATION_SECONDS }
    });
    broadcastMapVote(room);
}

function broadcastMapVote(room: GameRoom) {
    if (!room.vote) return;
    broadcastToRoom(room.key, {
        type: MessageType.MAP_VOTE_UPDATE,
        payload: { counts: countMapVotes(room.vote.votes), votes: Object.fromEntries(room.vote.votes) }
    });
}

/** Arrête l'attente de lancement d'un vote (manche lancée, vote annulé, salon vide) */
function clearMapVote(room: GameRoom) {
    if (room.vote?.startTimer) clearInterval(room.vote.startTimer);
    room.vote = null;
}

/**
 * Lance la manche une fois l'animation de tirage et l'affichage de la carte choisie terminés
 * ET la carte chargée par tous les joueurs
 * (ou au bout de MAP_LOAD_TIMEOUT_MS, pour ne jamais bloquer le salon à cause d'un joueur).
 */
function tryStartVotedRound(room: GameRoom) {
    const vote = room.vote;
    if (!vote || vote.open || room.roundManager.getPhase() !== GamePhase.COUNTDOWN) return;
    const elapsed = Date.now() - vote.closedAt;
    const everyoneLoaded = [...room.players.keys()].every(id => vote.loaded.has(id));
    // Animation + temps d'affichage de la carte choisie, même si tout le monde a déjà chargé
    if (elapsed < MAP_VOTE_REVEAL_MS + MAP_VOTE_SHOW_CHOSEN_MS || (!everyoneLoaded && elapsed < MAP_LOAD_TIMEOUT_MS)) return;
    if (!everyoneLoaded) {
        console.warn(`[GameServer][${room.key}] Carte pas encore chargée par tous les joueurs après ${MAP_LOAD_TIMEOUT_MS / 1000} s : lancement quand même`);
    }
    clearMapVote(room);
    const mapCfg = getMapConfig(room.mapId, room.subMapName);
    room.roundManager.startRound({
        seekerMaxHp: mapCfg.seekerMaxHp,
        huntingDuration: mapCfg.searchDuration
    });
}

/**
 * Clôt le vote : la carte gagnante sera celle de la manche qui va commencer. Le compte à rebours est figé :
 * la manche démarre quand l'animation est finie et que tout le monde a chargé la carte.
 */
function closeMapVote(room: GameRoom) {
    if (!room.vote?.open) return;
    room.vote.open = false;
    room.vote.closedAt = Date.now();
    room.roundManager.pauseCountdown();
    const { winner, chosen } = resolveMapVote(room.vote.options, room.vote.votes, secureRandom);
    room.mapId = chosen.mapId ?? CURRENT_MAP;
    room.subMapName = chosen.subMap;
    const chosenMapCfg = getMapConfig(room.mapId, room.subMapName);
    room.roundManager.configureRoundSettings({
        seekerMaxHp: chosenMapCfg.seekerMaxHp,
        huntingDuration: chosenMapCfg.searchDuration
    });
    console.log(`[GameServer][${room.key}] Vote de carte : ${winner.label}${winner.id !== chosen.id ? ` -> ${chosen.label}` : ''} (${room.vote.votes.size} vote(s))`);
    broadcastToRoom(room.key, {
        type: MessageType.MAP_VOTE_RESULT,
        payload: {
            revealMs: MAP_VOTE_REVEAL_MS,
            showChosenMs: MAP_VOTE_SHOW_CHOSEN_MS,
            winnerOptionId: winner.id,
            chosenOptionId: chosen.id,
            mapId: room.mapId,
            subMap: room.subMapName,
            label: chosen.label
        }
    });
    const vote = room.vote;
    vote.startTimer = setInterval(() => tryStartVotedRound(room), 200);
}

/**
 * Obstacles qui arrêtent les attaques : murs, fermetures de la sous-carte et rectangles de collision
 * Tiled des objets de décor (leur pied, pas leur image entière : on peut tirer par-dessus le haut d'un objet).
 *
 * Un rectangle d'objet qui contient déjà le point de départ du tir est ignoré : l'arme d'un chasseur
 * collé juste sous un objet se trouve au-dessus de son pied, et sinon tous ses tirs s'y arrêteraient.
 */
/**
 * Retourne les rectangles des objets/props du décor (hors murs) éligibles à bloquer un tir.
 * Un rectangle d'objet qui contient déjà le point de départ du tir est ignoré pour ne pas
 * bloquer le chasseur s'il est collé juste sous un objet.
 */
function getAttackDecorProps(room: GameRoom, hunter: Player): Rectangle[] {
    if (room.decorColliders.length === 0) return [];
    const origin = getAttackOrigin(hunter);
    return room.decorColliders.filter(r =>
        !(origin.x > r.x && origin.x < r.x + r.width && origin.y > r.y && origin.y < r.y + r.height)
    );
}

function getAttackObstacles(room: GameRoom, hunter: Player): Rectangle[] {
    const decor = getAttackDecorProps(room, hunter);
    if (decor.length === 0) return room.movementObstacles;
    return room.movementObstacles.concat(decor);
}

/**
 * Applique des dégâts de façon autoritaire, prévient tout le salon,
 * et gère la mort (passage en spectateur + vérification de fin de manche).
 */
function applyDamage(
    room: GameRoom,
    targetId: string,
    damage: number,
    attackerId?: string,
    weapon?: WeaponType,
    options?: { isMissPenalty?: boolean }
) {
    if (room.godPlayers.has(targetId)) return;
    const target = room.players.get(targetId);
    if (!target || !isAlive(target) || damage <= 0) return;

    target.health = Math.max(0, target.health - damage);
    target.lastHitTimestamp = Date.now();
    room.playerRegenTimers.delete(targetId);
    const session = room.roundManager.players.get(targetId);
    if (session) session.health = target.health;
    const isKilled = target.health <= 0;

    // Télémétrie : enregistrement de l'impact et des dégâts (hors auto-pénalité de tir manqué)
    if (!options?.isMissPenalty) {
        const attacker = attackerId ? room.players.get(attackerId) : undefined;
        const hitDist = attacker ? Math.round(Math.hypot(attacker.x - target.x, attacker.y - target.y)) : null;
        const isPropHit = target.role === PlayerRole.PROP && isKilled;
        room.telemetryTracker.recordHit(attackerId, targetId, damage, isPropHit, hitDist);
    }

    const causeLabel = options?.isMissPenalty
        ? 'pénalité de tir manqué'
        : weapon
            ? WEAPONS[weapon].displayName
            : undefined;
    console.log(`[GameServer][${room.key}] ${target.name} a subi ${damage} dégâts${causeLabel ? ` (${causeLabel})` : ''} (HP: ${target.health}/${target.maxHealth || 100})`);

    broadcastToRoom(room.key, {
        type: MessageType.PLAYER_HIT,
        payload: {
            targetPlayerId: targetId,
            damage,
            isKilled,
            attackerId,
            weapon,
            health: target.health,
            maxHealth: target.maxHealth,
            lastHitTimestamp: target.lastHitTimestamp,
            ...(options?.isMissPenalty ? { isMissPenalty: true } : {})
        } satisfies PlayerHitPayload
    });

    if (isKilled) {
        const phase = room.roundManager.getPhase();
        if (phase === GamePhase.HIDING || phase === GamePhase.HUNTING) {
            killPlayer(room, targetId, attackerId, weapon);
        } else {
            // Hors manche (salon, Freeplay) : pas de mode spectateur, on réapparaît directement
            target.health = target.maxHealth || 100;
            target.lastHitTimestamp = 0;
        }
    }
}

/** Applique la pénalité de PV autoritaire lorsqu'un Seeker tire sans toucher de Hider */
function applySeekerMissPenalty(room: GameRoom, hunterId: string, weapon: WeaponType): void {
    const hunter = room.players.get(hunterId);
    if (!hunter || !isAlive(hunter) || hunter.role !== PlayerRole.HUNTER) return;
    applyDamage(room, hunterId, GAME_CONFIG.MISS_PENALTY, undefined, weapon, { isMissPenalty: true });
}

/** Passe un joueur mort en mode spectateur jusqu'à la fin de la manche */
function killPlayer(room: GameRoom, victimId: string, killerId?: string, weapon?: WeaponType) {
    const victim = room.players.get(victimId);
    if (!victim || victim.role === PlayerRole.SPECTATOR) return;

    const propDisplayName = 'currentProp' in victim ? victim.currentProp?.displayName : undefined;
    const killer = killerId && killerId !== victimId ? room.players.get(killerId) : undefined;
    const elimDist = killer ? Math.round(Math.hypot(killer.x - victim.x, killer.y - victim.y)) : null;

    // Télémétrie : enregistrement de l'élimination et du temps de survie figé
    room.telemetryTracker.recordElimination(killer?.id, victimId, elimDist);

    const spectator: SpectatorPlayer = {
        id: victim.id,
        name: victim.name,
        x: victim.x,
        y: victim.y,
        health: 0,
        maxHealth: victim.maxHealth,
        lastHitTimestamp: victim.lastHitTimestamp,
        role: PlayerRole.SPECTATOR
    };
    room.players.set(victimId, spectator);
    room.playerInputs.set(victimId, { vx: 0, vy: 0 });
    room.playerRegenTimers.delete(victimId);
    room.arsenals.delete(victimId);
    stopHunterZap(room, victimId);
    removePlayerClones(room, victimId);

    console.log(`[GameServer][${room.key}] ${victim.name} est mort${killer ? ` (tué par ${killer.name})` : ''} -> spectateur`);

    broadcastToRoom(room.key, {
        type: MessageType.PLAYER_DIED,
        payload: {
            playerId: victimId,
            playerName: victim.name,
            killerId: killer?.id,
            killerName: killer?.name,
            weapon,
            x: victim.x,
            y: victim.y,
            propDisplayName
        } satisfies PlayerDiedPayload
    });

    // Le RoundManager compte les kills/score et termine la manche s'il ne reste plus de prop
    room.roundManager.handlePlayerDeath(victimId, killer?.id);
}

/** Traite une attaque de chasseur (pistolet, pied de biche ou grenade) */
function handleHunterAttack(room: GameRoom, hunterId: string, payload: HunterShootPayload) {
    const hunter = room.players.get(hunterId);
    if (!hunter || !isAlive(hunter) || hunter.role !== PlayerRole.HUNTER) return;
    if (!room.roundManager.canPlayerShoot(hunterId)) return;

    const weapon = payload.weapon;
    if (!weapon || !(weapon in WEAPONS)) return;
    if (!Number.isFinite(payload.targetX) || !Number.isFinite(payload.targetY)) return;

    const arsenal = room.arsenals.get(hunterId);
    if (!arsenal) return;

    const now = Date.now();
    arsenal.setDeployedMines(countHunterMines(room, hunterId));
    const refusal = arsenal.checkUse(weapon, now);
    if (refusal) {
        // On renvoie l'état officiel pour que le HUD du client se recale
        sendWeaponState(room, hunterId, now);
        return;
    }
    arsenal.consume(weapon, now);
    room.telemetryTracker.recordShot(hunterId);

    const aim = { x: payload.targetX, y: payload.targetY };
    const players = room.players.values();

    if (weapon === WeaponType.GRENADE) {
        const { origin, landing } = computeGrenadeLanding(hunter, aim, getAttackObstacles(room, hunter));
        const fuseMs = WEAPONS[WeaponType.GRENADE].fuseMs ?? 1000;
        const grenadeId = `${hunterId}-${now}`;
        room.pendingGrenades.push({ id: grenadeId, hunterId, x: landing.x, y: landing.y, explodeAt: now + fuseMs });

        broadcastToRoom(room.key, {
            type: MessageType.HUNTER_SHOOT,
            payload: {
                hunterId, weapon,
                originX: origin.x, originY: origin.y,
                impactX: landing.x, impactY: landing.y,
                hitPlayerIds: [],
                fuseMs, grenadeId
            } satisfies ShotFiredPayload
        });
    } else if (weapon === WeaponType.MINE) {
        const { origin, landing } = computeMineLanding(hunter, aim, getAttackObstacles(room, hunter));
        const armDelay = WEAPONS[WeaponType.MINE].fuseMs ?? 350;
        const mineId = `mine-${hunterId}-${now}-${room.activeMines.length}`;
        room.activeMines.push({ id: mineId, hunterId, x: landing.x, y: landing.y, armedAt: now + armDelay });

        broadcastToRoom(room.key, {
            type: MessageType.HUNTER_SHOOT,
            payload: {
                hunterId, weapon,
                originX: origin.x, originY: origin.y,
                impactX: landing.x, impactY: landing.y,
                hitPlayerIds: [],
                fuseMs: armDelay, mineId
            } satisfies ShotFiredPayload
        });
    } else if (weapon === WeaponType.ZAP) {
        const duration = WEAPONS[WeaponType.ZAP].durationMs ?? 3000;
        const beam = resolveZapBeam(hunter, aim, players, room.movementObstacles, getAttackDecorProps(room, hunter), room.activeClones.values());
        if (beam.hitCloneId) destroyPropClone(room, beam.hitCloneId, now);
        room.activeZaps.set(hunterId, {
            hunterId,
            aimX: aim.x,
            aimY: aim.y,
            endsAt: now + duration,
            damageAcc: 0,
            lastHitId: beam.hitPlayerId,
            hitAnyProp: Boolean(beam.hitPlayerId),
            hitAnyDecorProp: beam.impactKind === 'decor_prop',
            hitAnyClone: Boolean(beam.hitCloneId)
        });

        broadcastToRoom(room.key, {
            type: MessageType.HUNTER_SHOOT,
            payload: {
                hunterId, weapon,
                originX: beam.origin.x, originY: beam.origin.y,
                impactX: beam.impact.x, impactY: beam.impact.y,
                hitPlayerIds: beam.hitPlayerId ? [beam.hitPlayerId] : []
            } satisfies ShotFiredPayload
        });

        broadcastToRoom(room.key, {
            type: MessageType.ZAP_STATE,
            payload: {
                hunterId,
                active: true,
                originX: beam.origin.x,
                originY: beam.origin.y,
                impactX: beam.impact.x,
                impactY: beam.impact.y,
                hitPlayerId: beam.hitPlayerId ?? undefined
            } satisfies ZapStatePayload
        });
    } else {
        const decorProps = getAttackDecorProps(room, hunter);
        const result = weapon === WeaponType.PISTOL
            ? resolvePistolShot(hunter, aim, players, room.movementObstacles, decorProps, room.activeClones.values())
            : resolveMeleeHit(hunter, aim, players, room.movementObstacles, decorProps, room.activeClones.values());

        broadcastToRoom(room.key, {
            type: MessageType.HUNTER_SHOOT,
            payload: {
                hunterId, weapon,
                originX: result.origin.x, originY: result.origin.y,
                impactX: result.impact.x, impactY: result.impact.y,
                hitPlayerIds: result.hits.map(h => h.playerId)
            } satisfies ShotFiredPayload
        });

        if (result.hits.length > 0) {
            result.hits.forEach(hit => applyDamage(room, hit.playerId, hit.damage, hunterId, weapon));
        } else if (result.hitCloneId) {
            destroyPropClone(room, result.hitCloneId, now);
        } else if (result.impactKind === 'decor_prop') {
            // Pénalité uniquement lorsqu'un objet/prop du décor (non joueur) est touché (jamais sur mur/sol/vide)
            applySeekerMissPenalty(room, hunterId, weapon);
        }
    }

    sendWeaponState(room, hunterId, now);
}

/** Met à jour les faisceaux Zap continus (suivi de visée + 30 DPS) */
function updateZaps(room: GameRoom, now: number, deltaTime: number) {
    if (room.activeZaps.size === 0) return;

    if (room.roundManager.getPhase() !== GamePhase.HUNTING) {
        Array.from(room.activeZaps.keys()).forEach(id => stopHunterZap(room, id));
        return;
    }

    const dps = WEAPONS[WeaponType.ZAP].damage;

    room.activeZaps.forEach((zap, hunterId) => {
        const hunter = room.players.get(hunterId);
        if (!hunter || !isAlive(hunter) || hunter.role !== PlayerRole.HUNTER || now >= zap.endsAt) {
            const hitOnlyDecorProp = Boolean(
                hunter && isAlive(hunter) && hunter.role === PlayerRole.HUNTER &&
                now >= zap.endsAt && !zap.hitAnyProp && !zap.hitAnyClone && zap.hitAnyDecorProp
            );
            stopHunterZap(room, hunterId);
            if (hitOnlyDecorProp) {
                applySeekerMissPenalty(room, hunterId, WeaponType.ZAP);
            }
            sendWeaponState(room, hunterId, now);
            return;
        }

        const beam = resolveZapBeam(hunter, { x: zap.aimX, y: zap.aimY }, room.players.values(), room.movementObstacles, getAttackDecorProps(room, hunter), room.activeClones.values());
        if (beam.hitCloneId) {
            destroyPropClone(room, beam.hitCloneId, now);
            zap.hitAnyClone = true;
        }
        if (beam.impactKind === 'decor_prop') {
            zap.hitAnyDecorProp = true;
        }
        broadcastToRoom(room.key, {
            type: MessageType.ZAP_STATE,
            payload: {
                hunterId,
                active: true,
                originX: beam.origin.x,
                originY: beam.origin.y,
                impactX: beam.impact.x,
                impactY: beam.impact.y,
                hitPlayerId: beam.hitPlayerId ?? undefined
            } satisfies ZapStatePayload
        });

        if (beam.hitPlayerId) {
            zap.hitAnyProp = true;
            if (zap.lastHitId !== beam.hitPlayerId) {
                zap.damageAcc = 0;
                zap.lastHitId = beam.hitPlayerId;
            }
            zap.damageAcc += dps * deltaTime;
            const wholeDamage = Math.floor(zap.damageAcc);
            if (wholeDamage >= 1) {
                zap.damageAcc -= wholeDamage;
                applyDamage(room, beam.hitPlayerId, wholeDamage, hunterId, WeaponType.ZAP);
            }
        } else {
            zap.lastHitId = null;
            zap.damageAcc = 0;
        }
    });
}

/** Détecte les props qui passent sur les mines posées et déclenche l'explosion */
function updateMines(room: GameRoom, now: number) {
    if (room.activeMines.length === 0) return;
    if (room.roundManager.getPhase() !== GamePhase.HUNTING) return;

    const triggered: ActiveMine[] = [];
    const remaining: ActiveMine[] = [];
    const triggerRadius = WEAPONS[WeaponType.MINE].triggerRadius ?? 22;

    for (const mine of room.activeMines) {
        if (now >= mine.armedAt && shouldMineDetonate(mine, mine.hunterId, room.players.values(), room.movementObstacles.concat(room.decorColliders), triggerRadius)) {
            triggered.push(mine);
        } else {
            remaining.push(mine);
        }
    }

    if (triggered.length === 0) return;
    room.activeMines = remaining;

    const blastRadius = WEAPONS[WeaponType.MINE].blastRadius ?? 65;
    const affectedHunters = new Set<string>();

    for (const mine of triggered) {
        affectedHunters.add(mine.hunterId);
        const explosion = resolveExplosion(mine, mine.hunterId, room.players.values(), room.movementObstacles.concat(room.decorColliders), WeaponType.MINE, room.activeClones.values());
        explosion.hitCloneIds.forEach(cloneId => destroyPropClone(room, cloneId));
        broadcastToRoom(room.key, {
            type: MessageType.MINE_EXPLODED,
            payload: {
                mineId: mine.id,
                hunterId: mine.hunterId,
                x: mine.x,
                y: mine.y,
                radius: blastRadius,
                hitPlayerIds: explosion.hits.map(h => h.playerId)
            } satisfies MineExplodedPayload
        });
        if (explosion.hits.length > 0) {
            explosion.hits.forEach(hit => applyDamage(room, hit.playerId, hit.damage, mine.hunterId, WeaponType.MINE));
        }
        // Mine: pas de pénalité de tir manqué côté gameplay existant; clone touché = pas de pénalité.
    }

    affectedHunters.forEach(hunterId => sendWeaponState(room, hunterId, now));
}

/** Fait exploser les grenades dont le délai est écoulé */
function updateGrenades(room: GameRoom, now: number) {
    if (room.pendingGrenades.length === 0) return;
    const ready = room.pendingGrenades.filter(g => now >= g.explodeAt);
    if (ready.length === 0) return;
    room.pendingGrenades = room.pendingGrenades.filter(g => now < g.explodeAt);

    for (const grenade of ready) {
        // Si la manche est finie entre temps, la grenade fait long feu
        if (room.roundManager.getPhase() !== GamePhase.HUNTING) continue;

        const explosion = resolveExplosion(grenade, grenade.hunterId, room.players.values(), room.movementObstacles, WeaponType.GRENADE, room.activeClones.values());
        explosion.hitCloneIds.forEach(cloneId => destroyPropClone(room, cloneId));
        broadcastToRoom(room.key, {
            type: MessageType.GRENADE_EXPLODED,
            payload: {
                grenadeId: grenade.id,
                hunterId: grenade.hunterId,
                x: grenade.x,
                y: grenade.y,
                radius: WEAPONS[WeaponType.GRENADE].blastRadius ?? 80,
                hitPlayerIds: explosion.hits.map(h => h.playerId)
            } satisfies GrenadeExplodedPayload
        });
        if (explosion.hits.length > 0) {
            explosion.hits.forEach(hit => applyDamage(room, hit.playerId, hit.damage, grenade.hunterId, WeaponType.GRENADE));
        } else if (explosion.hitCloneIds.length === 0 && explosionHitsDecorProp(grenade, room.movementObstacles, room.decorColliders, WeaponType.GRENADE)) {
            applySeekerMissPenalty(room, grenade.hunterId, WeaponType.GRENADE);
        }
    }
}

function generateRoomKey(prefix: string = 'LOCAL'): string {
    let key = '';
    do {
        const code = randomBytes(2).toString('hex').toUpperCase();
        key = `${prefix}-${code}`;
    } while (rooms.has(key));
    return key;
}

function buildRoomsList(): PublicRoomInfo[] {
    const list: PublicRoomInfo[] = [];
    rooms.forEach((room) => {
        if (room.isFreeplay || room.key.startsWith('FREEPLAY')) return;
        if (room.players.size === 0) return;

        let hostName = 'Hôte';
        for (const session of room.roundManager.players.values()) {
            if (session.isHost) {
                hostName = session.name;
                break;
            }
        }
        if (hostName === 'Hôte') {
            const firstPlayer = room.players.values().next().value;
            if (firstPlayer?.name) {
                hostName = firstPlayer.name;
            }
        }

        const phase = room.roundManager.getPhase();
        const status: 'WAITING' | 'IN_GAME' =
            phase === GamePhase.LOBBY ? 'WAITING' : 'IN_GAME';

        list.push({
            ...(room.visibility === 'PUBLIC' ? { roomKey: room.key } : {}),
            roomName: room.roomName.trim() || `Salon de ${hostName}`,
            hostName,
            map: getMapInternalName(room.mapId, room.subMapName),
            status,
            playersCount: room.players.size,
            maxPlayers: room.maxPlayers,
            visibility: room.visibility,
        });
    });
    return list;
}

function sendRoomsList(ws: WebSocket): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(
        JSON.stringify({
            type: MessageType.ROOMS_LIST,
            payload: { rooms: buildRoomsList() } satisfies RoomsListPayload,
        } satisfies NetworkMessage)
    );
}

function broadcastRoomsList(): void {
    const messageString = JSON.stringify({
        type: MessageType.ROOMS_LIST,
        payload: { rooms: buildRoomsList() } satisfies RoomsListPayload,
    } satisfies NetworkMessage);

    clients.forEach((_, clientWs) => {
        if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(messageString);
        }
    });
}

function createRoom(isFreeplay: boolean = false): GameRoom {
    const roomKey = generateRoomKey(isFreeplay ? 'FREEPLAY' : 'LOCAL');
    const roomPlayers = new Map<string, Player>();
    const roomInputs = new Map<string, { vx: number; vy: number }>();
    const roomRegenTimers = new Map<string, number>();
    const roomArsenals = new Map<string, HunterArsenal>();
    const telemetryTracker = new MatchTelemetryTracker();

    const roundManager = new RoundManager({
        onLobbyStateChanged: (lobbyState) => {
            broadcastToRoom(roomKey, {
                type: MessageType.LOBBY_STATE,
                payload: {
                    ...lobbyState,
                    roomKey,
                    roomName: room.roomName.trim() || `Salon de ${lobbyState.players.find(player => player.isHost)?.name ?? 'PropJV'}`,
                    maxPlayers: room.maxPlayers,
                    visibility: room.visibility
                }
            });
            if (!isFreeplay) {
                broadcastRoomsList();
            }
        },
        onCountdownStarted: (seconds) => {
            broadcastToRoom(roomKey, {
                type: MessageType.START_COUNTDOWN,
                payload: { countdownSeconds: seconds }
            });
            // Tous les joueurs sont prêts : vote de la carte pendant le compte à rebours
            if (!isFreeplay) startMapVote(room);
            if (!isFreeplay) {
                broadcastRoomsList();
            }
        },
        onCountdownCancelled: () => {
            clearMapVote(room); // Un joueur n'est plus prêt : vote annulé
            broadcastToRoom(roomKey, {
                type: MessageType.LOBBY_STATE,
                payload: { ...roundManager.getLobbyState(), roomKey }
            });
            if (!isFreeplay) {
                broadcastRoomsList();
            }
        },
        onRoundStarted: (assignments) => {
            console.log(`[GameServer][${roomKey}] Démarrage de la manche #${roundManager.getRoundNumber()} !`);
            closeMapVote(room); // Sécurité (ex : /timeadd pendant le vote)
            clearMapVote(room);
            // Applique l'équilibrage dynamique (PV Seeker + durée de recherche) de la carte active
            const mapCfg = getMapConfig(room.mapId, room.subMapName);
            roundManager.configureRoundSettings({
                seekerMaxHp: mapCfg.seekerMaxHp,
                huntingDuration: mapCfg.searchDuration
            });
            // Nouvelle disposition des objets à chaque manche (envoyée avant ROUND_START)
            rollDecor(room);
            roomArsenals.clear();
            clearRoomCombatEntities(room);
            const trackedInitPlayers: TelemetryInitPlayer[] = [];
            room.waitingHunters.clear();
            let waitingIndex = 0;

            assignments.forEach((role, assignedPlayerId) => {
                const previous = roomPlayers.get(assignedPlayerId);
                if (previous && (role === PlayerRole.HUNTER || role === PlayerRole.PROP)) {
                    // Chasseurs : salle d'attente pendant la cachette (ils ne voient pas les props
                    // se placer), puis téléportés sur leur point d'apparition au début de la chasse
                    let spawn = getSpawnPoint(room, role);
                    if (role === PlayerRole.HUNTER) {
                        const waitingPoint = getHunterWaitingPoint(room.mapId, waitingIndex);
                        if (waitingPoint) {
                            waitingIndex += 1;
                            room.waitingHunters.set(assignedPlayerId, spawn);
                            spawn = waitingPoint;
                        }
                    }
                    // On reconstruit le joueur : il a pu mourir (spectateur) à la manche précédente
                    const p = buildRoundPlayer(previous, role, spawn, mapCfg.seekerMaxHp);
                    roomPlayers.set(assignedPlayerId, p);
                    roomInputs.set(assignedPlayerId, { vx: 0, vy: 0 });
                    roomRegenTimers.delete(assignedPlayerId);
                    const session = roundManager.players.get(assignedPlayerId);
                    if (session && role === PlayerRole.HUNTER) {
                        session.health = mapCfg.seekerMaxHp;
                        session.maxHealth = mapCfg.seekerMaxHp;
                    }
                    if (role === PlayerRole.HUNTER) {
                        roomArsenals.set(assignedPlayerId, new HunterArsenal());
                    }
                    trackedInitPlayers.push({
                        playerId: assignedPlayerId,
                        userId: clientUserIds.get(assignedPlayerId) ?? null,
                        username: p.name,
                        role: role === PlayerRole.HUNTER ? 'SEEKER' : 'HIDER',
                        initialProp: role === PlayerRole.PROP && 'currentProp' in p ? p.currentProp?.internalName ?? null : null,
                        seekerClass: role === PlayerRole.HUNTER ? 'seeker_recruit' : null,
                    });
                    console.log(`  - ${p.name} (userId=${clientUserIds.get(assignedPlayerId) ?? 'guest'}) : ${role} (HP: ${p.health}/${p.maxHealth}, Spawn: ${p.x}, ${p.y})`);
                }

                clients.forEach((clientPlayerId, clientWs) => {
                    if (
                        clientPlayerId === assignedPlayerId &&
                        clientRooms.get(clientWs) === roomKey &&
                        clientWs.readyState === WebSocket.OPEN
                    ) {
                        clientWs.send(JSON.stringify({
                            type: MessageType.ROUND_START,
                            payload: {
                                roundNumber: roundManager.getRoundNumber(),
                                role: role,
                                hidingDuration: roundManager.config.hidingDuration,
                                searchDuration: mapCfg.searchDuration,
                                roundDuration: mapCfg.searchDuration + roundManager.config.hidingDuration,
                                seekerMaxHp: mapCfg.seekerMaxHp,
                                mapId: room.mapId
                            } satisfies RoundStartPayload
                        } satisfies NetworkMessage));
                    }
                });

                if (role === PlayerRole.HUNTER) {
                    sendWeaponState(room, assignedPlayerId);
                }
            });

            telemetryTracker.startMatch(getMapInternalName(room.mapId, room.subMapName), trackedInitPlayers);
        },
        onTimerTick: (phase, timeRemaining) => {
            // Fin du vote : on garde les dernières secondes du compte à rebours pour afficher le résultat
            if (phase === GamePhase.COUNTDOWN && timeRemaining <= 1) closeMapVote(room);
            broadcastToRoom(roomKey, {
                type: MessageType.ROUND_TIMER_TICK,
                payload: { phase, timeRemaining }
            });
            if (!isFreeplay) {
                broadcastRoomsList();
            }
        },
        onPhaseChanged: (phase, timeRemaining) => {
            if (phase === GamePhase.HUNTING) {
                releaseWaitingHunters(room);
            } else if (phase === GamePhase.ROUND_END || phase === GamePhase.LOBBY) {
                room.waitingHunters.clear();
            }
            if (phase === GamePhase.ROUND_END) {
                clearRoomCombatEntities(room);
            }
            if (phase === GamePhase.LOBBY) {
                // Retour au salon : tout le monde ressuscite sous forme humaine
                roomArsenals.clear();
                clearRoomCombatEntities(room);
                telemetryTracker.reset();
                room.godPlayers.clear();
                room.playerSpeeds.clear();
                roomPlayers.forEach((p, id) => {
                    roomPlayers.set(id, buildRoundPlayer(p, PlayerRole.PROP, { x: p.x, y: p.y }));
                    roomInputs.set(id, { vx: 0, vy: 0 });
                });
            }
            broadcastToRoom(roomKey, {
                type: MessageType.ROUND_TIMER_TICK,
                payload: { phase, timeRemaining }
            });
            if (!isFreeplay) {
                broadcastRoomsList();
            }
        },
        onRoundEnded: (results) => {
            console.log(`[GameServer][${roomKey}] Fin de manche ! Vainqueur : ${results.winner} (Raison: ${results.reason})`);
            room.activeClones.clear();
            room.propCloneCooldowns.clear();
            broadcastToRoom(roomKey, {
                type: MessageType.ROUND_END,
                payload: results
            });

            const winningTeam: WinningTeam =
                results.winner === PlayerRole.HUNTER
                    ? 'SEEKER'
                    : results.winner === PlayerRole.PROP
                        ? 'HIDER'
                        : 'DRAW';

            const report = telemetryTracker.finalizeMatch(winningTeam, SERVER_ID);
            if (report) {
                report.isFreeplay = isFreeplay;
                console.log(
                    `[Telemetry Check][${roomKey}] Payload prêt à l'envoi :\n${JSON.stringify(report, null, 2)}`
                );
                void sendMatchReport(report);
            }
        }
    }, {
        minPlayers: 2,
        countdownDuration: MAP_VOTE_DURATION_SECONDS + 1,
        hidingDuration: 30,
        huntingDuration: DEFAULT_MAP_CONFIG.searchDuration,
        seekerMaxHp: DEFAULT_MAP_CONFIG.seekerMaxHp,
        roundEndDuration: 10
    });

    const room: GameRoom = {
        key: roomKey,
        isFreeplay,
        roomName: '',
        maxPlayers: MAX_ROOM_PLAYERS,
        visibility: 'PUBLIC',
        roundManager,
        telemetryTracker,
        players: roomPlayers,
        playerInputs: roomInputs,
        playerRegenTimers: roomRegenTimers,
        godPlayers: new Set<string>(),
        frozenDayTime: null,
        dayTimeSpeed: 1,
        playerSpeeds: new Map<string, number>(),
        arsenals: roomArsenals,
        pendingGrenades: [],
        activeZaps: new Map<string, ActiveZap>(),
        activeMines: [],
        activeClones: new Map<string, PropCloneData>(),
        propCloneCooldowns: new Map<string, number>(),
        decor: { mapId: CURRENT_MAP, roomVariants: {}, subMap: null },
        mapId: CURRENT_MAP,
        subMapName: getDefaultSubMapName((loadedMaps.get(CURRENT_MAP) ?? EMPTY_MAP).layout.subMaps),
        vote: null,
        decorColliders: [],
        decorSolidColliders: [],
        decorTableColliders: [],
        movementObstacles: (loadedMaps.get(CURRENT_MAP) ?? EMPTY_MAP).obstacles,
        lastTickCollisionChecks: 0,
        useSpatialGrid: false,
        waitingHunters: new Map<string, SpawnPoint>()
    };
    rooms.set(roomKey, room);
    rollDecor(room); // Disposition initiale (utile en Freeplay, où il n'y a pas de manche)
    console.log(`[GameServer] Salon créé : ${roomKey}`);
    return room;
}

function leaveCurrentRoom(ws: WebSocket, playerId: string): void {
    const roomKey = clientRooms.get(ws);
    if (!roomKey) return;

    clientRooms.delete(ws);
    const room = rooms.get(roomKey);
    if (!room) return;

    // Si la room est en mode Freeplay et que la télémétrie est active, finaliser et envoyer les stats du joueur
    if ((room.isFreeplay || roomKey.startsWith('FREEPLAY')) && room.telemetryTracker.isActive()) {
        const report = room.telemetryTracker.finalizeMatch('DRAW', SERVER_ID);
        if (report) {
            report.isFreeplay = true;
            console.log(`[GameServer][${roomKey}] Mode Freeplay terminé : envoi du rapport d'activité (${report.players.length} joueur(s)).`);
            void sendMatchReport(report);
        }
        room.telemetryTracker.reset();
    }

    room.players.delete(playerId);
    room.playerInputs.delete(playerId);
    room.playerRegenTimers.delete(playerId);
    room.godPlayers.delete(playerId);
    room.playerSpeeds.delete(playerId);
    stopHunterZap(room, playerId);
    removeHunterMines(room, playerId);
    removePlayerClones(room, playerId);
    room.propCloneCooldowns.delete(playerId);
    room.arsenals.delete(playerId);
    room.roundManager.removePlayer(playerId);
    if (room.vote?.votes.delete(playerId)) broadcastMapVote(room);
    if (room.vote) tryStartVotedRound(room);

    broadcastToRoom(roomKey, {
        type: MessageType.PLAYER_LEFT,
        payload: { playerId }
    });

    if (room.players.size === 0) {
        clearMapVote(room);
        room.roundManager.destroy();
        rooms.delete(roomKey);
        console.log(`[GameServer] Salon vide supprimé : ${roomKey}`);
    }
    if (!room.isFreeplay && !roomKey.startsWith('FREEPLAY')) {
        broadcastRoomsList();
    }
}

function kickPlayerFromRoom(room: GameRoom, targetId: string, reason: string): boolean {
    let targetWs: WebSocket | null = null;
    clients.forEach((cPlayerId, cWs) => {
        if (cPlayerId === targetId && clientRooms.get(cWs) === room.key) {
            targetWs = cWs;
        }
    });
    if (!targetWs) return false;

    leaveCurrentRoom(targetWs, targetId);
    if ((targetWs as WebSocket).readyState === WebSocket.OPEN) {
        (targetWs as WebSocket).send(JSON.stringify({
            type: MessageType.KICKED,
            payload: { reason }
        } satisfies NetworkMessage));
    }
    return true;
}

function swapPlayerRole(room: GameRoom, targetId: string): PlayerRole.HUNTER | PlayerRole.PROP | null {
    const current = room.players.get(targetId);
    if (!current) return null;

    const newRole = current.role === PlayerRole.HUNTER ? PlayerRole.PROP : PlayerRole.HUNTER;
    const mapCfg = getMapConfig(room.mapId, room.subMapName);
    const updated = buildRoundPlayer(current, newRole, { x: current.x, y: current.y }, mapCfg.seekerMaxHp);
    room.players.set(targetId, updated);

    const session = room.roundManager.players.get(targetId);
    if (session) {
        session.role = newRole;
        session.health = updated.health;
        session.maxHealth = updated.maxHealth ?? 100;
    }

    if (newRole === PlayerRole.HUNTER) {
        room.arsenals.set(targetId, new HunterArsenal());
        sendWeaponState(room, targetId);
        removePlayerClones(room, targetId);
    } else {
        room.arsenals.delete(targetId);
        stopHunterZap(room, targetId);
        removeHunterMines(room, targetId);
        removePlayerClones(room, targetId);
    }
    return newRole;
}

function endRoomMatch(room: GameRoom): boolean {
    const phase = room.roundManager.getPhase();
    if (phase === GamePhase.HIDING || phase === GamePhase.HUNTING) {
        room.roundManager.endRound(PlayerRole.PROP, 'TIME_EXPIRED');
        return true;
    }
    if (phase === GamePhase.COUNTDOWN) {
        room.roundManager.resetToLobby();
        return true;
    }
    return false;
}

/**
 * Nom d'un invité : caractères autorisés uniquement, et jamais le nom d'un compte
 * inscrit ni celui d'un autre joueur du salon (usurpation).
 * Renvoie undefined pour un joueur connecté (son nom vient de la base).
 */
async function resolveGuestName(playerId: string, room: GameRoom, requested: unknown): Promise<string | undefined> {
    if (clientUserIds.get(playerId) != null) return undefined;
    const clean = sanitizeGuestName(requested);
    if (!clean) return undefined;
    const namesInRoom = Array.from(room.players.values())
        .filter(p => p.id !== playerId)
        .map(p => p.name);
    return makeGuestNameUnique(clean, namesInRoom, await isRegisteredUsername(clean));
}

function joinRoom(ws: WebSocket, playerId: string, room: GameRoom, customName?: string): void {
    leaveCurrentRoom(ws, playerId);

    const playerName = resolvePlayerName({
        userId: clientUserIds.get(playerId),
        authenticatedName: clientNames.get(playerId),
        customName,
        playerId
    });
    clientNames.set(playerId, playerName);

    const defaultProp = DEFAULT_PROPS[0];
    // Point d'apparition de la sous-carte (utile en Freeplay, où aucune manche ne replace les joueurs)
    const joinSpawn = getSpawnPoint(room, PlayerRole.PROP);
    const roomPlayer: Player = {
        id: playerId,
        name: playerName,
        x: joinSpawn.x,
        y: joinSpawn.y,
        health: defaultProp.health,
        maxHealth: defaultProp.health,
        role: PlayerRole.PROP,
        isLocked: false,
        currentProp: defaultProp,
        variantIndex: 0,
        currentSpriteKey: defaultProp.internalName,
        hunterColor: clientHunterColors.get(playerId) ?? 'base',
        propColor: clientPropColors.get(playerId) ?? 'base',
        droneColor: clientDroneColors.get(playerId) ?? 'base',
        hunterHat: clientHunterHats.get(playerId) ?? 'none',
        propHat: clientPropHats.get(playerId) ?? 'none'
    };

    clientRooms.set(ws, room.key);
    room.players.set(playerId, roomPlayer);
    room.playerInputs.set(playerId, { vx: 0, vy: 0 });

    // Le nouveau joueur reçoit la disposition actuelle des objets de décor
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: MessageType.MAP_LAYOUT, payload: room.decor } satisfies NetworkMessage));
        // Moment de la journée du salon (figé par l'hôte ou cycle normal) : toujours envoyé,
        // pour qu'un joueur venant d'un autre salon ne garde pas l'ancien réglage
        ws.send(JSON.stringify({
            type: MessageType.DAY_TIME_SET,
            payload: { frozenAt: room.frozenDayTime, speed: room.dayTimeSpeed }
        } satisfies NetworkMessage));
        // Clones actifs déjà posés (un Hunter rejoignant en cours doit les voir)
        room.activeClones.forEach((clone) => {
            const owner = room.players.get(clone.ownerId);
            ws.send(JSON.stringify({
                type: MessageType.PROP_CLONE_SPAWNED,
                payload: {
                    clone,
                    ownerHealth: owner?.health ?? 0,
                    ownerMaxHealth: owner?.maxHealth ?? clone.prop.health
                } satisfies PropCloneSpawnedPayload
            } satisfies NetworkMessage));
        });
    }

    // Notifie les autres joueurs du salon
    broadcastToRoom(room.key, {
        type: MessageType.PLAYER_JOINED,
        payload: { player: roomPlayer }
    }, ws);

    // Ajoute au RoundManager (ce qui déclenche onLobbyStateChanged vers tout le salon)
    room.roundManager.addPlayer(
        playerId,
        playerName,
        clientHunterColors.get(playerId) ?? 'base',
        clientPropColors.get(playerId) ?? 'base',
        clientHunterHats.get(playerId) ?? 'none',
        clientPropHats.get(playerId) ?? 'none',
        clientDroneColors.get(playerId) ?? 'base'
    );
    console.log(`[GameServer][${room.key}] ${playerName} a rejoint le salon (${room.players.size} joueur(s))`);

    // En mode Freeplay, on initialise immédiatement le suivi télémétrique pour comptabiliser les actions du joueur
    if (room.isFreeplay || room.key.startsWith('FREEPLAY')) {
        const playerInit: TelemetryInitPlayer = {
            playerId,
            userId: clientUserIds.get(playerId) ?? null,
            username: playerName,
            role: 'HIDER',
            initialProp: defaultProp.internalName,
            seekerClass: null
        };
        if (!room.telemetryTracker.isActive()) {
            room.telemetryTracker.startMatch(getMapInternalName(room.mapId, room.subMapName), [playerInit]);
        } else {
            room.telemetryTracker.registerPlayer(playerInit);
        }
        console.log(`[GameServer][${room.key}] Suivi télémétrie Freeplay initialisé pour ${playerName} (userId=${clientUserIds.get(playerId) ?? 'invité'}).`);
    }
}

/** Une carte jouable chargée : collisions, décor, props et sous-cartes */
interface LoadedMap {
    id: string;
    name: string;
    obstacles: Rectangle[];
    layout: DecorLayout;
    width: number;
    height: number;
}

const EMPTY_MAP: LoadedMap = {
    id: CURRENT_MAP,
    name: CURRENT_MAP,
    obstacles: [],
    layout: { rooms: [], variantsByRoom: new Map(), catalog: buildPropCatalog(new Map()), subMaps: [], warnings: [] },
    width: GAME_CONFIG.MAP_WIDTH,
    height: GAME_CONFIG.MAP_HEIGHT
};

/** Cartes jouables chargées au démarrage (liste PLAYABLE_MAPS du code partagé) */
const loadedMaps = new Map<string, LoadedMap>();

for (const { id, name } of PLAYABLE_MAPS) {
    try {
        const mapPath = path.resolve(process.cwd(), `../client/public/assets/maps/${id}.tmj`);
        if (!fs.existsSync(mapPath)) {
            console.warn(`[GameServer] Carte introuvable au chemin : ${mapPath}`);
            continue;
        }
        const mapData = JSON.parse(fs.readFileSync(mapPath, 'utf8'));
        const obstacles = parseTiledCollisions(mapData);
        const width = (mapData.width ?? 0) * (mapData.tilewidth ?? 0) || GAME_CONFIG.MAP_WIDTH;
        const height = (mapData.height ?? 0) * (mapData.tileheight ?? 0) || GAME_CONFIG.MAP_HEIGHT;
        const layout = parseDecorLayout(mapData);
        loadedMaps.set(id, { id, name, obstacles, layout, width, height });

        // Les limites de déplacement couvrent la plus grande carte (chaque carte est entourée de murs)
        GAME_CONFIG.MAP_WIDTH = Math.max(loadedMaps.size === 1 ? 0 : GAME_CONFIG.MAP_WIDTH, width);
        GAME_CONFIG.MAP_HEIGHT = Math.max(loadedMaps.size === 1 ? 0 : GAME_CONFIG.MAP_HEIGHT, height);

        console.log(`[GameServer] Carte ${id}.tmj chargée : ${width}x${height} px (${obstacles.length} obstacles)`);
        layout.warnings.forEach(w => console.warn(`[GameServer][${id}] Décor : ${w}`));
        const variantCounts = [...layout.variantsByRoom.entries()]
            .map(([roomName, variants]) => `${roomName} (${variants.size} variante${variants.size > 1 ? 's' : ''})`);
        console.log(variantCounts.length > 0
            ? `[GameServer][${id}] Décor : ${new Set(layout.rooms.map(r => r.name)).size} salle(s) définie(s) (${layout.rooms.length} forme(s)), variantes -> ${variantCounts.join(', ')}`
            : `[GameServer][${id}] Décor : aucun calque "Objets_Vn" dans la carte, pas d'objets de décor`);
        const extraProps = layout.catalog.transformable.filter(p => p.internalName.startsWith('decor_'));
        console.log(`[GameServer][${id}] Props transformables : ${layout.catalog.transformable.length} (dont ${extraProps.length} depuis le tileset${extraProps.length > 0 ? ` : ${extraProps.map(p => p.displayName).join(', ')}` : ''})`);
        console.log(layout.subMaps.length > 0
            ? `[GameServer][${id}] Sous-cartes : ${layout.subMaps.map(sub => `${sub.name} (${sub.zone ? 'zone' : 'carte entière'}, ${sub.closures.length} fermeture(s), spawns ${sub.spawns.hunter.length}/${sub.spawns.prop.length})`).join(', ')}`
            : `[GameServer][${id}] Sous-cartes : aucune (groupe "Sous-cartes" absent)`);
    } catch (err) {
        console.error(`[GameServer] Erreur lors du chargement de la carte ${id} :`, err);
    }
}

wss.on('connection', (ws, req) => {
    const clientIp = getClientIp(req);
    if (!connectionLimiter.tryAcquire(clientIp)) {
        console.warn('[GameServer] Connexion refusée : trop de connexions simultanées');
        ws.close(1013, 'Trop de connexions, réessayez plus tard.');
        return;
    }
    ws.once('close', () => connectionLimiter.release(clientIp));
    instanceMonitor.attach(ws);
    const playerId = randomUUID();

    // Débit de messages de cette connexion (anti-inondation)
    const messageBucket = new TokenBucket(WS_RATE_LIMITS.messages.capacity, WS_RATE_LIMITS.messages.refillPerSecond);
    const roomBucket = new TokenBucket(WS_RATE_LIMITS.rooms.capacity, WS_RATE_LIMITS.rooms.refillPerSecond);
    const chatBucket = new TokenBucket(WS_RATE_LIMITS.chat.capacity, WS_RATE_LIMITS.chat.refillPerSecond);
    const abuseCounter = new AbuseCounter();
    let closedForAbuse = false;
    /** Message ignoré ; si le client insiste en masse, on ferme la connexion (une seule fois) */
    const dropMessage = (now: number): void => {
        if (!closedForAbuse && abuseCounter.recordDrop(now)) {
            closedForAbuse = true;
            console.warn(`[GameServer] Connexion ${playerId} fermée : trop de messages`);
            ws.close(1008, 'Trop de messages envoyés.');
        }
    };

    // Le jeton n'est plus passé dans l'URL (il finissait dans les journaux nginx) :
    // il arrive dans CREATE_ROOM / JOIN_ROOM et l'API le vérifie en base.
    const defaultName = `Player_${playerId.substring(0, 4)}`;
    console.log(
        `[GameServer] Nouveau client connecté (ID: ${playerId}, en attente de salon)`
    );

    clients.set(ws, playerId);
    clientNames.set(playerId, defaultName);
    clientUserIds.set(playerId, null);
    clientHunterColors.set(playerId, 'base');
    clientPropColors.set(playerId, 'base');
    clientDroneColors.set(playerId, 'base');
    clientHunterHats.set(playerId, 'none');
    clientPropHats.set(playerId, 'none');

    // Sans ce gestionnaire, une trame invalide ou trop grosse (maxPayload) ferait planter
    // tout le serveur : la bibliothèque ws émet alors un événement 'error' non intercepté.
    ws.on('error', (error) => {
        console.warn(`[GameServer] Connexion ${playerId} fermée sur erreur : ${error.message}`);
    });

    const defaultProp = DEFAULT_PROPS[0];
    const welcomePlayer: Player = {
        id: playerId,
        name: defaultName,
        x: 250,
        y: 250,
        health: defaultProp.health,
        maxHealth: defaultProp.health,
        role: PlayerRole.PROP,
        isLocked: false,
        currentProp: defaultProp,
        variantIndex: 0,
        currentSpriteKey: defaultProp.internalName
    };

    // Envoi immédiat de l'ID au client, SANS l'inscrire dans aucun salon
    ws.send(JSON.stringify({
        type: MessageType.WELCOME,
        payload: { player: welcomePlayer }
    } satisfies NetworkMessage));

    ws.on('message', async (data) => {
        try {
            // Messages déjà en file après une fermeture pour abus : ignorés
            if (closedForAbuse) return;
            const now = Date.now();
            if (!messageBucket.tryConsume(now)) {
                dropMessage(now);
                return;
            }
            const message: NetworkMessage = JSON.parse(data.toString());
            if (!message || typeof message !== 'object' || typeof message.type !== 'string') return;

            if (ROOM_MESSAGE_TYPES.has(message.type) && !roomBucket.tryConsume(now)) {
                dropMessage(now);
                ws.send(JSON.stringify({
                    type: MessageType.ROOM_ERROR,
                    payload: { message: 'Trop de tentatives, patientez quelques secondes.' }
                } satisfies NetworkMessage));
                return;
            }

            // --- GESTION DES SALONS (Hors partie) ---
            if (message.type === MessageType.CREATE_ROOM) {
                const payload = (message.payload || {}) as CreateRoomPayload & {
                    token?: string | null;
                };
                await refreshClientIdentity(playerId, payload.token);
                const room = createRoom(Boolean(payload.isFreeplay));
                joinRoom(ws, playerId, room, await resolveGuestName(playerId, room, payload.playerName));
                return;
            }

            if (message.type === MessageType.JOIN_ROOM) {
                const payload = (message.payload || {}) as JoinRoomPayload & {
                    token?: string | null;
                };
                await refreshClientIdentity(playerId, payload.token);
                const requestedKey = (payload.roomKey || '').trim().toUpperCase();
                const targetRoom = rooms.get(requestedKey);
                if (!targetRoom || targetRoom.isFreeplay || targetRoom.key.startsWith('FREEPLAY')) {
                    ws.send(JSON.stringify({
                        type: MessageType.ROOM_ERROR,
                        payload: { message: `Salon "${requestedKey || '?'}" introuvable. Vérifiez la clé.` }
                    } satisfies NetworkMessage));
                    return;
                }
                if (targetRoom.players.size >= targetRoom.maxPlayers) {
                    ws.send(JSON.stringify({
                        type: MessageType.ROOM_ERROR,
                        payload: { message: `Le salon "${requestedKey}" est complet.` }
                    } satisfies NetworkMessage));
                    return;
                }
                if (targetRoom.roundManager.getPhase() !== GamePhase.LOBBY) {
                    ws.send(JSON.stringify({
                        type: MessageType.ROOM_ERROR,
                        payload: { message: `Une partie est déjà en cours dans le salon "${requestedKey}".` }
                    } satisfies NetworkMessage));
                    return;
                }
                joinRoom(ws, playerId, targetRoom, await resolveGuestName(playerId, targetRoom, payload.playerName));
                return;
            }

            if (message.type === MessageType.LEAVE_ROOM) {
                leaveCurrentRoom(ws, playerId);
                return;
            }

            if (message.type === MessageType.LIST_ROOMS) {
                sendRoomsList(ws);
                return;
            }

            if (message.type === MessageType.PING) {
                if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({
                        type: MessageType.PONG,
                        payload: message.payload
                    } satisfies NetworkMessage));
                }
                return;
            }

            // --- ACTIONS DANS UN SALON / EN PARTIE ---
            const roomKey = clientRooms.get(ws);
            const room = roomKey ? rooms.get(roomKey) : undefined;
            if (!room) return;

            switch (message.type) {
                case MessageType.UPDATE_ROOM_SETTINGS: {
                    const payload = (message.payload || {}) as Partial<RoomSettingsPayload>;
                    const senderSession = room.roundManager.players.get(playerId);
                    const respond = (response: RoomSettingsUpdatedPayload) => {
                        if (ws.readyState === WebSocket.OPEN) {
                            ws.send(JSON.stringify({ type: MessageType.ROOM_SETTINGS_UPDATED, payload: response } satisfies NetworkMessage));
                        }
                    };

                    if (!senderSession?.isHost) {
                        respond({ success: false, message: "Seul l'hôte peut modifier les paramètres du salon." });
                        break;
                    }
                    if (room.roundManager.getPhase() !== GamePhase.LOBBY) {
                        respond({ success: false, message: 'Les paramètres ne peuvent être modifiés que dans le salon, avant le lancement.' });
                        break;
                    }

                    const roomName = typeof payload.roomName === 'string' ? payload.roomName.trim() : '';
                    const maxPlayers = Number(payload.maxPlayers);
                    const visibility = payload.visibility;
                    if (!roomName || roomName.length > 32) {
                        respond({ success: false, message: 'Le nom du salon doit contenir entre 1 et 32 caractères.' });
                        break;
                    }
                    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > MAX_ROOM_PLAYERS) {
                        respond({ success: false, message: `La capacité doit être comprise entre 2 et ${MAX_ROOM_PLAYERS} joueurs.` });
                        break;
                    }
                    if (maxPlayers < room.players.size) {
                        respond({ success: false, message: `Il y a déjà ${room.players.size} joueurs dans ce salon.` });
                        break;
                    }
                    if (visibility !== 'PUBLIC' && visibility !== 'PRIVATE') {
                        respond({ success: false, message: 'Choisis une visibilité valide pour le salon.' });
                        break;
                    }

                    room.roomName = roomName;
                    room.maxPlayers = maxPlayers;
                    room.visibility = visibility;
                    room.roundManager.events.onLobbyStateChanged?.(room.roundManager.getLobbyState());
                    if (!room.isFreeplay) broadcastRoomsList();
                    respond({ success: true });
                    break;
                }

                case MessageType.PLAYER_TOGGLE_READY: {
                    room.roundManager.toggleReady(playerId);
                    break;
                }

                case MessageType.MAP_VOTE_CAST: {
                    // Vote (ou changement de vote) pour la carte, tant que le vote est ouvert
                    const payload = (message.payload || {}) as MapVoteCastPayload;
                    const vote = room.vote;
                    if (!vote?.open || !vote.options.some(o => o.id === payload.optionId)) break;
                    vote.votes.set(playerId, payload.optionId);
                    broadcastMapVote(room);

                    // Tout le monde a voté : on passe directement au tirage
                    if (vote.votes.size >= room.players.size) closeMapVote(room);
                    break;
                }

                case MessageType.MAP_LOADED: {
                    // Le joueur a chargé la carte votée et ses images : la manche peut démarrer
                    const payload = (message.payload || {}) as MapLoadedPayload;
                    if (room.vote && !room.vote.open && payload.mapId === room.mapId) {
                        room.vote.loaded.add(playerId);
                        tryStartVotedRound(room);
                    }
                    break;
                }

                case MessageType.KICK_PLAYER: {
                    const payload = message.payload as KickPlayerPayload;
                    const senderSession = room.roundManager.players.get(playerId);
                    if (!senderSession?.isHost || !payload.targetPlayerId || payload.targetPlayerId === playerId) {
                        break;
                    }
                    if (kickPlayerFromRoom(room, payload.targetPlayerId, "Vous avez été expulsé du salon par l'hôte.")) {
                        console.log(`[GameServer][${room.key}] Hôte ${senderSession.name} expulse ${payload.targetPlayerId}`);
                    }
                    break;
                }

                case MessageType.PLAYER_MOVE: {
                    const mover = room.players.get(playerId);
                    if (!mover || !isAlive(mover) || !room.roundManager.canPlayerMove(playerId)) {
                        room.playerInputs.set(playerId, { vx: 0, vy: 0 });
                        break;
                    }

                    const payload = message.payload as PlayerMovePayload;
                    room.playerInputs.set(playerId, { vx: payload.vx, vy: payload.vy });
                    if (payload.vx !== 0 || payload.vy !== 0) {
                        room.telemetryTracker.recordActivity(playerId);
                    }
                    break;
                }

                case MessageType.TRANSFORM_PROP: {
                    const payload = message.payload as TransformPropPayload;
                    const playerToTransform = room.players.get(playerId);
                    if (playerToTransform && playerToTransform.role === PlayerRole.PROP) {
                        // Seuls l'humain et les props transformables du catalogue sont acceptés
                        const catalog = getRoomMap(room).layout.catalog;
                        const requested = findCatalogProp(catalog, payload.propId, payload.spriteKey || undefined);
                        const isAllowed = requested !== undefined &&
                            (requested.id === DEFAULT_PROPS[0].id || catalog.transformable.includes(requested));
                        const targetProp = isAllowed ? requested : playerToTransform.currentProp;
                        if (!targetProp) break;

                        // Le joueur doit avoir la place de prendre cette forme (sinon il se coincerait,
                        // ex : table de réunion contre un mur). On essaie l'orientation demandée, puis les suivantes.
                        const requestedVariant = Math.floor(Number(payload.variantIndex ?? 0)) || 0;
                        const fittingVariant = room.godPlayers.has(playerId)
                            ? Math.max(0, Math.min(targetProp.variants.length - 1, requestedVariant))
                            : findFittingVariant({
                                x: playerToTransform.x,
                                y: playerToTransform.y,
                                currentProp: playerToTransform.currentProp,
                                currentVariant: playerToTransform.variantIndex ?? 0,
                                walls: room.movementObstacles,
                                decor: room.decorSolidColliders,
                                tables: room.decorTableColliders,
                                mapWidth: GAME_CONFIG.MAP_WIDTH,
                                mapHeight: GAME_CONFIG.MAP_HEIGHT
                            }, targetProp, requestedVariant);

                        if (fittingVariant === null) {
                            // Refus : on renvoie au joueur sa forme actuelle (il l'avait déjà changée de son côté)
                            const current = playerToTransform.currentProp ?? DEFAULT_PROPS[0];
                            const isRotation = current.id === targetProp.id;
                            sendToPlayer(room.key, playerId, {
                                type: MessageType.TRANSFORM_PROP,
                                payload: {
                                    playerId,
                                    propId: current.id,
                                    variantIndex: playerToTransform.variantIndex ?? 0,
                                    spriteKey: current.internalName,
                                    currentProp: current,
                                    rejected: true
                                }
                            });
                            sendToPlayer(room.key, playerId, {
                                type: MessageType.CHAT_MESSAGE,
                                payload: {
                                    id: `${Date.now()}-transform`,
                                    senderId: 'system',
                                    senderName: 'Système',
                                    text: isRotation
                                        ? `Pas assez de place pour tourner ${targetProp.displayName} ici.`
                                        : `Pas assez de place pour te transformer en ${targetProp.displayName} ici.`,
                                    timestamp: Date.now(),
                                    isSystem: true
                                }
                            });
                            break;
                        }

                        playerToTransform.currentProp = targetProp;
                        playerToTransform.currentSpriteKey = targetProp.internalName;
                        playerToTransform.variantIndex = fittingVariant;
                        playerToTransform.maxHealth = targetProp.health;
                        if (playerToTransform.health > targetProp.health) {
                            playerToTransform.health = targetProp.health;
                        }
                        room.players.set(playerId, playerToTransform);

                        const nearestSeekerDist = getNearestSeekerDistance(room, playerToTransform);
                        room.telemetryTracker.recordTransform(
                            playerId,
                            targetProp.internalName,
                            nearestSeekerDist
                        );

                        console.log(`[GameServer][${room.key}] ${playerToTransform.name} transformé en ${targetProp.displayName}`);

                        broadcastToRoom(room.key, {
                            type: MessageType.TRANSFORM_PROP,
                            payload: {
                                playerId,
                                propId: targetProp.id,
                                variantIndex: fittingVariant,
                                spriteKey: targetProp.internalName,
                                currentProp: targetProp
                            }
                        });
                    }
                    break;
                }

                case MessageType.PROP_LOCK: {
                    const payload = message.payload as PropLockPayload;
                    const playerToLock = room.players.get(playerId);
                    if (playerToLock && playerToLock.role === PlayerRole.PROP) {
                        playerToLock.isLocked = payload.isLocked;
                        broadcastToRoom(room.key, {
                            type: MessageType.PROP_LOCK,
                            payload: { playerId, isLocked: payload.isLocked }
                        });
                    }
                    break;
                }

                case MessageType.PROP_PRECISION_MODE: {
                    const payload = message.payload as Partial<PropPrecisionModePayload>;
                    const propPlayer = room.players.get(playerId);
                    if (!propPlayer || propPlayer.role !== PlayerRole.PROP || !isAlive(propPlayer)) break;
                    propPlayer.isPrecisionMode = Boolean(payload?.enabled);
                    break;
                }

                case MessageType.PROP_CLONE: {
                    const propPlayer = room.players.get(playerId);
                    const now = Date.now();
                    const phase = room.roundManager.getPhase();
                    if (!propPlayer || propPlayer.role !== PlayerRole.PROP || !isAlive(propPlayer)) break;
                    // Pas de clone hors manche (le leurre n'a de sens que pendant la cachette / la chasse)
                    if (phase !== GamePhase.HIDING && phase !== GamePhase.HUNTING) break;
                    const maxHealth = propPlayer.maxHealth || propPlayer.currentProp?.health || 100;
                    const decision = canDeployPropClone({
                        now,
                        nextAvailableAt: room.propCloneCooldowns.get(playerId) ?? 0,
                        deployedCount: countPlayerClones(room, playerId),
                        playerHealth: propPlayer.health,
                        maxHealth,
                        isHuman: !propPlayer.currentProp || isHumanPropName(propPlayer.currentProp.internalName)
                    });
                    if (!decision.ok || !propPlayer.currentProp) {
                        sendPropCloneState(room, playerId, now);
                        break;
                    }

                    propPlayer.health -= decision.cost;
                    propPlayer.lastHitTimestamp = now;
                    room.playerRegenTimers.delete(playerId);
                    const session = room.roundManager.players.get(playerId);
                    if (session) session.health = propPlayer.health;

                    const clone: PropCloneData = {
                        id: `clone-${playerId}-${randomUUID()}`,
                        ownerId: playerId,
                        x: propPlayer.x,
                        y: propPlayer.y,
                        prop: propPlayer.currentProp,
                        variantIndex: propPlayer.variantIndex ?? 0
                    };
                    room.activeClones.set(clone.id, clone);
                    room.propCloneCooldowns.set(playerId, nextPropCloneCooldown(now));

                    broadcastToRoom(room.key, {
                        type: MessageType.PROP_CLONE_SPAWNED,
                        payload: {
                            clone,
                            ownerHealth: propPlayer.health,
                            ownerMaxHealth: maxHealth
                        } satisfies PropCloneSpawnedPayload
                    });
                    sendPropCloneState(room, playerId, now);
                    break;
                }

                case MessageType.PROP_CLONE_PICKUP: {
                    const propPlayer = room.players.get(playerId);
                    const now = Date.now();
                    const phase = room.roundManager.getPhase();
                    if (!propPlayer || propPlayer.role !== PlayerRole.PROP || !isAlive(propPlayer)) break;
                    if (phase !== GamePhase.HIDING && phase !== GamePhase.HUNTING) break;
                    // Comme pour les mines : le serveur choisit lui-même le clone, le sien et le plus proche.
                    const clone = findPickupableClone(room.activeClones.values(), playerId, propPlayer);
                    if (!clone) {
                        sendPropCloneState(room, playerId, now);
                        break;
                    }
                    destroyPropClone(room, clone.id, now);
                    // La charge est rendue : slot libéré et cooldown annulé (on peut replacer aussitôt).
                    room.propCloneCooldowns.delete(playerId);
                    sendPropCloneState(room, playerId, now);
                    break;
                }

                case MessageType.PROP_WHISTLE: {
                    const payload = message.payload as PropWhistlePayload;
                    const whistler = room.players.get(playerId);
                    if (!whistler || !isAlive(whistler)) break; // Les morts ne sifflent pas
                    const nearestSeekerDist = getNearestSeekerDistance(room, whistler);
                    room.telemetryTracker.recordTaunt(
                        playerId,
                        payload.soundKey || 'taunt_whistle',
                        nearestSeekerDist
                    );
                    broadcastToRoom(room.key, {
                        type: MessageType.PROP_WHISTLE,
                        payload: { playerId, soundKey: payload.soundKey }
                    });
                    break;
                }

                case MessageType.HUNTER_EMOTE: {
                    const payload = message.payload as Partial<HunterEmotePayload>;
                    const performer = room.players.get(playerId);
                    if (!performer || !isAlive(performer) || performer.role !== PlayerRole.HUNTER) break;
                    if (!payload?.emoteId || !DEFAULT_HUNTER_EMOTES.some((e: HunterEmoteDefinition) => e.id === payload.emoteId)) break;
                    broadcastToRoom(room.key, {
                        type: MessageType.HUNTER_EMOTE,
                        payload: { playerId, emoteId: payload.emoteId } satisfies HunterEmotePayload
                    });
                    break;
                }

                case MessageType.HUNTER_SHOOT: {
                    // Le client n'envoie que son intention : tout est vérifié et calculé côté serveur
                    handleHunterAttack(room, playerId, message.payload as HunterShootPayload);
                    break;
                }

                case MessageType.HUNTER_ZAP_AIM: {
                    const hunter = room.players.get(playerId);
                    const zap = room.activeZaps.get(playerId);
                    const payload = message.payload as HunterZapAimPayload;
                    if (
                        hunter &&
                        isAlive(hunter) &&
                        hunter.role === PlayerRole.HUNTER &&
                        room.roundManager.canPlayerShoot(playerId) &&
                        zap &&
                        Number.isFinite(payload?.targetX) &&
                        Number.isFinite(payload?.targetY)
                    ) {
                        zap.aimX = payload.targetX;
                        zap.aimY = payload.targetY;
                    }
                    break;
                }

                case MessageType.MINE_PICKUP: {
                    // Le serveur choisit lui-même la mine : une des siennes, posée, tout près du chasseur
                    const hunter = room.players.get(playerId);
                    const arsenal = room.arsenals.get(playerId);
                    if (!hunter || hunter.role !== PlayerRole.HUNTER || !isAlive(hunter) || !arsenal) break;
                    // Mêmes conditions que pour poser une mine
                    if (!room.roundManager.canPlayerShoot(playerId)) break;
                    const now = Date.now();
                    const mine = findPickableMine(room.activeMines, playerId, hunter, now);
                    if (!mine) break;
                    room.activeMines = room.activeMines.filter(m => m.id !== mine.id);
                    arsenal.pickUpMine(now);
                    broadcastToRoom(room.key, {
                        type: MessageType.MINE_REMOVED,
                        payload: { mineId: mine.id, hunterId: playerId } satisfies MineRemovedPayload
                    });
                    sendWeaponState(room, playerId, now);
                    break;
                }

                case MessageType.HUNTER_RELOAD: {
                    const hunter = room.players.get(playerId);
                    const arsenal = room.arsenals.get(playerId);
                    if (hunter && isAlive(hunter) && arsenal && arsenal.startReload(Date.now())) {
                        sendWeaponState(room, playerId);
                    }
                    break;
                }

                case MessageType.PLAYER_HIT: {
                    // Les clients ne peuvent plus infliger de dégâts aux autres : seul le serveur le fait.
                    // Exception de debug (touche K) : un joueur peut s'infliger des dégâts à lui-même.
                    if (!GAME_CONFIG.DEBUG_SELF_DAMAGE) break;
                    const payload = message.payload as { targetPlayerId?: string; damage?: number };
                    if (payload.targetPlayerId !== playerId) break;
                    const damage = Math.max(0, Math.min(100, Number(payload.damage) || 0));
                    applyDamage(room, playerId, damage);
                    break;
                }

                case MessageType.CHAT_MESSAGE: {
                    if (!chatBucket.tryConsume(now)) {
                        dropMessage(now);
                        ws.send(JSON.stringify({
                            type: MessageType.CHAT_MESSAGE,
                            payload: {
                                id: `${now}-ratelimit`,
                                senderId: 'system',
                                senderName: 'Système',
                                text: 'Vous envoyez des messages trop vite, patientez un instant.',
                                timestamp: now,
                                isSystem: true
                            }
                        } satisfies NetworkMessage));
                        break;
                    }
                    const senderSession = room.roundManager.players.get(playerId);
                    handleChatMessage(message.payload, {
                        ws,
                        playerId,
                        roomKey: room.key,
                        isHost: senderSession?.isHost ?? false,
                        commandsEnabled: room.roundManager.getPhase() === GamePhase.HIDING || room.roundManager.getPhase() === GamePhase.HUNTING,
                        players: room.players,
                        broadcastToRoom,
                        broadcastChatMessage: (role, chatMessage) => {
                            const phase = room.roundManager.getPhase();
                            if (phase === GamePhase.HIDING || phase === GamePhase.HUNTING) {
                                broadcastToPlayersWithRole(room.key, room.players, role, chatMessage);
                            } else {
                                broadcastToRoom(room.key, chatMessage);
                            }
                        },
                        killTarget: (targetId) => killPlayer(room, targetId),
                        damageTarget: (targetId, dmg) => applyDamage(room, targetId, dmg),
                        isGod: (targetId) => room.godPlayers.has(targetId),
                        toggleGod: (targetId) => {
                            if (room.godPlayers.has(targetId)) {
                                room.godPlayers.delete(targetId);
                                return false;
                            }
                            room.godPlayers.add(targetId);
                            return true;
                        },
                        setSpeed: (targetId, multiplier) => {
                            room.playerSpeeds.set(targetId, multiplier);
                        },
                        swapRole: (targetId) => swapPlayerRole(room, targetId),
                        kickTarget: (targetId, kickerName) =>
                            kickPlayerFromRoom(room, targetId, `Vous avez été expulsé par ${kickerName}.`),
                        adjustTime: (deltaSeconds) => room.roundManager.adjustTime(deltaSeconds),
                        endMatch: () => endRoomMatch(room),
                        getDayTime: () => room.frozenDayTime,
                        setDayTime: (frozenAt) => {
                            room.frozenDayTime = frozenAt;
                            broadcastToRoom(room.key, {
                                type: MessageType.DAY_TIME_SET,
                                payload: { frozenAt, speed: room.dayTimeSpeed }
                            });
                        },
                        getDayTimeSpeed: () => room.dayTimeSpeed,
                        setDayTimeSpeed: (speed) => {
                            room.dayTimeSpeed = speed;
                            broadcastToRoom(room.key, {
                                type: MessageType.DAY_TIME_SET,
                                payload: { frozenAt: room.frozenDayTime, speed }
                            });
                        },
                        onCheatCommand: (commandName) => {
                            if (room.isFreeplay || !room.telemetryTracker.isActive() || room.telemetryTracker.isUnranked()) return;
                            room.telemetryTracker.markUnranked();
                            broadcastToRoom(room.key, {
                                type: MessageType.CHAT_MESSAGE,
                                payload: {
                                    id: `${Date.now()}-unranked`,
                                    senderId: 'system',
                                    senderName: 'Système',
                                    text: `Commande /${commandName} utilisée par l'hôte : cette partie ne compte pas pour les statistiques ni les pièces.`,
                                    timestamp: Date.now(),
                                    isSystem: true
                                }
                            });
                        }
                    });
                    break;
                }
            }
        } catch (error) {
            console.error('Erreur lors du traitement du message WebSocket :', error);
        }
    });

    ws.on('close', () => {
        console.log('[GameServer] Client déconnecté', playerId);
        leaveCurrentRoom(ws, playerId);
        clients.delete(ws);
        clientNames.delete(playerId);
        clientUserIds.delete(playerId);
        lastSpeedAnomalyLog.delete(playerId);
    });
});

// Boucle de jeu principale (indépendante pour chaque salon actif)
const gameLoop = new GameLoop((deltaTime: number) => {
    const monitorTickStart = performance.now();
    const now = Date.now();

    rooms.forEach((room) => {
        const roomStart = performance.now();
        let collisionChecks = 0;
        updateGrenades(room, now);
        updateZaps(room, now, deltaTime);
        updateMines(room, now);

        room.arsenals.forEach((arsenal, hunterId) => {
            if (arsenal.update(now)) sendWeaponState(room, hunterId, now);
        });

        room.players.forEach((player, id) => {
            if (!isAlive(player) || !room.roundManager.canPlayerMove(id)) {
                return;
            }

            const input = room.playerInputs.get(id);
            if (input) {
                if (player.role === PlayerRole.PROP && player.isLocked) {
                    // Prop verrouillé : immobile
                } else {
                    const baseSpeedMult = room.playerSpeeds.get(id) ?? 1;
                    const speedMult =
                        player.role === PlayerRole.PROP && player.isPrecisionMode
                            ? baseSpeedMult * PRECISION_MODE_SPEED_MULTIPLIER
                            : baseSpeedMult;
                    const ignoreObstacles = room.godPlayers.has(id);
                    const isTableTuckProp = 'currentProp' in player && Boolean(player.currentProp?.tucksUnderTables);
                    const extraColliders = isTableTuckProp
                        ? [room.decorSolidColliders, room.decorTableColliders]
                        : [room.decorColliders];

                    // Nombre de rectangles candidats testés sur ce déplacement (baseline O(N))
                    if (!ignoreObstacles && (input.vx !== 0 || input.vy !== 0)) {
                        collisionChecks += room.movementObstacles.length;
                        for (const list of extraColliders) collisionChecks += list.length;
                    }

                    updatePlayerPosition(
                        player,
                        input.vx,
                        input.vy,
                        deltaTime,
                        room.movementObstacles,
                        speedMult,
                        ignoreObstacles,
                        (anomaly) => {
                            const lastLogged = lastSpeedAnomalyLog.get(id) ?? 0;
                            if (now - lastLogged >= 10_000) {
                                lastSpeedAnomalyLog.set(id, now);
                                console.warn(
                                    `[GameServer][${room.key}] SPEED_ANOMALY détectée pour ${player.name} (${anomaly.measured} > ${anomaly.expectedMax})`
                                );
                                void sendServerLog({
                                    serverId: SERVER_ID,
                                    level: 'WARN',
                                    event: 'SPEED_ANOMALY',
                                    userId: clientUserIds.get(id) ?? null,
                                    details: {
                                        roomKey: room.key,
                                        expectedMax: anomaly.expectedMax,
                                        measured: anomaly.measured,
                                        action: anomaly.action,
                                    },
                                });
                            }
                        },
                        ...extraColliders
                    );
                }
            }

            const maxHealth = player.maxHealth || 100;
            if (player.role === PlayerRole.PROP && player.health < maxHealth && player.health > 0) {
                const lastHit = player.lastHitTimestamp || 0;
                if (now - lastHit >= GAMEPLAY_CONFIG.regeneration_cooldown) {
                    const lastRegen = room.playerRegenTimers.get(id) || 0;
                    if (now - lastRegen >= GAMEPLAY_CONFIG.regeneration_interval) {
                        player.health = Math.min(maxHealth, player.health + GAMEPLAY_CONFIG.regeneration_amount);
                        room.playerRegenTimers.set(id, now);
                    }
                }
            }
        });

        room.lastTickCollisionChecks = collisionChecks;
        const tickMs = Number((performance.now() - roomStart).toFixed(2));

        const playersList = Array.from(room.players.values());
        if (playersList.length > 0) {
            broadcastToRoom(room.key, {
                type: MessageType.GAME_STATE_UPDATE,
                payload: {
                    players: playersList,
                    perf: {
                        tickMs,
                        collisionChecks,
                        spatialGridEnabled: room.useSpatialGrid
                    }
                }
            });
        }
    });
    instanceMonitor.recordTick(performance.now() - monitorTickStart);
});

gameLoop.start();

// Collecte continue : Heartbeat toutes les 8 secondes + log de démarrage
function emitHeartbeat(): void {
    let anyInGame = false;
    rooms.forEach((room) => {
        const phase = room.roundManager.getPhase();
        if (phase === GamePhase.HIDING || phase === GamePhase.HUNTING) {
            anyInGame = true;
        }
    });

    const playersCount = clients.size;
    const status =
        playersCount >= MAX_PLAYERS ? 'FULL' : anyInGame ? 'IN_GAME' : 'WAITING';

    void sendServerHeartbeat({
        metrics: instanceMonitor.sample(Array.from(rooms.values()).slice(0, 200).map(room => ({
            id: room.key, name: room.roomName, map: room.mapId,
            phase: room.roundManager.getPhase(), players: room.players.size, capacity: room.maxPlayers,
        }))),
        serverId: SERVER_ID,
        name: SERVER_NAME,
        host: SERVER_HOST,
        port: SERVER_PORT,
        map: CURRENT_MAP,
        status,
        playersCount,
        maxPlayers: MAX_PLAYERS,
    });
}

void sendServerLog({
    serverId: SERVER_ID,
    level: 'INFO',
    event: 'SERVER_STARTED',
    details: {
        port: SERVER_PORT,
        tickRate: 20,
        map: CURRENT_MAP,
    },
});
emitHeartbeat();
setInterval(emitHeartbeat, 8000);

// Renvoi des rapports de partie restés en attente (API indisponible au moment de la fin de partie)
async function retryPendingReports(): Promise<void> {
    const remaining = await flushPendingReports();
    if (remaining > 0) {
        console.warn(`[GameServer] ${remaining} rapport(s) de partie toujours en attente de l'API.`);
    }
}
void retryPendingReports();
setInterval(() => void retryPendingReports(), 60_000);
