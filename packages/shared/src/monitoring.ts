export interface InstanceMetrics {
  uptimeSec: number;
  memoryBytes: number;
  cpuPercent: number;
  tickMeanMs: number;
  tickMaxMs: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  rttMeanMs: number | null;
  rttSamples: number;
  rooms: Array<{ id: string; name: string; map: string; phase: string; players: number; capacity: number }>;
}
export interface InstanceSample {
  at: string;
  metrics: InstanceMetrics;
}
export interface AdminInstance {
  id: string;
  name: string;
  status: string;
  health: 'online' | 'stale' | 'offline';
  connections: number;
  lastSeen: string | null;
  metrics: InstanceMetrics | null;
  history: InstanceSample[];
}
export interface InstancesResponse {
  instances: AdminInstance[];
  generatedAt: string;
  truncated: boolean;
}
