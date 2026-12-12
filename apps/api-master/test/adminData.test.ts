import { it } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db.js';
import { AdminDataError, browseAdminTable, createAdminRow, deleteAdminRow, getUserDeletionPreview, listAdminAudit, listAdminTables, updateAdminRow } from '../src/services/adminData.js';

it('user deletion previews cascades and preserves match totals', async t => {
  const user = { user_id: 7, username: 'test-player' };
  const columns = [
    { COLUMN_NAME: 'user_id', COLUMN_TYPE: 'int', IS_NULLABLE: 'NO', COLUMN_KEY: 'PRI', DATA_TYPE: 'int', EXTRA: 'auto_increment', COLUMN_DEFAULT: null },
    { COLUMN_NAME: 'username', COLUMN_TYPE: 'varchar(50)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar', EXTRA: '', COLUMN_DEFAULT: null },
  ];
  const cascade = ['users_stats:user_id', 'users_relationships:user_id_1', 'users_relationships:user_id_2', 'currency_transactions:user_id', 'users_achievements:user_id', 'users_taunts:user_id', 'users_seeker_classes:user_id', 'matches_users:user_id', 'user_sessions:user_id', 'users_visit_progress:user_id'];
  const rules = cascade.map(value => { const [TABLE_NAME, COLUMN_NAME] = value.split(':'); return { TABLE_NAME, COLUMN_NAME, DELETE_RULE: 'CASCADE' }; });
  rules.push({ TABLE_NAME: 'users', COLUMN_NAME: 'created_by', DELETE_RULE: 'SET NULL' });
  rules.push({ TABLE_NAME: 'users', COLUMN_NAME: 'modified_by', DELETE_RULE: 'SET NULL' });
  let targetAdmin = false;
  let adminCount = 2;
  const query = t.mock.method(pool, 'query', async (sql: string) => {
    if (sql.includes('INFORMATION_SCHEMA.TABLES')) return [[{ TABLE_NAME: 'users' }], []];
    if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) return [columns, []];
    if (sql.includes('REFERENTIAL_CONSTRAINTS')) return [rules, []];
    if (sql.includes('SELECT COUNT(*)')) return [[{ total: sql.includes('matches_users') ? 3 : 1 }], []];
    if (sql.includes('admin_flag = 1')) return [[{ user_id: 1 }, { user_id: 2 }].slice(0, adminCount), []];
    if (sql.includes('SELECT admin_flag')) return [[{ admin_flag: targetAdmin ? 1 : 0 }], []];
    return [[user], []];
  });
  const statements: string[] = [];
  let commits = 0;
  const connection = {
    beginTransaction: async () => undefined, commit: async () => { commits++; }, rollback: async () => undefined, release: () => undefined,
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('admin_flag = 1')) return [[{ user_id: 1 }, { user_id: 2 }].slice(0, adminCount), []];
      if (sql.includes('SELECT admin_flag')) return [[{ admin_flag: targetAdmin ? 1 : 0 }], []];
      return [[user], []];
    },
    execute: async (sql: string) => { statements.push(sql); return [{ affectedRows: 1 }, []]; },
  };
  const getConnection = t.mock.method(pool, 'getConnection', async () => connection);
  t.after(() => { query.mock.restore(); getConnection.mock.restore(); });
  const actor = { userId: 1, username: 'admin' };
  const version = (await browseAdminTable('users', { search: '', sort: '', direction: 'asc', page: 1 }))!.versions[0]!;
  const preview = await getUserDeletionPreview({ user_id: 7 }, version, actor);
  assert.equal(preview.username, 'test-player');
  assert.equal(preview.dependents.find(item => item.table === 'matches_users')?.count, 3);
  assert.equal(preview.matchesPreserved, true);
  await deleteAdminRow('users', { user_id: 7 }, version, actor);
  assert.equal(commits, 1);
  assert.ok(statements.some(sql => sql.startsWith('DELETE FROM `users`')));
  assert.ok(statements.some(sql => sql.startsWith('INSERT INTO admin_audit_log')));
  assert.ok(!statements.some(sql => sql.startsWith('DELETE FROM `matches`')));
  await assert.rejects(getUserDeletionPreview({ user_id: 1 }, version, actor), /propre compte/);
  targetAdmin = true;
  adminCount = 1;
  await assert.rejects(getUserDeletionPreview({ user_id: 7 }, version, actor), /dernier administrateur/);
  await assert.rejects(deleteAdminRow('users', { user_id: 7 }, version, actor), /dernier administrateur/);
  assert.equal(commits, 1);
  rules.pop();
  rules.pop();
  rules.pop();
  await assert.rejects(getUserDeletionPreview({ user_id: 7 }, version, actor), /schéma attendu/);
});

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
  assert.equal(result?.editable, true);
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
  await assert.rejects(updateAdminRow('taunts', { taunt_id: 7 }, { internal_name: 'new' }, { userId: 1, username: 'admin' }, version), /a changé/);
  assert.equal(rollbacks, 1);
  row.internal_name = 'original';
  await assert.rejects(deleteAdminRow('taunts', { taunt_id: 7 }, version, { userId: 1, username: 'admin' }), /référencée/);
  assert.equal(rollbacks, 2);
  assert.equal(commits, 0);
});

