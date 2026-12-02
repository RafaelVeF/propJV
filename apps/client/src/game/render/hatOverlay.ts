import type { CharacterHatId } from '@prop-hunt/shared';

type AnchorPair = readonly [cx: number, topY: number];
type HatKey = Exclude<CharacterHatId, 'none'>;

const HAT_PALETTE: Record<string, readonly [number, number, number]> = {
  // Contour noir
  O: [20, 20, 25],
  // Cuir Cowboy & Or
  H: [196, 136, 78],
  M: [154, 98, 52],
  S: [105, 62, 30],
  B: [58, 32, 20],
  G: [245, 198, 60],
  Y: [253, 224, 71],
  A: [217, 119, 6],
  // Couronne : gemmes rubis & saphir
  R: [239, 68, 68],
  C: [56, 189, 248],
  // Casquette cyber
  N: [30, 41, 59],
  K: [71, 85, 105],
  E: [15, 23, 42],
  // Chapeau sorcier indigo
  W: [99, 102, 241],
  I: [67, 56, 202],
  D: [49, 46, 129]
};

const HAT_GRIDS: Record<
  HatKey,
  {
    hunterFront: string[];
    hunterBack: string[];
    duckFront: string[];
    duckBack: string[];
    offXHunter: number;
    offYHunter: number;
    offXDuck: number;
    offYDuck: number;
    supportsFlip?: boolean;
  }
