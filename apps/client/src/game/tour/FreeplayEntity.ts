import { HUNTER_HITBOX_RADIUS } from '@prop-hunt/shared';
import type { HunterSpriteKey, HunterSprites } from '../assets';
import {
    drawHunterSprite,
    HUNTER_BODY_HEIGHT,
    type HunterAnimState
} from '../render/hunterAnimation';
import type { EntityFacing, FlagMap, FreeplayEntityDefinition } from './freeplayTypes.js';

const DEFAULT_ENTITY_RADIUS = 88;
const PROMPT_FADE_SPEED = 7.5;

function facingToIdleKey(facing?: EntityFacing): HunterSpriteKey {
    switch (facing) {
        case 'NORTH':
            return 'idle_north';
        case 'EAST':
            return 'idle_right';
        case 'WEST':
        case 'SOUTH':
        default:
            return 'idle_left';
    }
}

export class FreeplayEntity {
    public readonly def: FreeplayEntityDefinition;
    public readonly position: { x: number; y: number };
    private readonly radiusSq: number;
    private readonly idleAnim: HunterAnimState;
    private spriteImg: HTMLImageElement | null = null;
    private spriteLoaded = false;
    private inRange = false;
    private hovered = false;
    private promptAlpha = 0;

    constructor(def: FreeplayEntityDefinition, index = 0) {
        this.def = def;
        this.position = { x: def.position.x, y: def.position.y };
        const radius =
            def.interactionRadius && def.interactionRadius > 0
                ? def.interactionRadius
                : DEFAULT_ENTITY_RADIUS;
        this.radiusSq = radius * radius;

        // Petit décalage d'animation pour éviter que tous les PNJ respirent en synchro parfaite
        this.idleAnim = {
            currentKey: facingToIdleKey(def.facing),
            animStartedAt: Date.now() - index * 270,
            lastDirX: def.facing === 'EAST' ? 1 : -1,
            lastDirY: def.facing === 'NORTH' ? -1 : 1,
            lastHorizontal: def.facing === 'EAST' ? 'right' : 'left'
        };

        if (def.sprite?.trim()) {
            const img = new Image();
            img.onload = () => {
                this.spriteLoaded = true;
            };
            img.onerror = () => {
                this.spriteLoaded = false;
            };
            img.src = def.sprite.trim();
            this.spriteImg = img;
        }
    }

    public isVisible(flags: Readonly<FlagMap>): boolean {
        const cond = this.def.hideIfFlags;
        if (!cond) return true;
        for (const [key, expected] of Object.entries(cond)) {
            const actual = flags[key];
            const matches = typeof expected === 'boolean' ? Boolean(actual) === expected : actual === expected;
            if (!matches) return true;
        }
        return false;
    }

    public setHovered(hovered: boolean): void {
        this.hovered = hovered;
    }

    public checkProximity(playerX: number, playerY: number): number | null {
        const dx = playerX - this.position.x;
        const dy = playerY - this.position.y;
        const distSq = dx * dx + dy * dy;
        this.inRange = distSq <= this.radiusSq;
        return this.inRange ? distSq : null;
    }

    public updatePromptFade(dtSec: number, isActivePrompt: boolean): void {
        const target = isActivePrompt || this.hovered ? 1 : 0;
        const step = dtSec * PROMPT_FADE_SPEED;
        if (this.promptAlpha < target) {
            this.promptAlpha = Math.min(1, this.promptAlpha + step);
        } else if (this.promptAlpha > target) {
            this.promptAlpha = Math.max(0, this.promptAlpha - step);
        }
    }

    public containsWorldPoint(worldX: number, worldY: number): boolean {
        const w = this.def.spriteSize?.width ?? (this.def.kind === 'npc' ? 34 : 36);
        const h = this.def.spriteSize?.height ?? (this.def.kind === 'npc' ? HUNTER_BODY_HEIGHT : 36);
        return (
            Math.abs(worldX - this.position.x) <= w * 0.65 &&
            worldY >= this.position.y - h &&
            worldY <= this.position.y + 12
        );
    }

