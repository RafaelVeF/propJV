import {
  colorsFromVisitFlags,
  isAchievementColorId,
  isValidCharacterColorId,
  type CharacterColorId,
  type VisitProgress
} from '@prop-hunt/shared';

/** Limites de la progression envoyée par le client (évite de stocker n'importe quoi) */
export const MAX_VISIT_FLAGS = 400;
export const MAX_VISITED_POINTS = 100;
const KEY_PATTERN = /^[A-Za-z0-9_:.-]{1,64}$/;
const MAX_STRING_VALUE = 64;

/**
 * Valide et nettoie la progression envoyée par le client. Renvoie null si le format est invalide.
 * Les entrées en trop ou mal formées sont ignorées plutôt que de rejeter toute la sauvegarde.
 */
export function sanitizeVisitProgress(body: unknown): VisitProgress | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as { flags?: unknown; visited?: unknown };
  if (!raw.flags || typeof raw.flags !== 'object' || Array.isArray(raw.flags)) return null;
  if (!Array.isArray(raw.visited)) return null;

  const flags: VisitProgress['flags'] = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw.flags as Record<string, unknown>)) {
    if (count >= MAX_VISIT_FLAGS) break;
    if (!KEY_PATTERN.test(key)) continue;
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
      flags[key] = value;
    } else if (typeof value === 'string' && value.length <= MAX_STRING_VALUE) {
      flags[key] = value;
    } else {
      continue;
    }
    count++;
  }

  const visited = [...new Set(raw.visited.filter((v): v is string => typeof v === 'string' && KEY_PATTERN.test(v)))]
    .slice(0, MAX_VISITED_POINTS);

  return { version: 1, flags, visited };
}

/** Lit la colonne JSON (objet déjà décodé par mysql2, ou chaîne selon le pilote) */
export function parseStoredVisitProgress(stored: unknown): VisitProgress | null {
  try {
    const value = typeof stored === 'string' ? JSON.parse(stored) : stored;
    return sanitizeVisitProgress(value);
  } catch {
    return null;
  }
}

/**
 * Ajoute aux skins « succès » du joueur ceux des canards trouvés pendant la visite.
 * `storedSettings` : colonne users.settings (objet ou chaîne JSON). Renvoie la liste complète à
 * enregistrer et les skins réellement nouveaux (vide si rien ne change).
 */
export function mergeVisitColorUnlocks(
  storedSettings: unknown,
  flags: VisitProgress['flags']
): { list: CharacterColorId[]; added: CharacterColorId[] } {
  let settings: Record<string, unknown> = {};
  try {
    const value = typeof storedSettings === 'string' ? JSON.parse(storedSettings) : storedSettings;
    if (value && typeof value === 'object' && !Array.isArray(value)) settings = value as Record<string, unknown>;
  } catch {
    settings = {};
  }
  const current = Array.isArray(settings.unlockedAchievementColors)
    ? settings.unlockedAchievementColors.filter(
        (c): c is CharacterColorId => isValidCharacterColorId(c) && isAchievementColorId(c)
      )
    : [];
  const owned = new Set(current);
  const added = colorsFromVisitFlags(flags).filter((c) => !owned.has(c));
  return { list: [...current, ...added], added };
}
