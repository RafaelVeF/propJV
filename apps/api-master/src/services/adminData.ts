import type { RowDataPacket } from 'mysql2';
import { pool } from '../db.js';
import type { ResultSetHeader } from 'mysql2';
import type { PoolConnection } from 'mysql2/promise';
import { createHash } from 'node:crypto';

// Review new tables before exposing them through the admin browser.
const TABLES = new Set([
  'users', 'languages', 'users_stats', 'users_relationships', 'currency_transactions',
  'achievements', 'achievements_translations', 'users_achievements', 'taunts',
  'taunts_translations', 'users_taunts', 'weapons', 'weapons_translations',
  'seeker_classes', 'seeker_classes_translations', 'users_seeker_classes',
  'shop_color_skins', 'shop_color_skins_translations', 'users_color_skins',
  'maps', 'maps_translations', 'props', 'props_translations', 'maps_props',
  'matches', 'matches_users', 'users_visit_progress',
]);
const HIDDEN_COLUMNS = new Set(['password_hash', 'email', 'settings', 'admin_flag', 'session_hash', 'user_agent']);
const HIDDEN_NAME = /password|secret|token|credential|private_key|session_hash/i;
const EDITABLE = new Set([
  'languages', 'achievements_translations', 'taunts', 'taunts_translations',
  'weapons_translations', 'seeker_classes_translations', 'maps_translations',
  'props_translations', 'users', 'maps', 'props', 'maps_props', 'seeker_classes'
]);

export interface AdminColumn {
  name: string;
  type: string;
  nullable: boolean;
  primary: boolean;
  required: boolean;
  generated: boolean;
  defaultValue: string | null;
}
interface ColumnRow extends RowDataPacket {
  COLUMN_NAME: string;
  COLUMN_TYPE: string;
  IS_NULLABLE: string;
  COLUMN_KEY: string;
  DATA_TYPE: string;
  COLUMN_DEFAULT: string | null;
  EXTRA: string;
}
interface TableRow extends RowDataPacket { TABLE_NAME: string }
interface UserReference extends RowDataPacket { TABLE_NAME: string; COLUMN_NAME: string; DELETE_RULE: string }

const USER_CASCADE_COLUMNS: Record<string, string[]> = {
  users_stats: ['user_id'], users_relationships: ['user_id_1', 'user_id_2'],
  currency_transactions: ['user_id'], users_achievements: ['user_id'],
  users_taunts: ['user_id'], users_seeker_classes: ['user_id'],
  matches_users: ['user_id'], user_sessions: ['user_id'], users_visit_progress: ['user_id'],
};

const identifier = (name: string): string => `\`${name.replaceAll('`', '``')}\``;
const versionOf = (row: Record<string, unknown>, columns: AdminColumn[]): string => createHash('sha256')
  .update(JSON.stringify(columns.map(column => row[column.name] ?? null))).digest('hex');
const visible = (name: string): boolean => !HIDDEN_COLUMNS.has(name.toLowerCase()) && !HIDDEN_NAME.test(name);

export async function listAdminTables(): Promise<string[]> {
  const [rows] = await pool.query<TableRow[]>(
    "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME"
  );
  return rows.map(row => row.TABLE_NAME).filter(name => TABLES.has(name));
}

export async function listAdminAuditTables(): Promise<string[]> {
  return (await listAdminTables()).filter(name => EDITABLE.has(name));
}

async function columnsFor(table: string): Promise<ColumnRow[] | null> {
  if (!TABLES.has(table) || !(await listAdminTables()).includes(table)) return null;
  const [rows] = await pool.query<ColumnRow[]>(
    'SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, DATA_TYPE, COLUMN_DEFAULT, EXTRA FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
    [table]
  );
  return rows.filter(row => visible(row.COLUMN_NAME));
}