    public drawGroundZone(ctx: CanvasRenderingContext2D, elapsedSec: number): void {
        const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 2.8);
        const rgb = this.def.kind === 'npc' ? '56, 189, 248' : '251, 191, 36';
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(
            this.position.x,
            this.position.y,
            14 + pulse * 2,
            7.5 + pulse * 1,
            0,
            0,
            Math.PI * 2
        );
        ctx.fillStyle = `rgba(${rgb}, 0.18)`;
        ctx.fill();
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = `rgba(${rgb}, 0.72)`;
        ctx.stroke();
        ctx.restore();
    }

    public drawBody(ctx: CanvasRenderingContext2D, hunterSprites: HunterSprites, nowMs: number): void {
        const { x, y } = this.position;

        if (this.def.kind === 'npc' && !this.def.sprite) {
            // Ombre au sol identique au joueur
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(x, y, HUNTER_HITBOX_RADIUS + 2, HUNTER_HITBOX_RADIUS * 0.5, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
            ctx.fill();
            ctx.restore();

            const drew = drawHunterSprite(ctx, hunterSprites, this.idleAnim, x, y, HUNTER_HITBOX_RADIUS, nowMs);
            if (drew) return;
        }

        const drawW = this.def.spriteSize?.width ?? (this.def.kind === 'npc' ? 32 : 34);
        const drawH = this.def.spriteSize?.height ?? (this.def.kind === 'npc' ? 48 : 34);

        ctx.save();
        if (this.spriteImg && this.spriteLoaded) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(this.spriteImg, x - drawW / 2, y - drawH + 6, drawW, drawH);
        } else {
            const color = this.def.kind === 'npc' ? '#38bdf8' : '#fbbf24';
            ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(x - drawW / 2, y - drawH + 6, drawW, drawH - 4, 8);
            ctx.fill();
            ctx.stroke();

            ctx.font = '800 11px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = color;
            ctx.fillText(this.def.kind === 'npc' ? 'PNJ' : 'OBJ', x, y - drawH / 2 + 4);
        }
        ctx.restore();
    }

    public drawFloatingPrompt(ctx: CanvasRenderingContext2D, elapsedSec: number): void {
        const drawH = this.def.spriteSize?.height ?? (this.def.kind === 'npc' ? HUNTER_BODY_HEIGHT : 34);

        // 1. Bulle d'ambiance cyclique (affichée quand le joueur n'a pas l'infobulle [E] ouverte par-dessus)
        if (this.def.ambientBubbles && this.def.ambientBubbles.lines.length > 0 && this.promptAlpha < 0.35) {
            const interval = this.def.ambientBubbles.intervalSec ?? 3.5;
            const offset = this.def.ambientBubbles.offsetSec ?? 0;
            const lines = this.def.ambientBubbles.lines;
            const t = elapsedSec + offset;
            if (t >= 0) {
                const idx = Math.floor(t / interval) % lines.length;
                const text = lines[idx]?.trim();
                if (text) {
                    this.drawAmbientBubble(ctx, this.position.x, this.position.y - drawH - 30, text, 1 - this.promptAlpha * 2.5);
                }
            }
        }

        // 2. Infobulle d'interaction [E]
        if (this.promptAlpha <= 0.01) return;
        const accent = this.def.kind === 'npc' ? '#38bdf8' : '#fbbf24';
        const label = this.def.name;
        const alpha = this.promptAlpha;
        const liftY = (1 - alpha) * 4;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '700 11.5px Outfit, sans-serif';
        const textW = ctx.measureText(label).width;
        const boxW = Math.ceil(7 + 18 + 7 + textW + 10);
        const boxH = 26;
        const boxX = Math.round(this.position.x - boxW / 2);
        const boxY = Math.round(this.position.y - drawH - 34 + liftY);

        ctx.fillStyle = 'rgba(9, 13, 24, 0.94)';
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
        ctx.beginPath();
        ctx.roundRect(boxX + 7, boxY + 4, 18, 18, 4);
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 10.5px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = accent;
        ctx.fillText('E', boxX + 16, boxY + 13.5);

        ctx.font = '700 11.5px Outfit, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(label, boxX + 32, boxY + 13.5);
        ctx.restore();
    }

    private drawAmbientBubble(
        ctx: CanvasRenderingContext2D,
        centerX: number,
        topY: number,
        text: string,
        alpha: number
    ): void {
        if (alpha <= 0.02) return;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.font = '600 10.5px Outfit, sans-serif';
        const textW = ctx.measureText(text).width;
        const padX = 9;
        const boxW = Math.ceil(textW + padX * 2);
        const boxH = 22;
        const boxX = Math.round(centerX - boxW / 2);
        const boxY = Math.round(topY);

        ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 8);
        ctx.fill();
        ctx.stroke();

        // Petite flèche vers la tête du PNJ
        ctx.beginPath();
        ctx.moveTo(centerX - 4, boxY + boxH);
        ctx.lineTo(centerX + 4, boxY + boxH);
        ctx.lineTo(centerX, boxY + boxH + 5);
        ctx.closePath();
        ctx.fill();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(text, centerX, boxY + boxH / 2 + 0.5);
        ctx.restore();
    }
}