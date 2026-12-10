import { z } from 'zod';
import type { AdminInstance, InstanceSample } from '@prop-hunt/shared';

const metric = z.number().finite().nonnegative();
export const metricsSchema = z.object({
  uptimeSec: metric, memoryBytes: metric, cpuPercent: metric,
  tickMeanMs: metric, tickMaxMs: metric, rxBytesPerSec: metric, txBytesPerSec: metric,
  rttMeanMs: metric.nullable(), rttSamples: metric.int(),
  rooms: z.array(z.object({
    id: z.string().max(128), name: z.string().max(200), map: z.string().max(128),
    phase: z.string().max(50), players: metric.int(), capacity: metric.int(),
  })).max(200),
});

export function toAdminInstance(doc: Record<string, unknown>, now: number): AdminInstance {
  const date = doc.updatedAt instanceof Date ? doc.updatedAt : new Date(String(doc.updatedAt ?? ''));
  const validDate = Number.isFinite(date.getTime());
  const age = validDate ? now - date.getTime() : Infinity;
  const parsed = metricsSchema.safeParse(doc.metrics);
  const history: InstanceSample[] = [];
  if (Array.isArray(doc.metricHistory)) for (const raw of doc.metricHistory.slice(-75)) {
    const sample = z.object({ at: z.string().datetime(), metrics: metricsSchema }).safeParse(raw);
    if (sample.success) history.push(sample.data);
  }
  return {
    id: String(doc.serverId), name: String(doc.name ?? doc.serverId), status: String(doc.status ?? 'UNKNOWN'),
    health: doc.status === 'OFFLINE' || age > 120000 ? 'offline' : age > 24000 ? 'stale' : 'online',
    connections: Math.max(0, Number(doc.playersCount) || 0), lastSeen: validDate ? date.toISOString() : null,
    metrics: parsed.success ? parsed.data : null, history,
  };
}
