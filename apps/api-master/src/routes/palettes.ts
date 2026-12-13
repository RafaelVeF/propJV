import { Router } from 'express';
import type { RowDataPacket } from 'mysql2';
import { normalizePaletteAppearance, type CharacterColorUnlockSource, type CharacterPaletteDefinition } from '@prop-hunt/shared';
import { queryWithRetry } from '../db.js';

const router: Router = Router();
interface PaletteRow extends RowDataPacket {
  numeric_id: number;
  color_id: string; name: string; description: string | null; price: number; swatch_hex: string;
  swatch_gradient: string | null; palette_json: unknown; unlock_source: string; achievement_hint: string | null;
  is_active: number;
}
function parseRenderPalette(value: unknown, colorId: string, unlockSource: CharacterColorUnlockSource): Pick<CharacterPaletteDefinition, 'mode' | 'primaryHex' | 'secondaryHex' | 'eyeHex' | 'appearance'> | null {
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return null; } }
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const hex = (candidate: unknown): candidate is string => typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate);
  if ((record.mode !== 'SOLID' && record.mode !== 'GRADIENT') || !hex(record.primaryHex) || !hex(record.eyeHex)) return null;
  if (record.mode === 'GRADIENT' && !hex(record.secondaryHex)) return null;
  return {
    mode: record.mode,
    primaryHex: record.primaryHex,
    ...(record.mode === 'GRADIENT' ? { secondaryHex: record.secondaryHex as string } : {}),
    eyeHex: record.eyeHex,
    appearance: normalizePaletteAppearance(record.appearance, colorId, unlockSource, record.primaryHex),
  };
}

router.get('/', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const [rows] = await queryWithRetry<PaletteRow[]>(
      `SELECT cs.color_skin_id AS numeric_id, cs.color_id, COALESCE(t.display_name,cs.color_id) AS name, t.description,
        cs.price, cs.swatch_hex, cs.swatch_gradient, cs.palette_json, cs.unlock_source, cs.achievement_hint, cs.is_active
       FROM shop_color_skins cs
       LEFT JOIN shop_color_skins_translations t ON t.color_skin_id=cs.color_skin_id
       LEFT JOIN languages l ON l.language_id=t.language_id AND l.language_code='fr'
       WHERE (t.language_id IS NULL OR l.language_id IS NOT NULL)
       ORDER BY cs.sort_order,cs.color_skin_id`
    );
    const palettes = rows.flatMap(row => {
      const source = row.unlock_source.toUpperCase();
      const unlockSource: CharacterColorUnlockSource = source === 'ACHIEVEMENT' ? 'achievement' : source === 'FREE' ? 'free' : 'shop';
      const render = parseRenderPalette(row.palette_json, row.color_id, unlockSource);
      if (!render) return [];
      const definition: CharacterPaletteDefinition = {
        numericId: Number(row.numeric_id), colorId: row.color_id, name: row.name, description: row.description ?? '', price: Number(row.price),
        swatchHex: row.swatch_hex, ...(row.swatch_gradient ? { swatchGradient: row.swatch_gradient } : {}),
        ...render, unlockSource,
        isActive: Boolean(row.is_active),
        ...(row.achievement_hint ? { achievementHint: row.achievement_hint } : {}),
      };
      return [definition];
    });
    res.json({ palettes });
  } catch (error) {
    console.error('[Palettes API] Catalogue indisponible', error);
    res.status(503).json({ message: 'Catalogue de palettes indisponible.' });
  }
});

export default router;
