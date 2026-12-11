import { HUNTER_HITBOX_RADIUS, type Rectangle } from '@prop-hunt/shared';
import type { HunterSprites } from '../assets';
import type { LightWallGrid } from '../map/lightParser';
import { getLightStrength, isPointInPolygon, smoothstep, type LightingSystem } from './lightingSystem';
import type { RenderableCharacter } from './characterRenderer';
import { getHunterCurrentFrame } from './hunterAnimation';

const MAX_SHADOWS_PER_ENTITY = 2;
/** Force en dessous de laquelle une ombre s'estompe (fondu, au lieu de disparaître d'un coup) */
const SHADOW_FADE_WEIGHT = 0.12;
/** Écart relatif de force sur lequel deux ombres qui échangent leur place se fondent (0.35 = 35 %) */
const SHADOW_SWAP_BAND = 0.35;
/** Poids de l'ombre du soleil direct (faisceau d'une fenêtre), comparé à une lampe proche (~0.5 à 1) */
const SUN_SHADOW_WEIGHT = 3;

/** Flou des bords de l'ombre, en pixels de l'image d'origine (par passe ; 3 passes ~ flou gaussien) */
const SHADOW_BLUR_RADIUS = 2;
const SHADOW_BLUR_PASSES = 3;
/** Marge autour de la silhouette pour que le flou ne soit pas coupé */
const SHADOW_PAD = SHADOW_BLUR_RADIUS * SHADOW_BLUR_PASSES;
/** Opacité de l'ombre à son extrémité (1 au pied de l'objet) : l'ombre s'estompe en s'éloignant */
const SHADOW_FAR_ALPHA = 0.3;

interface SoftSilhouette {
    canvas: HTMLCanvasElement;
    pad: number;
}

/**
 * Cache des ombres douces, une par image (ou par frame d'animation du Hunter) : silhouette sombre,
 * bords flous et opacité qui diminue du pied vers l'extrémité. Calculé une seule fois en JavaScript
 * (ctx.filter n'existe pas sur Safari), puis simplement recopié à chaque image.
 */
const silhouetteCache = new Map<string, SoftSilhouette>();

/** Flou en boîte séparable (somme glissante) sur un tableau d'opacités */
function boxBlurAlpha(alpha: Float32Array, tmp: Float32Array, w: number, h: number, radius: number): void {
    const size = radius * 2 + 1;
    for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += alpha[row + Math.min(w - 1, Math.max(0, k))];
        for (let x = 0; x < w; x++) {
            tmp[row + x] = sum / size;
            sum += alpha[row + Math.min(w - 1, x + radius + 1)] - alpha[row + Math.max(0, x - radius)];
        }
    }
    for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
        for (let y = 0; y < h; y++) {
            alpha[y * w + x] = sum / size;
            sum += tmp[Math.min(h - 1, y + radius + 1) * w + x] - tmp[Math.max(0, y - radius) * w + x];
        }
    }
}

function getSoftSilhouette(
    cacheKey: string,
    img: HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number
): SoftSilhouette | null {
    if (!img.complete || img.naturalWidth === 0 || sw <= 0 || sh <= 0) return null;
    const key = `${cacheKey}@${sx},${sy},${sw},${sh}`;
    const cached = silhouetteCache.get(key);
    if (cached) return cached;

    const pad = SHADOW_PAD;
    const w = sw + pad * 2;
    const h = sh + pad * 2;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const sCtx = canvas.getContext('2d');
    if (!sCtx) return null;
    sCtx.drawImage(img, sx, sy, sw, sh, pad, pad, sw, sh);

    const image = sCtx.getImageData(0, 0, w, h);
    const data = image.data;
    const alpha = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) alpha[i] = data[i * 4 + 3];
    const tmp = new Float32Array(w * h);
    for (let pass = 0; pass < SHADOW_BLUR_PASSES; pass++) boxBlurAlpha(alpha, tmp, w, h, SHADOW_BLUR_RADIUS);

    for (let y = 0; y < h; y++) {
        // Pied de l'objet = bas de l'image : pleine opacité ; haut de l'image = extrémité de l'ombre
        const t = Math.min(1, Math.max(0, (y - pad) / sh));
        const fade = SHADOW_FAR_ALPHA + (1 - SHADOW_FAR_ALPHA) * t;
        for (let x = 0; x < w; x++) {
            const i = y * w + x;
            data[i * 4] = 6;
            data[i * 4 + 1] = 9;
            data[i * 4 + 2] = 22;
            data[i * 4 + 3] = alpha[i] * fade;
        }
    }
    sCtx.putImageData(image, 0, 0);

    const soft = { canvas, pad };
    silhouetteCache.set(key, soft);
    return soft;
}

