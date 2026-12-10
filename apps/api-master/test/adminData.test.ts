import { it } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db.js';
import { AdminDataError, browseAdminTable, createAdminRow, deleteAdminRow, listAdminTables, updateAdminRow } from '../src/services/adminData.js';

it('admin data browser only exposes approved tables and visible fields', async t => {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const query = t.mock.method(pool, 'query', async (sql: string, params: unknown[] = []) => {
    statements.push({ sql, params });
    if (sql.includes('INFORMATION_SCHEMA.TABLES')) return [[{ TABLE_NAME: 'users' }, { TABLE_NAME: 'user_sessions' }, { TABLE_NAME: 'taunts' }], []];
    if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) return [[
      { COLUMN_NAME: 'user_id', COLUMN_TYPE: 'int', IS_NULLABLE: 'NO', COLUMN_KEY: 'PRI', DATA_TYPE: 'int' },
      { COLUMN_NAME: 'username', COLUMN_TYPE: 'varchar(50)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar' },
      { COLUMN_NAME: 'password_hash', COLUMN_TYPE: 'varchar(255)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar' },
      { COLUMN_NAME: 'admin_flag', COLUMN_TYPE: 'tinyint(1)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'tinyint' },
    ], []];
    if (sql.includes('COUNT(*)')) return [[{ total: 1 }], []];
    return [[{ user_id: 1, username: 'Alice' }], []];
  });
  t.after(() => query.mock.restore());
  assert.deepEqual(await listAdminTables(), ['users', 'taunts']);
  assert.equal(await browseAdminTable('user_sessions', { search: '', sort: '', direction: 'asc', page: 1 }), null);
  const result = await browseAdminTable('users', { search: 'A_%', sort: 'password_hash', direction: 'asc', page: 1 });
  assert.deepEqual(result?.columns.map(column => column.name), ['user_id', 'username']);
  assert.deepEqual(result?.rows, [{ user_id: 1, username: 'Alice' }]);
  const selection = statements.at(-1)!;
  assert.match(selection.sql, /SELECT `user_id`, `username` FROM `users`/);
  assert.match(selection.sql, /ORDER BY `user_id` ASC/);
  assert.doesNotMatch(selection.sql, /password_hash|admin_flag/);
  assert.deepEqual(selection.params, ['%A!_!%%', '%A!_!%%', 26, 0]);
  assert.equal(result?.total, 1);
  assert.equal(result?.editable, false);
});

it('admin edits reject stale rows and deletes reject referenced rows', async t => {
  const columns = [
    { COLUMN_NAME: 'taunt_id', COLUMN_TYPE: 'int', IS_NULLABLE: 'NO', COLUMN_KEY: 'PRI', DATA_TYPE: 'int', EXTRA: 'auto_increment', COLUMN_DEFAULT: null },
    { COLUMN_NAME: 'internal_name', COLUMN_TYPE: 'varchar(100)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar', EXTRA: '', COLUMN_DEFAULT: null },
  ];
  const row = { taunt_id: 7, internal_name: 'original' };
  const query = t.mock.method(pool, 'query', async (sql: string) => {
    if (sql.includes('INFORMATION_SCHEMA.TABLES')) return [[{ TABLE_NAME: 'taunts' }], []];
    if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) return [columns, []];
    if (sql.includes('INFORMATION_SCHEMA.KEY_COLUMN_USAGE')) return [[{ TABLE_NAME: 'users_taunts', COLUMN_NAME: 'taunt_id', REFERENCED_COLUMN_NAME: 'taunt_id' }], []];
    if (sql.includes('COUNT(*)')) return [[{ total: 1 }], []];
    return [[row], []];
  });
  let commits = 0;
  let rollbacks = 0;
  const connection = {
    beginTransaction: async () => undefined, commit: async () => { commits++; }, rollback: async () => { rollbacks++; }, release: () => undefined,
    query: async (sql: string) => sql.includes('users_taunts') ? [[{ one: 1 }], []] : [[row], []],
    execute: async () => [{ affectedRows: 1 }, []],
  };
  const getConnection = t.mock.method(pool, 'getConnection', async () => connection);
  t.after(() => { query.mock.restore(); getConnection.mock.restore(); });
  const version = (await browseAdminTable('taunts', { search: '', sort: '', direction: 'asc', page: 1 }))!.versions[0]!;
  row.internal_name = 'changed elsewhere';
  await assert.rejects(updateAdminRow('taunts', { taunt_id: 7 }, { internal_name: 'new' }, 1, version), /a changé/);
  assert.equal(rollbacks, 1);
  row.internal_name = 'original';
  await assert.rejects(deleteAdminRow('taunts', { taunt_id: 7 }, version, 1), /référencée/);
  assert.equal(rollbacks, 2);
  assert.equal(commits, 0);
});

it('admin writes reject protected tables and hidden or invalid fields', async t => {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const query = t.mock.method(pool, 'query', async (sql: string, params: unknown[] = []) => {
    if (sql.includes('INFORMATION_SCHEMA.TABLES')) return [[{ TABLE_NAME: 'taunts' }], []];
    if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) return [[
      { COLUMN_NAME: 'taunt_id', COLUMN_TYPE: 'int', IS_NULLABLE: 'NO', COLUMN_KEY: 'PRI', DATA_TYPE: 'int', EXTRA: 'auto_increment', COLUMN_DEFAULT: null },
      { COLUMN_NAME: 'internal_name', COLUMN_TYPE: 'varchar(100)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar', EXTRA: '', COLUMN_DEFAULT: null },
      { COLUMN_NAME: 'price', COLUMN_TYPE: 'int', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'int', EXTRA: '', COLUMN_DEFAULT: '0' },
      { COLUMN_NAME: 'asset_path', COLUMN_TYPE: 'varchar(255)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar', EXTRA: '', COLUMN_DEFAULT: null },
    ], []];
    return [[], []];
  });
  const execute = t.mock.method(pool, 'execute', async (sql: string, params: unknown[]) => {
    statements.push({ sql, params }); return [{ affectedRows: 1, insertId: 7 }, []];
  });
  t.after(() => { query.mock.restore(); execute.mock.restore(); });
  await assert.rejects(createAdminRow('users', { username: 'admin' }, 1), (error: unknown) => error instanceof AdminDataError && error.status === 403);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test' }, 1), /obligatoire/);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test', asset_path: 'x', price: 'oops' }, 1), /entier/);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test', asset_path: '/assets/audio/test.ogg', price: '-1' }, 1), /négatif/);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test', asset_path: 'x', password_hash: 'secret' }, 1), /non autorisé/);
  assert.deepEqual(await createAdminRow('taunts', { internal_name: 'test', asset_path: '/assets/audio/test.ogg', price: '5' }, 1), { affectedRows: 1, insertId: 7 });
  assert.match(statements[0]!.sql, /^INSERT INTO `taunts`/);
  assert.deepEqual(statements[0]!.params, ['test', 5, '/assets/audio/test.ogg']);
  await assert.rejects(updateAdminRow('taunts', { taunt_id: 7 }, { taunt_id: 99 }, 1, 'a'.repeat(64)), /non autorisé/);
});
