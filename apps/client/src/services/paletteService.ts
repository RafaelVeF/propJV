import { normalizePaletteAppearance, type CharacterPaletteDefinition } from '@prop-hunt/shared';
import { API_ORIGIN } from './authService';

let lastCatalog: CharacterPaletteDefinition[] = [];

const COLOR_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const SAFE_GRADIENT_PATTERN = /^linear-gradient\(\s*(?:360|3[0-5]\d|[12]\d\d|\d?\d)deg\s*,\s*(?:#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*,\s*){1,4}#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*\)$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

function parsePalette(value: unknown): CharacterPaletteDefinition | null {
  if (!isRecord(value) ||
      !Number.isSafeInteger(value.numericId) || Number(value.numericId) < 1 ||
      typeof value.colorId !== 'string' || !COLOR_ID_PATTERN.test(value.colorId) ||
      !boundedString(value.name, 100) || !value.name.trim() ||
      !boundedString(value.description, 1000) ||
      !Number.isSafeInteger(value.price) || Number(value.price) < 0 || Number(value.price) > 1_000_000 ||
      typeof value.swatchHex !== 'string' || !HEX_COLOR_PATTERN.test(value.swatchHex) ||
      (value.swatchGradient !== undefined &&
        (typeof value.swatchGradient !== 'string' || !SAFE_GRADIENT_PATTERN.test(value.swatchGradient))) ||
      (value.mode !== 'SOLID' && value.mode !== 'GRADIENT') ||
      typeof value.primaryHex !== 'string' || !HEX_COLOR_PATTERN.test(value.primaryHex) ||
      (value.mode === 'GRADIENT' &&
        (typeof value.secondaryHex !== 'string' || !HEX_COLOR_PATTERN.test(value.secondaryHex))) ||
      typeof value.eyeHex !== 'string' || !HEX_COLOR_PATTERN.test(value.eyeHex) ||
      (value.unlockSource !== 'free' && value.unlockSource !== 'shop' && value.unlockSource !== 'achievement') ||
      typeof value.isActive !== 'boolean' ||
      (value.achievementHint !== undefined && !boundedString(value.achievementHint, 255))) {
    return null;
  }

  return {
    numericId: Number(value.numericId),
    colorId: value.colorId,
    name: value.name,
    description: value.description,
    price: Number(value.price),
    swatchHex: value.swatchHex,
    ...(typeof value.swatchGradient === 'string' ? { swatchGradient: value.swatchGradient } : {}),
    mode: value.mode,
    primaryHex: value.primaryHex,
    ...(value.mode === 'GRADIENT' ? { secondaryHex: value.secondaryHex as string } : {}),
    eyeHex: value.eyeHex,
    appearance: normalizePaletteAppearance(value.appearance, value.colorId, value.unlockSource, value.primaryHex),
    unlockSource: value.unlockSource,
    isActive: value.isActive,
    ...(typeof value.achievementHint === 'string' ? { achievementHint: value.achievementHint } : {}),
  };
}

export async function fetchPaletteCatalog(): Promise<CharacterPaletteDefinition[]> {
  const response = await fetch(`${API_ORIGIN}/api/palettes`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Catalogue des palettes indisponible.');
  const payload: unknown = await response.json();
  const palettes = isRecord(payload) && Array.isArray(payload.palettes) ? payload.palettes : [];
  lastCatalog = palettes.slice(0, 100).map(parsePalette).filter((palette): palette is CharacterPaletteDefinition => palette !== null);
  return lastCatalog;
}

export function getCachedPaletteCatalog(): CharacterPaletteDefinition[] { return lastCatalog; }
