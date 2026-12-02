import { PlayerRole } from './index.js';

export interface ChatMessagePayload {
  id: string;
  senderId: string;
  senderName: string;
  senderRole?: PlayerRole;
  text: string;
  timestamp: number;
  isSystem?: boolean;
}

export interface HitboxTogglePayload {
  enabled?: boolean;
}

/** Moment de la journée figé par l'hôte. frozenAt = position dans le cycle (secondes), null = cycle normal */
export interface DayTimePayload {
  frozenAt: number | null;
  /** Vitesse du cycle jour/nuit (1 = normale, 4 = quatre fois plus vite) ; absente = 1 */
  speed?: number;
}

/** Bornes de /timespeed */
export const TIME_SPEED_MIN = 0.25;
export const TIME_SPEED_MAX = 20;

/**
 * Lit l'argument de /timespeed : un multiplicateur ("4", "x4", "4x", "0.5", "0,5") entre
 * TIME_SPEED_MIN et TIME_SPEED_MAX, ou normal / reset / auto / off → 1. Sinon 'invalid'.
 */
export function parseTimeSpeedArg(raw: string | undefined): number | 'invalid' {
  const arg = (raw ?? '').trim().toLowerCase();
  if (['normal', 'reset', 'auto', 'off'].includes(arg)) return 1;
  const match = /^x?(\d+(?:[.,]\d+)?)x?$/.exec(arg);
  if (!match) return 'invalid';
  const value = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(value) || value < TIME_SPEED_MIN || value > TIME_SPEED_MAX) return 'invalid';
  return Math.round(value * 100) / 100;
}

/** Libellé lisible d'une vitesse du cycle (pour les messages du chat) */
export function describeTimeSpeed(speed: number): string {
  if (speed === 1) return 'vitesse normale';
  const label = String(speed).replace('.', ',');
  return speed > 1 ? `${label} fois plus vite` : `x${label} (ralenti)`;
}

/** Durée du cycle jour/nuit côté client (90 s de jour + 90 s de nuit) */
export const DAY_CYCLE_SECONDS = 180;

/** Moments prédéfinis de /daytime, en secondes dans le cycle */
export const DAY_TIME_PRESETS: Record<string, { at: number; label: string }> = {
  jour: { at: 37, label: 'plein jour' },
  day: { at: 37, label: 'plein jour' },
  midi: { at: 37, label: 'plein jour' },
  crepuscule: { at: 82, label: 'crépuscule' },
  'crépuscule': { at: 82, label: 'crépuscule' },
  soir: { at: 82, label: 'crépuscule' },
  dusk: { at: 82, label: 'crépuscule' },
  nuit: { at: 135, label: 'nuit' },
  night: { at: 135, label: 'nuit' },
  aube: { at: 172, label: 'aube' },
  matin: { at: 172, label: 'aube' },
  dawn: { at: 172, label: 'aube' }
};

/**
 * Lit l'argument de /daytime :
 *  - un moment prédéfini (jour, crepuscule, nuit, aube) ou un nombre de secondes 0-179 → valeur figée ;
 *  - auto / cycle / off / reset → null (cycle normal) ;
 *  - sinon 'invalid'.
 */
export function parseDayTimeArg(raw: string | undefined): number | null | 'invalid' {
  const arg = (raw ?? '').trim().toLowerCase();
  if (['auto', 'cycle', 'off', 'reset', 'normal'].includes(arg)) return null;
  const preset = DAY_TIME_PRESETS[arg];
  if (preset) return preset.at;
  if (/^\d{1,3}$/.test(arg)) {
    const sec = Number(arg);
    if (sec >= 0 && sec < DAY_CYCLE_SECONDS) return sec;
  }
  return 'invalid';
}

/** Libellé lisible d'un moment du cycle (pour les messages du chat) */
export function describeDayTime(frozenAt: number | null): string {
  if (frozenAt === null) return 'cycle jour/nuit normal';
  const preset = Object.values(DAY_TIME_PRESETS).find(p => p.at === frozenAt);
  if (preset) return `${preset.label} (figé)`;
  return `${frozenAt}s du cycle (figé)`;
}

export interface ChatCommandDefinition {
  name: string;
  aliases?: string[];
  description: string;
  syntax: string;
  example: string;
  adminOnly?: boolean;
}

