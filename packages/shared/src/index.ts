export const GAME_NAME = "PropJV - Games";
export * from './monitoring.js';

export enum MessageType {
  // Les États
  WELCOME = 'WELCOME',
  PLAYER_JOINED = 'PLAYER_JOINED',
  PLAYER_LEFT = 'PLAYER_LEFT',

  // Salon et préparation
  CREATE_ROOM = 'CREATE_ROOM',
  JOIN_ROOM = 'JOIN_ROOM',
  LEAVE_ROOM = 'LEAVE_ROOM',
  LIST_ROOMS = 'LIST_ROOMS',
  ROOMS_LIST = 'ROOMS_LIST',
  ROOM_ERROR = 'ROOM_ERROR',
  UPDATE_ROOM_SETTINGS = 'UPDATE_ROOM_SETTINGS',
  ROOM_SETTINGS_UPDATED = 'ROOM_SETTINGS_UPDATED',
  KICK_PLAYER = 'KICK_PLAYER',
  MAP_VOTE_START = 'MAP_VOTE_START',
  MAP_VOTE_CAST = 'MAP_VOTE_CAST',
  MAP_VOTE_UPDATE = 'MAP_VOTE_UPDATE',
  MAP_VOTE_RESULT = 'MAP_VOTE_RESULT',
  MAP_LOADED = 'MAP_LOADED',
  KICKED = 'KICKED',
  LOBBY_STATE = 'LOBBY_STATE',
  PLAYER_TOGGLE_READY = 'PLAYER_TOGGLE_READY',
  START_COUNTDOWN = 'START_COUNTDOWN',
  ROUND_TIMER_TICK = 'ROUND_TIMER_TICK',

  // Actions de jeu
  PLAYER_MOVE = 'PLAYER_MOVE',
  TRANSFORM_PROP = 'TRANSFORM_PROP',
  HUNTER_SHOOT = 'HUNTER_SHOOT',
  HUNTER_ZAP_AIM = 'HUNTER_ZAP_AIM',
  HUNTER_RELOAD = 'HUNTER_RELOAD',
  WEAPON_STATE = 'WEAPON_STATE',
  GRENADE_EXPLODED = 'GRENADE_EXPLODED',
  ZAP_STATE = 'ZAP_STATE',
  MINE_EXPLODED = 'MINE_EXPLODED',
  /** Client -> Serveur : le chasseur ramasse une de ses mines posées (touche F) */
  MINE_PICKUP = 'MINE_PICKUP',
  /** Serveur -> Clients : une mine a été ramassée, elle disparaît sans exploser */
  MINE_REMOVED = 'MINE_REMOVED',
  PLAYER_HIT = 'PLAYER_HIT',
  PLAYER_DIED = 'PLAYER_DIED',
  MAP_LAYOUT = 'MAP_LAYOUT',
  PROP_LOCK = 'PROP_LOCK',
  PROP_CLONE = 'PROP_CLONE',
  PROP_CLONE_PICKUP = 'PROP_CLONE_PICKUP',
  PROP_CLONE_SPAWNED = 'PROP_CLONE_SPAWNED',
  PROP_CLONE_DESTROYED = 'PROP_CLONE_DESTROYED',
  PROP_CLONE_STATE = 'PROP_CLONE_STATE',
  PROP_WHISTLE = 'PROP_WHISTLE',
  HUNTER_EMOTE = 'HUNTER_EMOTE',
  CHAT_MESSAGE = 'CHAT_MESSAGE',
  HITBOX_TOGGLE = 'HITBOX_TOGGLE',
  /** Moment de la journée figé par l'hôte (/daytime), ou cycle normal rétabli */
  DAY_TIME_SET = 'DAY_TIME_SET',
  PROP_PRECISION_MODE = 'PROP_PRECISION_MODE',
  PING = 'PING',
  PONG = 'PONG',

  // État général
  GAME_START = 'GAME_START',
  ROUND_START = 'ROUND_START',
  ROUND_END = 'ROUND_END',
  GAME_END = 'GAME_END',
  GAME_STATE_UPDATE = 'GAME_STATE_UPDATE'
}

export enum GamePhase {
  LOBBY = 'LOBBY',
  COUNTDOWN = 'COUNTDOWN',
  HIDING = 'HIDING',
  HUNTING = 'HUNTING',
  ROUND_END = 'ROUND_END'
}

// Les roles existants dans le jeu
export enum PlayerRole {
  HUNTER = 'HUNTER',
  PROP = 'PROP',
  SPECTATOR = 'SPECTATOR'
}

// Configuration du gameplay et des mécaniques de survie
export interface GameplayConfig {
  /** Durée d'affichage des infos et de la barre de vie après un hit (en ms, ex: 5000 = 5s) */
  shows_infos_duration: number;
  /** Temps sans dégâts avant que la régénération ne commence (en ms, ex: 10000 = 10s) */
  regeneration_cooldown: number;
  /** Intervalle entre chaque tick de régénération (en ms, ex: 500 = 0.5s) */
  regeneration_interval: number;
  /** PVs régénérés à chaque intervalle */
  regeneration_amount: number;
}

export const GAMEPLAY_CONFIG: GameplayConfig = {
  shows_infos_duration: 5000,      // 5 secondes
  regeneration_cooldown: 10000,    // 10 secondes après le dernier hit
  regeneration_interval: 500,      // Toutes les 0.5 secondes
  regeneration_amount: 1           // +1 PV
};

/** Palette ids come from the database catalogue; `base` is the native sprite. */
export type CharacterColorId = 'base' | (string & {});

export interface CharacterPaletteDefinition {
  numericId: number;
  colorId: Exclude<CharacterColorId, 'base'>;
  name: string;
  description: string;
  price: number;
  swatchHex: string;
  swatchGradient?: string;
  mode: 'SOLID' | 'GRADIENT';
  primaryHex: string;
  secondaryHex?: string;
  eyeHex: string;
  appearance?: CharacterPaletteAppearance;
  unlockSource: CharacterColorUnlockSource;
  isActive: boolean;
  achievementHint?: string;
}

export type CharacterColorUnlockSource = 'free' | 'shop' | 'achievement';

export type PaletteFinishStyle = 'STANDARD' | 'METALLIC' | 'CRYSTAL';

export interface CharacterPaletteAppearance {
  /** Position (5–95 %) where the color blend reaches its midpoint. */
  gradientMidpoint: number;
  finishStyle: PaletteFinishStyle;
  highlightHex: string;
  sparkleHex: string;
  facetHex: string;
  finishIntensity: number;
}

const QUEST_PALETTE_APPEARANCE: Readonly<Record<string, Omit<CharacterPaletteAppearance, 'gradientMidpoint'>>> = {
  iron: { finishStyle: 'METALLIC', highlightHex: '#f8fafc', sparkleHex: '#cbd5e1', facetHex: '#94a3b8', finishIntensity: 58 },
  bronze: { finishStyle: 'METALLIC', highlightHex: '#fff1d2', sparkleHex: '#fb923c', facetHex: '#facc15', finishIntensity: 66 },
  silver: { finishStyle: 'METALLIC', highlightHex: '#ffffff', sparkleHex: '#bfdbfe', facetHex: '#e0f2fe', finishIntensity: 70 },
  gold: { finishStyle: 'METALLIC', highlightHex: '#fffbe6', sparkleHex: '#ffcf33', facetHex: '#f1b800', finishIntensity: 84 },
  platinum: { finishStyle: 'METALLIC', highlightHex: '#ffffff', sparkleHex: '#c4b5fd', facetHex: '#dbeafe', finishIntensity: 76 },
  crystal: { finishStyle: 'CRYSTAL', highlightHex: '#c4b5fd', sparkleHex: '#67e8f9', facetHex: '#f7d83d', finishIntensity: 92 },
  diamond: { finishStyle: 'CRYSTAL', highlightHex: '#ffffff', sparkleHex: '#7dd3fc', facetHex: '#c4b5fd', finishIntensity: 94 },
};

