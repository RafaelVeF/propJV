import { it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../src/db.js';
import adminRoutes from '../src/routes/admin.js';

it('admin endpoints enforce database-backed authorization and fail closed', async (t) => {
  const secret = 'admin-route-test-secret-'.repeat(4);
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = secret;
  let rows: unknown[] = [];
  let unavailable = false;
  const query = t.mock.method(pool, 'query', async () => {
    if (unavailable) throw new Error('test database unavailable');
    return [rows, []];
  });
  const app = express();
  app.use('/api/admin', adminRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(async () => {
    query.mock.restore();
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });
  const address = server.address() as { port: number };
  const token = jwt.sign({ sid: 'a'.repeat(43) }, secret, { expiresIn: '1h' });
  const request = (authorization?: string, path = '/session') => fetch(`http://127.0.0.1:${address.port}/api/admin${path}`, {
    headers: authorization ? { Authorization: authorization } : {},
  });
  assert.equal((await request()).status, 401);
  assert.equal((await request(undefined, '/instances')).status, 401);
  assert.equal((await request(undefined, '/data/tables')).status, 401);
  assert.equal((await request(undefined, '/audit')).status, 401);
  assert.equal((await fetch(`http://127.0.0.1:${address.port}/api/admin/data/tables/users/rows/deletion-preview`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`http://127.0.0.1:${address.port}/api/admin/data/tables/taunts/rows`, { method: 'DELETE' })).status, 401);
  assert.equal((await request('Bearer invalid')).status, 401);
  assert.equal((await request(`Bearer ${token}`)).status, 401);
  rows = [{ user_id: 1, username: '<admin>', admin_flag: 0 }];
  assert.equal((await request(`Bearer ${token}`, '/instances')).status, 403);
  assert.equal((await request(`Bearer ${token}`, '/data/tables')).status, 403);
  assert.equal((await request(`Bearer ${token}`, '/audit')).status, 403);
  assert.equal((await fetch(`http://127.0.0.1:${address.port}/api/admin/data/tables/users/rows/deletion-preview`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 403);
  assert.equal((await fetch(`http://127.0.0.1:${address.port}/api/admin/data/tables/taunts/rows`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })).status, 403);
  assert.equal((await request(`Bearer ${token}`)).status, 403);
  rows = [{ user_id: 1, username: '<admin>', admin_flag: 1 }];
  const allowed = await request(`Bearer ${token}`);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await allowed.json(), { success: true, user: { username: '<admin>' } });
  rows = [{ user_id: 1, username: '<admin>', admin_flag: 0 }];
  assert.equal((await request(`Bearer ${token}`)).status, 403, 'role revocation applies to the next request');
  rows = [];
  assert.equal((await request(`Bearer ${token}`)).status, 401, 'revoked session is refused');
  unavailable = true;
  assert.equal((await request(`Bearer ${token}`)).status, 503);
  assert.equal((await request(undefined, '/future-endpoint')).status, 401);
});
