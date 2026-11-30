import { GamePhase } from '@prop-hunt/shared';

export interface RgbColor {
    r: number;
    g: number;
    b: number;
}

export interface CycleState {
    elapsedSec: number;
    nightFactor: number;
    phase: 'day' | 'dusk' | 'night' | 'dawn';
}

export const DAY_DURATION_SEC = 90;
export const NIGHT_DURATION_SEC = 90;
export const CYCLE_DURATION_SEC = DAY_DURATION_SEC + NIGHT_DURATION_SEC; // 180s
export const TRANSITION_SEC = 15; // 15s de dégradé (Jour -> Orangé -> Rosé -> Bleu -> Nuit)

const AMBIENT_STOPS: Array<{ at: number; color: RgbColor }> = [
    { at: 0.0, color: { r: 235, g: 232, b: 225 } }, // Plein jour
    { at: 0.25, color: { r: 245, g: 165, b: 105 } }, // Orangé
    { at: 0.50, color: { r: 195, g: 112, b: 145 } }, // Rosé
    { at: 0.75, color: { r: 78, g: 72, b: 128 } }, // Heure bleue
    { at: 1.0, color: { r: 28, g: 34, b: 68 } }   // Nuit profonde
];

export function smoothstep(t: number): number {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
}

export function computeNightFactor(elapsedSec: number): number {
    const t = ((elapsedSec % CYCLE_DURATION_SEC) + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;
    if (t < DAY_DURATION_SEC - TRANSITION_SEC) return 0;
    if (t < DAY_DURATION_SEC) {
        return smoothstep((t - (DAY_DURATION_SEC - TRANSITION_SEC)) / TRANSITION_SEC);
    }
    if (t < CYCLE_DURATION_SEC - TRANSITION_SEC) return 1;
    return 1 - smoothstep((t - (CYCLE_DURATION_SEC - TRANSITION_SEC)) / TRANSITION_SEC);
}

export function lerpRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
    const k = Math.max(0, Math.min(1, t));
    return {
        r: Math.round(a.r + (b.r - a.r) * k),
        g: Math.round(a.g + (b.g - a.g) * k),
        b: Math.round(a.b + (b.b - a.b) * k)
    };
}

export function computeAmbientColor(nightFactor: number): RgbColor {
    const f = Math.max(0, Math.min(1, nightFactor));
    for (let i = 0; i < AMBIENT_STOPS.length - 1; i++) {
        const start = AMBIENT_STOPS[i];
        const end = AMBIENT_STOPS[i + 1];
        if (f <= end.at) {
            return lerpRgb(start.color, end.color, (f - start.at) / (end.at - start.at));
        }
    }
    return AMBIENT_STOPS[AMBIENT_STOPS.length - 1].color;
}

export class LightingSystem {
    private readonly offscreen: HTMLCanvasElement;
    private readonly offCtx: CanvasRenderingContext2D;
    private readonly resolutionScale = 0.5;

    private elapsedSec = 0;
    private hidingDuration = 30;
    private huntingDuration = 210;
    private enabled = true;

    constructor() {
        this.offscreen = document.createElement('canvas');
        const ctx = this.offscreen.getContext('2d');
        if (!ctx) throw new Error('Impossible de créer le contexte 2D de la lightmap');
        this.offCtx = ctx;
    }

    /** Appelé sur ROUND_START pour caler les durées exactes de la manche */
    public onRoundStart(hidingDuration: number, huntingDuration: number): void {
        this.hidingDuration = hidingDuration > 0 ? hidingDuration : 30;
        this.huntingDuration = huntingDuration > 0 ? huntingDuration : 210;
        this.elapsedSec = 0;
    }

    /**
     * Synchronise l'horloge avec le tick serveur (1x/sec).
     * Tous les joueurs calculent exactement le même temps écoulé dans la manche.
     */
    public syncWithRoundTimer(phase: GamePhase, timeRemaining: number): void {
        let serverElapsed: number | null = null;

        if (phase === GamePhase.HIDING) {
            serverElapsed = Math.max(0, this.hidingDuration - timeRemaining);
        } else if (phase === GamePhase.HUNTING) {
            serverElapsed = this.hidingDuration + Math.max(0, this.huntingDuration - timeRemaining);
        } else if (phase === GamePhase.LOBBY || phase === GamePhase.COUNTDOWN) {
            this.elapsedSec = 0;
            return;
        }

        if (serverElapsed === null) return;

        const target = serverElapsed % CYCLE_DURATION_SEC;
        // Recalage doux si l'écart dépasse 0.6s (évite les micro-sauts visuels)
        const diff = Math.abs(target - this.elapsedSec);
        if (diff > 0.6 && diff < CYCLE_DURATION_SEC - 0.6) {
            this.elapsedSec = target;
        }
    }

    public getNightFactor(): number {
        return computeNightFactor(this.elapsedSec);
    }

    public getCycleState(): CycleState {
        const t = ((this.elapsedSec % CYCLE_DURATION_SEC) + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;
        const nightFactor = computeNightFactor(t);
        let phase: CycleState['phase'] = 'day';
        if (nightFactor >= 0.99) phase = 'night';
        else if (nightFactor > 0.01) phase = t < DAY_DURATION_SEC ? 'dusk' : 'dawn';
        return { elapsedSec: t, nightFactor, phase };
    }

    public update(dtSec: number): void {
        if (!this.enabled) return;
        this.elapsedSec = (this.elapsedSec + dtSec) % CYCLE_DURATION_SEC;
    }

    public render(ctx: CanvasRenderingContext2D, screenWidth: number, screenHeight: number): void {
        if (!this.enabled || screenWidth <= 0 || screenHeight <= 0) return;

        const targetW = Math.max(1, Math.floor(screenWidth * this.resolutionScale));
        const targetH = Math.max(1, Math.floor(screenHeight * this.resolutionScale));
        if (this.offscreen.width !== targetW || this.offscreen.height !== targetH) {
            this.offscreen.width = targetW;
            this.offscreen.height = targetH;
        }

        const ambient = computeAmbientColor(this.getNightFactor());

        this.offCtx.globalCompositeOperation = 'source-over';
        this.offCtx.fillStyle = `rgb(${ambient.r}, ${ambient.g}, ${ambient.b})`;
        this.offCtx.fillRect(0, 0, targetW, targetH);

        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.offscreen, 0, 0, screenWidth, screenHeight);
        ctx.restore();
    }
}