/** Supplies backwards-compatible visuals for palettes created before appearance was stored. */
export function normalizePaletteAppearance(
  value: unknown,
  colorId: string,
  unlockSource: CharacterColorUnlockSource,
  primaryHex: string,
): CharacterPaletteAppearance {
  const defaults = unlockSource === 'achievement'
    ? QUEST_PALETTE_APPEARANCE[colorId] ?? {
      finishStyle: 'METALLIC' as const, highlightHex: '#ffffff', sparkleHex: primaryHex, facetHex: '#cbd5e1', finishIntensity: 38,
    }
    : { finishStyle: 'STANDARD' as const, highlightHex: '#ffffff', sparkleHex: primaryHex, facetHex: primaryHex, finishIntensity: 0 };
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const isHex = (candidate: unknown): candidate is string => typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate);
  const midpoint = Number(record.gradientMidpoint);
  const intensity = Number(record.finishIntensity);
  const style = record.finishStyle;
  return {
    gradientMidpoint: Number.isFinite(midpoint) ? Math.max(5, Math.min(95, midpoint)) : 50,
    finishStyle: style === 'METALLIC' || style === 'CRYSTAL' || style === 'STANDARD' ? style : defaults.finishStyle,
    highlightHex: isHex(record.highlightHex) ? record.highlightHex : defaults.highlightHex,
    sparkleHex: isHex(record.sparkleHex) ? record.sparkleHex : defaults.sparkleHex,
    facetHex: isHex(record.facetHex) ? record.facetHex : defaults.facetHex,
    finishIntensity: Number.isFinite(intensity) ? Math.max(0, Math.min(100, intensity)) : defaults.finishIntensity,
  };
}

export interface CharacterColorOption {
  id: CharacterColorId;
  label: string;
  hunterBaseLabel: string;
  propBaseLabel: string;
  swatchHex: string;
  swatchGradient?: string;
  propSwatchHex?: string;
  unlockSource: CharacterColorUnlockSource;
  achievementHint?: string;
  isActive?: boolean;
}

/**
 * Skins « succès » débloqués en trouvant le canard de la même matière pendant la visite libre (JPO).
 * Clé : flag du canard dans freeplayContent.json ; valeur : couleur débloquée (Hunter, Canard et drone).
 */
export const VISIT_DUCK_COLOR_UNLOCKS: Readonly<Record<string, CharacterColorId>> = {
  duck_fer: 'iron',
  duck_bronze: 'bronze',
  duck_argente: 'silver',
  duck_dore: 'gold',
  duck_platine: 'platinum',
  duck_cristal: 'crystal',
  duck_diamant: 'diamond'
};

/** Couleurs débloquées par les canards trouvés (flags de la visite) */
export function colorsFromVisitFlags(flags: Record<string, unknown>): CharacterColorId[] {
  return Object.entries(VISIT_DUCK_COLOR_UNLOCKS)
    .filter(([flag]) => flags[flag] === true)
    .map(([, color]) => color);
}

function achievementColor(
  id: CharacterColorId,
  label: string,
  swatchHex: string,
  swatchGradient: string,
  achievementHint = '???'
): CharacterColorOption {
  return {
    id,
    label,
    hunterBaseLabel: label,
    propBaseLabel: label,
    swatchHex,
    swatchGradient,
    unlockSource: 'achievement',
    achievementHint
  };
}

export const CHARACTER_COLOR_OPTIONS: CharacterColorOption[] = [
  {
    id: 'base',
    label: 'Gris / Base',
    hunterBaseLabel: 'Gris',
    propBaseLabel: 'Jaune',
    swatchHex: '#94a3b8',
    propSwatchHex: '#facc15',
    unlockSource: 'free'
  },
  {
    id: 'red',
    label: 'Rouge',
    hunterBaseLabel: 'Rouge',
    propBaseLabel: 'Rouge',
    swatchHex: '#dc2626',
    unlockSource: 'shop'
  },
  {
    id: 'black',
    label: 'Noir',
    hunterBaseLabel: 'Noir',
    propBaseLabel: 'Noir',
    swatchHex: '#1f2937',
    unlockSource: 'shop'
  },
  {
    id: 'violet',
    label: 'Violet',
    hunterBaseLabel: 'Violet (Fuchsia)',
    propBaseLabel: 'Violet (Fuchsia)',
    swatchHex: '#d946ef',
    unlockSource: 'shop'
  },
  {
    id: 'cowboy',
    label: 'Cowboy',
    hunterBaseLabel: 'Cowboy',
    propBaseLabel: 'Cowboy',
    swatchHex: '#c2864e',
    swatchGradient: 'linear-gradient(135deg, #c2864e 0%, #c2864e 48%, #4772ab 52%, #253b59 100%)',
    unlockSource: 'shop'
  },
  {
    id: 'emerald',
    label: 'Émeraude',
    hunterBaseLabel: 'Émeraude',
    propBaseLabel: 'Émeraude',
    swatchHex: '#10b981',
    swatchGradient: 'linear-gradient(135deg, #34d399 0%, #059669 52%, #06b6d4 100%)',
    unlockSource: 'shop'
  },
  {
    id: 'sunset',
    label: 'Crépuscule',
    hunterBaseLabel: 'Crépuscule',
    propBaseLabel: 'Crépuscule',
    swatchHex: '#f97316',
    swatchGradient: 'linear-gradient(135deg, #fb923c 0%, #ef4444 45%, #7c3aed 100%)',
    unlockSource: 'shop'
  },
  achievementColor('iron', 'Fer', '#64748b', 'linear-gradient(135deg, #b8c6d8 0%, #64748b 52%, #1e293b 100%)', 'Trouvez le canard de fer pendant la visite libre'),
  achievementColor('bronze', 'Bronze', '#b45309', 'linear-gradient(135deg, #fed7aa 0%, #c2641e 50%, #3b1908 100%)', 'Trouvez le canard de bronze pendant la visite libre'),
  achievementColor('silver', 'Argent', '#cbd5e1', 'linear-gradient(135deg, #ffffff 0%, #b8c6d8 52%, #3a4658 100%)', 'Trouvez le canard argenté pendant la visite libre'),
  achievementColor('gold', 'Or', '#facc15', 'linear-gradient(135deg, #fef9c3 0%, #eab308 50%, #683404 100%)', 'Trouvez le canard doré pendant la visite libre'),
  achievementColor('platinum', 'Platine', '#a5b4fc', 'linear-gradient(135deg, #ffffff 0%, #b4bef8 50%, #363a62 100%)', 'Trouvez le canard de platine pendant la visite libre'),
  achievementColor('crystal', 'Cristal', '#38bdf8', 'linear-gradient(135deg, #d8f8ff 0%, #38bdf8 48%, #a855f7 82%, #1e2a76 100%)', 'Trouvez le canard de cristal pendant la visite libre'),
  achievementColor('diamond', 'Diamant', '#22d3ee', 'linear-gradient(135deg, #ffffff 0%, #9ce8ff 45%, #2492d8 80%, #0e4888 100%)', 'Trouvez le canard de diamant pendant la visite libre')
];

