import type { CharacterHatId } from '@prop-hunt/shared';

type AnchorPair = readonly [cx: number, topY: number];

const HAT_PALETTE: Record<string, readonly [number, number, number]> = {
  O: [20, 20, 25],
  H: [196, 136, 78],
  M: [154, 98, 52],
  S: [105, 62, 30],
  B: [58, 32, 20],
  G: [245, 198, 60]
};

const HUNTER_HAT_GRID_FRONT = [
  '.....OOO...OOO.....',
  '....OHHMOOOMHSO....',
  '....OHHMMMMMSSO....',
  '....OBBBBGBBBBO....',
  '.OOOOHHMMMMMSSOOOO.',
  'OHHHMMMMMMMMSSSSSSO',
  'OOOSSSSSSSSSSSSSOOO',
  '...OOOOOOOOOOOOO...'
];

const HUNTER_HAT_GRID_BACK = HUNTER_HAT_GRID_FRONT.map((row, idx) =>
  idx === 3 ? '....OBBBBBBBBBO....' : row
);

const DUCK_HAT_GRID_FRONT = [
  '.....OO...OO.....',
  '....OHMOOOMSO....',
  '....OBBBGBBBO....',
  '.OOOOHMMMMMSSOOO.',
  'OHHHHMMMMMMSSSSSO',
  'OOSSSSSSSSSSSSSOO',
  '...OOOOOOOOOOO...'
];

const DUCK_HAT_GRID_BACK = DUCK_HAT_GRID_FRONT.map((row, idx) =>
  idx === 2 ? row.replace('G', 'B') : row
);

