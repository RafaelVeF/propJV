import type { ResolvedTourPoint, TourCoordinates, TourMarkerOverride } from './tourTypes.js';

const MARKER_FLOAT_OFFSET_Y = 38;
const MARKER_CLICK_HALF_SIZE = 24;
const PROMPT_FADE_SPEED = 7.5; // ~135ms fade in/out

export class InfoPoint {
  public readonly point: ResolvedTourPoint;
  public readonly position: TourCoordinates;
  public readonly displayLabel: string;
  public readonly isExtraMarker: boolean;

  private readonly titleOverride?: string;
  private readonly descriptionOverride?: string;
  private readonly radiusSq: number;
  private readonly phaseOffset: number;
  private visited = false;
  private inRange = false;
  private hovered = false;
  private promptAlpha = 0;
  private disposed = false;

  constructor(
    point: ResolvedTourPoint,
    position?: TourCoordinates,
    displayLabel?: string,
    isExtraMarker = false,
    phaseIndex = 0,
    titleOverride?: string,
    descriptionOverride?: string
  ) {
    this.point = point;
    this.position = position ? { x: position.x, y: position.y } : { ...point.position };
    this.displayLabel = displayLabel?.trim() || point.markerLabel || point.title;
    this.isExtraMarker = isExtraMarker;
    this.titleOverride = titleOverride?.trim() || undefined;
    this.descriptionOverride = descriptionOverride?.trim() || undefined;
    this.radiusSq = point.radius * point.radius;
    this.phaseOffset = point.order * 0.9 + phaseIndex * 0.45;
  }

  public getMarkerOverride(): TourMarkerOverride {
    return {
      roomLabel: this.displayLabel,
      ...(this.titleOverride ? { title: this.titleOverride } : {}),
      ...(this.descriptionOverride ? { description: this.descriptionOverride } : {})
    };
  }

  public syncStatus(visited: boolean, _isNextTarget = false): void {
    this.visited = visited;
  }

  public setHovered(hovered: boolean): void {
    this.hovered = hovered;
  }

  public isInRange(): boolean {
    return this.inRange;
  }

  /** Détection de proximité légère (distance au carré, sans Math.sqrt). */
  public checkProximity(playerX: number, playerY: number): number | null {
    if (this.disposed) return null;
    const dx = playerX - this.position.x;
    const dy = playerY - this.position.y;
    const distSq = dx * dx + dy * dy;
    this.inRange = distSq <= this.radiusSq;
    return this.inRange ? distSq : null;
  }

  /** Met à jour l'opacité douce de l'infobulle de proximité. */
  public updatePromptFade(dtSec: number, isActivePrompt: boolean): void {
    if (this.disposed) return;
    const target = isActivePrompt || this.hovered ? 1 : 0;
    const step = dtSec * PROMPT_FADE_SPEED;
    if (this.promptAlpha < target) {
      this.promptAlpha = Math.min(1, this.promptAlpha + step);
    } else if (this.promptAlpha > target) {
      this.promptAlpha = Math.max(0, this.promptAlpha - step);
    }
  }

  private getMarkerY(elapsedSec: number): number {
    const bob = this.visited ? 0 : Math.sin(elapsedSec * 2.8 + this.phaseOffset) * 3.2;
    return this.position.y - MARKER_FLOAT_OFFSET_Y + bob;
  }

  public containsWorldPoint(worldX: number, worldY: number, elapsedSec: number): boolean {
    if (this.disposed) return false;
    const { x, y } = this.position;
    const markerY = this.getMarkerY(elapsedSec);

    if (
      Math.abs(worldX - x) <= MARKER_CLICK_HALF_SIZE &&
      Math.abs(worldY - markerY) <= MARKER_CLICK_HALF_SIZE
    ) {
      return true;
    }

    const dx = worldX - x;
    const dy = worldY - y;
    return dx * dx + dy * dy <= 20 * 20;
  }