/** Identifiant d'icône vectorielle associée à un taunt. */
export function getTauntIcon(name: string): string {
  if (name.includes('chicken') || name.includes('quack')) return 'bird';
  if (name.includes('laugh')) return 'flame';
  if (name.includes('whistle') || name.includes('boing')) return 'music';
  return 'megaphone';
}

/** Identifiant d'icône vectorielle associée à une classe de Chasseur. */
export function getClassIcon(name: string): string {
  if (name.includes('juggernaut') || name.includes('colosse')) return 'shield';
  return 'crosshair';
}

const ACHIEVEMENT_COLOR_ID_SET = new Set<string>(
  CHARACTER_COLOR_OPTIONS.filter((c) => c.unlockSource === 'achievement').map((c) => c.id)
);

export function getCharacterColorOption(colorId: CharacterColorId): CharacterColorOption | undefined {
  return CHARACTER_COLOR_OPTIONS.find((c) => c.id === colorId);
}

export function isAchievementColorId(colorId: CharacterColorId): boolean {
  return ACHIEVEMENT_COLOR_ID_SET.has(colorId);
}

export function isValidCharacterColorId(value: unknown): value is CharacterColorId {
  return typeof value === 'string' && (value === 'base' || /^[a-z][a-z0-9_]{1,63}$/.test(value));
}

export function normalizeCharacterColorId(
  value: unknown,
  fallback: CharacterColorId = 'base'
): CharacterColorId {
  return isValidCharacterColorId(value) ? value : fallback;
}

export type CharacterHatId = 'none' | 'cowboy' | 'crown' | 'cap' | 'wizard';

export interface CharacterHatOption {
  id: CharacterHatId;
  name: string;
  description: string;
}

export const CHARACTER_HAT_OPTIONS: CharacterHatOption[] = [
  {
    id: 'none',
    name: 'Aucun',
    description: 'Tête libre'
  },
  {
    id: 'cowboy',
    name: 'Chapeau Cowboy',
    description: 'Style Western'
  },
  {
    id: 'crown',
    name: 'Couronne Royale',
    description: 'Or & gemmes'
  },
  {
    id: 'cap',
    name: 'Casquette Cyber',
    description: 'Visière néon'
  },
  {
    id: 'wizard',
    name: 'Chapeau Sorcier',
    description: 'Mystique doré'
  }
];

export function isValidCharacterHatId(value: unknown): value is CharacterHatId {
  return (
    value === 'none' ||
    value === 'cowboy' ||
    value === 'crown' ||
    value === 'cap' ||
    value === 'wizard'
  );
}

export function normalizeCharacterHatId(
  value: unknown,
  fallback: CharacterHatId = 'none'
): CharacterHatId {
  return isValidCharacterHatId(value) ? value : fallback;
}

export interface BasePlayer {
  id: string;
  name: string;
  x: number;
  y: number;
  health: number;
  maxHealth?: number;
  lastHitTimestamp?: number; // Timestamp du dernier hit reçu
  hunterColor?: CharacterColorId;
  propColor?: CharacterColorId;
  droneColor?: CharacterColorId;
  hunterHat?: CharacterHatId;
  propHat?: CharacterHatId;
}

export interface PropVariant {
  assetPath: string;
  width: number;
  height: number;
  orientationName?: string;
  /**
   * Rectangle de collision au sol, relatif au coin haut-gauche de l'image (éditeur de collision de Tiled).
   * Absent : le joueur transformé garde un cercle de rayon hitboxRadius.
   */
  collision?: { x: number; y: number; width: number; height: number };
  /** Pas d'ombre projetée (propriété "ombre" décochée sur l'image dans Tiled) : objet ET joueur transformé */
  noShadow?: boolean;
}

export interface PropDefinition {
  id: number;
  internalName: string;
  displayName: string;
  health: number;
  hitboxRadius: number;
  variants: PropVariant[];
  // Rétro-compatibilité / raccourcis vers la variante par défaut
  assetPath: string;
  width: number;
  height: number;
  /** Siège (chaise, fauteuil, tabouret) : il peut se ranger contre une table, à moitié dessous */
  tucksUnderTables?: boolean;
}

export const DEFAULT_PROPS: PropDefinition[] = [
  {
    id: 1,
    internalName: 'prop_human',
    displayName: 'Humain',
    health: 100,
    hitboxRadius: 13,
    variants: [
      { assetPath: '', width: 24, height: 48, orientationName: 'Face' }
    ],
    assetPath: '',
    width: 24,
    height: 48
  },
  {
    id: 2,
    internalName: 'prop_wall_painting',
    displayName: 'Tableau Mural',
    health: 50,
    hitboxRadius: 15,
    variants: [
      { assetPath: '/assets/props/board/Tableau_Mur.png', width: 32, height: 32, orientationName: 'Face' }
    ],
    assetPath: '/assets/props/board/Tableau_Mur.png',
    width: 32,
    height: 32
  },
  {
    id: 3,
    internalName: 'prop_chair',
    displayName: 'Chaise',
    health: 40,
    hitboxRadius: 15,
    variants: [
      { assetPath: '/assets/props/chair/Chair_F.png', width: 32, height: 64, orientationName: 'Face (Sud)' },
      { assetPath: '/assets/props/chair/Chair_R.png', width: 32, height: 64, orientationName: 'Droite (Est)' },
      { assetPath: '/assets/props/chair/Chair_B.png', width: 32, height: 64, orientationName: 'Dos (Nord)' },
      { assetPath: '/assets/props/chair/Chair_L.png', width: 32, height: 64, orientationName: 'Gauche (Ouest)' }
    ],
    assetPath: '/assets/props/chair/Chair_F.png',
    width: 32,
    height: 64
  },
  {
    id: 4,
    internalName: 'prop_desk',
    displayName: 'Bureau',
    health: 80,
    hitboxRadius: 15,
    variants: [
      { assetPath: '/assets/props/desk/Desk_F.png', width: 64, height: 32, orientationName: 'Face (Sud)' },
      { assetPath: '/assets/props/desk/Desk_R.png', width: 32, height: 64, orientationName: 'Droite (Est)' }
    ],
    assetPath: '/assets/props/desk/Desk_F.png',
    width: 64,
    height: 32
  },
  {
    id: 5,
    internalName: 'prop_bag',
    displayName: 'Sac à dos',
    health: 45,
    hitboxRadius: 14,
    variants: [
      { assetPath: '/assets/props/bag/Bag_F.png', width: 32, height: 32, orientationName: 'Face (Sud)' },
      { assetPath: '/assets/props/bag/Bag_B.png', width: 32, height: 32, orientationName: 'Dos (Nord)' }
    ],
    assetPath: '/assets/props/bag/Bag_F.png',
    width: 32,
    height: 32
  },
  {
    id: 6,
    internalName: 'prop_can',
    displayName: 'Canette',
    health: 20,
    hitboxRadius: 10,
    variants: [
      { assetPath: '/assets/props/can/Can_F.png', width: 32, height: 32, orientationName: 'Face (Sud)' },
      { assetPath: '/assets/props/can/Can_B.png', width: 32, height: 32, orientationName: 'Dos (Nord)' }
    ],
    assetPath: '/assets/props/can/Can_F.png',
    width: 32,
    height: 32
  },
  {
    id: 7,
    internalName: 'prop_vending_machine',
    displayName: 'Distributeur',
    health: 150,
    hitboxRadius: 22,
    variants: [
      { assetPath: '/assets/props/vending_machine/Vending_machine_F.png', width: 48, height: 64, orientationName: 'Face (Sud)' }
    ],
    assetPath: '/assets/props/vending_machine/Vending_machine_F.png',
    width: 48,
    height: 64
  }
];

