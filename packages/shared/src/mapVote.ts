/**
 * VOTE DE CARTE
 *
 * Quand tous les joueurs du salon sont prêts, un vote s'ouvre pendant le compte à rebours :
 * chaque joueur choisit une carte (ou une sous-carte) ou « Aléatoire ». Les votes sont visibles
 * et modifiables. À la fin, la carte la plus votée est jouée (égalité : tirage au sort entre les
 * ex aequo ; « Aléatoire » ou aucun vote : tirage au sort parmi toutes les cartes).
 */

/**
 * Cartes jouables (fichiers apps/client/public/assets/maps/<id>.tmj).
 * Pour ajouter une carte au vote : la déposer dans ce dossier et ajouter son nom ici.
 */
export const PLAYABLE_MAPS: { id: string; name: string }[] = [
  { id: 'map_01_32p', name: 'Complexe' }
];

export const DEFAULT_MAP_ID = PLAYABLE_MAPS[0].id;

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
  /** Nom de la carte (pour l'afficher sous la sous-carte) */
  mapName?: string;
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
    if (map.subMaps.length === 0) {
      options.push({ id: mapVoteOptionId(map.id, null), mapId: map.id, subMap: null, label: map.name, mapName: map.name });
    } else {
      for (const subMap of map.subMaps) {
        options.push({ id: mapVoteOptionId(map.id, subMap), mapId: map.id, subMap, label: subMap, mapName: map.name });
      }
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