export const CHAT_COMMANDS: ChatCommandDefinition[] = [
  {
    name: 'help',
    aliases: ['aide', 'h'],
    description: 'Affiche la liste des commandes disponibles',
    syntax: '/help [commande]',
    example: '/help kill'
  },
  {
    name: 'kill',
    description: 'Élimine immédiatement le joueur ciblé',
    syntax: '/kill @joueur',
    example: '/kill @Alice',
    adminOnly: true
  },
  {
    name: 'damage',
    aliases: ['dmg'],
    description: 'Inflige des dégâts à un joueur',
    syntax: '/damage @cible <montant>',
    example: '/damage @Alice 25',
    adminOnly: true
  },
  {
    name: 'health',
    aliases: ['heal', 'soin'],
    description: 'Soigne un joueur (ou restaure ses PV max sans montant)',
    syntax: '/health @cible [montant]',
    example: '/health @Alice 50',
    adminOnly: true
  },
  {
    name: 'tp',
    aliases: ['teleport'],
    description: 'Téléporte vers (x, y) ou téléporte une cible',
    syntax: '/tp [@cible] <x> <y>',
    example: '/tp 400 350',
    adminOnly: true
  },
  {
    name: 'speed',
    aliases: ['vitesse'],
    description: 'Modifie le multiplicateur de vitesse d\'un joueur (0.1 à 10 ou reset)',
    syntax: '/speed @cible <valeur|reset>',
    example: '/speed @Alice 2',
    adminOnly: true
  },
  {
    name: 'timeadd',
    description: 'Prolonge le chronomètre de la manche en secondes',
    syntax: '/timeadd <secondes>',
    example: '/timeadd 30',
    adminOnly: true
  },
  {
    name: 'timesubs',
    aliases: ['timesub'],
    description: 'Raccourcit le chronomètre de la manche en secondes',
    syntax: '/timesubs <secondes>',
    example: '/timesubs 30',
    adminOnly: true
  },
  {
    name: 'swap',
    aliases: ['switch'],
    description: 'Inverse le rôle d\'un joueur entre Chasseur et Prop',
    syntax: '/swap @cible',
    example: '/swap @Alice',
    adminOnly: true
  },
  {
    name: 'kick',
    description: 'Expulse un joueur de la partie et du salon',
    syntax: '/kick @cible',
    example: '/kick @Alice',
    adminOnly: true
  },
  {
    name: 'end',
    description: 'Termine immédiatement la manche en cours',
    syntax: '/end',
    example: '/end',
    adminOnly: true
  },
  {
    name: 'god',
    description: 'Active/désactive le mode God (0 dégât + traverse les murs)',
    syntax: '/god @cible',
    example: '/god @Alice',
    adminOnly: true
  },
  {
    name: 'hitbox',
    aliases: ['hitboxes'],
    description: 'Active ou désactive l\'affichage des hitboxes',
    syntax: '/hitbox [on|off]',
    example: '/hitbox',
    adminOnly: true
  },
  {
    name: 'daytime',
    aliases: ['heure', 'cycle'],
    description: 'Change et fige le moment de la journée pour tout le salon, ou relance le cycle',
    syntax: '/daytime <jour|crepuscule|nuit|aube|0-179|auto>',
    example: '/daytime nuit',
    adminOnly: true
  },
  {
    name: 'timespeed',
    aliases: ['accelerer', 'timescale'],
    description: 'Accélère (ou ralentit) le cycle jour/nuit pour tout le salon',
    syntax: '/timespeed <0.25-20|normal>',
    example: '/timespeed 6',
    adminOnly: true
  },
  {
    name: 'me',
    aliases: ['action'],
    description: 'Envoie une action roleplay dans le chat',
    syntax: '/me <action>',
    example: '/me se cache discrètement'
  },
  {
    name: 'roll',
    aliases: ['de', 'dice'],
    description: 'Tire un nombre aléatoire entre 1 et N (100 par défaut)',
    syntax: '/roll [max]',
    example: '/roll 20'
  },
  {
    name: 'whistle',
    aliases: ['sifflet', 'taunt'],
    description: 'Déclenche le sifflet du prop pour narguer les chasseurs',
    syntax: '/whistle',
    example: '/whistle'
  },
  {
    name: 'list',
    aliases: ['joueurs', 'players'],
    description: 'Liste les joueurs présents dans le salon et leurs rôles',
    syntax: '/list',
    example: '/list'
  },
  {
    name: 'clear',
    aliases: ['cls', 'clean'],
    description: 'Efface l\'historique local du chat',
    syntax: '/clear',
    example: '/clear'
  }
];
