/**
 * VOTE DE CARTE
 *
 * Quand tous les joueurs du salon sont prêts, un vote s'ouvre pendant le compte à rebours :
 * chaque joueur choisit une carte (ou une sous-carte) ou « Aléatoire ». Les votes sont visibles
 * et modifiables. À la fin, la carte la plus votée est jouée (égalité : tirage au sort entre les
 * ex aequo ; « Aléatoire » ou aucun vote : tirage au sort parmi toutes les cartes).
 */

export type OfficialMapSize = 'small' | 'medium' | 'large';

export interface OfficialMapDefinition {
  /** Identifiant interne stable en base SQL (`maps.internal_name`) et dans MongoDB */
  internalName: string;
  /** Fichier Tiled sans extension (`apps/client/public/assets/maps/<mapId>.tmj`) */
  mapId: string;
  /** Nom exact de la sous-carte dans le calque Tiled `Sous-cartes` (`null` = carte entière par défaut) */
  subMap: string | null;
  /** Taille logique de la carte */
  size: OfficialMapSize;
  /** Sous-titre affiché sous le nom de la carte sur l'écran de vote */
  sizeLabelFr: string;
  /** Libellés officiels FR / EN */
  labels: {
    fr: string;
    en: string;
  };
}

const MAP_SIZE_LABELS_FR: Record<OfficialMapSize, string> = {
  small: 'Petite carte',
  medium: 'Carte moyenne',
  large: 'Grande carte'
};

function createOfficialMap(
  internalName: string,
  subMap: string | null,
  size: OfficialMapSize,
  fr: string,
  en: string,
  mapId = 'map_01_32p'
): OfficialMapDefinition {
  return { internalName, mapId, subMap, size, sizeLabelFr: MAP_SIZE_LABELS_FR[size], labels: { fr, en } };
}

/**
 * Source de vérité unique des 4 cartes jouables officielles.
 * « Aléatoire » reste uniquement une option de vote et n'est jamais enregistrée en base.
 */
export const OFFICIAL_MAPS: readonly OfficialMapDefinition[] = [
  createOfficialMap('map_01_32p_bureaux', 'Bureaux', 'medium', 'Bureaux', 'Offices'),
  createOfficialMap('map_01_32p_salle_de_tp', 'Salle de TP', 'medium', 'Salle de TP', 'Computer Lab'),
  createOfficialMap('map_01_32p_salle_examen', 'Salle Examen', 'small', "Salle d'examen", 'Exam Room'),
  createOfficialMap('map_01_32p', 'Carte Entière', 'large', 'Carte entière', 'Full Map')
];

/**
 * Fichiers Tiled jouables (apps/client/public/assets/maps/<id>.tmj).
 * Pour ajouter un nouveau fichier carte au vote : le déposer dans ce dossier et l'ajouter ici.
 */
export const PLAYABLE_MAPS: { id: string; name: string }[] = [
  { id: 'map_01_32p', name: 'Carte entière' }
];

export const DEFAULT_MAP_ID = PLAYABLE_MAPS[0].id;

const LEGACY_MAP_LABELS: Record<string, { fr: string; en: string }> = {
  map_01_16p: { fr: 'Carte entière', en: 'Full Map' },
  map_test: { fr: 'Carte de test', en: 'Test Map' }
};

function stripMapExtension(raw: string): string {
  return raw.trim().replace(/\.(tmj|json)$/i, '').trim();
}

function normalizeLookupKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Résout une carte officielle depuis son `internalName`, `<mapId>#<subMap>`, ou nom de sous-carte Tiled. */
export function findOfficialMap(raw: string | null | undefined): OfficialMapDefinition | undefined {
  if (!raw) return undefined;
  const cleaned = stripMapExtension(raw);
  if (!cleaned) return undefined;

  const hashIdx = cleaned.indexOf('#');
  if (hashIdx >= 0) {
    const mapPart = cleaned.slice(0, hashIdx).trim();
    const subKey = normalizeLookupKey(cleaned.slice(hashIdx + 1));
    const byMapAndSub = OFFICIAL_MAPS.find(
      (m) => m.mapId === mapPart && m.subMap !== null && normalizeLookupKey(m.subMap) === subKey
    );
    if (byMapAndSub) return byMapAndSub;
  }

  const key = normalizeLookupKey(cleaned);
  return OFFICIAL_MAPS.find((m) =>
    [m.internalName, m.subMap, m.labels.fr, m.labels.en].some(
      (candidate) => candidate !== null && normalizeLookupKey(candidate) === key
    )
  );
}

export interface NormalizeMapOptions {
  warn?: (...args: unknown[]) => void;
  logPrefix?: string;
  warnUnlisted?: boolean;
}

/** Retourne l'identifiant interne SQL/MongoDB canonique pour une carte (ou couple mapId + subMap). */
export function getMapInternalName(
  mapIdOrCombined: string | null | undefined,
  subMap?: string | null,
  options?: NormalizeMapOptions
): string {
  const warn = options?.warn ?? console.warn;
  const prefix = options?.logPrefix ?? '[Maps]';
  const raw = typeof mapIdOrCombined === 'string' ? mapIdOrCombined.trim() : '';
  if (!raw) {
    warn(`${prefix} Identifiant de carte manquant ou vide reçu ("${String(mapIdOrCombined ?? '')}").`);
    return '';
  }

  const candidate = subMap ? mapVoteOptionId(raw.split('#')[0].trim(), subMap) : raw;
  const official = findOfficialMap(candidate);
  if (official) return official.internalName;

  const cleaned = stripMapExtension(candidate);
  if (!cleaned || /^\d+$/.test(cleaned)) {
    warn(`${prefix} Identifiant de carte invalide reçu ("${candidate}") : internal_name attendu.`);
    return '';
  }

  if (options?.warnUnlisted !== false) {
    warn(`${prefix} Carte non référencée dans OFFICIAL_MAPS : "${cleaned}".`);
  }
  return cleaned;
}