export async function browseAdminTable(table: string, input: { search: string; sort: string; direction: string; page: number }) {
  const metadata = await columnsFor(table);
  if (!metadata) return null;
  const columns: AdminColumn[] = metadata.map(row => ({
    name: row.COLUMN_NAME, type: row.COLUMN_TYPE,
    nullable: row.IS_NULLABLE === 'YES', primary: row.COLUMN_KEY === 'PRI',
    generated: /auto_increment|generated/i.test(row.EXTRA ?? ''),
    required: row.IS_NULLABLE === 'NO' && row.COLUMN_DEFAULT == null && !/auto_increment|generated/i.test(row.EXTRA ?? ''),
    defaultValue: row.COLUMN_DEFAULT ?? null,
  }));
  if (!columns.length) return { columns, rows: [], versions: [] as string[], page: 1, hasMore: false, searchedColumns: [] as string[], total: 0, editable: false };
  const sort = columns.some(column => column.name === input.sort)
    ? input.sort : columns.find(column => column.primary)?.name ?? columns[0]!.name;
  const searchable = metadata.filter(row => /char|text|enum|set|int|decimal|float|double|date|time/i.test(row.DATA_TYPE)).slice(0, 20);
  const term = input.search.trim();
  const where = term && searchable.length
    ? ` WHERE (${searchable.map(row => `CAST(${identifier(row.COLUMN_NAME)} AS CHAR) LIKE ? ESCAPE '!'`).join(' OR ')})`
    : '';
  const escaped = term.replace(/[!%_]/g, '!$&');
  const params = term && searchable.length ? searchable.map(() => `%${escaped}%`) : [];
  const [counts] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM ${identifier(table)}${where}`, params);
  const direction = input.direction === 'asc' ? 'ASC' : 'DESC';
  const tie = columns.find(column => column.primary && column.name !== sort)?.name;
  const order = `${identifier(sort)} ${direction}${tie ? `, ${identifier(tie)} ASC` : ''}`;
  const limit = 25;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${columns.map(column => identifier(column.name)).join(', ')} FROM ${identifier(table)}${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit + 1, (input.page - 1) * limit]
  );
  return {
    columns, rows: rows.slice(0, limit), page: input.page, hasMore: rows.length > limit,
    versions: rows.slice(0, limit).map(row => versionOf(row, columns)),
    searchedColumns: searchable.map(row => row.COLUMN_NAME), total: Number(counts[0]?.total ?? 0), editable: EDITABLE.has(table) && columns.some(column => column.primary)
  };
}

export class AdminDataError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface AdminActor { userId: number; username: string }

async function writeAudit(connection: PoolConnection, actor: AdminActor, action: 'INSERT' | 'UPDATE' | 'DELETE',
  table: string, key: Record<string, unknown>, before: RowDataPacket | null, after: RowDataPacket | null): Promise<void> {
  await connection.execute(
    'INSERT INTO admin_audit_log (actor_user_id, actor_username, action, table_name, row_key, before_row, after_row) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [actor.userId, actor.username, action, table, JSON.stringify(key), before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null]
  );
}

export async function listAdminAudit(page: number, table: string, action: string) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 2000 || (table && !EDITABLE.has(table)) ||
    (action && !['INSERT', 'UPDATE', 'DELETE'].includes(action))) throw new AdminDataError(400, 'Filtres invalides.');
  const clauses = [table ? 'table_name = ?' : '', action ? 'action = ?' : ''].filter(Boolean);
  const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
  const params = [table || null, action || null].filter(value => value !== null);
  const [counts] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM admin_audit_log${where}`, params);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT audit_id, actor_user_id, actor_username, action, table_name, row_key, before_row, after_row, occurred_at
     FROM admin_audit_log${where} ORDER BY occurred_at DESC, audit_id DESC LIMIT ? OFFSET ?`,
    [...params, 25, (page - 1) * 25]
  );
  return { entries: rows, total: Number(counts[0]?.total ?? 0), page };
}

function parseValue(column: AdminColumn, value: unknown): string | number | null {
  if (value === null) {
    if (!column.nullable) throw new AdminDataError(400, `${column.name} est obligatoire.`);
    return null;
  }
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
    throw new AdminDataError(400, `${column.name} a une valeur invalide.`);
  const text = String(value);
  if (text.length > 5000) throw new AdminDataError(400, `${column.name} est trop long.`);
  if (/^(?:tinyint\(1\)|boolean|bool)$/i.test(column.type)) {
    if (text !== '0' && text !== '1' && text !== 'true' && text !== 'false') throw new AdminDataError(400, `${column.name} attend un booléen.`);
    return text === '1' || text === 'true' ? 1 : 0;
  }
  if (/^(?:tinyint|smallint|mediumint|int|bigint)/i.test(column.type)) {
    if (!/^-?\d+$/.test(text) || !Number.isSafeInteger(Number(text))) throw new AdminDataError(400, `${column.name} attend un entier.`);
    if (column.name === 'price' && Number(text) < 0) throw new AdminDataError(400, 'Le prix ne peut pas être négatif.');
    return Number(text);
  }
  if (/^(?:float|double|decimal)/i.test(column.type)) {
    if (!/^-?\d+(?:\.\d+)?$/.test(text) || !Number.isFinite(Number(text))) throw new AdminDataError(400, `${column.name} attend un nombre.`);
    if (column.name === 'cooldown' && Number(text) < 0) throw new AdminDataError(400, 'Le délai ne peut pas être négatif.');
    return text;
  }
  const size = /^(?:varchar|char)\((\d+)\)/i.exec(column.type);
  if (size && text.length > Number(size[1])) throw new AdminDataError(400, `${column.name} dépasse ${size[1]} caractères.`);
  if (column.name === 'asset_path' && (!/^\/assets\/audio\/[a-zA-Z0-9_./-]+\.(?:ogg|mp3|wav)$/.test(text) || text.includes('..')))
    throw new AdminDataError(400, 'Le fichier audio doit être un chemin local sous /assets/audio/.');
  if (/^enum\(/i.test(column.type)) {
    const choices = [...column.type.matchAll(/'((?:[^']|'')*)'/g)].map(match => match[1]!.replaceAll("''", "'"));
    if (!choices.includes(text)) throw new AdminDataError(400, `${column.name} attend une valeur de la liste.`);
  }
  if (/^json$/i.test(column.type)) {
    try { JSON.parse(text); } catch { throw new AdminDataError(400, `${column.name} attend un JSON valide.`); }
  }
  if (/^(?:date|datetime|timestamp)/i.test(column.type) && !/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.test(text))
    throw new AdminDataError(400, `${column.name} attend une date valide.`);
  return text;
}

async function editableColumns(table: string): Promise<AdminColumn[]> {
  if (!EDITABLE.has(table)) throw new AdminDataError(403, 'Cette table est en lecture seule.');
  const metadata = await columnsFor(table);
  if (!metadata) throw new AdminDataError(404, 'Table introuvable.');
  const columns = metadata.map(row => ({
    name: row.COLUMN_NAME, type: row.COLUMN_TYPE, nullable: row.IS_NULLABLE === 'YES',
    primary: row.COLUMN_KEY === 'PRI', generated: /auto_increment|generated/i.test(row.EXTRA ?? ''),
    required: row.IS_NULLABLE === 'NO' && row.COLUMN_DEFAULT == null && !/auto_increment|generated/i.test(row.EXTRA ?? ''),
    defaultValue: row.COLUMN_DEFAULT ?? null,
  }));
  if (!columns.some(column => column.primary)) throw new AdminDataError(403, 'Clé primaire requise.');
  return columns;
}

function valuesFor(columns: AdminColumn[], input: unknown, create: boolean): Array<[AdminColumn, string | number | null]> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AdminDataError(400, 'Champs invalides.');
  const record = input as Record<string, unknown>;
  const allowed = columns.filter(column => !column.generated && !column.primary && !['created_by', 'modified_by', 'creation_date', 'modification_date'].includes(column.name));
  if (Object.keys(record).some(key => !allowed.some(column => column.name === key))) throw new AdminDataError(400, 'Champ non autorisé.');
  if (allowed.some(column => column.required && (record[column.name] === '' || (create && record[column.name] === undefined))))
    throw new AdminDataError(400, 'Un champ obligatoire est manquant.');
  return allowed.filter(column => record[column.name] !== undefined && record[column.name] !== '').map(column => [column, parseValue(column, record[column.name])]);
}

function keyFor(columns: AdminColumn[], input: unknown): Array<[AdminColumn, string | number | null]> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AdminDataError(400, 'Clé invalide.');
  const record = input as Record<string, unknown>;
  const keys = columns.filter(column => column.primary);
  if (Object.keys(record).length !== keys.length || keys.some(column => record[column.name] === undefined || record[column.name] === null))
    throw new AdminDataError(400, 'Clé primaire incomplète.');
  return keys.map(column => [column, parseValue(column, record[column.name])]);
}

async function assertUserReferencesSafe(): Promise<void> {
  const [references] = await pool.query<UserReference[]>(
    `SELECT k.TABLE_NAME, k.COLUMN_NAME, r.DELETE_RULE
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
     JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
       ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.TABLE_NAME = k.TABLE_NAME AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
     WHERE k.REFERENCED_TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME = 'users'`
  );
  const expected = Object.entries(USER_CASCADE_COLUMNS).flatMap(([table, fields]) => fields.map(field => `${table}.${field}`));
  const actual = new Set(references.filter(ref => ref.DELETE_RULE === 'CASCADE').map(ref => `${ref.TABLE_NAME}.${ref.COLUMN_NAME}`));
  const unsafe = references.some(ref => ref.DELETE_RULE === 'CASCADE'
    ? !expected.includes(`${ref.TABLE_NAME}.${ref.COLUMN_NAME}`)
    : ref.DELETE_RULE !== 'SET NULL' || !['created_by', 'modified_by'].includes(ref.COLUMN_NAME));
  if (unsafe || expected.some(ref => !actual.has(ref)))
    throw new AdminDataError(409, 'Références utilisateur différentes du schéma attendu : suppression refusée.');
}

function assertNotSelf(userId: number, actor: AdminActor): void {
  if (userId === actor.userId) throw new AdminDataError(409, 'Vous ne pouvez pas supprimer votre propre compte.');
}

export async function getUserDeletionPreview(key: unknown, version: unknown, actor: AdminActor) {
  const columns = await editableColumns('users');
  const keys = keyFor(columns, key);
  const userId = Number(keys[0]![1]);
  assertNotSelf(userId, actor);
  if (typeof version !== 'string' || !/^[a-f0-9]{64}$/.test(version)) throw new AdminDataError(400, 'Version de ligne manquante.');
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${columns.map(column => identifier(column.name)).join(', ')} FROM users WHERE user_id = ? LIMIT 1`, [userId]
  );
  if (!rows[0]) throw new AdminDataError(404, 'Utilisateur introuvable.');
  if (versionOf(rows[0], columns) !== version) throw new AdminDataError(409, 'Cette ligne a changé. Rechargez-la avant de supprimer.');
  await assertUserReferencesSafe();
  const [admins] = await pool.query<RowDataPacket[]>('SELECT user_id FROM users WHERE admin_flag = 1');
  const [flags] = await pool.query<RowDataPacket[]>('SELECT admin_flag FROM users WHERE user_id = ? LIMIT 1', [userId]);
  if (Number(flags[0]?.admin_flag) === 1 && admins.length <= 1)
    throw new AdminDataError(409, 'Impossible de supprimer le dernier administrateur.');
  const dependents = await Promise.all(Object.entries(USER_CASCADE_COLUMNS).map(async ([table, fields]) => {
    const [counts] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM ${identifier(table)} WHERE ${fields.map(field => `${identifier(field)} = ?`).join(' OR ')}`,
      fields.map(() => userId)
    );
    return { table, count: Number(counts[0]?.total ?? 0) };
  }));
  return { username: String(rows[0].username), dependents, matchesPreserved: true };
}

export async function createAdminRow(table: string, fields: unknown, actor: AdminActor) {
  const columns = await editableColumns(table);
  const values = valuesFor(columns, fields, true);
  if (columns.some(column => column.name === 'created_by')) values.push([columns.find(column => column.name === 'created_by')!, actor.userId]);
  if (!values.length) throw new AdminDataError(400, 'Aucune valeur à enregistrer.');
  const keyColumn = columns.find(column => column.primary && column.generated);
  if (!keyColumn) throw new AdminDataError(403, 'Création sans identifiant généré indisponible.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO ${identifier(table)} (${values.map(([column]) => identifier(column.name)).join(', ')}) VALUES (${values.map(() => '?').join(', ')})`,
      values.map(([, value]) => value)
    );
    if (!result.insertId) throw new Error('Identifiant créé introuvable.');
    const key = { [keyColumn.name]: result.insertId };
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT ${columns.map(column => identifier(column.name)).join(', ')} FROM ${identifier(table)} WHERE ${identifier(keyColumn.name)} = ? LIMIT 1`, [result.insertId]
    );
    if (!rows[0]) throw new Error('Ligne créée introuvable.');
    await writeAudit(connection, actor, 'INSERT', table, key, null, rows[0]);
    await connection.commit();
    return { affectedRows: result.affectedRows, insertId: result.insertId };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function updateAdminRow(table: string, key: unknown, fields: unknown, actor: AdminActor, version: unknown) {
  const columns = await editableColumns(table);
  const keys = keyFor(columns, key);
  const values = valuesFor(columns, fields, false);
  if (!values.length) throw new AdminDataError(400, 'Aucune valeur à modifier.');
  if (typeof version !== 'string' || !/^[a-f0-9]{64}$/.test(version)) throw new AdminDataError(400, 'Version de ligne manquante.');
  if (columns.some(column => column.name === 'modified_by')) values.push([columns.find(column => column.name === 'modified_by')!, actor.userId]);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.query<RowDataPacket[]>(
      `SELECT ${columns.map(column => identifier(column.name)).join(', ')} FROM ${identifier(table)} WHERE ${keys.map(([column]) => `${identifier(column.name)} = ?`).join(' AND ')} LIMIT 1 FOR UPDATE`, keys.map(([, value]) => value)
    );
    if (!existing.length) throw new AdminDataError(404, 'Ligne introuvable.');
    if (versionOf(existing[0]!, columns) !== version) throw new AdminDataError(409, 'Cette ligne a changé. Rechargez-la avant de modifier.');
    const [result] = await connection.execute<ResultSetHeader>(
      `UPDATE ${identifier(table)} SET ${values.map(([column]) => `${identifier(column.name)} = ?`).join(', ')} WHERE ${keys.map(([column]) => `${identifier(column.name)} = ?`).join(' AND ')} LIMIT 1`,
      [...values.map(([, value]) => value), ...keys.map(([, value]) => value)]
    );
    const [updated] = await connection.query<RowDataPacket[]>(
      `SELECT ${columns.map(column => identifier(column.name)).join(', ')} FROM ${identifier(table)} WHERE ${keys.map(([column]) => `${identifier(column.name)} = ?`).join(' AND ')} LIMIT 1`, keys.map(([, value]) => value)
    );
    if (!updated[0]) throw new Error('Ligne modifiée introuvable.');
    await writeAudit(connection, actor, 'UPDATE', table, Object.fromEntries(keys.map(([column, value]) => [column.name, value])), existing[0]!, updated[0]);
    await connection.commit();
    return { affectedRows: result.affectedRows };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

export async function deleteAdminRow(table: string, key: unknown, version: unknown, actor: AdminActor) {
  const columns = await editableColumns(table);
  const keys = keyFor(columns, key);
  if (typeof version !== 'string' || !/^[a-f0-9]{64}$/.test(version)) throw new AdminDataError(400, 'Version de ligne manquante.');
  if (table === 'users') {
    assertNotSelf(Number(keys[0]![1]), actor);
    await assertUserReferencesSafe();
  }
  // Refuse a delete that would trigger foreign-key cascades or invalidate linked content.
  const [references] = table === 'users' ? [[] as RowDataPacket[]] : await pool.query<RowDataPacket[]>(
    'SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_COLUMN_NAME FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = ?', [table]
  );
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Lock admins before the target row so concurrent deletions cannot both remove the last admin.
    const [adminUsers] = table === 'users'
      ? await connection.query<RowDataPacket[]>('SELECT user_id FROM users WHERE admin_flag = 1 ORDER BY user_id FOR UPDATE')
      : [[] as RowDataPacket[]];
    const [existing] = await connection.query<RowDataPacket[]>(
      `SELECT ${columns.map(column => identifier(column.name)).join(', ')} FROM ${identifier(table)} WHERE ${keys.map(([column]) => `${identifier(column.name)} = ?`).join(' AND ')} LIMIT 1 FOR UPDATE`, keys.map(([, value]) => value)
    );
    if (!existing.length) throw new AdminDataError(404, 'Ligne introuvable.');
    if (versionOf(existing[0]!, columns) !== version) throw new AdminDataError(409, 'Cette ligne a changé. Rechargez-la avant de supprimer.');
    if (table === 'users') {
      const [flags] = await connection.query<RowDataPacket[]>('SELECT admin_flag FROM users WHERE user_id = ? LIMIT 1', [keys[0]![1]]);
      if (Number(flags[0]?.admin_flag) === 1 && adminUsers.length <= 1)
        throw new AdminDataError(409, 'Impossible de supprimer le dernier administrateur.');
    }
    for (const ref of references) {
      if (!TABLES.has(ref.TABLE_NAME)) throw new AdminDataError(409, 'Cette ligne peut avoir des dépendances non consultables.');
      const target = keys.find(([column]) => column.name === ref.REFERENCED_COLUMN_NAME);
      if (!target) throw new AdminDataError(409, 'Dépendance complexe : suppression refusée.');
      const [linked] = await connection.query<RowDataPacket[]>(
        `SELECT 1 FROM ${identifier(ref.TABLE_NAME)} WHERE ${identifier(ref.COLUMN_NAME)} = ? LIMIT 1`, [target[1]]
      );
      if (linked.length) throw new AdminDataError(409, `Suppression impossible : ligne référencée par ${ref.TABLE_NAME}.`);
    }
    const [result] = await connection.execute<ResultSetHeader>(
      `DELETE FROM ${identifier(table)} WHERE ${keys.map(([column]) => `${identifier(column.name)} = ?`).join(' AND ')} LIMIT 1`, keys.map(([, value]) => value)
    );
    await writeAudit(connection, actor, 'DELETE', table, Object.fromEntries(keys.map(([column, value]) => [column.name, value])), existing[0]!, null);
    await connection.commit();
    return { affectedRows: result.affectedRows };
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}
