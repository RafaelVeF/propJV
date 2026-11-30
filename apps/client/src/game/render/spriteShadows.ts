import { HUNTER_HITBOX_RADIUS } from '@prop-hunt/shared';
import type { LightSource, LightWallGrid } from '../map/lightParser';
import type { RenderableCharacter } from './characterRenderer';

const MAX_SHADOWS_PER_ENTITY = 3;

/** Cache des silhouettes sombres générées depuis les PNG (1 génération par sprite) */
const silhouetteCache = new Map<string, HTMLCanvasElement>();

function getSilhouette(assetPath: string, img: HTMLImageElement): HTMLCanvasElement | null {
    if (!img.complete || img.naturalWidth === 0) return null;
    const cached = silhouetteCache.get(assetPath);
    if (cached) return cached;

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const sCtx = canvas.getContext('2d');
    if (!sCtx) return null;

    sCtx.drawImage(img, 0, 0);
    sCtx.globalCompositeOperation = 'source-in';
    sCtx.fillStyle = '#060916'; // Bleu-noir très sombre (plus naturel que le noir pur)
    sCtx.fillRect(0, 0, canvas.width, canvas.height);

    silhouetteCache.set(assetPath, canvas);
    return canvas;
}

/** Vérifie rapidement qu'aucun mur ne sépare la lumière de l'objet */
function hasLineOfSight(
    lx: number,
    ly: number,
    tx: number,
    ty: number,
    grid: LightWallGrid | null
): boolean {
    if (!grid) return true;
    const dx = tx - lx;
    const dy = ty - ly;
    const dist = Math.hypot(dx, dy);
    if (dist < grid.tileW) return true;

    const startCol = Math.floor(lx / grid.tileW);
    const startRow = Math.floor(ly / grid.tileH);
    const steps = Math.ceil(dist / 16);

    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const col = Math.floor((lx + dx * t) / grid.tileW);
        const row = Math.floor((ly + dy * t) / grid.tileH);
        // Ignore la tuile de départ (applique posée sur un mur nord)
        if (col === startCol && row === startRow) continue;
        if (col < 0 || row < 0 || col >= grid.width || row >= grid.height) return false;
        if (grid.solid[row * grid.width + col] === 1) return false;
    }
    return true;
}

interface ShadowContributor {
    dx: number;
    dy: number;
    dist: number;
    radius: number;
    weight: number;
}

/**
 * Dessine les ombres projetées de tous les personnages et props au sol.
 * À appeler juste AVANT characters.forEach(c => drawCharacter(...)).
 */
export function drawProjectedShadows(
    ctx: CanvasRenderingContext2D,
    characters: RenderableCharacter[],
    propImages: Map<string, HTMLImageElement>,
    sources: LightSource[],
    wallGrid: LightWallGrid | null,
    nightFactor: number
): void {
    if (sources.length === 0 || characters.length === 0) return;

    // Ambiance plus forte le jour = ombres plus douces ; nuit = ombres plus marquées
    const ambientWeight = 0.32 + (1 - nightFactor) * 0.95;

    for (const c of characters) {
        const spriteAlpha = c.alpha ?? 1;
        if (spriteAlpha <= 0.05) continue;

        const radius = c.hunterAnim ? HUNTER_HITBOX_RADIUS : (c.prop.hitboxRadius || 10);
        const footX = c.x;
        const footY = c.y + radius;

        // 1. Collecte des lumières actives qui éclairent réellement cet objet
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

        // Garde les 3 sources les plus influentes
        if (contributors.length > MAX_SHADOWS_PER_ENTITY) {
            contributors.sort((a, b) => b.weight - a.weight);
            contributors.length = MAX_SHADOWS_PER_ENTITY;
        }

        // 2. Atténuation physique multi-lumières : chaque ombre est divisée par l'éclairement total
        let totalLight = ambientWeight;
        for (const item of contributors) totalLight += item.weight;

        // Récupère la silhouette PNG pour les props/décor
        const variant = c.prop.variants?.[c.variantIndex] ?? c.prop.variants?.[0];
        const assetPath = variant?.assetPath || c.prop.assetPath;
        const bodyW = variant?.width || c.prop.width || 32;
        const bodyH = variant?.height || c.prop.height || 32;
        const propImg = (!c.hunterAnim && assetPath) ? propImages.get(assetPath) : undefined;
        const silhouette = (propImg && assetPath) ? getSilhouette(assetPath, propImg) : null;

        // 3. Projection de chaque ombre
        for (const item of contributors) {
            const rawOpacity = (item.weight / totalLight) * (0.58 + 0.32 * nightFactor);
            const opacity = Math.min(0.52, rawOpacity) * spriteAlpha;
            if (opacity <= 0.025) continue;

            const ux = item.dx / item.dist;
            const uy = item.dy / item.dist;
            // Plus on s'éloigne de la lampe, plus l'ombre s'allonge
            const lengthFactor = Math.max(0.35, Math.min(0.85, 0.35 + 0.5 * (item.dist / item.radius)));

            ctx.save();
            ctx.globalAlpha = opacity;
            ctx.translate(footX, footY);

            if (silhouette) {
                // Cisaillement + écrasement depuis les pieds : garde la forme exacte du PNG
                const skewX = -ux * lengthFactor;
                let scaleY = -uy * lengthFactor;
                // Évite qu'une ombre purement horizontale ne s'aplatisse en une ligne de 1px
                if (Math.abs(scaleY) < 0.22) scaleY = scaleY >= 0 ? 0.22 : -0.22;

                ctx.transform(1, 0, skewX, scaleY, 0, 0);
                ctx.imageSmoothingEnabled = true;
                ctx.drawImage(silhouette, -bodyW / 2, -bodyH, bodyW, bodyH);
            } else {
                // Ombre directionnelle douce pour les chasseurs / humains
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
}