/** Motif insensible à la casse identifiant la forme humaine par défaut (non transformée). */
export const HUMAN_PROP_INTERNAL_NAME_PATTERN = /^(prop_)?human$/i;

/** Retourne vrai si l'identifiant correspond à la forme humaine par défaut (Human / prop_human). */
export function isHumanPropName(propName: string | null | undefined): boolean {
  if (!propName) return false;
  return HUMAN_PROP_INTERNAL_NAME_PATTERN.test(propName.trim());
}

/** Résout un prop par défaut depuis son internalName (ou nom court), en excluant la forme humaine. */
export function findDefaultPropByName(propName: string | null | undefined): PropDefinition | undefined {
  if (!propName) return undefined;
  const normalized = propName.trim().toLowerCase();
  if (!normalized || HUMAN_PROP_INTERNAL_NAME_PATTERN.test(normalized)) return undefined;

  return DEFAULT_PROPS.find((prop) => {
    const internal = prop.internalName.toLowerCase();
    return (
      internal === normalized ||
      internal === `prop_${normalized}` ||
      prop.displayName.toLowerCase() === normalized
    );
  });
}

// Joueur Prop
export interface PropPlayer extends BasePlayer {
  role: PlayerRole.PROP;
  isLocked: boolean;
  isPrecisionMode?: boolean;
  currentProp?: PropDefinition;
  variantIndex?: number;
  currentSpriteKey?: string;
}

// Joueur Hunter
export interface HunterPlayer extends BasePlayer {
  role: PlayerRole.HUNTER;
  ammo?: number;
}

// Joueur Spectateur
export interface SpectatorPlayer extends BasePlayer {
  role: PlayerRole.SPECTATOR;
}

export type Player = PropPlayer | HunterPlayer | SpectatorPlayer;

// Les Payloads pour chaque action (les principaux)

export interface PlayerMovePayload {
  playerId: string;
  vx: number;
  vy: number;
  x?: number;
  y?: number;
}

export interface TransformPropPayload {
  playerId: string;
  propId?: number;
  variantIndex?: number;
  spriteKey?: string; // Objet de la transformation
  currentProp?: PropDefinition;
  /** Serveur -> joueur : transformation refusée (pas assez de place), forme actuelle renvoyée */
  rejected?: boolean;
}

export const PRECISION_MODE_SPEED_MULTIPLIER = 0.3;   // 30% de la vitesse normale
export const PRECISION_CLICK_TRANSFORM_RANGE = 180;   // Portée max en px pour copier un objet au clic

export interface PropPrecisionModePayload {
  playerId: string;
  enabled: boolean;
}

export const PROP_CLONE_MAX_DEPLOYED = 3;
export const PROP_CLONE_COOLDOWN_MS = 15000;
export const PROP_CLONE_HP_COST_RATIO = 0.1;
export const PROP_CLONE_MIN_HP_COST = 5;
export const PROP_CLONE_PICKUP_RADIUS = 36;

/** Clone que son propriétaire peut reprendre (mêmes règles côté client et côté serveur) */
export interface PickupableClone {
  id: string;
  ownerId: string;
  x: number;
  y: number;
}

/**
 * Clone que son propriétaire peut reprendre : le sien, posé à moins de `radius` px de lui.
 * S'il y en a plusieurs, le plus proche. null sinon.
 */
export function findPickupableClone<T extends PickupableClone>(
  clones: Iterable<T>,
  ownerId: string,
  position: { x: number; y: number },
  radius: number = PROP_CLONE_PICKUP_RADIUS
): T | null {
  let best: T | null = null;
  let bestDist = radius;
  for (const clone of clones) {
    if (clone.ownerId !== ownerId) continue;
    const dist = Math.hypot(clone.x - position.x, clone.y - position.y);
    if (dist <= bestDist) {
      best = clone;
      bestDist = dist;
    }
  }
  return best;
}

export interface PropCloneData {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  prop: PropDefinition;
  variantIndex: number;
}

export interface PropCloneSpawnedPayload {
  clone: PropCloneData;
  ownerHealth: number;
  ownerMaxHealth: number;
}

export interface PropCloneDestroyedPayload {
  cloneId: string;
  ownerId: string;
  x: number;
  y: number;
}

export interface PropCloneStatePayload {
  deployedCount: number;
  maxDeployed: number;
  cooldownRemainingMs: number;
}

// =========================================================================
// COMBAT : armes des chasseurs
// Les valeurs sont partagées pour que le client affiche les mêmes portées / délais,
// mais seul le serveur les applique (serveur autoritaire).
// =========================================================================

export enum WeaponType {
  PISTOL = 'PISTOL',
  CROWBAR = 'CROWBAR',
  GRENADE = 'GRENADE',
  ZAP = 'ZAP',
  MINE = 'MINE'
}

export interface WeaponDefinition {
  type: WeaponType;
  displayName: string;
  /** Touche de sélection rapide (1..5) */
  slot: number;
  /** Dégâts infligés (grenade/mine : dégâts au centre ; zap : dégâts par seconde) */
  damage: number;
  /** Portée max en px */
  range: number;
  /** Délai minimum entre deux utilisations (ms) */
  cooldownMs: number;
  /** Taille du chargeur (armes à munitions uniquement) */
  magazineSize?: number;
  /** Durée de rechargement (ms) */
  reloadMs?: number;
  /** Angle d'attaque total en degrés (corps à corps) */
  arcDegrees?: number;
  /** Durée d'émission continue (zap, ms) */
  durationMs?: number;
  /** Rayon d'explosion (grenade / mine) */
  blastRadius?: number;
  /** Délai d'armement / avant explosion après le lancer (ms) */
  fuseMs?: number;
  /** Rayon de détection d'un prop (mine) */
  triggerRadius?: number;
  /** Nombre max déployé simultanément par chasseur (mine) */
  maxDeployed?: number;
  /** Distance max (px) entre le chasseur et sa mine pour la ramasser (mine) */
  pickupRadius?: number;
  /** Part des dégâts conservée au bord de l'explosion (0.35 = 35 %) */
  edgeDamageRatio?: number;
  iconPath?: string;
  groundIconPath?: string;
}

