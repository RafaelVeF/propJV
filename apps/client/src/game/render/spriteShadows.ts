import { HUNTER_HITBOX_RADIUS, type Rectangle } from '@prop-hunt/shared';
import type { HunterSprites } from '../assets';
import type { LightSource, LightWallGrid } from '../map/lightParser';
import type { RenderableCharacter } from './characterRenderer';
import { getHunterCurrentFrame } from './hunterAnimation';

const MAX_SHADOWS_PER_ENTITY = 2;

/** Cache des silhouettes sombres générées depuis les PNG ou spritesheets (1 génération par image) */
const silhouetteCache = new Map<string, HTMLCanvasElement>();

function getSilhouette(cacheKey: string, img: HTMLImageElement): HTMLCanvasElement | null {
    if (!img.complete || img.naturalWidth === 0) return null;
    const cached = silhouetteCache.get(cacheKey);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const sCtx = canvas.getContext('2d');
    if (!sCtx) return null;

    sCtx.drawImage(img, 0, 0);
    sCtx.globalCompositeOperation = 'source-in';
    sCtx.fillStyle = '#060916';
    sCtx.fillRect(0, 0, canvas.width, canvas.height);

    silhouetteCache.set(cacheKey, canvas);
    return canvas;
}

function getSafeShadowOrigin(lx: number, ly: number, grid: LightWallGrid): { x: number; y: number } {
    const col = Math.floor(lx / grid.tileW);
    const row = Math.floor(ly / grid.tileH);
    const isSolid = (c: number, r: number) =>
        c < 0 || r < 0 || c >= grid.width || r >= grid.height || grid.solid[r * grid.width + c] === 1;

    if (!isSolid(col, row)) return { x: lx, y: ly };

    const offsets: Array<[number, number]> = [[0, 1], [0, 2], [0, 3], [1, 0], [-1, 0], [0, -1]];
    for (const [dc, dr] of offsets) {
        if (!isSolid(col + dc, row + dr)) {
            return {
                x: (col + dc + 0.5) * grid.tileW,
                y: (row + dr + 0.5) * grid.tileH
            };
        }
    }
    return { x: lx, y: ly };
}

function hasLineOfSight(
    lx: number,
    ly: number,
    tx: number,
    ty: number,
    grid: LightWallGrid | null
): boolean {
    if (!grid) return true;
    const origin = getSafeShadowOrigin(lx, ly, grid);
    const dx = tx - origin.x;
    const dy = ty - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < grid.tileW) return true;

    const steps = Math.ceil(dist / 16);
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const col = Math.floor((origin.x + dx * t) / grid.tileW);
        const row = Math.floor((origin.y + dy * t) / grid.tileH);
        if (col < 0 || row < 0 || col >= grid.width || row >= grid.height) return false;
        if (grid.solid[row * grid.width + col] === 1) return false;
    }
    return true;
}

/** Restreint le dessin des ombres uniquement aux tuiles de sol libre (jamais sur les murs) */
function clipToFloorTiles(ctx: CanvasRenderingContext2D, grid: LightWallGrid, viewport?: Rectangle): void {
    const minCol = viewport ? Math.max(0, Math.floor(viewport.x / grid.tileW)) : 0;
    const maxCol = viewport ? Math.min(grid.width - 1, Math.ceil((viewport.x + viewport.width) / grid.tileW)) : grid.width - 1;
    const minRow = viewport ? Math.max(0, Math.floor(viewport.y / grid.tileH)) : 0;
    const maxRow = viewport ? Math.min(grid.height - 1, Math.ceil((viewport.y + viewport.height) / grid.tileH)) : grid.height - 1;

    ctx.beginPath();
    for (let r = minRow; r <= maxRow; r++) {
        const y = r * grid.tileH;
        let runStart = -1;
        for (let c = minCol; c <= maxCol + 1; c++) {
            const isFloor = c <= maxCol && grid.solid[r * grid.width + c] === 0;
            if (isFloor && runStart === -1) {
                runStart = c;
            } else if (!isFloor && runStart !== -1) {
                // Regroupe les cases de sol contiguës en un seul rectangle par ligne (ultra rapide)
                ctx.rect(runStart * grid.tileW, y, (c - runStart) * grid.tileW, grid.tileH);
                runStart = -1;
            }
        }
    }
    ctx.clip();
}

interface ShadowContributor {
    dx: number;
    dy: number;
    dist: number;
    radius: number;
    weight: number;
}

/**
 * Dessine les ombres projetées de tous les personnages (y compris Hunter animé) et props
 * strictement sur le sol. À appeler juste AVANT characters.forEach(c => drawCharacter(...)).
 */
