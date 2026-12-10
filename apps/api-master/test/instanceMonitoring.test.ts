import { it } from 'node:test';
import assert from 'node:assert/strict';
import { metricsSchema, toAdminInstance } from '../src/services/instanceMonitoring.js';
it('distinguishes fresh, stale, offline and legacy instances', () => {
  const now = Date.now();
  const doc = { serverId: 'one', updatedAt: new Date(now), playersCount: 2 };
  assert.equal(toAdminInstance(doc, now).health, 'online');
  assert.equal(toAdminInstance(doc, now + 25000).health, 'stale');
  assert.equal(toAdminInstance(doc, now + 121000).health, 'offline');
  assert.equal(toAdminInstance({ ...doc, status: 'OFFLINE' }, now).health, 'offline');
  assert.equal(toAdminInstance({ serverId: 'old' }, now).health, 'offline');
  assert.equal(toAdminInstance(doc, now).metrics, null);
});
it('rejects invalid measurements and bounds history', () => {
  const metrics = { uptimeSec: 1, memoryBytes: 1, cpuPercent: 0, tickMeanMs: 1, tickMaxMs: 2, rxBytesPerSec: 0, txBytesPerSec: 0, rttMeanMs: null, rttSamples: 0, rooms: [] };
  assert.equal(metricsSchema.safeParse(metrics).success, true);
  assert.equal(metricsSchema.safeParse({ ...metrics, cpuPercent: -1 }).success, false);
  assert.equal(metricsSchema.safeParse({ ...metrics, rttMeanMs: Infinity }).success, false);
  const sample = { at: new Date().toISOString(), metrics };
  assert.equal(toAdminInstance({ metricHistory: Array(100).fill(sample) }, Date.now()).history.length, 75);
  assert.equal(toAdminInstance({ metricHistory: [{}] }, Date.now()).history.length, 0);
});
