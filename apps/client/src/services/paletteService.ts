import type { CharacterPaletteDefinition } from '@prop-hunt/shared';
import { API_ORIGIN } from './authService';

let lastCatalog: CharacterPaletteDefinition[] = [];

export async function fetchPaletteCatalog(): Promise<CharacterPaletteDefinition[]> {
  const response = await fetch(`${API_ORIGIN}/api/palettes`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Catalogue des palettes indisponible.');
  const payload = await response.json() as { palettes?: CharacterPaletteDefinition[] };
  lastCatalog = Array.isArray(payload.palettes) ? payload.palettes : [];
  return lastCatalog;
}

export function getCachedPaletteCatalog(): CharacterPaletteDefinition[] { return lastCatalog; }
