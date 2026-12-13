import type { RowDataPacket } from 'mysql2';
import { z } from 'zod';
import { normalizePaletteAppearance, type CharacterColorUnlockSource } from '@prop-hunt/shared';
import { pool } from '../db.js';

const gradientPattern = /^linear-gradient\(\s*(?:360|3[0-5]\d|[12]\d\d|\d?\d)deg\s*,\s*(?:#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*,\s*){1,4}#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*\)$/i;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const appearanceSchema = z.object({
  gradientMidpoint: z.number().int().min(5).max(95),
  finishStyle: z.enum(['STANDARD', 'METALLIC', 'CRYSTAL']),
  highlightHex: hex,
  sparkleHex: hex,
  facetHex: hex.optional(),
  finishIntensity: z.number().int().min(0).max(100),
}).optional();
const paletteInput = z.object({
  colorId: z.string().trim().regex(/^[a-z][a-z0-9_]{1,63}$/),
  price: z.number().int().min(0).max(1_000_000),
  swatchHex: hex,
  swatchGradient: z.union([z.literal(''), z.string().max(512).regex(gradientPattern)]),
  mode: z.enum(['SOLID', 'GRADIENT']),
  primaryHex: hex,
  secondaryHex: z.union([z.literal(''), hex]),
  eyeHex: hex,
  appearance: appearanceSchema,
  unlockSource: z.enum(['SHOP', 'ACHIEVEMENT']),
  achievementHint: z.string().trim().max(255),
  displayNameFr: z.string().trim().min(1).max(100),
  displayNameEn: z.string().trim().min(1).max(100),
  descriptionFr: z.string().trim().max(1000),
  descriptionEn: z.string().trim().max(1000),
}).strict();
export class AdminPaletteError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
type PaletteInput = z.infer<typeof paletteInput>;
interface PaletteRow extends RowDataPacket {
  color_skin_id: number; color_id: string; price: number; swatch_hex: string; swatch_gradient: string | null;
  palette_json: unknown; unlock_source: 'SHOP' | 'ACHIEVEMENT' | 'FREE'; achievement_hint: string | null;
  is_active: number; name_fr: string | null; description_fr: string | null; name_en: string | null; description_en: string | null;
}
interface ActorRow extends RowDataPacket { user_id: number; username: string }
interface PaletteSequenceRow extends RowDataPacket { next_id: number }
function parseRender(value: unknown, colorId: string, unlockSource: CharacterColorUnlockSource): {
  mode: 'SOLID' | 'GRADIENT'; primaryHex: string; secondaryHex: string; eyeHex: string;
  appearance: ReturnType<typeof normalizePaletteAppearance>;
} {
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { value = {}; } }
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    mode: raw.mode === 'GRADIENT' ? 'GRADIENT' : 'SOLID',
    primaryHex: typeof raw.primaryHex === 'string' ? raw.primaryHex : '#94a3b8',
    secondaryHex: typeof raw.secondaryHex === 'string' ? raw.secondaryHex : '',
    eyeHex: typeof raw.eyeHex === 'string' ? raw.eyeHex : '#22d3ee',
    appearance: normalizePaletteAppearance(raw.appearance, colorId, unlockSource,
      typeof raw.primaryHex === 'string' ? raw.primaryHex : '#94a3b8'),
  };
}
function displayGradient(input: PaletteInput): string | null {
  if (input.mode !== 'GRADIENT') return input.swatchGradient || null;
  return input.swatchGradient || `linear-gradient(135deg, ${input.primaryHex} 0%, ${input.secondaryHex} 100%)`;
}
function mapRow(row: PaletteRow) {
  const unlockSource: CharacterColorUnlockSource = row.unlock_source === 'ACHIEVEMENT' ? 'achievement' : row.unlock_source === 'FREE' ? 'free' : 'shop';
  const render = parseRender(row.palette_json, row.color_id, unlockSource);
  return {
    id: Number(row.color_skin_id), colorId: row.color_id, price: Number(row.price), swatchHex: row.swatch_hex,
    swatchGradient: row.swatch_gradient ?? '', ...render, unlockSource: row.unlock_source === 'ACHIEVEMENT' ? 'ACHIEVEMENT' : 'SHOP',
    achievementHint: row.achievement_hint ?? '', isActive: Boolean(row.is_active),
    displayNameFr: row.name_fr ?? row.color_id, descriptionFr: row.description_fr ?? '',
    displayNameEn: row.name_en ?? row.color_id, descriptionEn: row.description_en ?? '',
  };
}
const SELECT_PALETTES = `SELECT cs.color_skin_id,cs.color_id,cs.price,cs.swatch_hex,cs.swatch_gradient,cs.palette_json,
  cs.unlock_source,cs.achievement_hint,cs.is_active,
  MAX(CASE WHEN l.language_code='fr' THEN t.display_name END) name_fr,
  MAX(CASE WHEN l.language_code='fr' THEN t.description END) description_fr,
  MAX(CASE WHEN l.language_code='en' THEN t.display_name END) name_en,
  MAX(CASE WHEN l.language_code='en' THEN t.description END) description_en
  FROM shop_color_skins cs LEFT JOIN shop_color_skins_translations t ON t.color_skin_id=cs.color_skin_id
  LEFT JOIN languages l ON l.language_id=t.language_id GROUP BY cs.color_skin_id ORDER BY cs.sort_order,cs.color_skin_id`;