export function drawProjectedShadows(
    ctx: CanvasRenderingContext2D,
    characters: RenderableCharacter[],
    propImages: Map<string, HTMLImageElement>,
    sources: LightSource[],
    wallGrid: LightWallGrid | null,
    nightFactor: number,
    hunterSprites?: HunterSprites,
    emoteImages?: Map<string, HTMLImageElement>,
    viewport?: Rectangle
): void {
    if (sources.length === 0 || characters.length === 0) return;

    const ambientWeight = 0.32 + (1 - nightFactor) * 0.95;
    const now = Date.now();

    ctx.save();
    if (wallGrid) {
        clipToFloorTiles(ctx, wallGrid, viewport);
    }

    for (const c of characters) {
        const spriteAlpha = c.alpha ?? 1;
        if (spriteAlpha <= 0.05) continue;

        const radius = c.hunterAnim ? HUNTER_HITBOX_RADIUS : (c.prop.hitboxRadius || 10);
        const footX = c.x;
        const footY = c.y + radius;

        // 1. Collecte des lumières actives qui éclairent réellement cette entité
        const contributors: ShadowContributor[] = [];
        for (const src of sources) {
            const strength = src.kind === 'window'
                ? src.intensity * (1 - nightFactor)
                : src.intensity * (0.65 + 0.35 * nightFactor);

            if (strength <= 0.05) continue;

            const dx = footX - src.x;
            const dy = footY - src.y;
            const maxRange = src.radius * 1.15;
            const distSq = dx * dx + dy * dy;
            if (distSq > maxRange * maxRange || distSq < 16) continue;

            const dist = Math.sqrt(distSq);
            if (!hasLineOfSight(src.x, src.y, footX, footY, wallGrid)) continue;

            const falloff = Math.pow(1 - dist / maxRange, 1.25);
            const weight = strength * falloff;
            if (weight <= 0.03) continue;

            contributors.push({ dx, dy, dist, radius: src.radius, weight });
        }

        if (contributors.length === 0) continue;

        if (contributors.length > MAX_SHADOWS_PER_ENTITY) {
            contributors.sort((a, b) => b.weight - a.weight);
            contributors.length = MAX_SHADOWS_PER_ENTITY;
        }

        let totalLight = ambientWeight;
        for (const item of contributors) totalLight += item.weight;

        // 2. Récupère la silhouette PNG (frame animée pour le Hunter, ou sprite du Prop)
        let silhouette: HTMLCanvasElement | null = null;
        let sx = 0;
        let sy = 0;
        let sw = 0;
        let sh = 0;
        let drawW = 0;
        let drawH = 0;

        if (c.hunterAnim && hunterSprites) {
            const frame = getHunterCurrentFrame(hunterSprites, c.hunterAnim, now, emoteImages);
            if (frame) {
                silhouette = getSilhouette(frame.cacheKey, frame.sheet);
                sx = frame.sx;
                sy = frame.sy;
                sw = frame.sw;
                sh = frame.sh;
                drawW = frame.drawW;
                drawH = frame.drawH;
            }
        } else {
            const variant = c.prop.variants?.[c.variantIndex] ?? c.prop.variants?.[0];
            const assetPath = variant?.assetPath || c.prop.assetPath;
            drawW = variant?.width || c.prop.width || 32;
            drawH = variant?.height || c.prop.height || 32;
            const propImg = assetPath ? propImages.get(assetPath) : undefined;
            if (propImg && assetPath) {
                silhouette = getSilhouette(assetPath, propImg);
                if (silhouette) {
                    sw = silhouette.width;
                    sh = silhouette.height;
                }
            }
        }

        // 3. Projection de chaque ombre au sol
        for (const item of contributors) {
            const rawOpacity = (item.weight / totalLight) * (0.58 + 0.32 * nightFactor);
            const opacity = Math.min(0.52, rawOpacity) * spriteAlpha;
            if (opacity <= 0.025) continue;

            const ux = item.dx / item.dist;
            const uy = item.dy / item.dist;
            const lengthFactor = Math.max(0.35, Math.min(0.85, 0.35 + 0.5 * (item.dist / item.radius)));

            ctx.save();
            ctx.globalAlpha = opacity;
            ctx.translate(footX, footY);

            if (silhouette && sw > 0 && sh > 0) {
                const skewX = -ux * lengthFactor;
                let scaleY = -uy * lengthFactor;
                if (Math.abs(scaleY) < 0.22) scaleY = scaleY >= 0 ? 0.22 : -0.22;

                ctx.transform(1, 0, skewX, scaleY, 0, 0);
                ctx.imageSmoothingEnabled = true;
                ctx.drawImage(silhouette, sx, sy, sw, sh, -drawW / 2, -drawH, drawW, drawH);
            } else {
                const angle = Math.atan2(uy, ux);
                const shadowLen = 22 * lengthFactor + 10;
                ctx.rotate(angle);
                ctx.fillStyle = '#060916';
                ctx.beginPath();
                ctx.ellipse(shadowLen * 0.5, 0, shadowLen * 0.65, radius * 0.85, 0, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.restore();
        }
    }

    ctx.restore();
}