/** Retourne le nom d'affichage officiel (FR ou EN) d'une carte depuis la source de vérité unique. */
export function getMapDisplayName(
  raw: string | null | undefined,
  lang: 'fr' | 'en' = 'fr'
): string {
  if (!raw || !raw.trim()) {
    return lang === 'en' ? 'Unknown map' : 'Carte inconnue';
  }
  const official = findOfficialMap(raw);
  if (official) return official.labels[lang];

  const cleaned = stripMapExtension(raw);
  if (LEGACY_MAP_LABELS[cleaned]) return LEGACY_MAP_LABELS[cleaned][lang];
  return cleaned.replace(/^map_/, 'Map ').replace(/_/g, ' ');
}

/** Durée maximale du vote (secondes) ; il se termine plus tôt si tout le monde a voté */
export const MAP_VOTE_DURATION_SECONDS = 15;
/** Durée de l'animation de tirage (le carré lumineux qui passe sur les cartes), en millisecondes */
export const MAP_VOTE_REVEAL_MS = 4000;
/** Temps minimal d'affichage de la carte choisie après l'animation, avant le lancement de la manche (ms) */
export const MAP_VOTE_SHOW_CHOSEN_MS = 4000;
/** Attente maximale du chargement de la carte par tous les joueurs avant de lancer quand même la manche */
export const MAP_LOAD_TIMEOUT_MS = 20000;

export const RANDOM_VOTE_OPTION_ID = 'random';

export interface MapVoteOption {
  /** "random", "<mapId>" (carte entière) ou "<mapId>#<sous-carte>" */
  id: string;
  /** null pour « Aléatoire » */
  mapId: string | null;
  /** Sous-carte jouée, null = carte entière */
  subMap: string | null;
  label: string;
  /** Sous-titre utile affiché sous le nom de la carte (ex : taille de la carte) */
  subtitle?: string;
}

/** Serveur -> salon : ouverture du vote */
export interface MapVoteStartPayload {
  options: MapVoteOption[];
  durationSeconds: number;
}

/** Joueur -> serveur : vote (ou changement de vote) */
export interface MapVoteCastPayload {
  optionId: string;
}

/** Serveur -> salon : votes en cours */
export interface MapVoteUpdatePayload {
  /** optionId -> nombre de votes */
  counts: Record<string, number>;
  /** joueur -> optionId */
  votes: Record<string, string>;
}

/** Serveur -> salon : résultat du vote */
export interface MapVoteResultPayload {
  /** Durée de l'animation de tirage côté client (ms) */
  revealMs: number;
  /** Temps minimal d'affichage de la carte choisie après l'animation (ms) */
  showChosenMs: number;
  /** Option gagnante du vote (peut être « random ») */
  winnerOptionId: string;
  /** Carte réellement jouée (jamais « random ») */
  chosenOptionId: string;
  mapId: string;
  subMap: string | null;
  label: string;
}

export function mapVoteOptionId(mapId: string, subMap: string | null): string {
  return subMap ? `${mapId}#${subMap}` : mapId;
}

/** Options du vote : « Aléatoire », puis chaque sous-carte de chaque carte (ou la carte entière s'il n'y en a pas) */
export function buildMapVoteOptions(maps: { id: string; name: string; subMaps: string[] }[]): MapVoteOption[] {
  const options: MapVoteOption[] = [{ id: RANDOM_VOTE_OPTION_ID, mapId: null, subMap: null, label: 'Aléatoire' }];
  for (const map of maps) {
    const targets: (string | null)[] = map.subMaps.length > 0 ? map.subMaps : [null];
    for (const subMap of targets) {
      const id = mapVoteOptionId(map.id, subMap);
      const official = findOfficialMap(id) ?? (subMap ? findOfficialMap(subMap) : undefined);
      options.push({
        id,
        mapId: map.id,
        subMap,
        label: official?.labels.fr ?? subMap ?? map.name,
        subtitle: official?.sizeLabelFr
      });
    }
  }
  return options;
}

export function countMapVotes(votes: Map<string, string> | Record<string, string>): Record<string, number> {
  const counts: Record<string, number> = {};
  const values = votes instanceof Map ? [...votes.values()] : Object.values(votes);
  for (const optionId of values) counts[optionId] = (counts[optionId] ?? 0) + 1;
  return counts;
}

/**
 * Dépouillement : option la plus votée (égalité : tirage au sort entre les ex aequo).
 * Si elle vaut « Aléatoire », ou si personne n'a voté, une vraie carte est tirée au sort.
 */
export function resolveMapVote(
  options: MapVoteOption[],
  votes: Map<string, string> | Record<string, string>,
  /** Nombre dans [0, 1[ : le serveur fournit un générateur cryptographique */
  random: () => number
): { winner: MapVoteOption; chosen: MapVoteOption } {
  const real = options.filter(o => o.mapId !== null);
  const pick = <T>(list: T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const counts = countMapVotes(votes);
  const valid = options.filter(o => (counts[o.id] ?? 0) > 0);

  const randomOption = options.find(o => o.id === RANDOM_VOTE_OPTION_ID) ?? options[0];
  if (valid.length === 0) return { winner: randomOption, chosen: pick(real) };

  const best = Math.max(...valid.map(o => counts[o.id]));
  const winner = pick(valid.filter(o => counts[o.id] === best));
  return { winner, chosen: winner.mapId === null ? pick(real) : winner };
}

/** Joueur -> serveur : la carte choisie (et ses images) est chargée */
export interface MapLoadedPayload {
  mapId: string;
}
