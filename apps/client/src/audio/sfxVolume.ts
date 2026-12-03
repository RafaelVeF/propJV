/**
 * Volume des effets sonores (réglage « Effets sonores & taunts » des paramètres)
 * et atténuation des sons selon la distance.
 */

const STORAGE_KEY_SFX_VOLUME = 'propjv:sfx:volume';
const DEFAULT_SFX_VOLUME = 80;

/** Réglage du joueur, en pourcentage (0 à 100) */
export function loadSfxVolume(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SFX_VOLUME);
    if (raw === null) return DEFAULT_SFX_VOLUME;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : DEFAULT_SFX_VOLUME;
  } catch {
    return DEFAULT_SFX_VOLUME;
  }
}

export function saveSfxVolume(val: number): void {
  try {
    localStorage.setItem(STORAGE_KEY_SFX_VOLUME, String(Math.max(0, Math.min(100, Math.round(val)))));
  } catch {
    // Ignore si localStorage indisponible
  }
}

/**
 * Portée des taunts, en pixels de la carte. Pour repère, l'écran montre environ
 * 380 px de chaque côté du joueur en largeur et 215 px en hauteur.
 */
export const TAUNT_FULL_VOLUME_DISTANCE = 120;
export const TAUNT_MAX_HEARING_DISTANCE = 650;
const TAUNT_MAX_VOLUME = 0.65;

/**
 * Volume d'un taunt entendu à `distance` pixels : plein volume tout près, puis baisse
 * progressive jusqu'au silence à la portée maximale. Au-delà, 0 (on n'entend rien).
 */
export function tauntVolumeAt(distance: number, sfxPercent: number = loadSfxVolume()): number {
  if (!Number.isFinite(distance) || distance >= TAUNT_MAX_HEARING_DISTANCE) return 0;
  const t = Math.max(
    0,
    (distance - TAUNT_FULL_VOLUME_DISTANCE) / (TAUNT_MAX_HEARING_DISTANCE - TAUNT_FULL_VOLUME_DISTANCE)
  );
  // Courbe douce : le son baisse vite au début puis s'éteint sans coupure nette
  const falloff = (1 - t) * (1 - t);
  return TAUNT_MAX_VOLUME * falloff * (Math.max(0, Math.min(100, sfxPercent)) / 100);
}
