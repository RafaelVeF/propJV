import type { NetworkStats } from '../../network/networkManager';

export interface FrameTimings {
    updateMs: number;
    /** Métriques propres à l'écran de jeu : absentes sur les autres écrans (visite guidée). */
    mapMs?: number;
    shadowsMs?: number;
    lightingMs?: number;
    totalMs: number;
    drawnEntities: number;
    totalDecor: number;
}

/** Lisse une métrique optionnelle : `undefined` = non mesurée sur cet écran. */
function smoothMetric(prev: number | null, next: number | undefined, alpha: number): number | null {
    if (next === undefined) return prev;
    if (prev === null) return next;
    return prev + (next - prev) * alpha;
}

export class DevPerfOverlay {
    private readonly historySize = 90;
    private frameHistory: number[] = [];
    private fps = 60;
    private fpsFrames = 0;
    private fpsLastTime = performance.now();

    private smooth: {
        updateMs: number;
        mapMs: number | null;
        shadowsMs: number | null;
        lightingMs: number | null;
        totalMs: number;
        drawnEntities: number;
        totalDecor: number;
    } = {
            updateMs: 0,
            mapMs: null,
            shadowsMs: null,
            lightingMs: null,
            totalMs: 0,
            drawnEntities: 0,
            totalDecor: 0
        };

    public recordFrame(timings: FrameTimings): void {
        const now = performance.now();
        this.fpsFrames++;
        if (now - this.fpsLastTime >= 500) {
            this.fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLastTime));
            this.fpsFrames = 0;
            this.fpsLastTime = now;
        }

        // Moyenne glissante exponentielle pour des chiffres lisibles sans clignotement
        const a = 0.12;
        this.smooth.updateMs += (timings.updateMs - this.smooth.updateMs) * a;
        this.smooth.mapMs = smoothMetric(this.smooth.mapMs, timings.mapMs, a);
        this.smooth.shadowsMs = smoothMetric(this.smooth.shadowsMs, timings.shadowsMs, a);
        this.smooth.lightingMs = smoothMetric(this.smooth.lightingMs, timings.lightingMs, a);
        this.smooth.totalMs += (timings.totalMs - this.smooth.totalMs) * a;
        this.smooth.drawnEntities = timings.drawnEntities;
        this.smooth.totalDecor = timings.totalDecor;

        this.frameHistory.push(timings.totalMs);
        if (this.frameHistory.length > this.historySize) {
            this.frameHistory.shift();
        }
    }

    public render(ctx: CanvasRenderingContext2D, netStats: NetworkStats): void {
        const x = 14;
        const y = 140;
        const w = 290;
        const h = 264;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.textBaseline = 'alphabetic';

        ctx.fillStyle = 'rgba(10, 15, 28, 0.84)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 8);
        ctx.fill();
        ctx.stroke();

        // En-tête
        ctx.font = 'bold 12px monospace';
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('DEV PERF MONITOR [P]', x + 12, y + 20);

        const fpsColor = this.fps >= 55 ? '#4ade80' : this.fps >= 35 ? '#facc15' : '#f87171';
        ctx.fillStyle = fpsColor;
        ctx.textAlign = 'right';
        ctx.fillText(`${this.fps} FPS`, x + w - 12, y + 20);
        ctx.textAlign = 'left';

        // Métriques CPU, Rendu & Serveur
        ctx.font = '11px monospace';
        const hasRenderBreakdown =
            this.smooth.mapMs !== null || this.smooth.shadowsMs !== null || this.smooth.lightingMs !== null;
        const lines: Array<[string, string, string?]> = [
            ['Frame total', `${this.smooth.totalMs.toFixed(2)} ms`, this.smooth.totalMs > 16.6 ? '#f87171' : '#e2e8f0'],
            [
                hasRenderBreakdown ? '  ├─ Update' : '  └─ Update',
                `${this.smooth.updateMs.toFixed(2)} ms`
            ]
        ];
        if (this.smooth.mapMs !== null) {
            lines.push(['  ├─ Map / Sol', `${this.smooth.mapMs.toFixed(2)} ms`]);
        }
        if (this.smooth.shadowsMs !== null) {
            lines.push(['  ├─ Ombres', `${this.smooth.shadowsMs.toFixed(2)} ms`]);
        }
        if (this.smooth.lightingMs !== null) {
            lines.push(['  └─ Lighting', `${this.smooth.lightingMs.toFixed(2)} ms`]);
        }

        const srv = netStats.serverPerf;
        lines.push(
            ['Entités (cull)', `${this.smooth.drawnEntities} / ${this.smooth.totalDecor} décors`],
            ['WS Réseau RX', `${netStats.rxPacketsPerSec} pkt/s (${(netStats.rxBytesPerSec / 1024).toFixed(1)} KB/s)`],
            ['WS Réseau TX', `${netStats.txPacketsPerSec} pkt/s (${(netStats.txBytesPerSec / 1024).toFixed(1)} KB/s)`],
            ['Ping (RTT)', `${netStats.pingMs} ms`, netStats.pingMs > 80 ? '#facc15' : '#4ade80'],
            ['Server Tick', srv ? `${srv.tickMs.toFixed(2)} ms / 50 ms` : '—'],
            [
                'Collisions/tick',
                srv ? `${srv.collisionChecks} (${srv.spatialGridEnabled ? 'Grid O(1)' : 'Brute O(N)'})` : '—',
                srv?.spatialGridEnabled ? '#4ade80' : '#facc15'
            ]
        );

        let lineY = y + 38;
        for (const [label, value, color] of lines) {
            ctx.fillStyle = '#94a3b8';
            ctx.fillText(label, x + 12, lineY);
            ctx.fillStyle = color ?? '#e2e8f0';
            ctx.textAlign = 'right';
            ctx.fillText(value, x + w - 12, lineY);
            ctx.textAlign = 'left';
            lineY += 15;
        }

        // Mini graphique de frametime (ligne verte = budget 16.6ms pour 60 FPS)
        const gx = x + 12;
        const gy = y + h - 42;
        const gw = w - 24;
        const gh = 30;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(gx, gy, gw, gh);

        const maxMs = 33.3;
        const targetY = gy + gh - (16.6 / maxMs) * gh;
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
        ctx.beginPath();
        ctx.moveTo(gx, targetY);
        ctx.lineTo(gx + gw, targetY);
        ctx.stroke();

        const barW = gw / this.historySize;
        for (let i = 0; i < this.frameHistory.length; i++) {
            const ms = Math.min(maxMs, this.frameHistory[i]);
            const bh = (ms / maxMs) * gh;
            ctx.fillStyle = ms > 16.6 ? '#f87171' : ms > 10 ? '#facc15' : '#38bdf8';
            ctx.fillRect(gx + i * barW, gy + gh - bh, Math.max(1, barW - 0.5), bh);
        }

        ctx.restore();
    }
}