import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.INTERNAL_API_SECRET = 'x'.repeat(40);
process.env.API_MASTER_URL = 'http://api.test';
process.env.PENDING_REPORTS_DIR = mkdtempSync(path.join(tmpdir(), 'reports-'));

const { sendMatchReport, flushPendingReports, shouldRetryReport } = await import('../src/services/internalApiClient.js');

const report = {
    serverId: 'srv-test', mapName: 'map_01_32p', startTime: new Date().toISOString(),
    endTime: new Date().toISOString(), durationSec: 60, winningTeam: 'DRAW' as const, players: [], events: []
};

function mockFetch(status: number | 'network'): string[] {
    const bodies: string[] = [];
    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
        bodies.push(init?.body ?? '');
        if (status === 'network') throw new Error('ECONNREFUSED');
        return new Response('{}', { status });
    }) as typeof fetch;
    return bodies;
}

const pending = () => readdirSync(process.env.PENDING_REPORTS_DIR!).filter(f => f.endsWith('.json'));

test('un rapport est gardé sur disque si l\'API est injoignable, puis renvoyé', async () => {
    mockFetch('network');
    assert.equal(await sendMatchReport(report), false);
    assert.equal(pending().length, 1);

    mockFetch('network');
    assert.equal(await flushPendingReports(), 1);
    assert.equal(pending().length, 1);

    const bodies = mockFetch(201);
    assert.equal(await flushPendingReports(), 0);
    assert.equal(pending().length, 0);
    assert.ok(JSON.parse(bodies[0]).reportId, 'le rapport renvoyé garde son identifiant unique');
});

test('un rapport refusé définitivement (400, 401, 403) n\'est pas gardé', async () => {
    mockFetch(403);
    assert.equal(await sendMatchReport(report), false);
    assert.equal(pending().length, 0);
    assert.equal(shouldRetryReport(503), true);
    assert.equal(shouldRetryReport(429), true);
    assert.equal(shouldRetryReport(400), false);
});
