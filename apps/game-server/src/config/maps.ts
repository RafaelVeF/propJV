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
