import type { Rectangle } from '@prop-hunt/shared';
import type { CollectibleDefinition, FlagMap } from './freeplayTypes.js';

/**
 * Musée des canards : un socle par objet de collection. La statue (image `trophy`, 32x64, socle
 * compris) apparaît dès que le canard est ramassé ; avant, seul le socle avec sa plaque est visible.
 *
 * Emplacements : par défaut ceux de freeplayContent.json, remplacés par les objets du calque Tiled
 * "Musee" s'il existe. Chaque objet est nommé d'après le canard qu'il accueille : son flag
 * ("duck_dore"), sa matière ("or") ou son nom ("Canard doré"). Le point de l'objet est le pied du socle
 * (pour un rectangle ou une image : le milieu du bord bas).
 */

/** Taille d'une statue dans le monde (image 32x64) */
const TROPHY_W = 32;
const TROPHY_H = 64;
/** Partie basse de l'image = socle avec sa plaque (affichée seule tant que le canard n'est pas trouvé) */
const PEDESTAL_SRC_Y = 36;
/** Pied de la statue : 2 px de marge transparente en bas de l'image */
const FOOT_MARGIN = 1;
/** Emprise au sol du socle (on ne peut pas marcher dessus) */
const PEDESTAL_COLLIDER_W = 26;
const PEDESTAL_COLLIDER_H = 10;
/** Distance à laquelle le nom de la statue s'affiche */
const LABEL_RADIUS = 60;

interface MaterialStyle {
    body: string;
    shade: string;
    light: string;
    beak: string;
}

/** Couleurs du dessin de secours (si l'image d'une statue ne charge pas) */
const MATERIALS: Record<string, MaterialStyle> = {
    fer: { body: '#8a8f98', shade: '#5d636c', light: '#c3c8cf', beak: '#6b7079' },
    bronze: { body: '#b0703c', shade: '#7f4e26', light: '#e0a46e', beak: '#8a5530' },
    argent: { body: '#c9d1da', shade: '#8f99a5', light: '#f4f7fa', beak: '#a8b2bd' },
    or: { body: '#e7b52c', shade: '#b07f12', light: '#ffe58a', beak: '#c98a12' },
    platine: { body: '#d9dde3', shade: '#a4aab4', light: '#ffffff', beak: '#b9bec7' },
    cristal: { body: '#93e1ff', shade: '#50aadc', light: '#f0fcff', beak: '#78c8f0' },
    diamant: { body: '#e9f6ff', shade: '#9fd3f5', light: '#ffffff', beak: '#c4e6fb' }
};

interface MuseumSlot {
    item: CollectibleDefinition;
    x: number;
    y: number;
    trophy: HTMLImageElement | null;
}

function normalize(raw: unknown): string {
    return String(raw ?? '')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .trim()
        .toLowerCase();
}

export class DuckMuseum {
    private readonly slots: MuseumSlot[];

    constructor(items: readonly CollectibleDefinition[]) {
        this.slots = items.map((item) => {
            let trophy: HTMLImageElement | null = null;
            if (item.trophy) {
                trophy = new Image();
                trophy.src = item.trophy;
            }
            return { item, x: item.pedestal.x, y: item.pedestal.y, trophy };
        });
    }

    /**
     * Lit le calque d'objets "Musee" (ou "Musée") de la carte Tiled et place chaque socle sur l'objet
     * qui porte le nom de son canard. Renvoie true si au moins un socle a été déplacé.
     */
    public applyTiledPlacements(mapData: unknown): boolean {
        const layers: unknown[] = [];
        const walk = (list: unknown) => {
            if (!Array.isArray(list)) return;
            for (const layer of list as Array<Record<string, unknown>>) {
                if (Array.isArray(layer.layers)) walk(layer.layers);
                else layers.push(layer);
            }
        };
        walk((mapData as { layers?: unknown })?.layers);
        const museumLayer = layers.find((l) => {
            const layer = l as { type?: string; name?: string };
            return layer.type === 'objectgroup' && normalize(layer.name) === 'musee';
        }) as { objects?: Array<Record<string, unknown>> } | undefined;
        if (!museumLayer?.objects) return false;

        let moved = false;
        for (const obj of museumLayer.objects) {
            const props = Array.isArray(obj.properties) ? (obj.properties as Array<{ name: string; value: unknown }>) : [];
            const keys = [obj.name, obj.type, obj.class, props.find((p) => normalize(p.name) === 'canard')?.value]
                .map(normalize)
                .filter(Boolean);
            const slot = this.slots.find((s) =>
                keys.some((k) => k === normalize(s.item.flag) || k === normalize(s.item.material) || k === normalize(s.item.name))
            );
            if (!slot) continue;
            const x = Number(obj.x) || 0;
            const y = Number(obj.y) || 0;
            const w = Number(obj.width) || 0;
            const h = Number(obj.height) || 0;
            if (obj.point || (w === 0 && h === 0)) {
                slot.x = x;
                slot.y = y;
            } else if (obj.gid !== undefined) {
                // Objet image : (x, y) est le coin bas-gauche
                slot.x = x + w / 2;
                slot.y = y;
            } else {
                slot.x = x + w / 2;
                slot.y = y + h;
            }
            moved = true;
        }
        if (moved) console.log('[TOUR] Emplacements des statues lus depuis le calque Tiled "Musee"');
        return moved;
    }

