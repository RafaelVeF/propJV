import type { CharacterColorId, CharacterHatId } from '@prop-hunt/shared';
import { drawHatOnDuckFrame } from './hatOverlay';
import { drawPaletteFinishOverlay, getRecoloredSpriteSource } from './paletteSwap';

/** Animation du personnage joueur dessiné dans les sources Aseprite propPlayer_*. */
type DuckAnimation =
  | 'frontMove' | 'frontStatic' | 'backMove' | 'backStatic' | 'leftMove' | 'rightMove' | 'rightStatic'
  | 'diagTopLeftMove' | 'diagTopRightMove' | 'diagBotLeftMove' | 'diagBotRightMove';

interface PlayerAnimationState {
  x: number;
  y: number;
  lastSeenAt: number;
  lastMovedAt: number;
  animationStartedAt: number;
  wasMoving: boolean;
  lastDirectionX: number;
  lastDirectionY: number;
}

const FRAME_SIZE = 32;
const DRAW_SIZE = 40;
const FRAME_COUNTS: Record<DuckAnimation, number> = {
  frontMove: 4,
  frontStatic: 4,
  backMove: 4,
  backStatic: 4,
  leftMove: 4,
  rightMove: 4,
  rightStatic: 4,
  diagTopLeftMove: 4,
  diagTopRightMove: 4,
  diagBotLeftMove: 4,
  diagBotRightMove: 4
};

// Cadences tirées des durées des images d'origine dans Aseprite.
const FRAME_DURATIONS: Record<DuckAnimation, number> = {
  frontMove: 125,
  frontStatic: 100,
  backMove: 125,
  backStatic: 100,
  leftMove: 100,
  rightMove: 100,
  rightStatic: 100,
  diagTopLeftMove: 125,
  diagTopRightMove: 125,
  diagBotLeftMove: 125,
  diagBotRightMove: 125
};

const assets: Record<DuckAnimation, string> = {
  frontMove: '/assets/characters/Duck/frontMove.png',
  frontStatic: '/assets/characters/Duck/frontStatic.png',
  backMove: '/assets/characters/Duck/backMove.png',
  backStatic: '/assets/characters/Duck/backStatic.png',
  leftMove: '/assets/characters/Duck/leftMove.png',
  rightMove: '/assets/characters/Duck/rightMove.png',
  rightStatic: '/assets/characters/Duck/rightStatic.png',
  diagTopLeftMove: '/assets/characters/Duck/diag-top-left.png',
  diagTopRightMove: '/assets/characters/Duck/diag-top-right.png',
  diagBotLeftMove: '/assets/characters/Duck/diag-bot-left.png',
  diagBotRightMove: '/assets/characters/Duck/diag-bot-right.png'
};

// Charge toutes les directions dès l'initialisation du client pour éviter que le rendu ne
// retombe temporairement sur le sprite de prop lors du premier changement de direction.
const images = new Map<DuckAnimation, HTMLImageElement>(
  (Object.entries(assets) as [DuckAnimation, string][]).map(([animation, src]) => {
    const image = new Image();
    image.src = src;
    return [animation, image];
  })
);
const states = new Map<string, PlayerAnimationState>();

function getImage(animation: DuckAnimation): HTMLImageElement {
  return images.get(animation)!;
}

function normalizedDirection(dx: number, dy: number): [number, number] {
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) return [0, 0];
  const nx = dx / length;
  const ny = dy / length;
  return [Math.abs(nx) > 0.3827 ? Math.sign(nx) : 0, Math.abs(ny) > 0.3827 ? Math.sign(ny) : 0];
}

function animationFor(directionX: number, directionY: number, moving: boolean): DuckAnimation {
  if (moving && directionX < 0 && directionY < 0) return 'diagTopLeftMove';
  if (moving && directionX > 0 && directionY < 0) return 'diagTopRightMove';
  if (moving && directionX < 0 && directionY > 0) return 'diagBotLeftMove';
  if (moving && directionX > 0 && directionY > 0) return 'diagBotRightMove';
  if (directionY < 0 && (directionX === 0 || Math.abs(directionY) >= Math.abs(directionX))) {
    return moving ? 'backMove' : 'backStatic';
  }
  if (directionY > 0 && (directionX === 0 || Math.abs(directionY) >= Math.abs(directionX))) {
    return moving ? 'frontMove' : 'frontStatic';
  }
  if (directionX < 0) return moving ? 'leftMove' : 'rightStatic';
  if (directionX > 0) return moving ? 'rightMove' : 'rightStatic';
  return directionY < 0 ? (moving ? 'backMove' : 'backStatic') : (moving ? 'frontMove' : 'frontStatic');
}