export const WEAPONS: Record<WeaponType, WeaponDefinition> = {
  [WeaponType.PISTOL]: {
    type: WeaponType.PISTOL,
    displayName: 'Fusil',
    slot: 1,
    damage: 20,
    range: 400,
    cooldownMs: 350,
    magazineSize: 6,
    reloadMs: 1800,
    iconPath: '/assets/weapons/rifle.png'
  },
  [WeaponType.CROWBAR]: {
    type: WeaponType.CROWBAR,
    displayName: 'Canon à ondes',
    slot: 2,
    damage: 40,
    range: 80,
    cooldownMs: 700,
    arcDegrees: 100,
    iconPath: '/assets/weapons/wave_gun.png'
  },
  [WeaponType.GRENADE]: {
    type: WeaponType.GRENADE,
    displayName: 'Lanceur',
    slot: 3,
    damage: 70,
    range: 260,
    cooldownMs: 25000,
    blastRadius: 80,
    fuseMs: 1200,
    edgeDamageRatio: 0.35,
    iconPath: '/assets/weapons/launcher.png'
  },
  [WeaponType.ZAP]: {
    type: WeaponType.ZAP,
    displayName: 'Zap Laser',
    slot: 4,
    damage: 30,
    range: 360,
    durationMs: 3000,
    cooldownMs: 5000,
    iconPath: '/assets/weapons/zap.png'
  },
  [WeaponType.MINE]: {
    type: WeaponType.MINE,
    displayName: 'Mines',
    slot: 5,
    damage: 60,
    // Lancer court : la mine se pose près du chasseur (avant : 220)
    range: 90,
    cooldownMs: 400,
    fuseMs: 350,
    triggerRadius: 22,
    blastRadius: 65,
    edgeDamageRatio: 0.4,
    maxDeployed: 5,
    pickupRadius: 36,
    iconPath: '/assets/weapons/landmine_launcher.png',
    groundIconPath: '/assets/weapons/landmine.png'
  }
};

export const WEAPON_ORDER: WeaponType[] = [
  WeaponType.PISTOL,
  WeaponType.CROWBAR,
  WeaponType.GRENADE,
  WeaponType.ZAP,
  WeaponType.MINE
];

/** Client -> Serveur : intention de tir. Le serveur calcule lui-même qui est touché. */
export interface HunterShootPayload {
  weapon: WeaponType;
  /** Point visé (coordonnées monde) */
  targetX: number;
  targetY: number;
  /** Ignoré par le serveur (l'ID vient de la connexion), conservé pour compatibilité */
  hunterId?: string;
}

/** Serveur -> Clients : résultat d'une attaque, pour les effets visuels */
export interface ShotFiredPayload {
  hunterId: string;
  weapon: WeaponType;
  originX: number;
  originY: number;
  /** Point d'impact (pistolet / zap), point frappé (canon à ondes) ou point d'atterrissage (grenade / mine) */
  impactX: number;
  impactY: number;
  hitPlayerIds: string[];
  /** Grenade / Mine : délai avant explosion / armement (ms) */
  fuseMs?: number;
  grenadeId?: string;
  mineId?: string;
}

export interface GrenadeExplodedPayload {
  grenadeId: string;
  hunterId: string;
  x: number;
  y: number;
  radius: number;
  hitPlayerIds: string[];
}

/** Serveur -> Clients : mine ramassée par son chasseur (retirée sans explosion) */
export interface MineRemovedPayload {
  mineId: string;
  hunterId: string;
}

export interface MineExplodedPayload {
  mineId: string;
  hunterId: string;
  x: number;
  y: number;
  radius: number;
  hitPlayerIds: string[];
}

/** Client -> Serveur : mise à jour de la visée pendant que le Zap est actif */
export interface HunterZapAimPayload {
  targetX: number;
  targetY: number;
}

/** Serveur -> Clients : état continu du faisceau laser Zap */
export interface ZapStatePayload {
  hunterId: string;
  active: boolean;
  originX: number;
  originY: number;
  impactX: number;
  impactY: number;
  hitPlayerId?: string;
}

/** Client -> Serveur : demande de rechargement du pistolet */
export interface HunterReloadPayload {
  weapon?: WeaponType;
}

export interface WeaponSlotState {
  weapon: WeaponType;
  ammo?: number;
  magazineSize?: number;
  /** Nombre actuellement posé sur la carte (mine) */
  deployedCount?: number;
  /** Nombre maximum posable simultanément (mine) */
  maxDeployed?: number;
  /** Temps restant d'activation continue (zap, ms) */
  activeRemainingMs?: number;
  /** Temps restant avant de pouvoir réutiliser l'arme (ms, relatif pour éviter les écarts d'horloge) */
  cooldownRemainingMs: number;
  /** Temps restant de rechargement (ms), 0 si pas en rechargement */
  reloadRemainingMs: number;
}

/** Serveur -> chasseur concerné : état officiel de son arsenal */
export interface WeaponStatePayload {
  weapons: WeaponSlotState[];
}

export const DEFAULT_SEEKER_MAX_HP = 150;
export const SEEKER_MISS_PENALTY = 5;

export interface PlayerHitPayload {
  targetPlayerId: string;
  damage: number;
  isKilled: boolean;
  attackerId?: string;
  weapon?: WeaponType;
  health?: number;
  maxHealth?: number;
  lastHitTimestamp?: number;
  isMissPenalty?: boolean;
}

/** Mort d'un joueur : il passe en rôle SPECTATOR jusqu'à la fin de la manche */
export interface PlayerDiedPayload {
  playerId: string;
  playerName: string;
  killerId?: string;
  killerName?: string;
  weapon?: WeaponType;
  x: number;
  y: number;
  /** Prop sous lequel le joueur était caché au moment de sa mort */
  propDisplayName?: string;
}

/**
 * Zone touchable d'un joueur : le rectangle de son sprite (ce que le chasseur voit et vise),
 * et non le petit cercle de collision au sol.
 */
export function getPlayerHurtbox(x: number, y: number, prop: PropDefinition | undefined, variantIndex: number = 0): Rectangle {
  const def = prop ?? DEFAULT_PROPS[0];
  const variant = def.variants?.[variantIndex] ?? def.variants?.[0];
  const width = variant?.width || def.width || 32;
  const height = variant?.height || def.height || 32;
  const radius = def.hitboxRadius || 10;
  return { x: x - width / 2, y: y + radius - height, width, height };
}

/**
 * Rectangle de collision d'un joueur transformé, en coordonnées monde, ou null s'il utilise un cercle.
 * Même placement que le sprite : l'image va de y + hitboxRadius - hauteur à y + hitboxRadius.
 */
export function getPropCollisionRect(x: number, y: number, prop: PropDefinition | undefined, variantIndex: number = 0): Rectangle | null {
  const variant = prop?.variants?.[variantIndex] ?? prop?.variants?.[0];
  if (!prop || !variant?.collision) return null;
  const left = x - variant.width / 2;
  const top = y + prop.hitboxRadius - variant.height;
  return { x: left + variant.collision.x, y: top + variant.collision.y, width: variant.collision.width, height: variant.collision.height };
}

/**
 * Rectangle « murs » d'un joueur transformé : contre les murs et les fermetures uniquement, sa hitbox
 * fait au moins PROP_WALL_MIN_HEIGHT px de haut (une tuile). Sans cela, un objet haut avec un petit pied
 * (pot de fleur) s'approcherait d'un mur jusqu'à ce que son image passe par-dessus, comme s'il y était monté.
 */
export const PROP_WALL_MIN_HEIGHT = 32;

/**
 * Siège rangé contre une table : de combien (en px) le centre de son pied peut rester avant le bord de la
 * table. 0 = il peut entrer jusqu'à la moitié de son pied ; plus la valeur est grande, moins il rentre.
 * Le centre ne passe jamais dans la table : un siège ne peut donc jamais la traverser.
 */
