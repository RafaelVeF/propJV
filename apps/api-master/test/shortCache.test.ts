import { it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { shortCache } from '../src/middlewares/shortCache.js';

it('shortCache garde un succès quelques secondes, jamais une erreur, et se vide', async (t) => {
  let calls = 0;
  let failNext = false;
  const cache = shortCache(60_000);
  const app = express();
  app.use('/data', cache, (_req, res) => {
    calls += 1;
    if (failNext) { res.status(500).json({ error: true }); return; }
    res.json({ calls });
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/data`;

  // Deux appels : un seul passage dans la route, même avec une chaîne de requête différente
  assert.deepEqual(await (await fetch(url)).json(), { calls: 1 });
  const second = await fetch(`${url}?x=${Date.now()}`);
  assert.deepEqual(await second.json(), { calls: 1 });
  assert.equal(second.headers.get('cache-control'), 'no-store');
  assert.equal(calls, 1);

  // Après clear(), la route est rappelée
  cache.clear();
  assert.deepEqual(await (await fetch(url)).json(), { calls: 2 });

  // Une erreur n'est jamais mise en cache
  cache.clear();
  failNext = true;
  assert.equal((await fetch(url)).status, 500);
  failNext = false;
  assert.equal((await fetch(url)).status, 200);
  assert.equal(calls, 4);
});

it('shortCache expire après la durée prévue', async (t) => {
  let calls = 0;
  const app = express();
  app.use('/data', shortCache(20), (_req, res) => { calls += 1; res.json({ calls }); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/data`;

  await fetch(url);
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(await (await fetch(url)).json(), { calls: 2 });
});
