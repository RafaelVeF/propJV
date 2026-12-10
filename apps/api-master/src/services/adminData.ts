import type { RowDataPacket } from 'mysql2';
import { pool } from '../db.js';

// Review new tables before exposing them through the admin browser.
const TABLES = new Set([
  'users', 'languages', 'users_stats', 'users_relationships', 'currency_transactions',
  'achievements', 'achievements_translations', 'users_achievements', 'taunts',
  'taunts_translations', 'users_taunts', 'weapons', 'weapons_translations',
  'seeker_classes', 'seeker_classes_translations', 'users_seeker_classes',
  'maps', 'maps_translations', 'props', 'props_translations', 'maps_props',
  'matches', 'matches_users', 'users_visit_progress',
]);
const HIDDEN_COLUMNS = new Set(['password_hash', 'email', 'settings', 'admin_flag', 'session_hash', 'user_agent']);
const HIDDEN_NAME = /password|secret|token|credential|private_key|session_hash/i;

export interface AdminColumn {
  name: string;
  type: string;
  nullable: boolean;
  primary: boolean;
}
interface ColumnRow extends RowDataPacket {
  COLUMN_NAME: string;
  COLUMN_TYPE: string;
  IS_NULLABLE: string;
  COLUMN_KEY: string;
  DATA_TYPE: string;
}
interface TableRow extends RowDataPacket { TABLE_NAME: string }

const identifier = (name: string): string => `\`${name.replaceAll('`', '``')}\``;
const visible = (name: string): boolean => !HIDDEN_COLUMNS.has(name.toLowerCase()) && !HIDDEN_NAME.test(name);

export async function listAdminTables(): Promise<string[]> {
  const [rows] = await pool.query<TableRow[]>(
    "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME"
  );
  return rows.map(row => row.TABLE_NAME).filter(name => TABLES.has(name));
}

async function columnsFor(table: string): Promise<ColumnRow[] | null> {
  if (!TABLES.has(table) || !(await listAdminTables()).includes(table)) return null;
  const [rows] = await pool.query<ColumnRow[]>(
    'SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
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
  }));
  if (!columns.length) return { columns, rows: [], page: 1, hasMore: false, searchedColumns: [] as string[] };
  const sort = columns.some(column => column.name === input.sort)
    ? input.sort : columns.find(column => column.primary)?.name ?? columns[0]!.name;
  const searchable = metadata.filter(row => /char|text|enum|set|int|decimal|float|double|date|time/i.test(row.DATA_TYPE)).slice(0, 20);
  const term = input.search.trim();
  const where = term && searchable.length
    ? ` WHERE (${searchable.map(row => `CAST(${identifier(row.COLUMN_NAME)} AS CHAR) LIKE ? ESCAPE '!'`).join(' OR ')})`
    : '';
  const escaped = term.replace(/[!%_]/g, '!$&');
  const params = term && searchable.length ? searchable.map(() => `%${escaped}%`) : [];
  const direction = input.direction === 'asc' ? 'ASC' : 'DESC';
  const tie = columns.find(column => column.primary && column.name !== sort)?.name;
  const order = `${identifier(sort)} ${direction}${tie ? `, ${identifier(tie)} ASC` : ''}`;
  const limit = 25;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${columns.map(column => identifier(column.name)).join(', ')} FROM ${identifier(table)}${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit + 1, (input.page - 1) * limit]
  );
  return { columns, rows: rows.slice(0, limit), page: input.page, hasMore: rows.length > limit,
    searchedColumns: searchable.map(row => row.COLUMN_NAME) };
}