it('admin writes reject protected tables and hidden or invalid fields', async t => {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const actor = { userId: 1, username: 'admin' };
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
  const connection = {
    beginTransaction: async () => undefined, commit: async () => undefined, rollback: async () => undefined, release: () => undefined,
    query: async () => [[{ taunt_id: 7, internal_name: 'test', price: 5, asset_path: '/assets/audio/test.ogg' }], []],
    execute: async (sql: string, params: unknown[]) => {
      statements.push({ sql, params }); return [{ affectedRows: 1, insertId: 7 }, []];
    },
  };
  const getConnection = t.mock.method(pool, 'getConnection', async () => connection);
  t.after(() => { query.mock.restore(); getConnection.mock.restore(); });
  await assert.rejects(createAdminRow('users_stats', { username: 'admin' }, actor), (error: unknown) => error instanceof AdminDataError && error.status === 403);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test' }, actor), /obligatoire/);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test', asset_path: 'x', price: 'oops' }, actor), /entier/);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test', asset_path: '/assets/audio/test.ogg', price: '-1' }, actor), /négatif/);
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test', asset_path: 'x', password_hash: 'secret' }, actor), /non autorisé/);
  assert.deepEqual(await createAdminRow('taunts', { internal_name: 'test', asset_path: '/assets/audio/test.ogg', price: '5' }, actor), { affectedRows: 1, insertId: 7 });
  assert.match(statements[0]!.sql, /^INSERT INTO `taunts`/);
  assert.deepEqual(statements[0]!.params, ['test', 5, '/assets/audio/test.ogg']);
  assert.match(statements[1]!.sql, /^INSERT INTO admin_audit_log/);
  assert.deepEqual(statements[1]!.params.slice(0, 4), [1, 'admin', 'INSERT', 'taunts']);
  assert.deepEqual(JSON.parse(String(statements[1]!.params[4])), { taunt_id: 7 });
  assert.equal(statements[1]!.params[5], null);
  assert.equal(JSON.parse(String(statements[1]!.params[6])).internal_name, 'test');
  await assert.rejects(updateAdminRow('taunts', { taunt_id: 7 }, { taunt_id: 99 }, actor, 'a'.repeat(64)), /non autorisé/);
});

it('audit listing validates filters and paginates without exposing write access', async t => {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const query = t.mock.method(pool, 'query', async (sql: string, params: unknown[] = []) => {
    statements.push({ sql, params });
    return sql.includes('COUNT(*)') ? [[{ total: 26 }], []] : [[{ audit_id: 2, actor_username: 'admin' }], []];
  });
  t.after(() => query.mock.restore());
  await assert.rejects(listAdminAudit(0, '', ''), (error: unknown) => error instanceof AdminDataError && error.status === 400);
  await assert.rejects(listAdminAudit(1, 'user_sessions', ''), /invalides/);
  const result = await listAdminAudit(2, 'taunts', 'UPDATE');
  assert.equal(result.total, 26);
  assert.equal(result.entries[0]?.actor_username, 'admin');
  assert.deepEqual(statements[1]!.params, ['taunts', 'UPDATE', 25, 25]);
});

it('creation rolls back if the audit entry cannot be stored', async t => {
  const query = t.mock.method(pool, 'query', async (sql: string) => {
    if (sql.includes('INFORMATION_SCHEMA.TABLES')) return [[{ TABLE_NAME: 'taunts' }], []];
    return [[
      { COLUMN_NAME: 'taunt_id', COLUMN_TYPE: 'int', IS_NULLABLE: 'NO', COLUMN_KEY: 'PRI', DATA_TYPE: 'int', EXTRA: 'auto_increment', COLUMN_DEFAULT: null },
      { COLUMN_NAME: 'internal_name', COLUMN_TYPE: 'varchar(100)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar', EXTRA: '', COLUMN_DEFAULT: null },
      { COLUMN_NAME: 'asset_path', COLUMN_TYPE: 'varchar(255)', IS_NULLABLE: 'NO', COLUMN_KEY: '', DATA_TYPE: 'varchar', EXTRA: '', COLUMN_DEFAULT: null },
    ], []];
  });
  let committed = false;
  let rolledBack = false;
  let writes = 0;
  const connection = {
    beginTransaction: async () => undefined, commit: async () => { committed = true; },
    rollback: async () => { rolledBack = true; }, release: () => undefined,
    query: async () => [[{ taunt_id: 7, internal_name: 'test', asset_path: '/assets/audio/test.ogg' }], []],
    execute: async () => { if (++writes === 2) throw new Error('audit unavailable'); return [{ affectedRows: 1, insertId: 7 }, []]; },
  };
  const getConnection = t.mock.method(pool, 'getConnection', async () => connection);
  t.after(() => { query.mock.restore(); getConnection.mock.restore(); });
  await assert.rejects(createAdminRow('taunts', { internal_name: 'test', asset_path: '/assets/audio/test.ogg' },
    { userId: 1, username: 'admin' }), /audit unavailable/);
  assert.equal(rolledBack, true);
  assert.equal(committed, false);
});