export async function listAdminColorSkins() {
  const [rows] = await pool.query<PaletteRow[]>(SELECT_PALETTES);
  return rows.map(mapRow);
}

async function writeTranslations(conn: import('mysql2/promise').PoolConnection, id: number, input: PaletteInput, actorId: number) {
  for (const [code, name, description] of [['fr', input.displayNameFr, input.descriptionFr], ['en', input.displayNameEn, input.descriptionEn]]) {
    const [langs] = await conn.query<Array<RowDataPacket & { language_id: number }>>('SELECT language_id FROM languages WHERE language_code=? LIMIT 1', [code]);
    if (!langs[0]) throw new AdminPaletteError(`La langue « ${code} » est absente de la base.`, 503);
    await conn.execute(`INSERT INTO shop_color_skins_translations (color_skin_id,language_id,display_name,description,created_by,modified_by)
      VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE display_name=VALUES(display_name),description=VALUES(description),modified_by=VALUES(modified_by)`,
    [id, langs[0].language_id, name, description || null, actorId, actorId]);
  }
}

async function audit(conn: import('mysql2/promise').PoolConnection, actorId: number, action: 'INSERT' | 'UPDATE', table: string, id: number, before: unknown, after: unknown) {
  const [actors] = await conn.query<ActorRow[]>('SELECT user_id,username FROM users WHERE user_id=? LIMIT 1', [actorId]);
  const actor = actors[0];
  if (!actor) throw new AdminPaletteError('Session administrateur invalide.', 401);
  await conn.execute(`INSERT INTO admin_audit_log (actor_user_id,actor_username,action,table_name,row_key,before_row,after_row)
    VALUES (?,?,?,?,?,?,?)`, [actor.user_id, actor.username, action, table, JSON.stringify({ color_skin_id: id }), JSON.stringify(before ?? null), JSON.stringify(after)]);
}