function buildHatCanvas(grid: string[]): HTMLCanvasElement {
  const h = grid.length;
  const w = grid[0]?.length ?? 1;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = grid[y][x];
      const rgb = HAT_PALETTE[ch];
      if (rgb) {
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

const hatCanvasCache: Partial<{
  hunterFront: HTMLCanvasElement;
  hunterBack: HTMLCanvasElement;
  duckFront: HTMLCanvasElement;
  duckBack: HTMLCanvasElement;
}> = {};

export function getCowboyHatCanvas(species: 'hunter' | 'duck', isNorth = false): HTMLCanvasElement {
  if (species === 'hunter') {
    if (isNorth) return (hatCanvasCache.hunterBack ??= buildHatCanvas(HUNTER_HAT_GRID_BACK));
    return (hatCanvasCache.hunterFront ??= buildHatCanvas(HUNTER_HAT_GRID_FRONT));
  }
  if (isNorth) return (hatCanvasCache.duckBack ??= buildHatCanvas(DUCK_HAT_GRID_BACK));
  return (hatCanvasCache.duckFront ??= buildHatCanvas(DUCK_HAT_GRID_FRONT));
}

const HUNTER_ANCHORS: Record<string, { isNorth: boolean; frames: AnchorPair[] }> = {
  idle_right: {
    isNorth: false,
    frames: [[30, 7], [30, 7], [30, 7], [30, 8], [30, 7], [30, 6], [30, 6], [30, 7]]
  },
  idle_left: {
    isNorth: false,
    frames: [[32, 7], [32, 7], [32, 7], [32, 8], [32, 7], [32, 6], [32, 6], [32, 7]]
  },
  idle_north: {
    isNorth: true,
    frames: [[31, 5], [31, 5], [31, 4], [31, 3], [31, 2], [31, 1], [31, 2], [31, 4]]
  },
  move_s: {
    isNorth: false,
    frames: [[31, 17], [31, 16], [31, 15], [31, 15], [31, 16], [31, 17], [31, 17], [31, 17]]
  },
  move_n: {
    isNorth: true,
    frames: [[31, 6], [31, 8], [31, 4], [31, 5], [31, 8], [31, 9], [31, 5], [31, 3]]
  },
  move_e: {
    isNorth: false,
    frames: [[32, 8], [32, 7], [32, 8], [32, 8], [32, 8], [32, 7], [32, 8]]
  },
  move_w: {
    isNorth: false,
    frames: [[30, 8], [30, 7], [30, 8], [30, 8], [30, 8], [30, 7], [30, 8]]
  },
  move_se: {
    isNorth: false,
    frames: [[36, 8], [36, 9], [35, 9], [35, 10], [36, 10], [36, 11], [35, 10], [35, 9]]
  },
  move_sw: {
    isNorth: false,
    frames: [[26, 8], [26, 9], [27, 9], [27, 10], [26, 10], [26, 11], [27, 10], [27, 9]]
  },
  move_ne: {
    isNorth: true,
    frames: [[34, 8], [34, 8], [34, 6], [35, 7], [34, 9], [34, 7], [34, 5], [34, 6]]
  },
  move_nw: {
    isNorth: true,
    frames: [[28, 8], [28, 8], [28, 6], [28, 7], [28, 9], [28, 7], [28, 5], [28, 6]]
  },
  amazed: {
    isNorth: false,
    frames: [[32, 7], [32, 7], [32, 2], [32, 1], [32, 0], [32, 0], [30, 8]]
  },
  dance: {
    isNorth: false,
    frames: [
      [32, 7], [32, 7], [33, 6], [34, 5], [35, 4], [35, 5], [34, 6], [33, 7],
      [32, 7], [31, 7], [30, 6], [30, 3], [32, 1], [34, 4], [35, 7]
    ]
  },
  love: {
    isNorth: false,
    frames: [
      [42, 7], [38, 6], [35, 5], [35, 4], [35, 3], [35, 6], [35, 6], [34, 4],
      [27, 1], [42, 8], [42, 6], [42, 6], [42, 6], [42, 6], [42, 6]
    ]
  },
  aura: {
    isNorth: false,
    frames: [
      [46, 7], [46, 9], [46, 10], [46, 7], [46, 0], [46, 0], [46, 0], [46, 9],
      [46, 10], [46, 7], [46, 0], [46, 0], [46, 0]
    ]
  },
  devil: {
    isNorth: false,
    frames: [
      [32, 7], [32, 6], [32, 14], [34, 9], [31, 11], [32, 12], [32, 12], [32, 12],
      [32, 12], [32, 12], [32, 12], [32, 13], [32, 12], [32, 12], [32, 12]
    ]
  },
  ez: {
    isNorth: false,
    frames: [[32, 7], [32, 8], [32, 8], [32, 9], [32, 1], [32, 1], [32, 4]]
  }
};

const DUCK_ANCHORS: Record<string, { isNorth: boolean; frames: AnchorPair[] }> = {
  frontMove: { isNorth: false, frames: [[16, 1], [16, 2], [16, 2], [16, 2]] },
  backMove: { isNorth: true, frames: [[16, 1], [16, 2], [16, 2], [16, 2]] },
  rightMove: { isNorth: false, frames: [[15, 1], [15, 1], [15, 2], [16, 1]] },
  leftMove: { isNorth: false, frames: [[16, 1], [16, 1], [16, 2], [15, 1]] },
  diagBotRightMove: { isNorth: false, frames: [[15, 2], [15, 2], [15, 1], [15, 1]] },
  diagBotLeftMove: { isNorth: false, frames: [[16, 1], [16, 1], [16, 2], [16, 2]] },
  diagTopRightMove: { isNorth: true, frames: [[16, 2], [16, 2], [16, 2], [16, 2]] },
  diagTopLeftMove: { isNorth: true, frames: [[16, 2], [16, 2], [16, 2], [16, 2]] },
  frontStatic: { isNorth: false, frames: [[16, 1], [16, 2], [16, 3], [16, 3]] },
  rightStatic: { isNorth: false, frames: [[15, 1], [15, 2], [15, 3], [15, 2]] },
  backStatic: { isNorth: true, frames: [[16, 1], [16, 2], [16, 3], [16, 3]] }
};

function drawHatOverlay(
  ctx: CanvasRenderingContext2D,
  species: 'hunter' | 'duck',
  animKey: string,
  frameIndex: number,
  drawX: number,
  drawY: number,
  drawW: number,
  frameWidth: number
): void {
  const table = species === 'hunter' ? HUNTER_ANCHORS : DUCK_ANCHORS;
  const spec = table[animKey];
  if (!spec) return;

  const hat = getCowboyHatCanvas(species, spec.isNorth);
  const [cx, topY] = spec.frames[frameIndex % spec.frames.length] ?? spec.frames[0];
  const scale = drawW / frameWidth;
  const offX = species === 'hunter' ? -9 : -8;
  const offY = species === 'hunter' ? -5 : -4;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    hat,
    drawX + (cx + offX) * scale,
    drawY + (topY + offY) * scale,
    hat.width * scale,
    hat.height * scale
  );
  ctx.restore();
}

export function drawHatOnHunterFrame(
  ctx: CanvasRenderingContext2D,
  hatId: CharacterHatId | undefined,
  animKey: string,
  frameIndex: number,
  drawX: number,
  drawY: number,
  drawW: number,
  frameWidth: number
): void {
  if (!hatId || hatId === 'none') return;
  drawHatOverlay(ctx, 'hunter', animKey, frameIndex, drawX, drawY, drawW, frameWidth);
}

export function drawHatOnDuckFrame(
  ctx: CanvasRenderingContext2D,
  hatId: CharacterHatId | undefined,
  animKey: string,
  frameIndex: number,
  drawX: number,
  drawY: number,
  drawW: number,
  frameWidth = 32
): void {
  if (!hatId || hatId === 'none') return;
  drawHatOverlay(ctx, 'duck', animKey, frameIndex, drawX, drawY, drawW, frameWidth);
}
