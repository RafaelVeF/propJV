import type { CharacterColorId } from '@prop-hunt/shared';

export type CharacterSpecies = 'hunter' | 'duck';
type Rgb = readonly [number, number, number];
type ShadeKey = 'L' | 'M' | 'D';

interface HunterColorPalette {
  armor: Record<ShadeKey, Rgb>;
  eye: readonly [Rgb, Rgb, Rgb];
}

const HUNTER_PALETTES: Record<Exclude<CharacterColorId, 'base'>, HunterColorPalette> = {
  red: {
    armor: {
      L: [214, 62, 62],
      M: [162, 38, 42],
      D: [106, 22, 26]
    },
    eye: [
      [103, 232, 249],
      [34, 211, 238],
      [14, 116, 144]
    ]
  },
  black: {
    armor: {
      L: [89, 89, 89],
      M: [76, 75, 75],
      D: [61, 61, 61]
    },
    eye: [
      [220, 52, 52],
      [150, 38, 38],
      [94, 28, 28]
    ]
  },
  violet: {
    armor: {
      L: [232, 68, 208],
      M: [182, 42, 164],
      D: [120, 24, 110]
    },
    eye: [
      [0, 255, 211],
      [85, 217, 194],
      [17, 161, 151]
    ]
  }
};

const DUCK_PLUMAGE_BASE: Record<Exclude<CharacterColorId, 'base'>, Rgb> = {
  red: [226, 66, 66],
  black: [98, 100, 110],
  violet: [232, 68, 208]
};

const recoloredCache = new Map<string, HTMLCanvasElement>();

function isVisorCyan(r: number, g: number, b: number): boolean {
  return b >= 60 && g >= 65 && r <= 105 && b + g - 2 * r >= 24;
}

function classifyGrey(r: number, g: number, b: number): ShadeKey | null {
  if (Math.abs(r - g) > 10 || Math.abs(g - b) > 10) return null;
  const lum = (r + g + b) / 3;
  if (lum >= 142 && lum <= 172) return 'L';
  if (lum >= 95 && lum < 142) return 'M';
  if (lum >= 63 && lum < 95) return 'D';
  return null;
}

function recolorHunterImageData(data: Uint8ClampedArray, palette: HunterColorPalette): void {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    if (isVisorCyan(r, g, b)) {
      const lum = (r + g + b) / 3;
      const eyeRgb = lum >= 150 ? palette.eye[0] : lum >= 105 ? palette.eye[1] : palette.eye[2];
      data[i] = eyeRgb[0];
      data[i + 1] = eyeRgb[1];
      data[i + 2] = eyeRgb[2];
      continue;
    }

    const shade = classifyGrey(r, g, b);
    if (!shade) continue;
    const c = palette.armor[shade];
    data[i] = c[0];
    data[i + 1] = c[1];
    data[i + 2] = c[2];
  }
}

function recolorDuckImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  baseRgb: Rgb,
  frameHeight = 32
): void {
  for (let y = 0; y < height; y++) {
    const ly = frameHeight > 0 ? y % frameHeight : y;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const isOutlineOrEye = Math.max(r, g, b) < 60 || (r > 205 && g > 205 && b > 205);
      const isBeak = ly <= 17 && b <= 20 && r - g >= 58;
      const isFoot = ly >= 26 && b <= 75 && r - g >= 48;
      if (isOutlineOrEye || isBeak || isFoot) continue;

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const ratio = Math.min(1.22, Math.max(0.35, lum / 215));
      data[i] = Math.min(255, Math.round(baseRgb[0] * ratio));
      data[i + 1] = Math.min(255, Math.round(baseRgb[1] * ratio));
      data[i + 2] = Math.min(255, Math.round(baseRgb[2] * ratio));
    }
  }
}

/**
 * Retourne la source sprite recolorée en RAM via la Méthode 2 (mise en cache).
 * Pour la couleur 'base', retourne directement l'image source sans copie.
 */
export function getRecoloredSpriteSource(
  img: HTMLImageElement,
  species: CharacterSpecies,
  colorId: CharacterColorId = 'base'
): CanvasImageSource {
  if (colorId === 'base' || !img.complete || img.naturalWidth === 0 || img.naturalHeight === 0) {
    return img;
  }

  const key = `${species}:${colorId}:${img.currentSrc || img.src}`;
  const cached = recoloredCache.get(key);
  if (cached) return cached;

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const offscreen = document.createElement('canvas');
  offscreen.width = w;
  offscreen.height = h;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) return img;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, w, h);
  } catch {
    return img;
  }

  if (species === 'hunter') {
    recolorHunterImageData(imageData.data, HUNTER_PALETTES[colorId]);
  } else {
    recolorDuckImageData(imageData.data, w, h, DUCK_PLUMAGE_BASE[colorId], 32);
  }

  ctx.putImageData(imageData, 0, 0);
  recoloredCache.set(key, offscreen);
  return offscreen;
}
