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
/** Durée du crépuscule et de l'aube : lumières et ombres changent en douceur (avant : 15 s) */
export const TRANSITION_SEC = 30;

/**
 * Rayons lancés par source. Les zones éclairées sont calculées UNE fois au chargement de la carte
 * (les murs ne bougent pas) : on peut donc en lancer beaucoup, ce qui supprime les dents de scie.
 */
const RAY_COUNT = 720;
/**
 * Ombres douces des murs : chaque source est traitée comme une petite surface (rayon AREA_LIGHT_RADIUS)
 * et non comme un point. On calcule sa zone éclairée depuis plusieurs points de cette surface et on
 * fait la moyenne : le bord de l'ombre est net au pied du mur et s'élargit en s'éloignant, comme une
 * vraie pénombre. Les cônes de lumière qui passent par les portes perdent leurs pointes nettes.
 */
const AREA_LIGHT_RADIUS = 28;
const AREA_LIGHT_SAMPLES = 6;
const AREA_LIGHT_RAYS = 300;
/** Portée de la zone dans laquelle un faisceau de fenêtre peut s'étendre (longueur max x évasement) */
const BEAM_REACH = 150;
/**
 * Résolution des cartes de lumière précalculées (texels par pixel de carte). Agrandies avec lissage,
 * elles donnent la même dispersion douce que l'ancien ctx.filter = 'blur(5px)', qui n'existe pas
 * sur tous les navigateurs (Safari) et coûtait cher à chaque image.
 */
const BAKE_SCALE = 0.5;
/** Les cartes stockent la moitié de la lumière et sont appliquées deux fois : des lampes qui se chevauchent ne saturent pas */
const BAKE_GAIN = 0.5;
/**
 * Rayon du flou de pénombre, en texels des cartes précalculées (1 texel = 2 px de carte), par passe.
 * 3 passes de flou en boîte ~ flou gaussien : transition d'environ ±10 px de carte entre ombre et lumière,
 * moins que l'épaisseur d'un mur (la lumière ne passe pas dans la pièce voisine).
 */
const PENUMBRA_RADIUS = 2;
const PENUMBRA_PASSES = 3;
/** Hauteur maximale de façade éclairée au-dessus du sol (en cases), si la carte n'a pas de calque "above" */
const FACADE_TILES = 2.5;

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

/**
 * Force d'une source selon l'heure. Une seule définition, utilisée pour la lumière ET pour les
 * ombres des objets : une ombre n'apparaît que si la lumière qui la projette se voit.
 */
export function getLightStrength(src: LightSource, nightFactor: number): number {
    return src.kind === 'window'
        ? src.intensity * (1 - nightFactor)
        : src.intensity * (0.10 + 0.90 * nightFactor);
}

