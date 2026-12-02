import {
  DEFAULT_HUNTER_EMOTES,
  getHunterEmoteAssetPath,
  getHunterSkinFolder,
  type CharacterColorId,
  type CharacterHatId,
  type HunterEmoteDefinition
} from '@prop-hunt/shared';
import { HUNTER_SPRITE_SPECS } from '../game/render/hunterSpriteSpecs';
import { drawHatOnDuckFrame, drawHatOnHunterFrame } from '../game/render/hatOverlay';
import { getRecoloredSpriteSource } from '../game/render/paletteSwap';

export type PodiumCharacterMode = 'hunter' | 'duck';
export type PodiumGlowTheme = 'cyan' | 'purple' | 'gold' | 'coral' | 'red';

type DuckFacingKey = 'front' | 'right' | 'back' | 'left';
const DUCK_FACING_ORDER: DuckFacingKey[] = ['front', 'right', 'back', 'left'];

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
  initialMode?: PodiumCharacterMode;
  initialColor?: CharacterColorId;
  initialDroneColor?: CharacterColorId;
  initialHat?: CharacterHatId;
  showDrone?: boolean;
  glowColor?: PodiumGlowTheme;
  showFloorGrid?: boolean;
}

export class CharacterPodium {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private isRunning = false;
  private startTime = 0;

  // État du personnage sur le podium
  private classId = 1; // Compatibilité Boutique (1 = Hunter base, 3 = Black, 4 = Cowboy)
  private characterMode: PodiumCharacterMode = 'hunter';
  private colorId: CharacterColorId = 'base';
  private droneColorId: CharacterColorId = 'base';
  private hatId: CharacterHatId = 'none';
  private showCompanionDrone = false;
  private facing: 1 | -1 = 1; // Hunter : 1 = droite, -1 = gauche
  private duckFacingIdx = 0;   // Canard : 0=face, 1=droite, 2=dos, 3=gauche
  private activeEmoteDef: HunterEmoteDefinition | null = null;
  private emoteStartTime = 0;

  // Thème de couleur du podium
  private glowTheme: PodiumGlowTheme = 'purple';

  // Sprites Hunter (base + skins boutique legacy), Drone et Duck (base Prop)
  private skinSheets = new Map<string, { right: HTMLImageElement; left: HTMLImageElement }>();
  private emoteSheets = new Map<string, HTMLImageElement>();
  private duckSheets: Record<'front' | 'right' | 'back', HTMLImageElement>;
  private droneReadyImg: HTMLImageElement;

  constructor(options: PodiumOptions) {
    this.canvas = options.canvas;
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error("Impossible d'obtenir le contexte 2D pour le podium");
    }
    this.ctx = context;
    this.classId = options.initialClassId ?? 1;
    this.characterMode = options.initialMode ?? 'hunter';
    this.colorId = options.initialColor ?? 'base';
    this.droneColorId = options.initialDroneColor ?? 'base';
    this.hatId = options.initialHat ?? 'none';
    this.showCompanionDrone = options.showDrone ?? false;
    this.facing = options.initialFacing ?? 1;
    this.glowTheme = options.glowColor ?? 'purple';

    // Chargement des spritesheets Hunter
    ['Hunter', 'Black_Hunter', 'Cowboy_Hunter'].forEach((folder) => {
      this.skinSheets.set(folder, {
        right: loadSprite(`/assets/characters/${folder}/IdleHuntRight.png`),
        left: loadSprite(`/assets/characters/${folder}/IdleHuntLeft.png`)
      });
    });

    // Pré-chargement des émotes Hunter (uniquement dossiers legacy si présents)
    const legacySkinIds = [3, 4];
    DEFAULT_HUNTER_EMOTES.forEach((emote) => {
      if (!this.emoteSheets.has(emote.assetPath)) {
        this.emoteSheets.set(emote.assetPath, loadSprite(emote.assetPath));
      }
      if (emote.hasLegacySkinVariants) {
        legacySkinIds.forEach((skinId) => {
          const path = getHunterEmoteAssetPath(emote.assetPath, skinId);
          if (!this.emoteSheets.has(path)) {
            this.emoteSheets.set(path, loadSprite(path));
          }
        });
      }
    });