export async function createAdminColorSkin(value: unknown, actorId: number) {
  const parsed = paletteInput.safeParse(value);
  if (!parsed.success) throw new AdminPaletteError('Identifiant, tarif, couleurs ou traductions invalides.');
  const input = parsed.data;
  if (input.unlockSource !== 'SHOP') throw new AdminPaletteError('Les nouvelles palettes sont achetables en boutique; les déclencheurs de succès sont gérés par la progression du jeu.');
  if (input.mode === 'GRADIENT' && !input.secondaryHex) throw new AdminPaletteError('Choisissez la seconde couleur du dégradé.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [sequences] = await conn.query<PaletteSequenceRow[]>('SELECT next_id FROM shop_color_skin_id_seq WHERE sequence_id=1 FOR UPDATE');
    if (!sequences[0]) throw new AdminPaletteError('Séquence de palettes absente : appliquez la migration 005. ', 503);
    const id = Number(sequences[0].next_id);
    await conn.execute('UPDATE shop_color_skin_id_seq SET next_id=next_id+1 WHERE sequence_id=1');
    const appearance = normalizePaletteAppearance(input.appearance, input.colorId,
      'shop', input.primaryHex);
    const render = JSON.stringify({ mode: input.mode, primaryHex: input.primaryHex, secondaryHex: input.mode === 'GRADIENT' ? input.secondaryHex : null, eyeHex: input.eyeHex, appearance });
    await conn.execute(`INSERT INTO shop_color_skins (color_skin_id,color_id,price,swatch_hex,swatch_gradient,palette_json,unlock_source,achievement_hint,sort_order,created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, [id,input.colorId,input.price,input.swatchHex,displayGradient(input),render,input.unlockSource,input.achievementHint || null,500,actorId]);
    await writeTranslations(conn,id,input,actorId);
    await audit(conn,actorId,'INSERT','shop_color_skins',id,null,input);
    await conn.commit();
    return { success: true, id };
  } catch (error) { await conn.rollback(); throw error; } finally { conn.release(); }
}

export async function updateAdminColorSkin(id: number, value: unknown, actorId: number) {
  const parsed = paletteInput.safeParse(value);
  if (!parsed.success) throw new AdminPaletteError('Identifiant, tarif, couleurs ou traductions invalides.');
  const input = parsed.data;
  if (input.unlockSource === 'ACHIEVEMENT' && !input.achievementHint) throw new AdminPaletteError('Une condition de déblocage est requise.');
  if (input.mode === 'GRADIENT' && !input.secondaryHex) throw new AdminPaletteError('Choisissez la seconde couleur du dégradé.');
  if (!Number.isSafeInteger(id) || id < 1) throw new AdminPaletteError('Identifiant de palette invalide.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<PaletteRow[]>('SELECT * FROM shop_color_skins WHERE color_skin_id=? FOR UPDATE',[id]);
    const before = rows[0];
    if (!before) throw new AdminPaletteError('Palette introuvable.',404);
    if (before.color_id !== input.colorId) throw new AdminPaletteError('L’identifiant technique ne peut pas être modifié après création.');
    if (before.unlock_source !== input.unlockSource) throw new AdminPaletteError('Le mode de déblocage est fixé à la création pour préserver les acquis.');
    const appearance = normalizePaletteAppearance(input.appearance, input.colorId,
      input.unlockSource === 'ACHIEVEMENT' ? 'achievement' : 'shop', input.primaryHex);
    const render = JSON.stringify({ mode: input.mode, primaryHex: input.primaryHex, secondaryHex: input.mode === 'GRADIENT' ? input.secondaryHex : null, eyeHex: input.eyeHex, appearance });
    await conn.execute(`UPDATE shop_color_skins SET price=?,swatch_hex=?,swatch_gradient=?,palette_json=?,unlock_source=?,achievement_hint=?,modified_by=? WHERE color_skin_id=?`,
      [input.price,input.swatchHex,displayGradient(input),render,input.unlockSource,input.achievementHint || null,actorId,id]);
    await writeTranslations(conn,id,input,actorId);
    await audit(conn,actorId,'UPDATE','shop_color_skins',id,before,input);
    await conn.commit();
    return { success: true };
  } catch (error) { await conn.rollback(); throw error; } finally { conn.release(); }
}

export async function archiveAdminColorSkin(id: number, actorId: number) {
  if (!Number.isSafeInteger(id) || id < 1) throw new AdminPaletteError('Identifiant de palette invalide.');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<PaletteRow[]>('SELECT * FROM shop_color_skins WHERE color_skin_id=? FOR UPDATE',[id]);
    if (!rows[0]) throw new AdminPaletteError('Palette introuvable.',404);
    await conn.execute('UPDATE shop_color_skins SET is_active=0,modified_by=? WHERE color_skin_id=?',[actorId,id]);
    await audit(conn,actorId,'UPDATE','shop_color_skins',id,rows[0],{ isActive: false });
    await conn.commit();
    return { success: true };
  } catch (error) { await conn.rollback(); throw error; } finally { conn.release(); }
}