/** Générateur pseudo-aléatoire à graine fixe (mulberry32) : même poussière à chaque partie, sans Math.random */
function seededRandom(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Le point (px, py) est-il dans le polygone (sommets à plat [x0, y0, x1, y1, ...]) ? */
export function isPointInPolygon(points: number[], px: number, py: number): boolean {
    let inside = false;
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const xi = points[i];
        const yi = points[i + 1];
        const xj = points[j];
        const yj = points[j + 1];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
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
    /** Direction des rayons du soleil au sol (vers où partent les ombres), vecteur unitaire */
    lightX: number;
    lightY: number;
} {
    const visibility = Math.max(0, 1 - nightFactor * 1.15);
    const t = ((elapsedSec % CYCLE_DURATION_SEC) + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;

    // Midi = milieu de la journée (t = 37.5s). Plus on s'éloigne de midi, plus le soleil est bas -> faisceau long
    const midday = (DAY_DURATION_SEC - TRANSITION_SEC) * 0.5;
    // Écart à midi mesuré en tournant (le cycle reboucle) : l'aube (fin de cycle) et le début de journée
    // se suivent sans saut. Avant, le faisceau et l'ombre du jour raccourcissaient d'un coup au réveil.
    const diff = Math.abs(t - midday);
    const distFromNoon = Math.min(1, Math.min(diff, CYCLE_DURATION_SEC - diff) / (DAY_DURATION_SEC * 0.55));
    const lowSun = Math.max(distFromNoon, nightFactor); // 0 à midi, 1 à l'aube/crépuscule

    const lengthPx = 48 + lowSun * 72;        // 48px à midi -> 120px à l'aube/crépuscule
    const spreadFactor = 1.35 + lowSun * 0.55; // Évasement du trapèze au sol
    const color = lerpRgb(
        { r: 255, g: 248, b: 225 }, // Blanc-chaud doux à midi
        { r: 255, g: 185, b: 110 }, // Doré / orangé à l'aube et au crépuscule
        lowSun
    );

    // Le soleil tourne : à l'est le matin (rayons vers l'ouest), au nord à midi (rayons vers le sud),
    // à l'ouest le soir (rayons vers l'est). Temps signé depuis midi, continu au passage aube -> jour.
    const half = CYCLE_DURATION_SEC / 2;
    const fromNoon = ((t - midday + half) % CYCLE_DURATION_SEC + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC - half;
    // Plein est (-80°) au lever, plein ouest (+80°) au coucher ; le jour visible dure ~45 s de part et d'autre de midi
    const azimuth = Math.max(-1, Math.min(1, fromNoon / 45)) * (Math.PI * 0.44);
    return { visibility, lengthPx, spreadFactor, color, lightX: Math.sin(azimuth), lightY: Math.cos(azimuth) };
}

/**
 * Soleil direct par une fenêtre : 1 si le soleil est en face, 0 s'il est de côté ou derrière (la fenêtre
 * ne reçoit alors que la lumière du ciel, sans faisceau). `skew` : décalage latéral du faisceau par
 * pixel parcouru (le faisceau penche avec le soleil).
 */
function windowSun(beam: WindowBeam, sun: ReturnType<typeof computeSunBeamParams>): { direct: number; skew: number } {
    const facing = beam.dx * sun.lightX + beam.dy * sun.lightY;
    const lateral = beam.px * sun.lightX + beam.py * sun.lightY;
    const direct = Math.min(1, Math.max(0, facing) * 1.5);
    const skew = facing > 0.05 ? Math.max(-0.9, Math.min(0.9, lateral / facing)) : 0;
    return { direct, skew };
}

/**
 * Si la source est posée sur un mur, décale l'origine du raycast dans la case libre la plus proche.
 * Le sud passe d'abord (jusqu'à 3 cases : les lampes sont accrochées sur la façade des murs nord,
 * haute de 2 à 3 cases), puis les côtés et le nord. Avant, seules 2 cases au sud étaient testées :
 * une lampe au-dessus d'un mur épais gardait son origine DANS le mur et éclairait n'importe comment.
 */
function getSafeRayOrigin(src: LightSource, grid: LightWallGrid): { x: number; y: number } {
    const col = Math.floor(src.x / grid.tileW);
    const row = Math.floor(src.y / grid.tileH);
    const isSolid = (c: number, r: number) =>
        c < 0 || r < 0 || c >= grid.width || r >= grid.height || grid.solid[r * grid.width + c] === 1;

    if (!isSolid(col, row)) return { x: src.x, y: src.y };

    const free = (dc: number, dr: number) => ({
        x: (col + dc + 0.5) * grid.tileW,
        y: (row + dr + 0.5) * grid.tileH
    });
    for (let d = 1; d <= 3; d++) {
        if (isSolid(col, row + d)) continue;
        // Un peu plus loin du mur si la case suivante est libre : un petit obstacle collé au mur
        // (une case de collision devant la façade) ne projette plus un grand cône d'ombre
        return { x: (col + 0.5) * grid.tileW, y: (row + d + (isSolid(col, row + d + 1) ? 0.5 : 1)) * grid.tileH };
    }
    const offsets: Array<[number, number]> = [[1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]];
    for (let d = 1; d <= 3; d++) {
        for (const [dc, dr] of offsets) {
            if (!isSolid(col + dc * d, row + dr * d)) return free(dc * d, dr * d);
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
/**
 * Hauteur (px) de la façade dont le bas est la case (c, r) : mur ici, sol libre juste en dessous.
 * 0 si ce n'est pas un bas de façade.
 */
function facadeHeight(grid: LightWallGrid, c: number, r: number): number {
    const isSolid = (cc: number, rr: number) =>
        cc < 0 || rr < 0 || cc >= grid.width || rr >= grid.height || grid.solid[rr * grid.width + cc] === 1;
    if (!isSolid(c, r) || isSolid(c, r + 1)) return 0;
    // Case de mur qui dépasse sous la façade voisine (petit décrochement) : sa façade monte d'autant,
    // pour finir à la même hauteur que ses voisines
    let extra = 0;
    for (const nc of [c - 1, c + 1]) {
        for (let k = 1; k <= 2; k++) {
            if (isSolid(nc, r - k) && !isSolid(nc, r - k + 1)) { extra = Math.max(extra, k); break; }
        }
    }
    const maxTiles = FACADE_TILES + extra;
    let solidAbove = 1;
    while (solidAbove < Math.ceil(maxTiles) && isSolid(c, r - solidAbove)) solidAbove++;
    return Math.min(maxTiles, solidAbove) * grid.tileH;
}

/** Cases de mur qui font partie d'une façade (vue de face), par grille */
const facadeMasks = new WeakMap<LightWallGrid, Uint8Array>();

function getFacadeMask(grid: LightWallGrid): Uint8Array {
    let mask = facadeMasks.get(grid);
    if (mask) return mask;
    mask = new Uint8Array(grid.width * grid.height);
    for (let r = 0; r < grid.height; r++) {
        for (let c = 0; c < grid.width; c++) {
            const h = facadeHeight(grid, c, r);
            for (let k = 0; k < Math.ceil(h / grid.tileH) && r - k >= 0; k++) mask[(r - k) * grid.width + c] = 1;
        }
    }
    facadeMasks.set(grid, mask);
    return mask;
}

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
    const facade = getFacadeMask(grid);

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
            // Fin de la façade : on sort du mur, on atteint le dessus du mur ou la hauteur maximale
            // -> stop net au bord d'une case, à la même hauteur pour tous les rayons
            if (!isSolid || facade[mapY * grid.width + mapX] !== 1 || dist >= facadeMaxDist) return dist;
            continue;
        }

        if (isSolid) {
            // Le rayon monte et frappe le bas d'un mur nord : il éclaire la façade au-dessus
            if (!hitVerticalSide && sin < -0.15 && facade[mapY * grid.width + mapX] === 1) {
                inNorthFacade = true;
                // Hauteur mesurée à la verticale (et non le long du rayon) : bord haut droit
                facadeMaxDist = Math.min(limit, dist + (grid.tileH * FACADE_TILES) / -sin);
                continue;
            }
            // La lumière mord sur le bord du mur : une demi-case, pour qu'un mur fin éclairé des deux
            // côtés le soit entièrement (avant : 14 px, il restait une bande sombre au milieu)
            return Math.min(limit, dist + grid.tileW / 2 + 2);
        }
    }
    return limit;
}

/** Retire les sommets presque alignés (moins de sommets à dessiner, forme identique au quart de pixel près) */
function simplifyPolygon(points: number[]): number[] {
    const n = points.length / 2;
    if (n < 4) return points;
    const out: number[] = [points[0], points[1]];
    for (let i = 1; i < n; i++) {
        const ax = out[out.length - 2];
        const ay = out[out.length - 1];
        const bx = points[i * 2];
        const by = points[i * 2 + 1];
        const c = ((i + 1) % n) * 2;
        const cx = points[c];
        const cy = points[c + 1];
        // Écart du point au segment (dernier sommet gardé -> point suivant) : jamais plus de 0.25 px
        const len = Math.hypot(cx - ax, cy - ay);
        const deviation = len > 0 ? Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / len : 0;
        if (len > 0 && deviation < 0.25) continue;
        out.push(bx, by);
    }
    return out.length >= 6 ? out : points;
}

/**
 * Zone éclairée d'une source, en coordonnées de la carte (sommets à plat).
 * Même règle que le rendu d'origine (raycast sur la grille, façade nord éclairée, anti_light),
 * mais calculée une seule fois et avec beaucoup plus de rayons.
 */
function computeLightPolygon(
    ox: number,
    oy: number,
    radius: number,
    grid: LightWallGrid | null,
    blockers: LightBlocker[],
    rayCount = RAY_COUNT
): number[] {
    const nearBlockers = blockers.filter(b =>
        b.x <= ox + radius && b.x + b.width >= ox - radius &&
        b.y <= oy + radius && b.y + b.height >= oy - radius
    );
    const points: number[] = [];
    for (let i = 0; i < rayCount; i++) {
        const angle = (i / rayCount) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const dist = castRay(ox, oy, cos, sin, radius, grid, nearBlockers);
        points.push(ox + cos * dist, oy + sin * dist);
    }
    return simplifyPolygon(points);
}

function traceWorldPolygon(
    ctx: CanvasRenderingContext2D,
    points: number[],
    view: CameraView,
    halfW: number,
    halfH: number,
    scale: number
): void {
    for (let i = 0; i < points.length; i += 2) {
        const x = ((points[i] - view.camX) * view.zoom + halfW) * scale;
        const y = ((points[i + 1] - view.camY) * view.zoom + halfH) * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.closePath();
}


/** Carte de lumière lue en mémoire (pixels RVBA), retouchée en JavaScript puis renvoyée au canvas */
interface LightPixels {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

function fillBlack(px: LightPixels, x0: number, y0: number, x1: number, y1: number): void {
    const xa = Math.max(0, Math.round(x0));
    const xb = Math.min(px.width, Math.round(x1));
    const ya = Math.max(0, Math.round(y0));
    const yb = Math.min(px.height, Math.round(y1));
    for (let y = ya; y < yb; y++) {
        for (let x = xa; x < xb; x++) {
            const i = (y * px.width + x) * 4;
            px.data[i] = 0;
            px.data[i + 1] = 0;
            px.data[i + 2] = 0;
        }
    }
}

/** Colonnes [x0, x1[ des lignes [y0, y1[ : au moins la lumière de la ligne `sourceY` (comme "lighten") */
function liftFromRow(px: LightPixels, x0: number, x1: number, y0: number, y1: number, sourceY: number): void {
    const { data, width } = px;
    const xb = Math.min(width, x1);
    for (let y = Math.max(0, y0); y < Math.min(px.height, y1); y++) {
        for (let x = Math.max(0, x0); x < xb; x++) {
            const d = (y * width + x) * 4;
            const s = (sourceY * width + x) * 4;
            if (data[s] > data[d]) data[d] = data[s];
            if (data[s + 1] > data[d + 1]) data[d + 1] = data[s + 1];
            if (data[s + 2] > data[d + 2]) data[d + 2] = data[s + 2];
        }
    }
}

/**
 * Façades des murs nord (vue de 3/4 : ce sont des murs verticaux vus de face). Chaque colonne de
 * façade reçoit la lumière du sol juste devant elle, sur toute sa hauteur. Avant, la façade était
 * éclairée par les rayons qui la touchaient : le moindre obstacle devant découpait des triangles
 * sombres sur le mur, et le haut de la façade finissait en dents de scie.
 * Elle garde aussi la lumière reçue directement (halo autour des lampes) : on prend le maximum.
 */
function litFacades(px: LightPixels, grid: LightWallGrid): void {
    const isSolid = (c: number, r: number) =>
        c < 0 || r < 0 || c >= grid.width || r >= grid.height || grid.solid[r * grid.width + c] === 1;
    const texel = BAKE_SCALE;
    for (let r = 0; r < grid.height - 1; r++) {
        for (let c = 0; c < grid.width; c++) {
            // Bas de façade : mur ici, sol libre juste en dessous
            const height = facadeHeight(grid, c, r);
            if (height <= 0) continue;
            const floorY = (r + 1) * grid.tileH;
            const sx = Math.floor(c * grid.tileW * texel);
            const ex = sx + Math.ceil(grid.tileW * texel);
            const dy = Math.floor((floorY - height) * texel);
            // Lumière du sol collé au mur...
            const near = Math.min(px.height - 1, Math.floor((floorY + 1) * texel));
            liftFromRow(px, sx, ex, dy, Math.ceil(floorY * texel), near);
            if (!isSolid(c, r + 2)) {
                // ... et une case plus loin : la rangée collée au mur peut être dans l'ombre d'un petit
                // obstacle ; couvre aussi cette rangée (bas de la façade, plinthe)
                const far = Math.min(px.height - 1, Math.floor((floorY + grid.tileH) * texel));
                liftFromRow(px, sx, ex, dy, far, far);
            }
        }
    }
}

/**
 * Dessus des murs (cases de mur qui ne sont pas une façade) : pas de lumière des lampes. Avant, les
 * rayons qui grimpaient sur les façades débordaient sur le dessus des murs en dents de scie, et les
 * murs fins entre deux pièces étaient à moitié éclairés.
 */
function clearWallTops(px: LightPixels, grid: LightWallGrid): void {
    const facade = getFacadeMask(grid);
    const tw = grid.tileW * BAKE_SCALE;
    const th = grid.tileH * BAKE_SCALE;
    for (let r = 0; r < grid.height; r++) {
        let start = -1;
        for (let c = 0; c <= grid.width; c++) {
            const i = r * grid.width + c;
            const top = c < grid.width && grid.solid[i] === 1 && facade[i] !== 1;
            if (top && start === -1) start = c;
            else if (!top && start !== -1) {
                fillBlack(px, start * tw, r * th, c * tw, (r + 1) * th);
                start = -1;
            }
            // Au-dessus de la hauteur de façade (moitié haute de la dernière case) : rien non plus
            const h = c < grid.width ? facadeHeight(grid, c, r) : 0;
            if (h > 0) {
                const floorY = (r + 1) * grid.tileH;
                const topTiles = Math.ceil(h / grid.tileH);
                fillBlack(px, c * tw, (floorY - topTiles * grid.tileH) * BAKE_SCALE, (c + 1) * tw, (floorY - h) * BAKE_SCALE);
            }
        }
    }
}

/** Flou en boîte séparable (somme glissante), sur un canal d'un tableau RVBA, aller-retour via tmp */
function boxBlurChannel(data: Uint8ClampedArray, tmp: Float32Array, w: number, h: number, ch: number, radius: number): void {
    const size = radius * 2 + 1;
    // Horizontal : data -> tmp
    for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += data[(row + Math.min(w - 1, Math.max(0, k))) * 4 + ch];
        for (let x = 0; x < w; x++) {
            tmp[row + x] = sum / size;
            const add = Math.min(w - 1, x + radius + 1);
            const sub = Math.max(0, x - radius);
            sum += data[(row + add) * 4 + ch] - data[(row + sub) * 4 + ch];
        }
    }
    // Vertical : tmp -> data
    for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
        for (let y = 0; y < h; y++) {
            data[(y * w + x) * 4 + ch] = sum / size;
            const add = Math.min(h - 1, y + radius + 1);
            const sub = Math.max(0, y - radius);
            sum += tmp[add * w + x] - tmp[sub * w + x];
        }
    }
}

/**
 * Adoucit toute la carte de lumière (pénombre). Fait en JavaScript, une seule fois au chargement :
 * fonctionne partout (ctx.filter n'existe pas sur Safari) et ne coûte rien pendant la partie.
 */
function softenLightMap(px: LightPixels): void {
    const tmp = new Float32Array(px.width * px.height);
    for (let ch = 0; ch < 3; ch++) {
        for (let pass = 0; pass < PENUMBRA_PASSES; pass++) boxBlurChannel(px.data, tmp, px.width, px.height, ch, PENUMBRA_RADIUS);
    }
}

/** Fenêtres de façade générées : largeur, espacement (en cases) et réglages de lumière */
const FACADE_WINDOW_TILES = 2;
const FACADE_WINDOW_SPACING = 4;
// Plus faible que les fenêtres dessinées : elles sont proches les unes des autres et leurs lumières se cumulent
const FACADE_WINDOW_COLOR = { r: 245, g: 240, b: 228 };
const FACADE_WINDOW_INTENSITY = 0.14;
const FACADE_WINDOW_RADIUS = 380;

/**
 * Fenêtres des façades est, ouest et sud du bâtiment. La vue de dessus ne montre que les fenêtres des
 * murs nord ; on considère que les murs extérieurs des 3 autres côtés en ont aussi. Un mur est
 * extérieur quand, de la pièce jusqu'au bord de la carte, il n'y a que du mur. Une fenêtre de
 * FACADE_WINDOW_TILES cases est placée toutes les FACADE_WINDOW_SPACING cases le long de ces murs.
 */
function generateFacadeWindows(grid: LightWallGrid, existing: LightSource[]): LightSource[] {
    const solid = (c: number, r: number) =>
        c < 0 || r < 0 || c >= grid.width || r >= grid.height || grid.solid[r * grid.width + c] === 1;
    const exterior = (c: number, r: number, dc: number, dr: number): boolean => {
        let cc = c + dc;
        let rr = r + dr;
        if (!solid(cc, rr)) return false;
        while (cc >= 0 && rr >= 0 && cc < grid.width && rr < grid.height) {
            if (!solid(cc, rr)) return false;
            cc += dc;
            rr += dr;
        }
        return true;
    };
    const tw = grid.tileW;
    const th = grid.tileH;
    const thickness = 8;
    const out: LightSource[] = [];
    const nearExisting = (x: number, y: number) =>
        existing.some(s => s.kind === 'window' && Math.abs(s.x - x) < tw * 1.5 && Math.abs(s.y - y) < th * 1.5);

    // Parcourt les rangées de cases libres collées à un mur extérieur dans la direction (dc, dr),
    // puis place une fenêtre toutes les FACADE_WINDOW_SPACING cases sur chaque rangée.
    const sides: Array<{ dc: number; dr: number; dir: WindowDir }> = [
        { dc: 1, dr: 0, dir: 'west' },  // mur est : la lumière entre vers l'ouest
        { dc: -1, dr: 0, dir: 'east' }, // mur ouest : la lumière entre vers l'est
        { dc: 0, dr: 1, dir: 'north' }  // mur sud : la lumière entre vers le nord
    ];
    for (const { dc, dr, dir } of sides) {
        const vertical = dc !== 0; // mur est / ouest : rangée verticale
        const outerCount = vertical ? grid.width : grid.height;
        const innerCount = vertical ? grid.height : grid.width;
        for (let a = 0; a < outerCount; a++) {
            let runStart = -1;
            for (let b = 0; b <= innerCount; b++) {
                const c = vertical ? a : b;
                const r = vertical ? b : a;
                const perpC = vertical ? 0 : 1;
                const perpR = vertical ? 1 : 0;
                const isWallFace = solid(c + dc + perpC, r + dr + perpR) && solid(c + dc - perpC, r + dr - perpR);
                const ok = b < innerCount && !solid(c, r) && isWallFace && exterior(c, r, dc, dr);
                if (ok && runStart === -1) runStart = b;
                if (ok || runStart === -1) continue;
                const length = b - runStart;
                const count = Math.floor((length + FACADE_WINDOW_SPACING - FACADE_WINDOW_TILES) / FACADE_WINDOW_SPACING);
                const used = count > 0 ? (count - 1) * FACADE_WINDOW_SPACING + FACADE_WINDOW_TILES : 0;
                const first = runStart + Math.floor((length - used) / 2);
                for (let k = 0; k < count; k++) {
                    const center = (first + k * FACADE_WINDOW_SPACING + FACADE_WINDOW_TILES / 2);
                    let x: number;
                    let y: number;
                    let width: number;
                    let height: number;
                    if (vertical) {
                        // Bord intérieur du mur, côté pièce ; le faisceau part de ox = x + width * 0.35
                        const edge = dc > 0 ? (a + 1) * tw : a * tw;
                        width = thickness;
                        height = FACADE_WINDOW_TILES * th;
                        x = dc > 0 ? edge - 2 - width * 0.35 : edge + 2 + width * 0.35;
                        x = dc > 0 ? Math.min(x, edge - 2) : Math.max(x, edge + 2);
                        y = center * th;
                    } else {
                        const edge = (a + 1) * th;
                        width = FACADE_WINDOW_TILES * tw;
                        height = thickness;
                        x = center * tw;
                        y = edge - 2;
                    }
                    if (nearExisting(x, y)) continue;
                    out.push({
                        id: `facade_${dir}_${out.length}`,
                        kind: 'window',
                        x,
                        y,
                        width,
                        height,
                        radius: FACADE_WINDOW_RADIUS,
                        color: FACADE_WINDOW_COLOR,
                        intensity: FACADE_WINDOW_INTENSITY,
                        dir
                    });
                }
                runStart = -1;
            }
        }
    }
    return out;
}

export class LightingSystem {
    private readonly offscreen: HTMLCanvasElement;
    private readonly offCtx: CanvasRenderingContext2D;
    private readonly resolutionScale = 0.5;
    /**
     * Lumière des lampes et des fenêtres, dessinée UNE fois pour toute la carte (les sources ne bougent
     * pas). À chaque image, on ne fait que recopier la partie visible avec la force du moment.
     */
    private lampMap: HTMLCanvasElement | null = null;
    private windowMap: HTMLCanvasElement | null = null;
    /** Zones éclairées précalculées, par source */
    private polygons = new Map<LightSource, number[]>();
    /** Zones éclairées vues depuis plusieurs points de la source (ombres douces), par source */
    private areaPolygons = new Map<LightSource, number[][]>();
    /** Zone que chaque faisceau de fenêtre peut atteindre (murs pris en compte) */
    private beamClips: number[][] = [];

    private sources: LightSource[] = [];
    private wallGrid: LightWallGrid | null = null;
    private windowBeams: WindowBeam[] = [];
    private beamDust: BeamDustMote[] = [];
    private dustTime = 0;
    private elapsedSec = 0;
    /** Moment figé par l'hôte (/daytime), en secondes dans le cycle ; null = cycle normal */
    private frozenAt: number | null = null;
    /** Vitesse du cycle (/timespeed) et décalage qui garde le cycle continu quand elle change */
    private timeSpeed = 1;
    private timeOffset = 0;
    /** Dernier temps de manche reçu du serveur (secondes), null hors manche */
    private lastServerElapsed: number | null = null;
    private hidingDuration = 30;
    private huntingDuration = 210;
    private enabled = true;

    constructor() {
        this.offscreen = document.createElement('canvas');
        const ctx = this.offscreen.getContext('2d');
        if (!ctx) throw new Error('Impossible de créer le contexte 2D de la lightmap');
        this.offCtx = ctx;
    }

    /** Dessine, pour toute la carte, la lumière des sources d'un type (force maximale x BAKE_GAIN) */
    private bakeMap(kind: LightSource['kind'], width: number, height: number): HTMLCanvasElement | null {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(width * BAKE_SCALE));
        canvas.height = Math.max(1, Math.ceil(height * BAKE_SCALE));
        const bctx = canvas.getContext('2d');
        if (!bctx) return null;
        bctx.fillStyle = '#000';
        bctx.fillRect(0, 0, canvas.width, canvas.height);
        bctx.globalCompositeOperation = 'lighter';
        bctx.scale(BAKE_SCALE, BAKE_SCALE);

        for (const src of this.sources) {
            if (src.kind !== kind) continue;
            const samples = this.areaPolygons.get(src);
            const polygon = this.polygons.get(src);
            const shapes = samples && samples.length > 0 ? samples : polygon ? [polygon] : [];
            // Chaque point de la surface apporte sa part : la moyenne donne la pénombre
            const k = (Math.min(1, src.intensity) * BAKE_GAIN) / Math.max(1, shapes.length);
            const { r, g, b } = src.color;
            // Même dégradé que le rendu d'origine
            const grad = bctx.createRadialGradient(src.x, src.y, src.radius * 0.06, src.x, src.y, src.radius);
            if (kind === 'window') {
                grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${k.toFixed(4)})`);
                grad.addColorStop(0.2, `rgba(${r}, ${g}, ${b}, ${(k * 0.65).toFixed(4)})`);
                grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${(k * 0.35).toFixed(4)})`);
                grad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, ${(k * 0.12).toFixed(4)})`);
                grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            } else {
                grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${k.toFixed(4)})`);
                grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(k * 0.42).toFixed(4)})`);
                grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            }
            grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${k.toFixed(4)})`);
            grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(k * 0.42).toFixed(4)})`);
            grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
            bctx.fillStyle = grad;
            if (shapes.length === 0) {
                bctx.beginPath();
                bctx.arc(src.x, src.y, src.radius, 0, Math.PI * 2);
                bctx.fill();
                continue;
            }
            for (const shape of shapes) {
                bctx.beginPath();
                for (let i = 0; i < shape.length; i += 2) {
                    if (i === 0) bctx.moveTo(shape[i], shape[i + 1]);
                    else bctx.lineTo(shape[i], shape[i + 1]);
                }
                bctx.closePath();
                bctx.fill();
            }
        }
        // Retouches en mémoire, en une seule lecture / écriture du canvas (dessiner sur un canvas
        // relu par getImageData devient très lent dans Chrome) :
        //  1. pénombre : bords des ombres adoucis une fois pour toutes (au lieu d'un flou à chaque image)
        //  2. dessus des murs sans lumière, 3. façades éclairées comme le sol devant elles
        const image = bctx.getImageData(0, 0, canvas.width, canvas.height);
        const px: LightPixels = { data: image.data, width: canvas.width, height: canvas.height };
        softenLightMap(px);
        if (this.wallGrid) {
            clearWallTops(px, this.wallGrid);
            litFacades(px, this.wallGrid);
        }
        bctx.putImageData(image, 0, 0);
        return canvas;
    }

    public setMapLighting(
        sources: LightSource[],
        wallGrid: LightWallGrid | null,
        blockers: LightBlocker[] = []
    ): void {
        // Façades est, ouest et sud : fenêtres non dessinées (vue de dessus) mais présentes. On les
        // ajoute le long des murs extérieurs pour que le soleil y entre le matin et le soir.
        this.sources = wallGrid ? [...sources, ...generateFacadeWindows(wallGrid, sources)] : sources;
        sources = this.sources;
        this.wallGrid = wallGrid;
        this.windowBeams = [];
        this.beamDust = [];
        this.beamClips = [];
        this.polygons = new Map();
        this.areaPolygons = new Map();
        const random = seededRandom(0x5EED);
        const t0 = performance.now();

        for (const src of sources) {
            const origin = wallGrid ? getSafeRayOrigin(src, wallGrid) : { x: src.x, y: src.y };
            // Le dégradé est centré sur la lampe, la zone sur l'origine décalée : on agrandit la zone
            // du décalage pour qu'elle ne coupe jamais le dégradé (sinon : bosses et dents de scie nettes)
            const reach = src.radius + Math.hypot(origin.x - src.x, origin.y - src.y);
            this.polygons.set(src, computeLightPolygon(origin.x, origin.y, reach, wallGrid, blockers));
            // Points de la surface de la source, autour de l'origine, sans traverser de mur
            const samples: number[][] = [];
            for (let i = 0; i < AREA_LIGHT_SAMPLES; i++) {
                const angle = (i / AREA_LIGHT_SAMPLES) * Math.PI * 2 + 0.3;
                const cos = Math.cos(angle);
                const sin = Math.sin(angle);
                const free = wallGrid ? castRay(origin.x, origin.y, cos, sin, AREA_LIGHT_RADIUS + 4, wallGrid, blockers) : AREA_LIGHT_RADIUS;
                const d = Math.max(0, Math.min(AREA_LIGHT_RADIUS, free - 4));
                samples.push(computeLightPolygon(origin.x + cos * d, origin.y + sin * d, reach + d, wallGrid, blockers, AREA_LIGHT_RAYS));
            }
            this.areaPolygons.set(src, samples);
        }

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
            const origin = wallGrid ? getSafeRayOrigin(src, wallGrid) : { x: ox, y: oy };
            this.beamClips.push(computeLightPolygon(origin.x, origin.y, BEAM_REACH, wallGrid, blockers));

            for (let i = 0; i < 6; i++) {
                this.beamDust.push({
                    beamIndex,
                    u: 0.08 + random() * 0.84,
                    v: (random() - 0.5) * 0.85,
                    speedU: 0.03 + random() * 0.04,
                    speedV: (random() - 0.5) * 0.08,
                    size: 1.0 + random() * 1.2,
                    phase: random() * Math.PI * 2
                });
            }
        }
        if (wallGrid) {
            const mapW = wallGrid.width * wallGrid.tileW;
            const mapH = wallGrid.height * wallGrid.tileH;
            this.lampMap = this.bakeMap('lamp', mapW, mapH);
            this.windowMap = this.bakeMap('window', mapW, mapH);
        } else {
            this.lampMap = null;
            this.windowMap = null;
        }
        console.log(`[LIGHTING] Éclairage précalculé en ${(performance.now() - t0).toFixed(0)} ms (${sources.length} sources, ${blockers.length} anti_light)`);
    }

    /** Zone éclairée d'une source (coordonnées de la carte), pour les ombres des objets */
    public getLightPolygon(src: LightSource): number[] | undefined {
        return this.polygons.get(src);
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
        this.timeOffset = 0;
        this.lastServerElapsed = 0;
    }

    /**
     * Vitesse du cycle jour/nuit (commande /timespeed de l'hôte). Le cycle reste calé sur le chrono
     * de la manche (temps de manche x vitesse + décalage) : tous les joueurs voient la même heure.
     * Le décalage est recalculé à chaque changement pour que l'heure continue sans sauter.
     */
    public setTimeSpeed(speed: number): void {
        const next = Number.isFinite(speed) && speed > 0 ? speed : 1;
        if (next === this.timeSpeed) return;
        if (this.lastServerElapsed !== null) {
            this.timeOffset = this.elapsedSec - this.lastServerElapsed * next;
        }
        this.timeSpeed = next;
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
            this.timeOffset = 0;
            this.lastServerElapsed = null;
            return;
        }

        if (serverElapsed === null) return;
        this.lastServerElapsed = serverElapsed;
        const scaled = serverElapsed * this.timeSpeed + this.timeOffset;
        const target = ((scaled % CYCLE_DURATION_SEC) + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;
        const diff = Math.abs(target - this.elapsedSec);
        if (diff > 0.6 && diff < CYCLE_DURATION_SEC - 0.6) {
            this.elapsedSec = target;
        }
    }

    /**
     * Soleil du moment : direction des rayons au sol (vers où partent les ombres du soleil direct),
     * longueur relative (0 à midi, 1 soleil bas) et force (0 la nuit). null la nuit.
     */
    public getSunShadow(): { ux: number; uy: number; length: number; strength: number } | null {
        const nightFactor = this.getNightFactor();
        const sun = computeSunBeamParams(this.elapsedSec, nightFactor);
        if (sun.visibility <= 0.02) return null;
        return { ux: sun.lightX, uy: sun.lightY, length: (sun.lengthPx - 48) / 72, strength: sun.visibility };
    }

    /**
     * Soleil direct au point (x, y) : 0 si le point n'est dans aucun faisceau de fenêtre, jusqu'à 1 au
     * pied d'une fenêtre face au soleil. Sert aux ombres marquées du soleil direct.
     */
    public getDirectSunAt(x: number, y: number): number {
        const nightFactor = this.getNightFactor();
        const sun = computeSunBeamParams(this.elapsedSec, nightFactor);
        if (sun.visibility <= 0.02) return 0;
        let best = 0;
        for (let i = 0; i < this.windowBeams.length; i++) {
            const beam = this.windowBeams[i];
            const rx = x - beam.ox;
            const ry = y - beam.oy;
            if (Math.abs(rx) > BEAM_REACH || Math.abs(ry) > BEAM_REACH) continue;
            const { direct, skew } = windowSun(beam, sun);
            if (direct <= 0.01) continue;
            const along = rx * beam.dx + ry * beam.dy;
            if (along < 0 || along > sun.lengthPx) continue;
            const u = along / sun.lengthPx;
            const lateral = rx * beam.px + ry * beam.py - skew * along;
            if (Math.abs(lateral) > beam.baseWidth * 0.5 * (1 + (sun.spreadFactor - 1) * u)) continue;
            const clip = this.beamClips[i];
            if (clip && !isPointInPolygon(clip, x, y)) continue;
            best = Math.max(best, direct * (1 - 0.5 * u));
        }
        return best;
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
        this.elapsedSec = this.frozenAt ?? (this.elapsedSec + dtSec * this.timeSpeed) % CYCLE_DURATION_SEC;
        this.dustTime += dtSec;
        for (const m of this.beamDust) {
            m.u += m.speedU * dtSec;
            m.v += (m.speedV + Math.sin(this.dustTime * 1.5 + m.phase) * 0.04) * dtSec;
            if (m.u > 0.95) {
                m.u = 0.05;
                m.v = -m.v * 0.8; // Repart de l'autre côté du faisceau, sans Math.random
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

        // 2. Lampes et fenêtres : copie de la partie visible des cartes précalculées, avec la force
        //    du moment (même calcul qu'avant : intensité x getLightStrength)
        const halfW = screenWidth / 2;
        const halfH = screenHeight / 2;
        const viewX = view.camX - halfW / view.zoom;
        const viewY = view.camY - halfH / view.zoom;
        const viewW = screenWidth / view.zoom;
        const viewH = screenHeight / view.zoom;

        this.offCtx.globalCompositeOperation = 'lighter';
        this.offCtx.imageSmoothingEnabled = true;
        const layers: Array<[HTMLCanvasElement | null, number]> = [
            [this.lampMap, 0.10 + 0.90 * nightFactor],
            [this.windowMap, Math.pow(1 - nightFactor, 2.2) * 0.42]
        ];
        for (const [map, factor] of layers) {
            if (!map || factor <= 0.01) continue;
            this.offCtx.globalAlpha = Math.min(1, factor);
            for (let pass = 0; pass < 1 / BAKE_GAIN; pass++) {
                this.offCtx.drawImage(
                    map,
                    viewX * BAKE_SCALE, viewY * BAKE_SCALE, viewW * BAKE_SCALE, viewH * BAKE_SCALE,
                    0, 0, targetW, targetH
                );
            }
        }
        this.offCtx.globalAlpha = 1;

        // Sources visibles, pour l'éclat (bloom) ci-dessous
        const visibleLights: Array<{ sx: number; sy: number; sr: number; src: LightSource; strength: number }> = [];
        for (const src of this.sources) {
            const strength = getLightStrength(src, nightFactor);
            if (strength <= 0.02) continue;
            const screenX = (src.x - view.camX) * view.zoom + halfW;
            const screenY = (src.y - view.camY) * view.zoom + halfH;
            const screenR = src.radius * view.zoom;
            if (
                screenX + screenR < 0 || screenX - screenR > screenWidth ||
                screenY + screenR < 0 || screenY - screenR > screenHeight
            ) {
                continue;
            }
            visibleLights.push({ sx: screenX, sy: screenY, sr: screenR, src, strength });
        }

        // 3. Application de la lightmap en multiply (lissage = dispersion douce)
        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this.offscreen, 0, 0, screenWidth, screenHeight);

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

                // Faisceau seulement si le soleil est en face de la fenêtre ; il penche avec le soleil
                const { direct, skew } = windowSun(beam, sun);
                if (direct <= 0.01) continue;
                const alpha = beamAlpha * direct;

                const halfBase = (beam.baseWidth * 0.5) * view.zoom;
                const halfFar = halfBase * sun.spreadFactor;

                const ex = sx0 + (beam.dx + beam.px * skew) * lenScreen;
                const ey = sy0 + (beam.dy + beam.py * skew) * lenScreen;

                const p1x = sx0 - beam.px * halfBase;
                const p1y = sy0 - beam.py * halfBase;
                const p2x = sx0 + beam.px * halfBase;
                const p2y = sy0 + beam.py * halfBase;
                const p3x = ex + beam.px * halfFar;
                const p3y = ey + beam.py * halfFar;
                const p4x = ex - beam.px * halfFar;
                const p4y = ey - beam.py * halfFar;

                const grad = ctx.createLinearGradient(sx0, sy0, ex, ey);
                grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`);
                grad.addColorStop(0.65, `rgba(${r}, ${g}, ${b}, ${(alpha * 0.45).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

                // Le faisceau s'arrête sur les murs et les anti_light (il ne traverse plus les cloisons)
                ctx.save();
                const clip = this.beamClips[bi];
                if (clip) {
                    ctx.beginPath();
                    traceWorldPolygon(ctx, clip, view, halfW, halfH, 1);
                    ctx.clip();
                }
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(p1x, p1y);
                ctx.lineTo(p2x, p2y);
                ctx.lineTo(p3x, p3y);
                ctx.lineTo(p4x, p4y);
                ctx.closePath();
                ctx.fill();
                ctx.restore();
            }
        }

        ctx.restore();
    }

    /**
     * Grains de poussière dans les faisceaux. À appeler en coordonnées de la carte, après le décor
     * posé au sol et AVANT les objets : la poussière ne passe plus devant les meubles ni les joueurs,
     * et reste dans la zone que le faisceau atteint (pas à travers les murs).
     */
    public drawBeamDust(ctx: CanvasRenderingContext2D, view: CameraView, screenWidth: number, screenHeight: number): void {
        if (!this.enabled || this.beamDust.length === 0) return;
        const nightFactor = this.getNightFactor();
        const sun = computeSunBeamParams(this.elapsedSec, nightFactor);
        if (sun.visibility <= 0.02) return;

        const { r, g, b } = sun.color;
        const halfW = screenWidth / 2 / view.zoom + BEAM_REACH;
        const halfH = screenHeight / 2 / view.zoom + BEAM_REACH;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        let clipped = -1;
        for (const m of this.beamDust) {
            const beam = this.windowBeams[m.beamIndex];
            if (!beam) continue;
            if (Math.abs(beam.ox - view.camX) > halfW || Math.abs(beam.oy - view.camY) > halfH) continue;

            const edgeFade = Math.sin(m.u * Math.PI); // Fondu doux aux extrémités du faisceau
            const twinkle = 0.5 + 0.5 * Math.sin(this.dustTime * 2.6 + m.phase);
            const { direct, skew } = windowSun(beam, sun);
            const alpha = sun.visibility * edgeFade * twinkle * 0.55 * direct;
            if (alpha <= 0.02) continue;

            if (clipped !== m.beamIndex) {
                if (clipped !== -1) ctx.restore();
                ctx.save();
                const clip = this.beamClips[m.beamIndex];
                if (clip) {
                    ctx.beginPath();
                    for (let i = 0; i < clip.length; i += 2) {
                        if (i === 0) ctx.moveTo(clip[i], clip[i + 1]);
                        else ctx.lineTo(clip[i], clip[i + 1]);
                    }
                    ctx.closePath();
                    ctx.clip();
                }
                clipped = m.beamIndex;
            }

            const halfWAtU = beam.baseWidth * 0.5 * (1 + (sun.spreadFactor - 1) * m.u);
            const shift = m.v * 2 * halfWAtU + skew * sun.lengthPx * m.u;
            const worldX = beam.ox + beam.dx * (sun.lengthPx * m.u) + beam.px * shift;
            const worldY = beam.oy + beam.dy * (sun.lengthPx * m.u) + beam.py * shift;

            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(worldX, worldY, Math.max(0.5, m.size * 0.5), 0, Math.PI * 2);
            ctx.fill();
        }
        if (clipped !== -1) ctx.restore();
        ctx.restore();
    }
}
