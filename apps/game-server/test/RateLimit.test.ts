import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AbuseCounter, ConnectionLimiter, readPositiveIntEnv, TokenBucket, WS_RATE_LIMITS } from '../src/systems/rateLimit.js';

describe('Limites anti-abus du serveur de jeu', () => {
  it('TokenBucket : rafale autorisée, puis débit moyen', () => {
    const bucket = new TokenBucket(5, 1, 0);
    for (let i = 0; i < 5; i++) assert.equal(bucket.tryConsume(0), true, `message ${i} de la rafale`);
    assert.equal(bucket.tryConsume(0), false, 'rafale épuisée');
    assert.equal(bucket.tryConsume(500), false, 'un demi-jeton ne suffit pas');
    assert.equal(bucket.tryConsume(1000), true, 'un jeton rendu après 1 s');
    // Jamais plus que la capacité, même après une longue pause
    const later = 1_000_000;
    for (let i = 0; i < 5; i++) assert.equal(bucket.tryConsume(later), true);
    assert.equal(bucket.tryConsume(later), false);
  });

  it('un joueur normal (20 messages/s pendant 10 s) ne perd aucun message', () => {
    const { capacity, refillPerSecond } = WS_RATE_LIMITS.messages;
    const bucket = new TokenBucket(capacity, refillPerSecond, 0);
    for (let t = 0; t < 10_000; t += 50) {
      assert.equal(bucket.tryConsume(t), true, `message refusé à ${t} ms`);
    }
  });

  it('une inondation (1 000 messages d\'un coup) est coupée', () => {
    const { capacity, refillPerSecond } = WS_RATE_LIMITS.messages;
    const bucket = new TokenBucket(capacity, refillPerSecond, 0);
    const abuse = new AbuseCounter(WS_RATE_LIMITS.maxDroppedPerWindow, WS_RATE_LIMITS.droppedWindowMs, 0);
    let accepted = 0;
    let closed = false;
    for (let i = 0; i < 1000 && !closed; i++) {
      if (bucket.tryConsume(0)) accepted += 1;
      else closed = abuse.recordDrop(0);
    }
    assert.equal(accepted, capacity);
    assert.equal(closed, true, 'la connexion doit être fermée');
  });

  it('AbuseCounter repart de zéro à chaque fenêtre', () => {
    const abuse = new AbuseCounter(3, 1000, 0);
    assert.equal(abuse.recordDrop(0), false);
    assert.equal(abuse.recordDrop(0), false);
    assert.equal(abuse.recordDrop(0), false);
    assert.equal(abuse.recordDrop(2000), false, 'nouvelle fenêtre');
  });

  it('ConnectionLimiter : limite par IP et au total, places libérées à la fermeture', () => {
    const limiter = new ConnectionLimiter(3, 2);
    assert.equal(limiter.tryAcquire('1.1.1.1'), true);
    assert.equal(limiter.tryAcquire('1.1.1.1'), true);
    assert.equal(limiter.tryAcquire('1.1.1.1'), false, 'max 2 par IP');
    assert.equal(limiter.tryAcquire('2.2.2.2'), true);
    assert.equal(limiter.tryAcquire('3.3.3.3'), false, 'max 3 au total');
    limiter.release('1.1.1.1');
    assert.equal(limiter.tryAcquire('3.3.3.3'), true);
    limiter.release('9.9.9.9'); // IP inconnue : sans effet
    assert.equal(limiter.getTotal(), 3);
  });

  it('readPositiveIntEnv : valeur par défaut si absente ou invalide', () => {
    assert.equal(readPositiveIntEnv(undefined, 20), 20);
    assert.equal(readPositiveIntEnv('abc', 20), 20);
    assert.equal(readPositiveIntEnv('-4', 20), 20);
    assert.equal(readPositiveIntEnv('50', 20), 50);
  });
});