> = {
  cowboy: {
    hunterFront: [
      '.....OOO...OOO.....',
      '....OHHMOOOMHSO....',
      '....OHHMMMMMSSO....',
      '....OBBBBGBBBBO....',
      '.OOOOHHMMMMMSSOOOO.',
      'OHHHMMMMMMMMSSSSSSO',
      'OOOSSSSSSSSSSSSSOOO',
      '...OOOOOOOOOOOOO...'
    ],
    hunterBack: [
      '.....OOO...OOO.....',
      '....OHHMOOOMHSO....',
      '....OHHMMMMMSSO....',
      '....OBBBBBBBBBO....',
      '.OOOOHHMMMMMSSOOOO.',
      'OHHHMMMMMMMMSSSSSSO',
      'OOOSSSSSSSSSSSSSOOO',
      '...OOOOOOOOOOOOO...'
    ],
    duckFront: [
      '.....OO...OO.....',
      '....OHMOOOMSO....',
      '....OBBBGBBBO....',
      '.OOOOHMMMMMSSOOO.',
      'OHHHHMMMMMMSSSSSO',
      'OOSSSSSSSSSSSSSOO',
      '...OOOOOOOOOOO...'
    ],
    duckBack: [
      '.....OO...OO.....',
      '....OHMOOOMSO....',
      '....OBBBBBBBBO...',
      '.OOOOHMMMMMSSOOO.',
      'OHHHHMMMMMMSSSSSO',
      'OOSSSSSSSSSSSSSOO',
      '...OOOOOOOOOOO...'
    ],
    offXHunter: -9,
    offYHunter: -5,
    offXDuck: -8,
    offYDuck: -4
  },
  crown: {
    hunterFront: [
      '..OO...OOO...OO..',
      '.OYYO.OYYYO.OYYO.',
      '.OYYOOYYAYYOOYYO.',
      '.OYYAYRYCYRAYAYO.',
      '.OYYYYYYYYYYYYAO.',
      '.OAAAAAAAAAAAAAO.',
      '..OOOOOOOOOOOOO..'
    ],
    hunterBack: [
      '..OO...OOO...OO..',
      '.OYYO.OYYYO.OYYO.',
      '.OYYOOYYAYYOOYYO.',
      '.OYYAYYYYYYAYAYO.',
      '.OYYYYYYYYYYYYAO.',
      '.OAAAAAAAAAAAAAO.',
      '..OOOOOOOOOOOOO..'
    ],
    duckFront: [
      '.OO..OOO..OO.',
      'OYYOOYYYOYYYO',
      'OYYAYRCRAYAYO',
      'OYYYYYYYYYYAO',
      'OAAAAAAAAAAAO',
      '.OOOOOOOOOOO.'
    ],
    duckBack: [
      '.OO..OOO..OO.',
      'OYYOOYYYOYYYO',
      'OYYAYYYYYYAYO',
      'OYYYYYYYYYYAO',
      'OAAAAAAAAAAAO',
      '.OOOOOOOOOOO.'
    ],
    offXHunter: -8,
    offYHunter: -5,
    offXDuck: -6,
    offYDuck: -4
  },
  cap: {
    hunterFront: [
      '....OOOOOOOOOO....',
      '..OOKKKKKKKKKNO...',
      '.OKKKKCCKKKKKNNO..',
      '.OKKKKCCKKKKKNNOO.',
      '.ONNNNNNCEEEEEEEEO',
      '..OOOOOOEOOOOOOOO.'
    ],
    hunterBack: [
      '....OOOOOOOOOO....',
      '..OOKKKKKKKKKNO...',
      '.OKKKKKKKKKKKNNO..',
      '.ONNNNNNNCCCNNNNO.',
      '.ONNNNNNNNNNNNNO..',
      '..OOOOOOOOOOOOO...'
    ],
    duckFront: [
      '...OOOOOOOOO...',
      '.OOKKKKKKKKNO..',
      'OKKKCCKKKKKNNO.',
      'OKKKCCKKKKKNNOO',
      'ONNNNNCEEEEEEEO',
      '.OOOOOEOOOOOOO.'
    ],
    duckBack: [
      '...OOOOOOOOO...',
      '.OOKKKKKKKKNO..',
      'OKKKKKKKKKKNNO.',
      'ONNNNNCCNNNNNO.',
      '.OOOOOOOOOOOO..'
    ],
    offXHunter: -8,
    offYHunter: -4,
    offXDuck: -7,
    offYDuck: -4,
    supportsFlip: true
  },
  wizard: {
    hunterFront: [
      '........OOO........',
      '.......OWWIO.......',
      '......OWWWIO.......',
      '.....OWWWIIDO......',
      '....OWWWWIIDDO.....',
      '....OYYYGYYYYO.....',
      '.OOOOWWWIIIDDOOOOO.',
      'OWWWIIIIIIDDDDDDDDO',
      'OOODDDDDDDDDDDDDOOO',
      '...OOOOOOOOOOOOO...'
    ],
    hunterBack: [
      '........OOO........',
      '.......OWWIO.......',
      '......OWWWIO.......',
      '.....OWWWIIDO......',
      '....OWWWWIIDDO.....',
      '....OYYYYYYYYO.....',
      '.OOOOWWWIIIDDOOOOO.',
      'OWWWIIIIIIDDDDDDDDO',
      'OOODDDDDDDDDDDDDOOO',
      '...OOOOOOOOOOOOO...'
    ],
    duckFront: [
      '.......OOO.......',
      '......OWWIO......',
      '.....OWWWIDO.....',
      '....OYYGYYYYO....',
      '.OOOWWWIIIDDOOOO.',
      'OWWIIIIIIDDDDDDDO',
      'OODDDDDDDDDDDDDOO',
      '..OOOOOOOOOOOOO..'
    ],
    duckBack: [
      '.......OOO.......',
      '......OWWIO......',
      '.....OWWWIDO.....',
      '....OYYYYYYYO....',
      '.OOOWWWIIIDDOOOO.',
      'OWWIIIIIIDDDDDDDO',
      'OODDDDDDDDDDDDDOO',
      '..OOOOOOOOOOOOO..'
    ],
    offXHunter: -9,
    offYHunter: -8,
    offXDuck: -8,
    offYDuck: -6
  }
};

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

const hatCanvasCache = new Map<string, HTMLCanvasElement>();

