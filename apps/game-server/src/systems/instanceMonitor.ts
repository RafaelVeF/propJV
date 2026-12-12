import { performance } from 'node:perf_hooks';
import WebSocket from 'ws';
import type { InstanceMetrics } from '@prop-hunt/shared';

/** Process metrics and application payload bytes, not total machine traffic. */
export class InstanceMonitor {
  private last = performance.now();
  private cpu = process.cpuUsage();
  private rx = 0;
  private tx = 0;
  private ticks: number[] = [];
  private peers = new Map<WebSocket, { sent: number; rtt: number | null; received: number }>();

  attach(ws: WebSocket): void {
    const peer = { sent: 0, rtt: null as number | null, received: 0 };
    this.peers.set(ws, peer);
    ws.on('message', data => {
      this.rx += Array.isArray(data) ? data.reduce((sum, b) => sum + b.length, 0) : data.byteLength;
    });
    const send = ws.send.bind(ws);
    ws.send = ((...args: Parameters<WebSocket['send']>) => {
      const data = args[0];
      if (ws.readyState === WebSocket.OPEN) {
        this.tx += typeof data === 'string' ? Buffer.byteLength(data) :
          Buffer.isBuffer(data) ? data.length : data instanceof ArrayBuffer ? data.byteLength : 0;
      }
      return send(...args);
    }) as WebSocket['send'];
    ws.on('pong', data => {
      if (peer.sent && data.toString() === String(peer.sent)) {
        peer.rtt = performance.now() - peer.sent;
        peer.received = performance.now();
        peer.sent = 0;
      }
    });
    ws.once('close', () => this.peers.delete(ws));
  }

  recordTick(ms: number): void {
    this.ticks.push(ms);
    if (this.ticks.length > 1000) this.ticks.shift();
  }

  sample(rooms: InstanceMetrics['rooms']): InstanceMetrics {
    const now = performance.now();
    const seconds = Math.max((now - this.last) / 1000, .001);
    const cpu = process.cpuUsage();
    const rtts = [...this.peers.values()].filter(p => p.rtt !== null && now - p.received < 20000).map(p => p.rtt!);
    const sample: InstanceMetrics = {
      uptimeSec: process.uptime(), memoryBytes: process.memoryUsage().rss,
      cpuPercent: ((cpu.user - this.cpu.user + cpu.system - this.cpu.system) / 1e6 / seconds) * 100,
      tickMeanMs: this.ticks.length ? this.ticks.reduce((a, b) => a + b, 0) / this.ticks.length : 0,
      tickMaxMs: this.ticks.length ? Math.max(...this.ticks) : 0,
      rxBytesPerSec: this.rx / seconds, txBytesPerSec: this.tx / seconds,
      rttMeanMs: rtts.length ? rtts.reduce((a, b) => a + b, 0) / rtts.length : null,
      rttSamples: rtts.length, rooms,
    };
    this.last = now; this.cpu = cpu; this.rx = 0; this.tx = 0; this.ticks = [];
    for (const [ws, peer] of this.peers) {
      if (ws.readyState === WebSocket.OPEN) {
        peer.sent = now;
        ws.ping(String(now), false, () => undefined);
      }
    }
    return sample;
  }
}