export const TABLE_TUCK_CENTER_MARGIN = 1;

/**
 * Rectangle « murs » d'un joueur qui a un cercle (chasseur, humain) : la largeur du cercle, du bas du cercle
 * jusqu'à PROP_WALL_MIN_HEIGHT px au-dessus. Contre les murs uniquement, pour ne pas y grimper.
 */
export function getCircleWallRect(x: number, y: number, radius: number): Rectangle {
  const height = Math.max(PROP_WALL_MIN_HEIGHT, radius * 2);
  return { x: x - radius, y: y + radius - height, width: radius * 2, height };
}

/** Rayon de la hitbox (cercle au sol) du chasseur, et des joueurs sans objet de collision */
export const HUNTER_HITBOX_RADIUS = 10;

/**
 * Profondeur du centre de `foot` dans `table`, marge TABLE_TUCK_CENTER_MARGIN comprise
 * (0 si le centre est assez loin de la table) : sert à limiter un siège rangé contre une table.
 */
export function tuckDepth(foot: Rectangle, table: Rectangle): number {
  const cx = foot.x + foot.width / 2;
  const cy = foot.y + foot.height / 2;
  const m = TABLE_TUCK_CENTER_MARGIN;
  const left = cx - (table.x - m);
  const right = table.x + table.width + m - cx;
  const top = cy - (table.y - m);
  const bottom = table.y + table.height + m - cy;
  const depth = Math.min(left, right, top, bottom);
  return depth > 0 ? depth : 0;
}

/**
 * Rectangle « murs » (voir PROP_WALL_MIN_HEIGHT), ou null si le joueur utilise un cercle.
 * Même largeur et même bas que le pied Tiled ; s'il fait moins de PROP_WALL_MIN_HEIGHT px de haut,
 * il est étiré vers le haut jusqu'à cette hauteur.
 */
export function getPropWallRect(x: number, y: number, prop: PropDefinition | undefined, variantIndex: number = 0): Rectangle | null {
  const foot = getPropCollisionRect(x, y, prop, variantIndex);
  if (!foot) return null;
  const bottom = foot.y + foot.height;
  const top = Math.min(foot.y, bottom - PROP_WALL_MIN_HEIGHT);
  return { x: foot.x, y: top, width: foot.width, height: bottom - top };
}

/** Un joueur est vivant s'il n'est pas spectateur et qu'il lui reste des PV. */
export function isAlive(player: { health: number; role: PlayerRole }): boolean {
  return player.role !== PlayerRole.SPECTATOR && player.health > 0;
}

/**
 * Retourne l'ID du prochain joueur à suivre en mode spectateur.
 * direction = 1 : suivant, -1 : précédent (boucle). Retourne null s'il n'y a personne à suivre.
 */
export function getNextSpectateTarget(
  candidateIds: string[],
  currentTargetId: string | null,
  direction: 1 | -1 = 1
): string | null {
  if (candidateIds.length === 0) return null;
  const ids = [...candidateIds].sort((a, b) => a.localeCompare(b));
  const currentIndex = currentTargetId ? ids.indexOf(currentTargetId) : -1;
  if (currentIndex === -1) return ids[0];
  return ids[(currentIndex + direction + ids.length) % ids.length];
}

// Objets de décor et variantes de salles (voir decor.ts)
export * from './decor.js';
// Vote de carte (voir mapVote.ts)
export * from './mapVote.js';

// Enveloppe globale du paquet réseau
export interface NetworkMessage<T = any> {
  type: MessageType;
  payload: T;
  timestamp?: number;
}

// Actions de Props
export interface PropLockPayload {
  playerId: string;
  isLocked: boolean;
}

export interface PropWhistlePayload {
  playerId: string;
  soundKey?: string;
}

// Démarrage d'une partie
export interface GameStartPayload {
  mapId: string;
}

// --- Payloads du Salon et du Cycle de Round ---

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  isReady: boolean;
  isHost: boolean;
  score?: number;
  hunterColor?: CharacterColorId;
  propColor?: CharacterColorId;
  droneColor?: CharacterColorId;
  hunterHat?: CharacterHatId;
  propHat?: CharacterHatId;
}

export interface CreateRoomPayload {
  playerName?: string;
  isFreeplay?: boolean;
}

export type RoomVisibility = 'PUBLIC' | 'PRIVATE';

export interface RoomSettingsPayload {
  roomName: string;
  maxPlayers: number;
  visibility: RoomVisibility;
}

export interface RoomSettingsUpdatedPayload {
  success: boolean;
  message?: string;
}

export interface JoinRoomPayload {
  roomKey: string;
  playerName?: string;
}

export interface RoomErrorPayload {
  message: string;
}

export interface PublicRoomInfo {
  roomKey?: string;
  roomName: string;
  hostName: string;
  map: string;
  status: 'WAITING' | 'IN_GAME';
  playersCount: number;
  maxPlayers: number;
  visibility: RoomVisibility;
}

export interface RoomsListPayload {
  rooms: PublicRoomInfo[];
}

export interface KickPlayerPayload {
  targetPlayerId: string;
}

export interface KickedPayload {
  reason: string;
}

export interface LobbyStatePayload {
  roomKey?: string;
  roomName?: string;
  maxPlayers?: number;
  visibility?: RoomVisibility;
  players: LobbyPlayerInfo[];
  canStart?: boolean;
  roundNumber?: number;
}

export interface PlayerToggleReadyPayload {
  playerId: string;
  isReady: boolean;
}

export interface StartCountdownPayload {
  countdownSeconds: number;
}

export interface RoundStartPayload {
  roundNumber: number;
  role: PlayerRole;
  hidingDuration: number;
  searchDuration: number;
  roundDuration: number;
  seekerMaxHp: number;
  mapId: string;
}

export interface RoundTimerTickPayload {
  phase: GamePhase;
  timeRemaining: number;
}

export interface RoundScoreItem {
  playerId: string;
  name: string;
  score: number;
  kills?: number;
  survived?: boolean;
}

export type RoundEndReason =
  | 'ALL_PROPS_ELIMINATED'
  | 'ALL_HUNTERS_ELIMINATED'
  | 'TIME_EXPIRED'
  | 'ALL_HUNTERS_LEFT'
  | 'ALL_PROPS_LEFT';

export interface RoundEndPayload {
  winner: PlayerRole.HUNTER | PlayerRole.PROP;
  reason: RoundEndReason;
  scores: RoundScoreItem[];
}

// Gestion des collisions
export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Circle {
  x: number;
  y: number;
  radius: number;
}

// Authentification & Profil Joueur

export interface AuthUser {
  userId: number;
  username: string;
  email: string;
  currencyBalance?: number;
  adminFlag?: boolean;
  creationDate?: string | Date;
  stats?: {
    totalScore: number;
    hiderWins: number;
    seekerWins: number;
    matchesPlayed: number;
  };
}

export interface RegisterRequestPayload {
  username: string;
  email: string;
  password: string;
}

export interface LoginRequestPayload {
  username: string;
  password: string;
}

export interface AuthResponsePayload {
  success: boolean;
  message: string;
  token?: string;
  userId?: number;
  user?: AuthUser;
  errors?: unknown[];
}

export * from './chat.js';

// =========================================================================
// AMIS & RELATIONS SOCIALES
// =========================================================================