export function getEquipmentHatCanvas(
  hatId: HatKey,
  species: 'hunter' | 'duck',
  isNorth = false
): HTMLCanvasElement {
  const cacheKey = `${hatId}:${species}:${isNorth ? 'back' : 'front'}`;
  const cached = hatCanvasCache.get(cacheKey);
  if (cached) return cached;

  const spec = HAT_GRIDS[hatId];
  const grid = species === 'hunter'
    ? (isNorth ? spec.hunterBack : spec.hunterFront)
    : (isNorth ? spec.duckBack : spec.duckFront);
  const built = buildHatCanvas(grid);
  hatCanvasCache.set(cacheKey, built);
  return built;
}

export function getCowboyHatCanvas(species: 'hunter' | 'duck', isNorth = false): HTMLCanvasElement {
  return getEquipmentHatCanvas('cowboy', species, isNorth);
}

interface AnchorSpec {
  isNorth: boolean;
  flipX?: boolean;
  northFrames?: number[];
  flipFrames?: number[];
  frames: AnchorPair[];
}

// Ancrages vérifiés pixel par pixel sur les spritesheets Hunter (centre tête X, sommet casque Y)
const HUNTER_ANCHORS: Record<string, AnchorSpec> = {
  idle_right: {
    isNorth: false,
    frames: [[31, 7], [31, 7], [31, 7], [31, 8], [31, 7], [31, 6], [31, 6], [31, 7]]
  },
  idle_left: {
    isNorth: false,
    flipX: true,
    frames: [[32, 7], [32, 7], [32, 7], [32, 8], [32, 7], [32, 6], [32, 6], [32, 7]]
  },
  idle_north: {
    isNorth: true,
    frames: [[32, 5], [32, 5], [32, 4], [32, 3], [32, 2], [32, 1], [32, 2], [32, 4]]
  },
  move_s: {
    isNorth: false,
    frames: [[30, 17], [30, 16], [32, 15], [33, 15], [33, 16], [33, 17], [32, 17], [30, 17]]
  },
  move_n: {
    isNorth: true,
    frames: [[32, 6], [32, 8], [32, 4], [32, 5], [32, 8], [32, 9], [32, 5], [32, 3]]
  },
  move_e: {
    isNorth: false,
    frames: [[33, 8], [33, 7], [33, 8], [33, 8], [33, 8], [33, 7], [33, 8]]
  },
  move_w: {
    isNorth: false,
    flipX: true,
    frames: [[30, 8], [30, 7], [30, 8], [30, 8], [30, 8], [30, 7], [30, 8]]
  },
  move_se: {
    isNorth: false,
    frames: [[36, 8], [36, 9], [35, 9], [35, 10], [36, 10], [36, 11], [35, 10], [35, 9]]
  },
  move_sw: {
    isNorth: false,
    flipX: true,
    frames: [[27, 8], [27, 9], [28, 9], [28, 10], [27, 10], [27, 11], [28, 10], [28, 9]]
  },
  move_ne: {
    isNorth: true,
    frames: [[35, 8], [34, 8], [35, 6], [35, 7], [35, 9], [35, 7], [35, 5], [35, 6]]
  },
  move_nw: {
    isNorth: true,
    flipX: true,
    frames: [[28, 8], [28, 8], [28, 6], [28, 7], [28, 9], [28, 7], [28, 5], [28, 6]]
  },
  amazed: {
    isNorth: false,
    frames: [[32, 7], [32, 7], [32, 2], [32, 1], [32, 0], [32, 0], [32, 8]]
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
      [42, 7], [42, 6], [42, 6], [36, 9], [42, 10], [40, 10], [42, 10], [42, 10],
      [42, 10], [42, 8], [42, 6], [42, 6], [48, 6], [42, 6], [42, 6]
    ]
  },
  aura: {
    isNorth: false,
    frames: [
      [46, 7], [46, 9], [46, 10], [46, 8], [44, 12], [42, 11], [44, 11], [46, 9],
      [46, 10], [45, 8], [47, 12], [50, 11], [48, 11]
    ]
  },
  devil: {
    isNorth: false,
    frames: [
      [32, 7], [32, 6], [32, 22], [34, 12], [32, 11], [32, 12], [32, 12], [32, 12],
      [32, 12], [32, 12], [32, 12], [32, 15], [32, 12], [32, 12], [32, 12]
    ]
  },
  ez: {
    isNorth: false,
    frames: [[32, 7], [32, 8], [32, 12], [32, 9], [32, 1], [32, 1], [32, 4]]
  },
  victory: {
    isNorth: false,
    frames: [[31, 7], [30, 14], [31, 0], [30, 12], [31, 7], [30, 13], [31, 0], [30, 14]]
  },
  spin: {
    isNorth: false,
    northFrames: [2, 6],
    flipFrames: [3, 7],
    frames: [[30, 17], [31, 6], [32, 3], [32, 6], [30, 16], [31, 5], [32, 2], [32, 6]]
  },
  charge: {
    isNorth: false,
    frames: [[31, 8], [31, 8], [31, 7], [31, 6], [30, 15], [30, 15], [30, 16], [30, 17]]
  }
};