export function drawPlayerDuck(
  ctx: CanvasRenderingContext2D,
  characterId: string,
  x: number,
  y: number,
  radius: number,
  now: number,
  alpha: number,
  colorId: CharacterColorId = 'base',
  hatId: CharacterHatId = 'none'
): boolean {
  let state = states.get(characterId);
  if (!state) {
    state = {
      x, y, lastSeenAt: now, lastMovedAt: now, animationStartedAt: now,
      wasMoving: false, lastDirectionX: 0, lastDirectionY: 1
    };
    states.set(characterId, state);
  }

  const dx = x - state.x;
  const dy = y - state.y;
  const distance = Math.hypot(dx, dy);
  const movedThisFrame = distance > 0.15;
  if (movedThisFrame) {
    const [directionX, directionY] = normalizedDirection(dx, dy);
    if (directionX !== 0 || directionY !== 0) {
      const directionChanged = directionX !== state.lastDirectionX || directionY !== state.lastDirectionY;
      if (!state.wasMoving || directionChanged) state.animationStartedAt = now;
      state.lastDirectionX = directionX;
      state.lastDirectionY = directionY;
    }
    state.lastMovedAt = now;
  }
  state.x = x;
  state.y = y;
  state.lastSeenAt = now;

  // Libère les entrées des joueurs qui ont quitté la scène ou la partie.
  if (states.size > 128) {
    for (const [id, entry] of states) {
      if (now - entry.lastSeenAt > 10_000) states.delete(id);
    }
  }

  const moving = now - state.lastMovedAt < 180;
  state.wasMoving = moving;
  const animation = animationFor(state.lastDirectionX, state.lastDirectionY, moving);
  const image = getImage(animation);
  if (!image.complete || image.naturalWidth < FRAME_SIZE * FRAME_COUNTS[animation]) return false;

  const source = getRecoloredSpriteSource(image, 'duck', colorId);
  const frameDuration = FRAME_DURATIONS[animation];
  const frame = moving
    ? Math.floor(Math.max(0, now - state.animationStartedAt) / frameDuration) % FRAME_COUNTS[animation]
    : Math.floor(now / frameDuration) % FRAME_COUNTS[animation];
  const sourceX = frame * FRAME_SIZE;
  const drawX = x - DRAW_SIZE / 2;
  const drawY = y + radius - DRAW_SIZE + 1;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = false;
  if (!moving && state.lastDirectionX < 0 && state.lastDirectionY === 0) {
    // Il n'existe pas de feuille d'attente gauche : miroir de la pose droite.
    ctx.translate(x, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, sourceX, 0, FRAME_SIZE, FRAME_SIZE, -DRAW_SIZE / 2, drawY, DRAW_SIZE, DRAW_SIZE);
    drawPaletteFinishOverlay(ctx, source, sourceX, 0, FRAME_SIZE, FRAME_SIZE, -DRAW_SIZE / 2, drawY, DRAW_SIZE, DRAW_SIZE, colorId, now);
    drawHatOnDuckFrame(ctx, hatId, animation, frame, -DRAW_SIZE / 2, drawY, DRAW_SIZE, FRAME_SIZE);
  } else {
    ctx.drawImage(source, sourceX, 0, FRAME_SIZE, FRAME_SIZE, drawX, drawY, DRAW_SIZE, DRAW_SIZE);
    drawPaletteFinishOverlay(ctx, source, sourceX, 0, FRAME_SIZE, FRAME_SIZE, drawX, drawY, DRAW_SIZE, DRAW_SIZE, colorId, now);
    drawHatOnDuckFrame(ctx, hatId, animation, frame, drawX, drawY, DRAW_SIZE, FRAME_SIZE);
  }
  ctx.restore();
  return true;
}
