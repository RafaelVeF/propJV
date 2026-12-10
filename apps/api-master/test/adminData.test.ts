import { it } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db.js';
import { browseAdminTable, listAdminTables } from '../src/services/adminData.js';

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
});