const DUCK_ANCHORS: Record<string, AnchorSpec> = {
  frontMove: { isNorth: false, frames: [[16, 1], [16, 2], [16, 2], [16, 2]] },
  backMove: { isNorth: true, frames: [[16, 1], [16, 2], [16, 2], [16, 2]] },
  rightMove: { isNorth: false, frames: [[15, 1], [15, 1], [15, 2], [16, 1]] },
  leftMove: { isNorth: false, flipX: true, frames: [[16, 1], [16, 1], [16, 2], [15, 1]] },
  diagBotRightMove: { isNorth: false, frames: [[15, 2], [15, 2], [15, 1], [15, 1]] },
  diagBotLeftMove: { isNorth: false, flipX: true, frames: [[16, 1], [16, 1], [16, 2], [16, 2]] },
  diagTopRightMove: { isNorth: true, frames: [[16, 2], [16, 2], [16, 2], [16, 2]] },
  diagTopLeftMove: { isNorth: true, flipX: true, frames: [[16, 2], [16, 2], [16, 2], [16, 2]] },
  frontStatic: { isNorth: false, frames: [[16, 1], [16, 2], [16, 3], [16, 3]] },
  rightStatic: { isNorth: false, frames: [[15, 1], [15, 2], [15, 3], [15, 2]] },
  backStatic: { isNorth: true, frames: [[16, 1], [16, 2], [16, 3], [16, 3]] }
};

function drawHatOverlay(
  ctx: CanvasRenderingContext2D,
  hatId: HatKey,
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

  const idx = frameIndex % spec.frames.length;
  const isNorth = spec.northFrames ? spec.northFrames.includes(idx) : spec.isNorth;
  const hat = getEquipmentHatCanvas(hatId, species, isNorth);
  const gridSpec = HAT_GRIDS[hatId];
  const [cx, topY] = spec.frames[idx] ?? spec.frames[0];
  const scale = drawW / frameWidth;
  const offX = species === 'hunter' ? gridSpec.offXHunter : gridSpec.offXDuck;
  const offY = species === 'hunter' ? gridSpec.offYHunter : gridSpec.offYDuck;
  const shouldFlip = Boolean(gridSpec.supportsFlip && (spec.flipX || spec.flipFrames?.includes(idx)));

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (shouldFlip) {
    ctx.translate(drawX + (cx + 0.5) * scale, drawY + (topY + offY) * scale);
    ctx.scale(-1, 1);
    ctx.drawImage(hat, offX * scale, 0, hat.width * scale, hat.height * scale);
  } else {
    ctx.drawImage(
      hat,
      drawX + (cx + offX) * scale,
      drawY + (topY + offY) * scale,
      hat.width * scale,
      hat.height * scale
    );
  }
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
  drawHatOverlay(ctx, hatId, 'hunter', animKey, frameIndex, drawX, drawY, drawW, frameWidth);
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
  drawHatOverlay(ctx, hatId, 'duck', animKey, frameIndex, drawX, drawY, drawW, frameWidth);
}