export type FriendRelationshipStatus = 'PENDING' | 'ACCEPTED' | 'BLOCKED';

export interface FriendEntry {
  relationshipId: number;
  userId: number;
  username: string;
  lastConnection?: string | Date | null;
  since?: string | Date;
}

export interface FriendRequestEntry {
  relationshipId: number;
  userId: number;
  username: string;
  direction: 'INCOMING' | 'OUTGOING';
  createdAt?: string | Date;
}

export interface FriendsOverviewResponse {
  success: boolean;
  friends: FriendEntry[];
  incomingRequests: FriendRequestEntry[];
  outgoingRequests: FriendRequestEntry[];
  blockedUsers?: FriendEntry[];
  message?: string;
}

export interface SendFriendRequestPayload {
  username: string;
}

export interface FriendActionResponse {
  success: boolean;
  message: string;
  relationshipId?: number;
  status?: FriendRelationshipStatus;
  errors?: unknown[];
}

// =========================================================================
// EMOTES DES CHASSEURS
// =========================================================================

export interface HunterEmoteDefinition {
  id: string;
  name: string;
  assetPath: string;
  cols: number;
  rows: number;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  previewFrame: number;
  fps?: number;
}

const createEmote = (
  id: string,
  name: string,
  fileName: string,
  frameCount: number,
  previewFrame: number,
  opts: { cols?: number; rows?: number; frameWidth?: number; fps?: number } = {}
): HunterEmoteDefinition => ({
  id,
  name,
  assetPath: `/assets/emotes/${fileName}`,
  cols: opts.cols ?? 3,
  rows: opts.rows ?? 3,
  frameWidth: opts.frameWidth ?? 64,
  frameHeight: 64,
  frameCount,
  previewFrame,
  fps: opts.fps ?? 10,
});

export const DEFAULT_HUNTER_EMOTES: HunterEmoteDefinition[] = [
  createEmote('amazed', 'Étonné', 'EmoteAmazed.png', 7, 4, { fps: 8 }),
  createEmote('dance', 'Danse', 'EmoteDance.png', 15, 10, { cols: 4, rows: 4 }),
  createEmote('love', 'Amour', 'EmoteLove.png', 15, 14, { cols: 3, rows: 5, frameWidth: 84 }),
  createEmote('aura', 'Aura', 'EmoteAura.png', 13, 5, { cols: 3, rows: 5, frameWidth: 92 }),
  createEmote('devil', 'Démon', 'EmoteDevil.png', 15, 11, { cols: 4, rows: 4 }),
  createEmote('ez', 'EZ', 'EmoteEZ.png', 7, 3, { fps: 8 }),
  createEmote('victory', 'Victoire !', 'EmoteVictory.png', 8, 4, { fps: 9 }),
  createEmote('spin', 'Toupie', 'EmoteSpin.png', 8, 2, { fps: 12 }),
  createEmote('charge', 'Super Charge', 'EmoteCharge.png', 8, 5, { fps: 10 })
];

export interface HunterEmotePayload {
  playerId: string;
  emoteId: string;
}

// =========================================================================
// SUCCÈS (ACHIEVEMENTS)
// =========================================================================

export type AchievementCategory = 'all' | 'general' | 'hunter' | 'prop' | 'fun' | 'visit';

/**
 * Succès de la visite libre (JPO) : nom interne en base = VISIT_ACHIEVEMENT_PREFIX + identifiant
 * du succès dans freeplayContent.json (ex. "visit_futur_bde"). Ils sont débloqués par le client
 * (la visite se joue hors ligne) puis envoyés au serveur quand le joueur est connecté.
 */
export const VISIT_ACHIEVEMENT_PREFIX = 'visit_';

/** Progression de la visite libre sauvegardée sur le compte du joueur */
export interface VisitProgress {
  version: 1;
  /** Flags des dialogues (quêtes, objets ramassés, PNJ rencontrés) */
  flags: Record<string, boolean | number | string>;
  /** Lieux de la visite déjà découverts */
  visited: string[];
}

export interface VisitProgressResponse {
  success: boolean;
  progress: VisitProgress | null;
}

export interface VisitProgressSaveResponse {
  success: boolean;
  /** Skins débloqués par cette sauvegarde (canards trouvés) */
  newlyUnlockedColors: CharacterColorId[];
}

export interface VisitAchievementsReport {
  ids: string[];
}

export interface VisitAchievementsReportResponse {
  success: boolean;
  /** Succès débloqués par cet envoi (les autres l'étaient déjà ou sont inconnus) */
  newlyUnlocked: string[];
}

export interface AchievementItem {
  id: number;
  internalName: string;
  displayName: string;
  description: string;
  reward: number;
  targetValue: number;
  progress: number;
  progressPercent: number;
  isUnlocked: boolean;
  unlockedAt: string | null;
  isClaimed: boolean;
  category: AchievementCategory;
  icon: string;
}

export interface AchievementsOverviewResponse {
  success: boolean;
  achievements: AchievementItem[];
  unclaimedCount: number;
  totalUnlocked: number;
  totalAchievements: number;
  userCurrencyBalance?: number;
}

export interface ClaimAchievementResponse {
  success: boolean;
  message?: string;
  achievementId: number;
  rewardClaimed: number;
  newCurrencyBalance: number;
}

// =========================================================================
// =========================================================================
// BOUTIQUE (SHOP) & CASIER (LOCKER)
// =========================================================================

export type ShopItemCategory = 'TAUNT' | 'EMOTE' | 'COLOR' | 'HAT';

export interface AdminPaletteDefinition {
  id: number;
  colorId: Exclude<CharacterColorId, 'base'>;
  price: number;
  swatchHex: string;
  swatchGradient: string;
  mode: 'SOLID' | 'GRADIENT';
  primaryHex: string;
  secondaryHex: string;
  eyeHex: string;
  appearance?: CharacterPaletteAppearance;
  unlockSource: 'SHOP' | 'ACHIEVEMENT';
  isActive: boolean;
  achievementHint: string;
  displayNameFr: string;
  descriptionFr: string;
  displayNameEn: string;
  descriptionEn: string;
}

export interface ShopHatDefinition {
  numericId: number;
  hatId: Exclude<CharacterHatId, 'none'>;
  name: string;
  description: string;
  price: number;
}

export const SHOP_HAT_CATALOG: ShopHatDefinition[] = [
  {
    numericId: 1,
    hatId: 'cowboy',
    name: 'Chapeau Cowboy',
    description: 'Débloque le calque Chapeau Cowboy pixel-art pour votre Hunter et votre Prop.',
    price: 250
  },
  {
    numericId: 2,
    hatId: 'crown',
    name: 'Couronne Royale',
    description: 'Couronne dorée sertie de gemmes en pixel-art pour briller en chasse.',
    price: 300
  },
  {
    numericId: 3,
    hatId: 'cap',
    name: 'Casquette Cyber',
    description: 'Casquette tactique sombre avec visière et logo néon cyan.',
    price: 200
  },
  {
    numericId: 4,
    hatId: 'wizard',
    name: 'Chapeau Sorcier',
    description: 'Chapeau pointu indigo ceinturé d’un bandeau doré.',
    price: 280
  }
];

