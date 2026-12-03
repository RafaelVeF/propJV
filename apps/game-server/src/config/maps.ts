import { DEFAULT_SEEKER_MAX_HP, mapVoteOptionId } from '@prop-hunt/shared';

export type MapSize = 'small' | 'medium' | 'large';

export interface MapGameplayConfig {
  size: MapSize;
  /** Points de vie maximums d'un Seeker en début de manche */
  seekerMaxHp: number;
  /** Durée de la phase de recherche (HUNTING) en secondes */
  searchDuration: number;
}

/** Presets d'équilibrage par taille de carte — point unique d'ajustement */
export const MAP_SIZE_PRESETS: Record<MapSize, MapGameplayConfig> = {
  small: {
    size: 'small',
    seekerMaxHp: 120,
    searchDuration: 180 // 3 min
  },
  medium: {
    size: 'medium',
    seekerMaxHp: 150,
    searchDuration: 240 // 4 min
  },
  large: {
    size: 'large',
    seekerMaxHp: 200,
    searchDuration: 360 // 6 min
  }
};

/** Valeurs par défaut en fallback si une carte/sous-carte n'est pas référencée */
export const DEFAULT_MAP_CONFIG: MapGameplayConfig = {
  size: 'medium',
  seekerMaxHp: DEFAULT_SEEKER_MAX_HP,
  searchDuration: 240
};

/**
 * Configuration centralisée par identifiant de carte (`<mapId>` ou `<mapId>#<subMap>`).
 * Permet d'ajuster l'équilibrage de chaque carte / sous-carte au même endroit.
 */
export const MAP_CONFIG: Record<string, MapGameplayConfig> = {
  map_01_16p: { ...MAP_SIZE_PRESETS.small },
  map_01_32p: { ...MAP_SIZE_PRESETS.large },
  'map_01_32p#Salle Examen': { ...MAP_SIZE_PRESETS.small },
  'map_01_32p#Salle de TP': { ...MAP_SIZE_PRESETS.medium },
  'map_01_32p#Bureaux': { ...MAP_SIZE_PRESETS.medium }
};

/**
 * Retourne la configuration gameplay de la carte (et de sa sous-carte éventuelle).
 * Ordre de résolution : `<mapId>#<subMap>` -> `<mapId>` -> `DEFAULT_MAP_CONFIG`.
 */
export function getMapConfig(mapId: string, subMapName?: string | null): MapGameplayConfig {
  if (subMapName) {
    const subKey = mapVoteOptionId(mapId, subMapName);
    if (MAP_CONFIG[subKey]) {
      return MAP_CONFIG[subKey];
    }
  }
  return MAP_CONFIG[mapId] ?? DEFAULT_MAP_CONFIG;
}

// =========================================================================
// Salle d'attente des chasseurs
// =========================================================================

/**
 * Pendant la phase de cachette, les chasseurs attendent dans une zone fermée, loin des props
 * (sinon ils les voient bouger derrière le bandeau). Ils rejoignent leur vrai point
 * d'apparition au début de la chasse.
 * map_01_32p : centre de la cour d'herbe (cases 36 à 69 x 39 à 57, entièrement entourée de murs).
 * Une carte absente de cette liste garde l'ancien comportement (attente sur le point d'apparition).
 */
export const HUNTER_WAITING_AREAS: Record<string, { x: number; y: number }> = {
  map_01_32p: { x: 1696, y: 1552 }
};

/** Écart entre deux chasseurs dans la salle d'attente (ils ne se chevauchent pas) */
const WAITING_SPACING = 48;

/**
 * Place du n-ième chasseur (0, 1, 2...) dans la salle d'attente de la carte : le premier au
 * centre, les suivants en cercles autour. null si la carte n'a pas de salle d'attente.
 */
export function getHunterWaitingPoint(mapId: string, index: number): { x: number; y: number } | null {
  const center = HUNTER_WAITING_AREAS[mapId];
  if (!center) return null;
  if (index <= 0) return { ...center };
  // Cercle k : 6k places, rayon k x WAITING_SPACING
  let ring = 1;
  let first = 1;
  while (index >= first + ring * 6) {
    first += ring * 6;
    ring += 1;
  }
  const slots = ring * 6;
  const angle = ((index - first) / slots) * Math.PI * 2;
  return {
    x: Math.round(center.x + Math.cos(angle) * ring * WAITING_SPACING),
    y: Math.round(center.y + Math.sin(angle) * ring * WAITING_SPACING)
  };
}
