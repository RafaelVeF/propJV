import test from 'node:test';
import assert from 'node:assert/strict';
import { PROP_CLONE_COOLDOWN_MS, PROP_CLONE_MAX_DEPLOYED, PROP_CLONE_PICKUP_RADIUS, findPickupableClone } from '@prop-hunt/shared';
import {
  canDeployPropClone,
  getPropCloneCost,
  nextPropCloneCooldown
} from '../src/systems/clone.js';

test('clone cost: 10% max HP, minimum 5', () => {
  assert.equal(getPropCloneCost(100), 10);
  assert.equal(getPropCloneCost(30), 5);
  assert.equal(getPropCloneCost(51), 5);
});

test('clone refusal: human or insufficient HP', () => {
  const base = { now: 1000, nextAvailableAt: 0, deployedCount: 0, playerHealth: 20, maxHealth: 100, isHuman: false };
  assert.equal(canDeployPropClone({ ...base, isHuman: true }).ok, false);
  assert.equal(canDeployPropClone({ ...base, playerHealth: 10, maxHealth: 100 }).ok, false); // cost 10, must be >
  assert.equal(canDeployPropClone({ ...base, playerHealth: 11, maxHealth: 100 }).ok, true);
});

test('clone refusal: cooldown and 3-clone cap', () => {
  const base = { now: 1000, nextAvailableAt: 0, deployedCount: 0, playerHealth: 100, maxHealth: 100, isHuman: false };
  assert.equal(canDeployPropClone({ ...base, nextAvailableAt: 1500 }).ok, false);
  assert.equal(canDeployPropClone({ ...base, deployedCount: PROP_CLONE_MAX_DEPLOYED }).ok, false);
  assert.equal(canDeployPropClone({ ...base, deployedCount: PROP_CLONE_MAX_DEPLOYED - 1 }).ok, true);
  assert.equal(nextPropCloneCooldown(1000), 1000 + PROP_CLONE_COOLDOWN_MS);
});

test('clone pickup: nearest own clone within radius only', () => {
  const clones = [
    { id: 'far-own', ownerId: 'p1', x: 100 + PROP_CLONE_PICKUP_RADIUS + 1, y: 100 },
    { id: 'other', ownerId: 'p2', x: 100, y: 100 },
    { id: 'near-own', ownerId: 'p1', x: 110, y: 100 },
    { id: 'nearer-own', ownerId: 'p1', x: 104, y: 100 }
  ];
  assert.equal(findPickupableClone(clones, 'p1', { x: 100, y: 100 })?.id, 'nearer-own');
  assert.equal(findPickupableClone(clones, 'p2', { x: 100, y: 100 })?.id, 'other');
  assert.equal(findPickupableClone(clones, 'p3', { x: 100, y: 100 }), null);
  assert.equal(findPickupableClone([], 'p1', { x: 100, y: 100 }), null);
});