    /** Centre du musée (moyenne des socles), pour son point d'intérêt sur les plans */
    public getCenter(): { x: number; y: number } | null {
        if (this.slots.length === 0) return null;
        const x = this.slots.reduce((sum, s) => sum + s.x, 0) / this.slots.length;
        const y = this.slots.reduce((sum, s) => sum + s.y, 0) / this.slots.length;
        return { x, y: y - 24 };
    }

    /** Socles : on ne peut pas marcher dessus */
    public getColliders(): Rectangle[] {
        return this.slots.map((s) => ({
            x: s.x - PEDESTAL_COLLIDER_W / 2,
            y: s.y - PEDESTAL_COLLIDER_H,
            width: PEDESTAL_COLLIDER_W,
            height: PEDESTAL_COLLIDER_H
        }));
    }

    /** Un élément par socle, à trier en profondeur avec le décor, le visiteur et les PNJ */
    public getDrawables(ctx: CanvasRenderingContext2D, flags: Readonly<FlagMap>, elapsedSec: number): Array<{ y: number; draw: () => void }> {
        return this.slots.map((slot) => ({ y: slot.y, draw: () => this.drawSlot(ctx, slot, flags, elapsedSec) }));
    }

    private drawSlot(ctx: CanvasRenderingContext2D, slot: MuseumSlot, flags: Readonly<FlagMap>, elapsedSec: number): void {
        const found = Boolean(flags[slot.item.flag]);
        const left = Math.round(slot.x - TROPHY_W / 2);
        const top = Math.round(slot.y - TROPHY_H + FOOT_MARGIN);
        const img = slot.trophy;

        if (img?.complete && img.naturalWidth > 0) {
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            if (found) {
                ctx.drawImage(img, left, top, TROPHY_W, TROPHY_H);
            } else {
                // Socle seul, avec sa plaque : on devine quel canard manque
                const sh = TROPHY_H - PEDESTAL_SRC_Y;
                ctx.drawImage(img, 0, PEDESTAL_SRC_Y, TROPHY_W, sh, left, top + PEDESTAL_SRC_Y, TROPHY_W, sh);
                drawEmptyMark(ctx, slot.x, top + PEDESTAL_SRC_Y - 2, elapsedSec);
            }
            ctx.restore();
        } else {
            drawFallbackPedestal(ctx, slot.x, slot.y);
            if (found) drawDuckStatue(ctx, slot.x, slot.y - 13, slot.item.material);
            else drawEmptyMark(ctx, slot.x, slot.y - 16, elapsedSec);
        }
    }

    /** Nom de la statue la plus proche du joueur (au-dessus de tout le reste) */
    public drawLabels(ctx: CanvasRenderingContext2D, flags: Readonly<FlagMap>, playerX: number, playerY: number): void {
        let best: MuseumSlot | null = null;
        let bestDist = LABEL_RADIUS * LABEL_RADIUS;
        for (const slot of this.slots) {
            const d = (slot.x - playerX) ** 2 + (slot.y - playerY) ** 2;
            if (d < bestDist) {
                bestDist = d;
                best = slot;
            }
        }
        if (!best) return;
        const found = Boolean(flags[best.item.flag]);
        const text = found ? best.item.name : 'Socle vide : canard à trouver';
        ctx.save();
        ctx.font = '700 10.5px Outfit, sans-serif';
        const w = Math.ceil(ctx.measureText(text).width + 16);
        const x = Math.round(best.x - w / 2);
        const y = Math.round(best.y - TROPHY_H - 16);
        ctx.fillStyle = 'rgba(9, 13, 24, 0.92)';
        ctx.strokeStyle = found ? '#fbbf24' : 'rgba(148, 163, 184, 0.6)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(x, y, w, 20, 6);
        ctx.fill();
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = found ? '#fde68a' : '#cbd5e1';
        ctx.fillText(text, best.x, y + 10.5);
        ctx.restore();
    }
}

function drawEmptyMark(ctx: CanvasRenderingContext2D, x: number, bottomY: number, elapsedSec: number): void {
    const pulse = 0.35 + 0.2 * Math.sin(elapsedSec * 2.2 + x);
    ctx.save();
    ctx.font = '800 12px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = `rgba(203, 213, 225, ${pulse.toFixed(2)})`;
    ctx.fillText('?', x, bottomY);
    ctx.restore();
}

function drawFallbackPedestal(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.fillStyle = '#2a1d17';
    ctx.fillRect(x - 12, y - 14, 24, 14);
    ctx.fillStyle = '#5c463a';
    ctx.fillRect(x - 14, y - 15, 28, 3);
    ctx.restore();
}

/** Canard dessiné en code, si l'image de la statue est absente (pied en (x, baseY)) */
function drawDuckStatue(ctx: CanvasRenderingContext2D, x: number, baseY: number, material: string): void {
    const m = MATERIALS[material] ?? MATERIALS.or;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(baseY));
    ctx.fillStyle = m.shade;
    ctx.beginPath();
    ctx.ellipse(-1, -7, 10, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = m.body;
    ctx.beginPath();
    ctx.ellipse(-1, -8, 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(5, -17.5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = m.beak;
    ctx.beginPath();
    ctx.moveTo(9, -17);
    ctx.lineTo(14, -16);
    ctx.lineTo(9, -14.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(6, -19, 1.6, 1.6);
    ctx.fillStyle = m.light;
    ctx.fillRect(2, -21, 2, 1.5);
    ctx.restore();
}
