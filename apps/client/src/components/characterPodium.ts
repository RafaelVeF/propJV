import {
  DEFAULT_HUNTER_EMOTES,
  type HunterEmoteDefinition
} from '@prop-hunt/shared';
import { HUNTER_SPRITE_SPECS } from '../game/render/hunterSpriteSpecs';

// Cache global d'images pour éviter les rechargements réseau
const imageCache = new Map<string, HTMLImageElement>();

function loadSprite(src: string): HTMLImageElement {
  let img = imageCache.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    imageCache.set(src, img);
  }
  return img;
}

function isImageReady(img: HTMLImageElement | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

export interface PodiumOptions {
  canvas: HTMLCanvasElement;
  initialClassId?: number;
  initialFacing?: 1 | -1;
  glowColor?: string; // 'cyan' | 'purple' | 'gold'
  showFloorGrid?: boolean;
}

export class CharacterPodium {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private isRunning = false;
  private startTime = 0;

  // État du personnage sur le podium
  private classId = 1; // 1 = Recrue, 2 = Colosse
  private facing: 1 | -1 = 1; // 1 = regarde à droite, -1 = regarde à gauche
  private activeEmoteDef: HunterEmoteDefinition | null = null;
  private emoteStartTime = 0;

  // Effet bulle de dialogue pour les taunts
  private speechBubbleText: string | null = null;
  private speechBubbleExpire = 0;

  // Thème de couleur du podium (Façon Fortnite Rareté)
  private glowTheme: 'cyan' | 'purple' | 'gold' = 'purple';

  // Sprites
  private idleRightSheet: HTMLImageElement;
  private idleLeftSheet: HTMLImageElement;
  private emoteSheets = new Map<string, HTMLImageElement>();

  constructor(options: PodiumOptions) {
    this.canvas = options.canvas;
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error("Impossible d'obtenir le contexte 2D pour le podium");
    }
    this.ctx = context;
    this.classId = options.initialClassId ?? 1;
    this.facing = options.initialFacing ?? 1;
    this.glowTheme = (options.glowColor as any) ?? 'purple';

    // Chargement des spritesheets Seeker
    this.idleRightSheet = loadSprite(HUNTER_SPRITE_SPECS.idle_right.assetPath);
    this.idleLeftSheet = loadSprite(HUNTER_SPRITE_SPECS.idle_left.assetPath);

    // Pré-chargement des émotes
    DEFAULT_HUNTER_EMOTES.forEach((emote) => {
      this.emoteSheets.set(emote.id, loadSprite(emote.assetPath));
    });

    this.resizeCanvas();
    window.addEventListener('resize', this.onResize);
  }

  private onResize = () => {
    this.resizeCanvas();
  };

  public resizeCanvas(): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = rect.width > 0 ? rect.width : 320;
    const h = rect.height > 0 ? rect.height : 400;

    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  public setClass(classId: number): void {
    this.classId = classId;
    if (classId === 2) {
      this.glowTheme = 'gold'; // Colosse = Thème Légendaire Doré
    } else {
      this.glowTheme = 'cyan';
    }
  }

  public setGlowTheme(theme: 'cyan' | 'purple' | 'gold'): void {
    this.glowTheme = theme;
  }

  public toggleFacing(): void {
    this.facing = this.facing === 1 ? -1 : 1;
  }

  public setEmote(emoteId: string | null): void {
    if (!emoteId) {
      this.activeEmoteDef = null;
      return;
    }
    const def = DEFAULT_HUNTER_EMOTES.find((e) => e.id === emoteId);
    if (def) {
      this.activeEmoteDef = def;
      this.emoteStartTime = performance.now();
    } else {
      this.activeEmoteDef = null;
    }
  }

  public triggerTauntSpeech(text: string, durationMs = 2400): void {
    this.speechBubbleText = text;
    this.speechBubbleExpire = performance.now() + durationMs;
  }

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.startTime = performance.now();
    this.resizeCanvas();
    this.loop();
  }

  public stop(): void {
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.stop();
    window.removeEventListener('resize', this.onResize);
  }

  private loop = () => {
    if (!this.isRunning) return;
    this.render();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private render(): void {
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width > 0 ? rect.width : 320;
    const height = rect.height > 0 ? rect.height : 400;
    const now = performance.now();
    const elapsed = now - this.startTime;

    ctx.clearRect(0, 0, width, height);

    // Coordonnées du centre du piédestal
    const centerX = width / 2;
    const pedestalY = height * 0.78;
    const pedestalRadiusX = Math.min(width * 0.38, 120);
    const pedestalRadiusY = pedestalRadiusX * 0.34;

    // 1. Fond d'ambiance radial néon Fortnite
    this.drawAtmosphere(ctx, centerX, pedestalY, width, height, elapsed);

    // 2. Piédestal 3D Isométrique Fortnite
    this.drawPodiumPedestal(ctx, centerX, pedestalY, pedestalRadiusX, pedestalRadiusY, elapsed);

    // 3. Ombre portée sous le personnage
    this.drawCharacterShadow(ctx, centerX, pedestalY, pedestalRadiusX * 0.55);

    // 4. Dessin du personnage (Skin Seeker ou Danse/Emote)
    this.drawCharacter(ctx, centerX, pedestalY, elapsed);

    // 5. Bulle de réplique / Taunt (si active)
    if (this.speechBubbleText && now < this.speechBubbleExpire) {
      this.drawSpeechBubble(ctx, centerX, pedestalY - 180, this.speechBubbleText, elapsed);
    }
  }

  /**
   * Effet de halo radial et de particules montant du piédestal façon Fortnite
   */
  private drawAtmosphere(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    h: number,
    elapsed: number
  ): void {
    ctx.save();

    let primaryColor = 'rgba(56, 189, 248,'; // cyan
    let secondaryColor = 'rgba(170, 91, 240,'; // purple
    if (this.glowTheme === 'gold') {
      primaryColor = 'rgba(251, 191, 36,';
      secondaryColor = 'rgba(245, 158, 11,';
    } else if (this.glowTheme === 'purple') {
      primaryColor = 'rgba(170, 91, 240,';
      secondaryColor = 'rgba(56, 189, 248,';
    }

    // Gradient radial derrière le personnage
    const bgGrad = ctx.createRadialGradient(cx, cy - 70, 20, cx, cy - 70, Math.max(w, h) * 0.7);
    bgGrad.addColorStop(0, `${primaryColor} 0.18)`);
    bgGrad.addColorStop(0.5, `${secondaryColor} 0.08)`);
    bgGrad.addColorStop(1, 'rgba(10, 10, 15, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Faisceaux lumineux verticaux légers pulsant doucement
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * 0.002);
    ctx.fillStyle = `${primaryColor} ${0.04 + pulse * 0.04})`;
    ctx.beginPath();
    ctx.moveTo(cx - 30, cy);
    ctx.lineTo(cx - 60, 0);
    ctx.lineTo(cx + 60, 0);
    ctx.lineTo(cx + 30, cy);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  /**
   * Piédestal circulaire métallique avec contour néon
   */
  private drawPodiumPedestal(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    elapsed: number
  ): void {
    ctx.save();

    let strokeColor = '#38bdf8';
    if (this.glowTheme === 'gold') {
      strokeColor = '#fbbf24';
    } else if (this.glowTheme === 'purple') {
      strokeColor = '#aa5bf0';
    }

    // Cylindre inférieur (épaisseur du piédestal)
    const thickness = 14;
    ctx.fillStyle = 'rgba(15, 17, 26, 0.95)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + thickness, rx, ry, 0, 0, Math.PI);
    ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();

    // Bord inférieur
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy + thickness, rx, ry, 0, 0, Math.PI);
    ctx.stroke();

    // Surface supérieure du piédestal
    const surfGrad = ctx.createRadialGradient(cx, cy, 5, cx, cy, rx);
    surfGrad.addColorStop(0, 'rgba(30, 35, 55, 0.9)');
    surfGrad.addColorStop(0.8, 'rgba(18, 20, 32, 0.95)');
    surfGrad.addColorStop(1, 'rgba(12, 13, 20, 1)');

    ctx.fillStyle = surfGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Anneau lumineux interne (pulsant)
    const pulseAlpha = 0.6 + 0.4 * Math.sin(elapsed * 0.003);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = strokeColor;
    ctx.shadowBlur = 12 * pulseAlpha;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.92, ry * 0.92, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Deuxième cercle décoratif intérieur
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.6, ry * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawCharacterShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, rx * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawCharacter(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    elapsed: number
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // Facteur d'échelle uniforme (skins purement cosmétiques, aucun bonus de taille ou stats)
    const isColosse = this.classId === 2;
    const scale = 3.0;

    // 1. CAS A : Le personnage joue une émote (ex: Danse, Aura, Démon...)
    if (this.activeEmoteDef) {
      const emoteImg = this.emoteSheets.get(this.activeEmoteDef.id);
      if (isImageReady(emoteImg)) {
        const emoteElapsed = performance.now() - this.emoteStartTime;
        const fps = this.activeEmoteDef.fps ?? 10;
        const frameMs = 1000 / fps;
        const frameIndex = Math.floor(emoteElapsed / frameMs) % this.activeEmoteDef.frameCount;

        const cols = this.activeEmoteDef.cols ?? 4;
        const col = frameIndex % cols;
        const row = Math.floor(frameIndex / cols);

        const fw = this.activeEmoteDef.frameWidth;
        const fh = this.activeEmoteDef.frameHeight;
        const drawW = Math.round(fw * scale);
        const drawH = Math.round(fh * scale);
        const drawX = Math.round(cx - drawW / 2);
        const drawY = Math.round(cy - drawH + 12); // reposé sur le podium

        // Aura cosmétique dorée pour la tenue Colosse
        if (isColosse) {
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 18;
        }

        ctx.drawImage(emoteImg, col * fw, row * fh, fw, fh, drawX, drawY, drawW, drawH);
        ctx.restore();
        return;
      }
    }

    // 2. CAS B : Le personnage est en Idle (respiration vivante)
    const idleSheet = this.facing === 1 ? this.idleRightSheet : this.idleLeftSheet;
    const spec = this.facing === 1 ? HUNTER_SPRITE_SPECS.idle_right : HUNTER_SPRITE_SPECS.idle_left;

    if (isImageReady(idleSheet)) {
      const fps = spec.fps ?? 8;
      const frameMs = 1000 / fps;
      const frameIndex = Math.floor(elapsed / frameMs) % spec.frameCount;
      const col = frameIndex % spec.cols;
      const row = Math.floor(frameIndex / spec.cols);

      const fw = spec.frameWidth;
      const fh = spec.frameHeight;
      const drawW = Math.round(fw * scale);
      const drawH = Math.round(fh * scale);
      const drawX = Math.round(cx - drawW / 2);
      const drawY = Math.round(cy - drawH + 12);

      // Aura cosmétique dorée pour la tenue Colosse
      if (isColosse) {
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 20;
      }

      ctx.drawImage(idleSheet, col * fw, row * fh, fw, fh, drawX, drawY, drawW, drawH);
    } else {
      // Fallback silhouette de chargement
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(cx - 30, cy - 120, 60, 120);
    }

    ctx.restore();
  }

  /**
   * Bulle de dialogue façon BD / Onde sonore Fortnite au-dessus de la tête
   */
  private drawSpeechBubble(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    text: string,
    elapsed: number
  ): void {
    ctx.save();

    // Effet de rebond léger
    const bob = Math.sin(elapsed * 0.008) * 4;
    const y = cy + bob;

    ctx.font = 'bold 15px "Segoe UI", Roboto, sans-serif';
    const textMetrics = ctx.measureText(text);
    const textW = textMetrics.width;
    const bubbleW = Math.max(textW + 28, 90);
    const bubbleH = 34;
    const bubbleX = cx - bubbleW / 2;
    const bubbleY = y - bubbleH;

    // Ombre de la bulle
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 10;

    // Corps de la bulle arrondie
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(bubbleX, bubbleY, bubbleW, bubbleH, 8);
    ctx.fill();

    // Petite pointe de la bulle vers le bas
    ctx.beginPath();
    ctx.moveTo(cx - 6, bubbleY + bubbleH);
    ctx.lineTo(cx, bubbleY + bubbleH + 8);
    ctx.lineTo(cx + 6, bubbleY + bubbleH);
    ctx.closePath();
    ctx.fill();

    // Texte avec émoji
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, bubbleY + bubbleH / 2);

    ctx.restore();
  }
}
