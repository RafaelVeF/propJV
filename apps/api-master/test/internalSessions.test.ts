import { it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../src/db.js';
import internalRoutes from '../src/routes/internal.js';

it('la route interne de vérification de session exige le secret et la base', async (t) => {
  const jwtSecret = 'internal-session-jwt-secret-'.repeat(3);
  const internalSecret = 'internal-session-shared-secret-'.repeat(2);
  const previous = { jwt: process.env.JWT_SECRET, internal: process.env.INTERNAL_API_SECRET };
  process.env.JWT_SECRET = jwtSecret;
  process.env.INTERNAL_API_SECRET = internalSecret;

  let sessionRows: unknown[] = [];
  let unavailable = false;
  const query = t.mock.method(pool, 'query', async (sql: string) => {
    if (unavailable) throw new Error('test database unavailable');
    if (String(sql).includes('FROM user_sessions')) return [sessionRows, []];
    if (String(sql).includes('SELECT settings FROM users')) return [[{ settings: { hunterColor: 'base' } }], []];
    return [[], []];
  });

  const app = express();
  app.use(express.json());
  app.use('/api/internal', internalRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(async () => {
    query.mock.restore();
    if (previous.jwt === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous.jwt;
    if (previous.internal === undefined) delete process.env.INTERNAL_API_SECRET; else process.env.INTERNAL_API_SECRET = previous.internal;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });

  const port = (server.address() as { port: number }).port;
  const token = jwt.sign({ sid: 'a'.repeat(43) }, jwtSecret, { expiresIn: '1h' });
  const call = (body: unknown, secret: string | null = internalSecret) => fetch(`http://127.0.0.1:${port}/api/internal/sessions/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(secret ? { 'x-internal-secret': secret } : {}) },
    body: JSON.stringify(body),
  });

  // Sans secret ou avec un mauvais secret : refus, même avec un jeton valide
  sessionRows = [{ user_id: 7, username: 'alice', admin_flag: 0 }];
  assert.equal((await call({ token }, null)).status, 401);
  assert.equal((await call({ token }, 'x'.repeat(internalSecret.length))).status, 403);

  // Paramètres invalides
  assert.equal((await call({})).status, 400);
  assert.equal((await call({ token: 'a'.repeat(3000) })).status, 400);

  // Jeton signé mais sans session en base : 401
  sessionRows = [];
  assert.equal((await call({ token })).status, 401);

  // Session valide : l'identité vient de la base
  sessionRows = [{ user_id: 7, username: 'alice', admin_flag: 0 }];
  const ok = await call({ token });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), {
    success: true,
    user: { userId: 7, username: 'alice', settings: { hunterColor: 'base' } },
  });

  // Base injoignable : 503 (le joueur n'est pas déclaré invalide)
  unavailable = true;
  assert.equal((await call({ token })).status, 503);
});