    // Chargement des spritesheets de repos du Canard et du Drone accompagnant
    this.duckSheets = {
      front: loadSprite('/assets/characters/Duck/frontStatic.png'),
      right: loadSprite('/assets/characters/Duck/rightStatic.png'),
      back: loadSprite('/assets/characters/Duck/backStatic.png')
    };
    this.droneReadyImg = loadSprite('/assets/drones/drone_ready.png');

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
      this.glowTheme = 'gold';
    } else {
      this.glowTheme = 'cyan';
    }
  }

  public setCharacterMode(mode: PodiumCharacterMode): void {
    this.characterMode = mode;
    if (mode === 'duck') {
      this.activeEmoteDef = null;
      this.glowTheme = 'cyan';
    } else {
      this.glowTheme = 'coral';
    }
  }

  public setColor(colorId: CharacterColorId): void {
    this.colorId = colorId;
  }

  public setDroneColor(colorId: CharacterColorId): void {
    this.droneColorId = colorId;
  }

  public setShowDrone(show: boolean): void {
    this.showCompanionDrone = show;
  }

  public setHat(hatId: CharacterHatId): void {
    this.hatId = hatId;
  }

  public setGlowTheme(theme: PodiumGlowTheme): void {
    this.glowTheme = theme;
  }

  public toggleFacing(step: 1 | -1 = 1): void {
    if (this.characterMode === 'duck') {
      const len = DUCK_FACING_ORDER.length;
      this.duckFacingIdx = (this.duckFacingIdx + step + len) % len;
    } else {
      this.facing = this.facing === 1 ? -1 : 1;
    }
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
    } else if (this.glowTheme === 'coral') {
      primaryColor = 'rgba(248, 113, 113,';
      secondaryColor = 'rgba(251, 146, 60,';
    } else if (this.glowTheme === 'red') {
      primaryColor = 'rgba(239, 68, 68,';
      secondaryColor = 'rgba(185, 28, 28,';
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
    } else if (this.glowTheme === 'coral') {
      strokeColor = '#fca5a5';
    } else if (this.glowTheme === 'red') {
      strokeColor = '#ef4444';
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

    // Mode Prop : Canard 32x32 recoloré en RAM (Méthode 2)
    if (this.characterMode === 'duck') {
      const dir = DUCK_FACING_ORDER[this.duckFacingIdx] ?? 'front';
      const rawSheet = dir === 'left' ? this.duckSheets.right : this.duckSheets[dir];
      if (isImageReady(rawSheet)) {
        const source = getRecoloredSpriteSource(rawSheet, 'duck', this.colorId);
        const frameCount = 4;
        const frameIndex = Math.floor(elapsed / 125) % frameCount;
        const fw = 32;
        const fh = 32;
        const scale = 4.6;
        const drawW = Math.round(fw * scale);
        const drawH = Math.round(fh * scale);
        const drawY = Math.round(cy - drawH + 14);

        if (dir === 'left') {
          ctx.translate(cx, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(source, frameIndex * fw, 0, fw, fh, -drawW / 2, drawY, drawW, drawH);
          drawHatOnDuckFrame(ctx, this.hatId, 'rightStatic', frameIndex, -drawW / 2, drawY, drawW, fw);
        } else {
          const drawX = Math.round(cx - drawW / 2);
          ctx.drawImage(source, frameIndex * fw, 0, fw, fh, drawX, drawY, drawW, drawH);
          drawHatOnDuckFrame(ctx, this.hatId, `${dir}Static`, frameIndex, drawX, drawY, drawW, fw);
        }
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(cx - 32, cy - 110, 64, 110);
      }
      ctx.restore();
      return;
    }

    // Mode Hunter : skin de base (ou boutique legacy pour Shop) + recolorisation Méthode 2
    const isColosse = this.classId === 2;
    const scale = 3.0;

    // 1. CAS A : Le Hunter joue une émote
    if (this.activeEmoteDef) {
      const skinEmotePath = getHunterEmoteAssetPath(this.activeEmoteDef.assetPath, this.classId);
      const skinEmoteImg = this.emoteSheets.get(skinEmotePath);
      const emoteImg = isImageReady(skinEmoteImg)
        ? skinEmoteImg
        : this.emoteSheets.get(this.activeEmoteDef.assetPath);
      if (isImageReady(emoteImg)) {
        const source = getRecoloredSpriteSource(emoteImg, 'hunter', this.colorId);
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
        const drawY = Math.round(cy - drawH + 12);

        if (isColosse) {
          ctx.shadowColor = '#fbbf24';
          ctx.shadowBlur = 18;
        }

        ctx.drawImage(source, col * fw, row * fh, fw, fh, drawX, drawY, drawW, drawH);
        drawHatOnHunterFrame(ctx, this.hatId, this.activeEmoteDef.id, frameIndex, drawX, drawY, drawW, fw);
        ctx.restore();
        return;
      }
    }

    // 2. CAS B : Le Hunter est en Idle
    const folder = getHunterSkinFolder(this.classId);
    const sheets = this.skinSheets.get(folder) ?? this.skinSheets.get('Hunter');
    const idleSheet = sheets ? (this.facing === 1 ? sheets.right : sheets.left) : undefined;
    const idleKey = this.facing === 1 ? 'idle_right' : 'idle_left';
    const spec = HUNTER_SPRITE_SPECS[idleKey];

    if (isImageReady(idleSheet)) {
      const source = getRecoloredSpriteSource(idleSheet, 'hunter', this.colorId);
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

      if (isColosse) {
        ctx.shadowColor = '#fbbf24';
        ctx.shadowBlur = 20;
      }

      ctx.drawImage(source, col * fw, row * fh, fw, fh, drawX, drawY, drawW, drawH);
      drawHatOnHunterFrame(ctx, this.hatId, idleKey, frameIndex, drawX, drawY, drawW, fw);
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(cx - 30, cy - 120, 60, 120);
    }

    if (this.showCompanionDrone && isImageReady(this.droneReadyImg)) {
      const bob = Math.sin(elapsed * 0.0045) * 5;
      const droneSource = getRecoloredSpriteSource(this.droneReadyImg, 'drone', this.droneColorId);
      const dSize = 72;
      const dx = Math.round(cx - 98);
      const dy = Math.round(cy - 148 + bob);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(dx + dSize / 2, cy - 12, 22, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(droneSource, dx, dy, dSize, dSize);
    }

    ctx.restore();
  }
}