/** Opacité de l'ombre de contact sous chaque objet */
const CONTACT_SHADOW_ALPHA = 0.38;

function drawContactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, alpha: number): void {
    if (alpha <= 0.01) return;
    const ry = Math.max(3, rx * 0.3);
    ctx.save();
    ctx.translate(x, y - ry * 0.3);
    ctx.scale(rx, ry);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, `rgba(6, 9, 22, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(6, 9, 22, ${(alpha * 0.6).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(6, 9, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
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
            // Sol libre, sauf la rangée collée sous un mur : c'est le bas de la façade (plinthe),
            // une ombre posée dessus monterait sur le mur
            const isFloor = c <= maxCol && grid.solid[r * grid.width + c] === 0
                && !(r > 0 && grid.solid[(r - 1) * grid.width + c] === 1);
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
    /** Fondu de l'ombre (0..1) : apparition / disparition douce */
    fade: number;
}

/**
 * Dessine les ombres projetées de tous les personnages (y compris Hunter animé) et props
 * strictement sur le sol. À appeler juste AVANT characters.forEach(c => drawCharacter(...)).
 */
export function drawProjectedShadows(
    ctx: CanvasRenderingContext2D,
    characters: RenderableCharacter[],
    propImages: Map<string, HTMLImageElement>,
    lighting: LightingSystem,
    hunterSprites?: HunterSprites,
    emoteImages?: Map<string, HTMLImageElement>,
    viewport?: Rectangle
): void {
    const sources = lighting.getSources();
    const wallGrid = lighting.getWallGrid();
    const nightFactor = lighting.getNightFactor();
    const sun = lighting.getSunShadow();
    if (sources.length === 0 || characters.length === 0) return;

    const ambientWeight = 0.32 + (1 - nightFactor) * 0.95;
    const now = Date.now();

    ctx.save();
    if (wallGrid) {
        clipToFloorTiles(ctx, wallGrid, viewport);
    }

    for (const c of characters) {
        // Propriété Tiled "ombre" décochée : sur l'objet posé (décor seul) ou sur l'image (décor et joueur transformé)
        if (c.noShadow || (!c.hunterAnim && c.prop.variants?.[c.variantIndex]?.noShadow)) continue;
        const spriteAlpha = c.alpha ?? 1;
        if (spriteAlpha <= 0.05) continue;

        const radius = c.hunterAnim ? HUNTER_HITBOX_RADIUS : (c.prop.hitboxRadius || 10);
        const footX = c.x;
        const footY = c.y + radius;

        // 0. Ombre de contact : petite ombre douce sous l'objet, de jour comme de nuit (seule ombre
        //    loin des fenêtres et des lampes)
        const baseW = c.hunterAnim ? radius * 2 : (c.prop.variants?.[c.variantIndex]?.width || c.prop.width || 32);
        drawContactShadow(ctx, footX, footY, Math.max(radius, baseW * 0.42), CONTACT_SHADOW_ALPHA * spriteAlpha);

        // 1. Collecte des lumières actives qui éclairent réellement cette entité
        const contributors: ShadowContributor[] = [];
        for (const src of sources) {
            // Même force que la lumière affichée au sol (avant : 0.65 + 0.35n pour les lampes, d'où
            // des ombres de lampes en plein jour alors que leur lumière était presque invisible)
            const strength = getLightStrength(src, nightFactor);

            if (strength <= 0.001) continue; // Les ombres faibles s'estompent plus bas (pas de seuil brutal)

            const dx = footX - src.x;
            const dy = footY - src.y;
            const maxRange = src.radius * 1.15;
            const distSq = dx * dx + dy * dy;
            if (distSq > maxRange * maxRange || distSq < 16) continue;

            const dist = Math.sqrt(distSq);
            // Ombre seulement si le pied est dans la zone que cette source éclaire vraiment
            // (murs et anti_light compris, exactement la zone dessinée par l'éclairage)
            const polygon = lighting.getLightPolygon(src);
            if (polygon && !isPointInPolygon(polygon, footX, footY)) continue;

            const falloff = Math.pow(1 - dist / maxRange, 1.25);
            const weight = strength * falloff;
            if (weight <= 0.001) continue;

            contributors.push({ dx, dy, dist, radius: src.radius, weight, fade: 1 });
        }

        // Soleil direct : seulement dans le faisceau d'une fenêtre face au soleil. Ombre marquée, dans
        // le sens des rayons (qui tournent avec l'heure), plus longue quand le soleil est bas.
        // Les autres fenêtres donnent la lumière du ciel : ombre légère à l'opposé de la fenêtre
        // (boucle sur les sources ci-dessus). Loin des fenêtres : ombre de contact seule.
        if (sun) {
            const direct = lighting.getDirectSunAt(footX, footY);
            if (direct > 0.01) {
                const dist = 0.4 + 0.6 * sun.length; // lengthFactor = 0.35 + 0.5 x dist
                contributors.push({ dx: sun.ux * dist, dy: sun.uy * dist, dist, radius: 1, weight: SUN_SHADOW_WEIGHT * sun.strength * direct, fade: 1 });
            }
        }

        if (contributors.length === 0) continue;

        // Toutes les sources comptent dans la lumière totale (avant : seulement les 2 gardées, et la
        // lumière totale sautait quand une source entrait ou sortait du lot)
        let totalLight = ambientWeight;
        for (const item of contributors) totalLight += item.weight;

        // Ombre faible : elle apparaît / disparaît en fondu selon sa force, sans seuil
        for (const item of contributors) item.fade = smoothstep(item.weight / SHADOW_FADE_WEIGHT);

        if (contributors.length > MAX_SHADOWS_PER_ENTITY) {
            // Seules les 2 ombres les plus fortes sont dessinées. Pour qu'aucune n'apparaisse ou ne
            // disparaisse d'un coup quand l'ordre change (le soleil baisse, les lampes montent),
            // une ombre gardée s'efface à mesure que la première écartée la rattrape.
            contributors.sort((a, b) => b.weight - a.weight);
            const firstLeftOut = contributors[MAX_SHADOWS_PER_ENTITY].weight;
            contributors.length = MAX_SHADOWS_PER_ENTITY;
            for (const item of contributors) {
                item.fade *= smoothstep((item.weight - firstLeftOut) / (SHADOW_SWAP_BAND * item.weight));
            }
        }

        // 2. Récupère la silhouette PNG (frame animée pour le Hunter, ou sprite du Prop)
        let silhouette: SoftSilhouette | null = null;
        let sx = 0;
        let sy = 0;
        let sw = 0;
        let sh = 0;
        let drawW = 0;
        let drawH = 0;

        if (c.hunterAnim && hunterSprites) {
            const frame = hunterSprites ? getHunterCurrentFrame(hunterSprites, c.hunterAnim, now, emoteImages) : null;
            if (frame) {
                sx = frame.sx;
                sy = frame.sy;
                sw = frame.sw;
                sh = frame.sh;
                silhouette = getSoftSilhouette(frame.cacheKey, frame.sheet, sx, sy, sw, sh);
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
                sw = propImg.naturalWidth;
                sh = propImg.naturalHeight;
                silhouette = getSoftSilhouette(assetPath, propImg, 0, 0, sw, sh);
            }
        }

        // 3. Projection de chaque ombre au sol
        for (const item of contributors) {
            const rawOpacity = (item.weight / totalLight) * (0.58 + 0.32 * nightFactor);
            const opacity = Math.min(0.52, rawOpacity) * spriteAlpha * item.fade;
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
                // La silhouette douce a une marge (flou) : on l'agrandit d'autant, à la même échelle
                const padX = silhouette.pad * (drawW / sw);
                const padY = silhouette.pad * (drawH / sh);
                ctx.drawImage(silhouette.canvas, -drawW / 2 - padX, -drawH - padY, drawW + padX * 2, drawH + padY * 2);
            } else {
                const angle = Math.atan2(uy, ux);
                const shadowLen = 22 * lengthFactor + 10;
                ctx.rotate(angle);
                // Ombre ovale de secours (image pas encore chargée) : bord estompé, pas de cassure nette
                ctx.translate(shadowLen * 0.5, 0);
                ctx.scale(shadowLen * 0.65, radius * 0.85);
                const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
                grad.addColorStop(0, 'rgba(6, 9, 22, 1)');
                grad.addColorStop(0.6, 'rgba(6, 9, 22, 0.7)');
                grad.addColorStop(1, 'rgba(6, 9, 22, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(0, 0, 1, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.restore();
        }
    }

    ctx.restore();
}