  /** Socle discret au sol (dessiné sous les personnages). */
  public drawGroundZone(ctx: CanvasRenderingContext2D, elapsedSec: number): void {
    if (this.disposed) return;
    const { x, y } = this.position;
    const pulse = this.visited ? 0 : 0.5 + 0.5 * Math.sin(elapsedSec * 3.0 + this.phaseOffset);

    const accentRgb = this.visited
      ? '74, 222, 128'
      : this.point.optional
      ? '251, 191, 36'
      : '168, 85, 247';

    ctx.save();

    ctx.beginPath();
    ctx.ellipse(x, y, 13 + pulse * 2.2, 7.5 + pulse * 1.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${accentRgb}, ${this.visited ? 0.1 : 0.22})`;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = `rgba(${accentRgb}, ${this.visited ? 0.38 : 0.78})`;
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Icône flottante + infobulle de proximité `[E] Nom de la salle` avec fade fluide.
   */
  public drawFloatingMarker(
    ctx: CanvasRenderingContext2D,
    elapsedSec: number,
    isActivePrompt: boolean
  ): void {
    if (this.disposed) return;
    const { x } = this.position;
    const markerY = this.getMarkerY(elapsedSec);

    const primaryColor = this.visited
      ? '#4ade80'
      : this.point.optional
      ? '#fbbf24'
      : '#c084fc';

    const radius = this.visited ? 10 : 12.5;
    const scale = isActivePrompt || this.hovered ? 1.1 : 1;

    ctx.save();
    ctx.globalAlpha = this.visited && !isActivePrompt && !this.hovered ? 0.7 : 1;
    ctx.translate(x, markerY);
    ctx.scale(scale, scale);

    if (!this.visited) {
      ctx.beginPath();
      ctx.moveTo(0, radius + 1);
      ctx.lineTo(0, radius + 9);
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = this.visited ? 'rgba(15, 23, 42, 0.84)' : 'rgba(11, 17, 32, 0.94)';
    ctx.fill();
    ctx.lineWidth = this.visited ? 1.6 : 2.0;
    ctx.strokeStyle = primaryColor;
    ctx.stroke();

    ctx.font = this.visited ? '800 11px Outfit, sans-serif' : '900 13px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = primaryColor;
    ctx.fillText(this.visited ? '✓' : this.point.optional ? '★' : 'i', 0, 0.5);

    ctx.restore();

    if (this.promptAlpha > 0.01) {
      this.drawProximityTooltip(ctx, x, markerY - (radius + 32), primaryColor);
    }
  }

  private drawProximityTooltip(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    topY: number,
    accentColor: string
  ): void {
    const alpha = this.promptAlpha;
    const liftY = (1 - alpha) * 4;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 11.5px Outfit, sans-serif';
    const nameWidth = ctx.measureText(this.displayLabel).width;

    const keySize = 18;
    const padLeft = 7;
    const padRight = 10;
    const gap = 7;
    const boxW = Math.ceil(padLeft + keySize + gap + nameWidth + padRight);
    const boxH = 26;
    const boxX = Math.round(centerX - boxW / 2);
    const boxY = Math.round(topY + liftY);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;

    ctx.fillStyle = 'rgba(9, 13, 24, 0.92)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 7);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.stroke();

    // Badge de touche [E] stylisé
    const keyX = boxX + padLeft;
    const keyY = boxY + (boxH - keySize) / 2;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(keyX, keyY, keySize, keySize, 4);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 10.5px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accentColor;
    ctx.fillText('E', keyX + keySize / 2, keyY + keySize / 2 + 0.5);

    // Nom exact de la salle (ex. TP 4, Secrétariat, Sanitaires)
    ctx.font = '700 11.5px Outfit, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(this.displayLabel, keyX + keySize + gap, boxY + boxH / 2 + 0.5);

    ctx.restore();
  }

  public destroy(): void {
    this.disposed = true;
    this.inRange = false;
    this.hovered = false;
    this.promptAlpha = 0;
  }
}