export function parseUserSettingsJson(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

export function resolveUnlockedColors(
  settings: Record<string, unknown>
): CharacterColorId[] {
  const owned = new Set<CharacterColorId>(['base']);
  if (Array.isArray(settings.unlockedColors)) {
    settings.unlockedColors.forEach((entry) => {
      if (isValidCharacterColorId(entry) && !isAchievementColorId(entry)) owned.add(entry);
    });
  }
  if (Array.isArray(settings.unlockedAchievementColors)) {
    settings.unlockedAchievementColors.forEach((entry) => {
      if (isValidCharacterColorId(entry)) owned.add(entry);
    });
  }
  return Array.from(owned);
}

export function resolveUnlockedHats(
  settings: Record<string, unknown>,
  isAdmin = false
): CharacterHatId[] {
  if (isAdmin) return CHARACTER_HAT_OPTIONS.map((h) => h.id);
  const owned = new Set<CharacterHatId>(['none']);
  if (Array.isArray(settings.unlockedHats)) {
    settings.unlockedHats.forEach((entry) => {
      if (isValidCharacterHatId(entry)) owned.add(entry);
    });
  }
  return Array.from(owned);
}

export interface ShopItem {
  id: string; // Ex: 'taunt_1', 'color_red', 'hat_cowboy', 'emote_dance'
  numericId: number;
  category: ShopItemCategory;
  name: string;
  description: string;
  price: number;
  icon: string;
  assetPath?: string;
  colorId?: CharacterColorId;
  hatId?: CharacterHatId;
  swatchHex?: string;
  swatchGradient?: string;
  isOwned: boolean;
  isDefault?: boolean;
  cooldown?: number;
  health?: number;
  speed?: string;
  role?: string;
  previewFrame?: number;
}

export interface ShopCatalogResponse {
  success: boolean;
  balance: number;
  items: ShopItem[];
  categories: { id: string; label: string; count: number }[];
}

export interface ShopPurchasePayload {
  category: ShopItemCategory;
  numericId: number;
}

export interface ShopPurchaseResponse {
  success: boolean;
  message: string;
  newBalance: number;
  purchasedItem?: ShopItem;
  errors?: unknown[];
}

export interface EquippedTauntSlot {
  slot: number; // 1 à 6
  tauntId: number;
  internalName: string;
  displayName: string;
  audioPath: string;
  icon: string;
  cooldown: number;
}

export function resolveTauntAudioPath(soundKeyOrPath?: string): string {
  const key = (soundKeyOrPath || '').toLowerCase();
  if (key.includes('quack') || key.includes('coin')) {
    return '/assets/audio/duck_quack.wav';
  }
  if (key.includes('chicken') || key.includes('poule')) {
    return '/assets/audio/chicken.ogg';
  }
  if (key.includes('laugh') || key.includes('rire')) {
    return '/assets/audio/evil_laugh.ogg';
  }
  if (key.includes('horn') || key.includes('klaxon')) {
    return '/assets/audio/horn.wav';
  }
  if (key.includes('boing') || key.includes('ressort')) {
    return '/assets/audio/boing.wav';
  }
  if (key.startsWith('/assets/audio/') && (key.endsWith('.ogg') || key.endsWith('.wav'))) {
    return soundKeyOrPath as string;
  }
  return '/assets/audio/whistle.ogg';
}

export interface LockerOverviewResponse {
  success: boolean;
  balance: number;
  equippedTauntSlots: (EquippedTauntSlot | null)[]; // 6 emplacements
  equippedEmoteSlots?: (string | null)[]; // 6 emplacements (IDs d'émotes)
  ownedTaunts: ShopItem[];
  hunterColor?: CharacterColorId;
  propColor?: CharacterColorId;
  droneColor?: CharacterColorId;
  hunterHat?: CharacterHatId;
  propHat?: CharacterHatId;
  unlockedColors?: CharacterColorId[];
  unlockedHats?: CharacterHatId[];
  ownedEmotes: ShopItem[];
}

export interface UpdateTauntSlotsPayload {
  slots: (number | null)[]; // Tableau de 6 éléments (ID de taunt ou null)
}

export interface UpdateEmoteSlotsPayload {
  slots: (string | null)[]; // Tableau de 6 éléments (ID d'émote ou null)
}

export interface SelectSeekerClassPayload {
  classId: number;
}

export interface UpdateCharacterColorsPayload {
  hunterColor?: CharacterColorId;
  propColor?: CharacterColorId;
  droneColor?: CharacterColorId;
}

export interface UpdateCharacterEquipmentPayload {
  hunterHat?: CharacterHatId;
  propHat?: CharacterHatId;
}

export interface LockerActionResponse {
  success: boolean;
  message: string;
  equippedTauntSlots?: (EquippedTauntSlot | null)[];
  equippedEmoteSlots?: (string | null)[];
  hunterColor?: CharacterColorId;
  propColor?: CharacterColorId;
  droneColor?: CharacterColorId;
  hunterHat?: CharacterHatId;
  propHat?: CharacterHatId;
  errors?: unknown[];
}

// =========================================================================
// TÉLÉMÉTRIE & API INTERNE (game-server -> api-master)
// =========================================================================

export type TelemetryRole = 'HIDER' | 'SEEKER';
export type WinningTeam = 'HIDER' | 'SEEKER' | 'DRAW';

export interface TelemetryEvent {
  t: number;
  type: 'TRANSFORM' | 'TAUNT' | 'HIT' | 'ELIMINATION';
  userId: number | null;
  targetId?: number | null;
  prop?: string;
  taunt?: string;
  nearestSeekerDist?: number | null;
}

export interface MatchReportPlayerPayload {
  playerId: string;
  userId: number | null;
  username: string;
  role: TelemetryRole;
  survived: boolean;
  survivalTimeSec: number;
  scoreEarned: number;
  currencyEarned: number;
  eliminations: number;
  transformationsCount: number;
  propsUsed: string[];
  /** Identifiant interne stable du prop final (`prop_*` ou `decor_*`), jamais d'ID numérique volatile */
  finalPropInternalName: string | null;
  /** Identifiant interne stable de la classe de chasseur (`seeker_*`) */
  seekerClass: string | null;
  tauntsUsed: number;
  propsDestroyed: number;
  damageDealt: number;
  damageTaken: number;
  shotsFired: number;
  shotsHit: number;
}

export interface MatchReportPayload {
  serverId: string;
  /** Identifiant interne stable de la carte (`map_01_32p`, etc.) */
  mapInternalName: string;
  isFreeplay?: boolean;
  /** Identifiant unique du rapport : l'API ignore un rapport déjà reçu (renvoi après coupure, pas de double crédit) */
  reportId?: string;
  /** Partie où l'hôte a utilisé des commandes de triche : enregistrée, mais sans stats ni pièces */
  unranked?: boolean;
  startTime: string;
  endTime: string;
  durationSec: number;
  winningTeam: WinningTeam;
  players: MatchReportPlayerPayload[];
  events: TelemetryEvent[];
}

export interface ServerHeartbeatPayload {
  metrics?: import('./monitoring.js').InstanceMetrics;
  serverId: string;
  name: string;
  host: string;
  port: number;
  map: string;
  status: 'WAITING' | 'IN_GAME' | 'FULL';
  playersCount: number;
  maxPlayers: number;
}

export interface ServerLogPayload {
  service?: string;
  serverId: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  event: string;
  userId?: number | null;
  details?: Record<string, unknown>;
}

export interface ServerPerfStats {
  tickMs: number;
  collisionChecks: number;
  spatialGridEnabled: boolean;
}
