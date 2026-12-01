import { GamePhase } from '@prop-hunt/shared';
import type { LightBlocker, LightSource, LightWallGrid, WindowDir } from '../map/lightParser';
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

export interface CameraView {
    camX: number;
    camY: number;
    zoom: number;
}

interface WindowBeam {
    src: LightSource;
    /** Origine au bord de la fenêtre (monde) */
    ox: number;
    oy: number;
    /** Vecteur direction unitaire du faisceau */
    dx: number;
    dy: number;
    /** Vecteur perpendiculaire (largeur de la fenêtre) */
    px: number;
    py: number;
    baseWidth: number;
}

interface BeamDustMote {
    beamIndex: number;
    /** Position normalisée le long du faisceau [0..1] */
    u: number;
    /** Position normalisée sur la largeur [-0.5..0.5] */
    v: number;
    speedU: number;
    speedV: number;
    size: number;
    phase: number;
}

export const DAY_DURATION_SEC = 90;
export const NIGHT_DURATION_SEC = 90;
export const CYCLE_DURATION_SEC = DAY_DURATION_SEC + NIGHT_DURATION_SEC; // 180s
export const TRANSITION_SEC = 15;

const RAY_COUNT = 96;

const AMBIENT_STOPS: Array<{ at: number; color: RgbColor }> = [
    { at: 0.0, color: { r: 195, g: 198, b: 205 } }, // Plein jour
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

function detectWindowDir(src: LightSource, grid: LightWallGrid | null): WindowDir {
    if (src.dir) return src.dir;
    if (!grid) return 'south';

    const col = Math.floor(src.x / grid.tileW);
    const row = Math.floor(src.y / grid.tileH);
    const isFree = (c: number, r: number) =>
        c >= 0 && r >= 0 && c < grid.width && r < grid.height && grid.solid[r * grid.width + c] === 0;

    // Si la fenêtre est sur un mur nord (tuile solide), le sol libre est au sud
    if (!isFree(col, row)) {
        if (isFree(col, row + 1) || isFree(col, row + 2)) return 'south';
        if (isFree(col + 1, row)) return 'east';
        if (isFree(col - 1, row)) return 'west';
        if (isFree(col, row - 1)) return 'north';
        return 'south';
    }

    // Si la fenêtre est posée sur le sol collée à un mur (ex: mur ouest/est/sud)
    if (!isFree(col - 1, row)) return 'east';
    if (!isFree(col + 1, row)) return 'west';
    if (!isFree(col, row + 1)) return 'north';
    return 'south';
}

/** Retourne l'étirement [0.42 à midi .. 1.0 à l'aube/crépuscule] et la couleur du faisceau */
function computeSunBeamParams(elapsedSec: number, nightFactor: number): {
    visibility: number;
    lengthPx: number;
    spreadFactor: number;
    color: RgbColor;
} {
    const visibility = Math.max(0, 1 - nightFactor * 1.15);
    const t = ((elapsedSec % CYCLE_DURATION_SEC) + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;

    // Midi = milieu de la journée (t = 37.5s). Plus on s'éloigne de midi, plus le soleil est bas -> faisceau long
    const midday = (DAY_DURATION_SEC - TRANSITION_SEC) * 0.5;
    const distFromNoon = Math.min(1, Math.abs(t - midday) / (DAY_DURATION_SEC * 0.55));
    const lowSun = Math.max(distFromNoon, nightFactor); // 0 à midi, 1 à l'aube/crépuscule

    const lengthPx = 48 + lowSun * 72;        // 48px à midi -> 120px à l'aube/crépuscule
    const spreadFactor = 1.35 + lowSun * 0.55; // Évasement du trapèze au sol
    const color = lerpRgb(
        { r: 255, g: 248, b: 225 }, // Blanc-chaud doux à midi
        { r: 255, g: 185, b: 110 }, // Doré / orangé à l'aube et au crépuscule
        lowSun
    );

    return { visibility, lengthPx, spreadFactor, color };
}

/** Si la source est posée sur un mur, décale l'origine du raycast juste devant dans le sol libre */
function getSafeRayOrigin(src: LightSource, grid: LightWallGrid): { x: number; y: number } {
    const col = Math.floor(src.x / grid.tileW);
    const row = Math.floor(src.y / grid.tileH);
    const isSolid = (c: number, r: number) =>
        c < 0 || r < 0 || c >= grid.width || r >= grid.height || grid.solid[r * grid.width + c] === 1;

    if (!isSolid(col, row)) return { x: src.x, y: src.y };

    // Priorité au sud (devant le mur nord), puis côtés
    const offsets: Array<[number, number]> = [[0, 1], [0, 2], [1, 0], [-1, 0], [0, -1]];
    for (const [dc, dr] of offsets) {
        if (!isSolid(col + dc, row + dr)) {
            return {
                x: (col + dc + 0.5) * grid.tileW,
                y: (row + dr + 0.5) * grid.tileH
            };
        }
    }
    return { x: src.x, y: src.y };
}

function intersectRayBox(
    ox: number,
    oy: number,
    cos: number,
    sin: number,
    maxDist: number,
    b: LightBlocker
): number {
    const minX = b.x;
    const maxX = b.x + b.width;
    const minY = b.y;
    const maxY = b.y + b.height;

    if (ox >= minX && ox <= maxX && oy >= minY && oy <= maxY) return maxDist;

    let tmin = 0;
    let tmax = maxDist;

    if (Math.abs(cos) < 1e-6) {
        if (ox < minX || ox > maxX) return maxDist;
    } else {
        const invD = 1 / cos;
        let t1 = (minX - ox) * invD;
        let t2 = (maxX - ox) * invD;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return maxDist;
    }

    if (Math.abs(sin) < 1e-6) {
        if (oy < minY || oy > maxY) return maxDist;
    } else {
        const invD = 1 / sin;
        let t1 = (minY - oy) * invD;
        let t2 = (maxY - oy) * invD;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return maxDist;
    }

    return tmin > 0 ? tmin : maxDist;
}

/** Raycasting DDA exact sur la grille de murs */
function castRay(
    ox: number,
    oy: number,
    cos: number,
    sin: number,
    maxDist: number,
    grid: LightWallGrid | null,
    blockers: LightBlocker[]
): number {
    let limit = maxDist;

    // 1. Test exact contre les rectangles anti_light proches
    for (let i = 0; i < blockers.length; i++) {
        const hit = intersectRayBox(ox, oy, cos, sin, limit, blockers[i]);
        if (hit < limit) limit = hit;
    }

    if (!grid) return limit;

    // 2. DDA sur la grille de murs
    let mapX = Math.floor(ox / grid.tileW);
    let mapY = Math.floor(oy / grid.tileH);

    const deltaDistX = Math.abs(cos) < 1e-6 ? 1e9 : Math.abs(grid.tileW / cos);
    const deltaDistY = Math.abs(sin) < 1e-6 ? 1e9 : Math.abs(grid.tileH / sin);

    let stepX: number;
    let sideDistX: number;
    if (cos < 0) {
        stepX = -1;
        sideDistX = ((ox / grid.tileW) - mapX) * deltaDistX;
    } else {
        stepX = 1;
        sideDistX = (mapX + 1.0 - (ox / grid.tileW)) * deltaDistX;
    }

    let stepY: number;
    let sideDistY: number;
    if (sin < 0) {
        stepY = -1;
        sideDistY = ((oy / grid.tileH) - mapY) * deltaDistY;
    } else {
        stepY = 1;
        sideDistY = (mapY + 1.0 - (oy / grid.tileH)) * deltaDistY;
    }

    let dist = 0;
    let inNorthFacade = false;
    let facadeMaxDist = limit;

    while (dist < limit) {
        let hitVerticalSide = false;
        if (sideDistX < sideDistY) {
            dist = sideDistX;
            sideDistX += deltaDistX;
            mapX += stepX;
            hitVerticalSide = true;
        } else {
            dist = sideDistY;
            sideDistY += deltaDistY;
            mapY += stepY;
        }

        if (dist >= limit) return limit;
        if (mapX < 0 || mapY < 0 || mapX >= grid.width || mapY >= grid.height) return dist;

        const isSolid = grid.solid[mapY * grid.width + mapX] === 1;

        if (inNorthFacade) {
            // Dès qu'on sort du mur nord (autre pièce derrière) ou qu'on atteint la hauteur max de façade -> stop net
            if (!isSolid || dist >= facadeMaxDist) return dist;
            continue;
        }

        if (isSolid) {
            // Si le rayon monte et frappe le bas d'un mur nord, on laisse éclairer toute sa façade (jusqu'à 2.5 tuiles)
            if (!hitVerticalSide && sin < -0.15) {
                inNorthFacade = true;
                facadeMaxDist = Math.min(limit, dist + grid.tileH * 2.5);
                continue;
            }
            return Math.min(limit, dist + 14);
        }
    }
    return limit;
}

export class LightingSystem {
    private readonly offscreen: HTMLCanvasElement;
    private readonly offCtx: CanvasRenderingContext2D;
    private readonly resolutionScale = 0.5;

    private sources: LightSource[] = [];
    private wallGrid: LightWallGrid | null = null;
    private blockers: LightBlocker[] = [];
    private windowBeams: WindowBeam[] = [];
    private beamDust: BeamDustMote[] = [];
    private dustTime = 0;
    private elapsedSec = 0;
    /** Moment figé par l'hôte (/daytime), en secondes dans le cycle ; null = cycle normal */
    private frozenAt: number | null = null;
    private hidingDuration = 30;
    private huntingDuration = 210;
    private enabled = true;

    constructor() {
        this.offscreen = document.createElement('canvas');
        const ctx = this.offscreen.getContext('2d');
        if (!ctx) throw new Error('Impossible de créer le contexte 2D de la lightmap');
        this.offCtx = ctx;
    }

    public setMapLighting(
        sources: LightSource[],
        wallGrid: LightWallGrid | null,
        blockers: LightBlocker[] = []
    ): void {
        this.sources = sources;
        this.wallGrid = wallGrid;
        this.blockers = blockers;
        this.windowBeams = [];
        this.beamDust = [];

        for (const src of sources) {
            if (src.kind !== 'window') continue;
            const dir = detectWindowDir(src, wallGrid);
            let dx = 0, dy = 1, px = 1, py = 0, baseWidth = src.width;
            let ox = src.x, oy = src.y + src.height * 0.35;

            if (dir === 'east') {
                dx = 1; dy = 0; px = 0; py = 1; baseWidth = src.height;
                ox = src.x - src.width * 0.35; oy = src.y;
            } else if (dir === 'west') {
                dx = -1; dy = 0; px = 0; py = 1; baseWidth = src.height;
                ox = src.x + src.width * 0.35; oy = src.y;
            } else if (dir === 'north') {
                dx = 0; dy = -1; px = 1; py = 0; baseWidth = src.width;
                ox = src.x; oy = src.y - src.height * 0.35;
            }

            const beamIndex = this.windowBeams.length;
            this.windowBeams.push({ src, ox, oy, dx, dy, px, py, baseWidth: Math.max(20, baseWidth) });

            for (let i = 0; i < 6; i++) {
                this.beamDust.push({
                    beamIndex,
                    u: 0.08 + Math.random() * 0.84,
                    v: (Math.random() - 0.5) * 0.85,
                    speedU: 0.03 + Math.random() * 0.04,
                    speedV: (Math.random() - 0.5) * 0.08,
                    size: 1.0 + Math.random() * 1.2,
                    phase: Math.random() * Math.PI * 2
                });
            }
        }
    }

    public getSources(): LightSource[] {
        return this.sources;
    }

    public getWallGrid(): LightWallGrid | null {
        return this.wallGrid;
    }

    public onRoundStart(hidingDuration: number, huntingDuration: number): void {
        this.hidingDuration = hidingDuration > 0 ? hidingDuration : 30;
        this.huntingDuration = huntingDuration > 0 ? huntingDuration : 210;
        this.elapsedSec = this.frozenAt ?? 0;
    }

    /**
     * Fige le moment de la journée (secondes dans le cycle, 0..179), ou relance le cycle (null).
     * Commande /daytime de l'hôte, reçue du serveur pour tout le salon.
     */
    public setFrozenTime(frozenAt: number | null): void {
        this.frozenAt = frozenAt === null
            ? null
            : ((frozenAt % CYCLE_DURATION_SEC) + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;
        if (this.frozenAt !== null) this.elapsedSec = this.frozenAt;
    }

    public syncWithRoundTimer(phase: GamePhase, timeRemaining: number): void {
        if (this.frozenAt !== null) return; // Moment figé : le chrono de la manche ne fait plus avancer le cycle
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
        // Moment figé (/daytime) : le cycle n'avance plus, la poussière continue de flotter
        this.elapsedSec = this.frozenAt ?? (this.elapsedSec + dtSec) % CYCLE_DURATION_SEC;
        this.dustTime += dtSec;
        for (const m of this.beamDust) {
            m.u += m.speedU * dtSec;
            m.v += (m.speedV + Math.sin(this.dustTime * 1.5 + m.phase) * 0.04) * dtSec;
            if (m.u > 0.95) {
                m.u = 0.05;
                m.v = (Math.random() - 0.5) * 0.8;
            }
            if (m.v > 0.48) m.v = -0.48;
            if (m.v < -0.48) m.v = 0.48;
        }
    }

    public render(
        ctx: CanvasRenderingContext2D,
        screenWidth: number,
        screenHeight: number,
        view: CameraView
    ): void {
        if (!this.enabled || screenWidth <= 0 || screenHeight <= 0) return;

        const targetW = Math.max(1, Math.floor(screenWidth * this.resolutionScale));
        const targetH = Math.max(1, Math.floor(screenHeight * this.resolutionScale));
        if (this.offscreen.width !== targetW || this.offscreen.height !== targetH) {
            this.offscreen.width = targetW;
            this.offscreen.height = targetH;
        }

        const nightFactor = this.getNightFactor();
        const ambient = computeAmbientColor(nightFactor);

        // 1. Fond ambiant sur la lightmap
        this.offCtx.globalCompositeOperation = 'source-over';
        this.offCtx.fillStyle = `rgb(${ambient.r}, ${ambient.g}, ${ambient.b})`;
        this.offCtx.fillRect(0, 0, targetW, targetH);

        // 2. Halos des sources lumineuses visibles (avec découpe par les murs)
        const scale = this.resolutionScale;
        const halfW = screenWidth / 2;
        const halfH = screenHeight / 2;
        const visibleLights: Array<{ sx: number; sy: number; sr: number; src: LightSource; strength: number }> = [];

        this.offCtx.globalCompositeOperation = 'lighter';

        for (const src of this.sources) {
            const strength = src.kind === 'window'
                ? src.intensity * (1 - nightFactor)
                : src.intensity * (0.10 + 0.90 * nightFactor);

            if (strength <= 0.02) continue;

            const screenX = (src.x - view.camX) * view.zoom + halfW;
            const screenY = (src.y - view.camY) * view.zoom + halfH;
            const screenR = src.radius * view.zoom;

            // Ignore les sources hors écran
            if (
                screenX + screenR < 0 || screenX - screenR > screenWidth ||
                screenY + screenR < 0 || screenY - screenR > screenHeight
            ) {
                continue;
            }

            visibleLights.push({ sx: screenX, sy: screenY, sr: screenR, src, strength });

            const lx = screenX * scale;
            const ly = screenY * scale;
            const lr = screenR * scale;
            const { r, g, b } = src.color;

            this.offCtx.save();
            this.offCtx.beginPath();

            if (this.wallGrid || this.blockers.length > 0) {
                const origin = this.wallGrid ? getSafeRayOrigin(src, this.wallGrid) : { x: src.x, y: src.y };
                const rx = ((origin.x - view.camX) * view.zoom + halfW) * scale;
                const ry = ((origin.y - view.camY) * view.zoom + halfH) * scale;

                // Ne teste que les anti_light dans le rayon de cette lampe
                const nearBlockers = this.blockers.filter(b =>
                    b.x <= origin.x + src.radius &&
                    b.x + b.width >= origin.x - src.radius &&
                    b.y <= origin.y + src.radius &&
                    b.y + b.height >= origin.y - src.radius
                );

                for (let i = 0; i < RAY_COUNT; i++) {
                    const angle = (i / RAY_COUNT) * Math.PI * 2;
                    const cos = Math.cos(angle);
                    const sin = Math.sin(angle);
                    const dist = castRay(origin.x, origin.y, cos, sin, src.radius, this.wallGrid, nearBlockers);
                    const px = rx + cos * dist * view.zoom * scale;
                    const py = ry + sin * dist * view.zoom * scale;
                    if (i === 0) this.offCtx.moveTo(px, py);
                    else this.offCtx.lineTo(px, py);
                }
                this.offCtx.closePath();
            } else {
                this.offCtx.arc(lx, ly, lr, 0, Math.PI * 2);
            }

            const grad = this.offCtx.createRadialGradient(lx, ly, lr * 0.06, lx, ly, lr);
            grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${strength.toFixed(3)})`);
            grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(strength * 0.42).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

            this.offCtx.fillStyle = grad;
            this.offCtx.fill();
            this.offCtx.restore();
        }

        // 3. Application de la lightmap en multiply (lissage = dispersion douce)
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.imageSmoothingEnabled = true;
        ctx.filter = 'blur(5px)';
        ctx.drawImage(this.offscreen, 0, 0, screenWidth, screenHeight);
        ctx.filter = 'none';

        // 4. Léger bloom atmosphérique (éclat des lampes la nuit / fenêtres le jour)
        ctx.globalCompositeOperation = 'screen';
        for (const item of visibleLights) {
            const bloomAlpha = item.src.kind === 'window'
                ? item.strength * 0.06
                : item.strength * (0.02 + 0.16 * nightFactor);
            if (bloomAlpha <= 0.01) continue;

            const { r, g, b } = item.src.color;
            const bloomGrad = ctx.createRadialGradient(item.sx, item.sy, 0, item.sx, item.sy, item.sr * 0.65);
            bloomGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${bloomAlpha.toFixed(3)})`);
            bloomGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

            ctx.fillStyle = bloomGrad;
            ctx.beginPath();
            ctx.arc(item.sx, item.sy, item.sr * 0.65, 0, Math.PI * 2);
            ctx.fill();
        }
        const sun = computeSunBeamParams(this.elapsedSec, nightFactor);
        if (sun.visibility > 0.02 && this.windowBeams.length > 0) {
            const { r, g, b } = sun.color;
            const lowSunRatio = (sun.lengthPx - 48) / 72; // 0 à midi, 1 à l'aube/crépuscule
            const beamAlpha = sun.visibility * (0.28 + lowSunRatio * 0.20);

            for (let bi = 0; bi < this.windowBeams.length; bi++) {
                const beam = this.windowBeams[bi];
                const sx0 = (beam.ox - view.camX) * view.zoom + halfW;
                const sy0 = (beam.oy - view.camY) * view.zoom + halfH;
                const lenScreen = sun.lengthPx * view.zoom;

                // Culling hors écran
                if (
                    sx0 + lenScreen < -50 || sx0 - lenScreen > screenWidth + 50 ||
                    sy0 + lenScreen < -50 || sy0 - lenScreen > screenHeight + 50
                ) {
                    continue;
                }

                const halfBase = (beam.baseWidth * 0.5) * view.zoom;
                const halfFar = halfBase * sun.spreadFactor;

                const ex = sx0 + beam.dx * lenScreen;
                const ey = sy0 + beam.dy * lenScreen;

                const p1x = sx0 - beam.px * halfBase;
                const p1y = sy0 - beam.py * halfBase;
                const p2x = sx0 + beam.px * halfBase;
                const p2y = sy0 + beam.py * halfBase;
                const p3x = ex + beam.px * halfFar;
                const p3y = ey + beam.py * halfFar;
                const p4x = ex - beam.px * halfFar;
                const p4y = ey - beam.py * halfFar;

                const grad = ctx.createLinearGradient(sx0, sy0, ex, ey);
                grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${beamAlpha.toFixed(3)})`);
                grad.addColorStop(0.65, `rgba(${r}, ${g}, ${b}, ${(beamAlpha * 0.45).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(p1x, p1y);
                ctx.lineTo(p2x, p2y);
                ctx.lineTo(p3x, p3y);
                ctx.lineTo(p4x, p4y);
                ctx.closePath();
                ctx.fill();
            }

            // Grains de poussière dorés strictement contenus dans chaque trapèze
            ctx.globalCompositeOperation = 'lighter';
            for (const m of this.beamDust) {
                const beam = this.windowBeams[m.beamIndex];
                if (!beam) continue;

                const halfWAtU = beam.baseWidth * 0.5 * (1 + (sun.spreadFactor - 1) * m.u);
                const worldX = beam.ox + beam.dx * (sun.lengthPx * m.u) + beam.px * (m.v * 2 * halfWAtU);
                const worldY = beam.oy + beam.dy * (sun.lengthPx * m.u) + beam.py * (m.v * 2 * halfWAtU);

                const sx = (worldX - view.camX) * view.zoom + halfW;
                const sy = (worldY - view.camY) * view.zoom + halfH;
                if (sx < -10 || sx > screenWidth + 10 || sy < -10 || sy > screenHeight + 10) continue;

                const edgeFade = Math.sin(m.u * Math.PI); // Fondu doux aux extrémités du faisceau
                const twinkle = 0.5 + 0.5 * Math.sin(this.dustTime * 2.6 + m.phase);
                const alpha = sun.visibility * edgeFade * twinkle * 0.55;
                if (alpha <= 0.02) continue;

                const dotR = Math.max(1, m.size * view.zoom * 0.5);
                ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        ctx.restore();
    }
}