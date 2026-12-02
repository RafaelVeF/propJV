import type { CharacterColorId } from '@prop-hunt/shared';

export type CharacterSpecies = 'hunter' | 'duck' | 'drone';
type Rgb = readonly [number, number, number];
type ShadeKey = 'L' | 'M' | 'D';

interface HunterColorPalette {
  armor: Record<ShadeKey, Rgb>;
  legsArmor?: Record<ShadeKey, Rgb>;
  bootsArmor?: Record<ShadeKey, Rgb>;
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
  },
  cowboy: {
    armor: {
      L: [194, 134, 78],
      M: [152, 96, 52],
      D: [102, 60, 30]
    },
    legsArmor: {
      L: [95, 132, 184],
      M: [65, 95, 140],
      D: [42, 62, 95]
    },
    bootsArmor: {
      L: [128, 76, 40],
      M: [92, 52, 26],
      D: [58, 32, 16]
    },
    eye: [
      [255, 235, 45],
      [255, 226, 45],
      [205, 155, 22]
    ]
  },
  emerald: {
    armor: {
      L: [52, 211, 153],
      M: [16, 185, 129],
      D: [6, 95, 70]
    },
    legsArmor: {
      L: [34, 211, 238],
      M: [8, 145, 178],
      D: [22, 78, 99]
    },
    eye: [
      [190, 242, 100],
      [163, 230, 53],
      [77, 124, 15]
    ]
  },
  sunset: {
    armor: {
      L: [251, 146, 60],
      M: [234, 88, 12],
      D: [154, 52, 18]
    },
    legsArmor: {
      L: [139, 92, 246],
      M: [109, 40, 217],
      D: [76, 29, 149]
    },
    eye: [
      [254, 240, 138],
      [250, 204, 21],
      [202, 138, 4]
    ]
  },
  iron: {
    armor: {
      L: [176, 186, 198],
      M: [122, 134, 148],
      D: [74, 84, 98]
    },
    eye: [
      [191, 219, 254],
      [147, 197, 253],
      [59, 130, 246]
    ]
  },
  bronze: {
    armor: {
      L: [204, 128, 72],
      M: [152, 86, 42],
      D: [96, 52, 24]
    },
    eye: [
      [110, 231, 183],
      [52, 211, 153],
      [5, 150, 105]
    ]
  },
  silver: {
    armor: {
      L: [232, 238, 246],
      M: [180, 192, 208],
      D: [120, 134, 154]
    },
    eye: [
      [125, 211, 252],
      [56, 189, 248],
      [2, 132, 199]
    ]
  },
  gold: {
    armor: {
      L: [254, 226, 76],
      M: [222, 168, 22],
      D: [154, 102, 12]
    },
    eye: [
      [252, 165, 165],
      [248, 113, 113],
      [185, 28, 28]
    ]
  },
  platinum: {
    armor: {
      L: [236, 242, 255],
      M: [182, 196, 232],
      D: [118, 134, 176]
    },
    eye: [
      [216, 180, 254],
      [192, 132, 252],
      [126, 34, 206]
    ]
  },
  crystal: {
    armor: {
      L: [165, 243, 252],
      M: [56, 189, 248],
      D: [67, 56, 202]
    },
    legsArmor: {
      L: [232, 121, 249],
      M: [192, 38, 211],
      D: [134, 25, 143]
    },
    eye: [
      [253, 244, 255],
      [240, 171, 252],
      [192, 38, 211]
    ]
  },
  diamond: {
    armor: {
      L: [207, 250, 254],
      M: [56, 214, 248],
      D: [14, 116, 184]
    },
    eye: [
      [255, 255, 255],
      [224, 242, 254],
      [56, 189, 248]
    ]
  }
};

interface DuckColorDef {
  main: Rgb;
  accent?: Rgb;
  pantStartY?: number;
}

const DUCK_PLUMAGE_BASE: Record<Exclude<CharacterColorId, 'base'>, DuckColorDef> = {
  red: { main: [226, 66, 66] },
  black: { main: [98, 100, 110] },
  violet: { main: [232, 68, 208] },
  cowboy: { main: [198, 136, 76], accent: [84, 124, 178], pantStartY: 24 },
  emerald: { main: [28, 196, 132], accent: [20, 184, 212] },
  sunset: { main: [248, 130, 56], accent: [132, 76, 232] },
  iron: { main: [162, 174, 190] },
  bronze: { main: [192, 116, 62] },
  silver: { main: [216, 226, 240] },
  gold: { main: [252, 208, 48] },
  platinum: { main: [214, 224, 252] },
  crystal: { main: [96, 206, 252], accent: [224, 114, 242] },
  diamond: { main: [124, 230, 255] }
};

type PreciousMaterialId = 'iron' | 'bronze' | 'silver' | 'gold' | 'platinum' | 'crystal' | 'diamond';
type RgbRamp = readonly [Rgb, Rgb, Rgb, Rgb];

interface PreciousMaterialSpec {
  ramp: RgbRamp;
  bevelBoost: number;
  altTint?: Rgb;
  altStrength?: number;
  glintSparkle?: boolean;
}

const PRECIOUS_MATERIAL_SPECS: Record<PreciousMaterialId, PreciousMaterialSpec> = {
  iron: {
    ramp: [[28, 33, 42], [66, 76, 92], [122, 134, 152], [186, 198, 214]],
    bevelBoost: 0.1
  },
  bronze: {
    ramp: [[52, 22, 8], [138, 68, 22], [214, 128, 48], [255, 216, 162]],
    bevelBoost: 0.1
  },
  silver: {
    ramp: [[58, 70, 88], [132, 148, 172], [206, 218, 234], [255, 255, 255]],
    bevelBoost: 0.18
  },
  gold: {
    ramp: [[104, 52, 4], [212, 138, 14], [250, 204, 21], [255, 248, 190]],
    bevelBoost: 0.18
  },
  platinum: {
    ramp: [[54, 58, 98], [138, 146, 204], [218, 226, 255], [255, 252, 255]],
    bevelBoost: 0.18,
    altTint: [190, 170, 252],
    altStrength: 0.22
  },
  crystal: {
    ramp: [[30, 42, 118], [52, 132, 232], [112, 222, 255], [240, 252, 255]],
    bevelBoost: 0.18,
    altTint: [212, 104, 244],
    altStrength: 0.42
  },
  diamond: {
    ramp: [[14, 72, 136], [48, 162, 232], [180, 238, 255], [255, 255, 255]],
    bevelBoost: 0.18,
    glintSparkle: true
  }
};

function isPreciousMaterialId(id: CharacterColorId): id is PreciousMaterialId {
  return id in PRECIOUS_MATERIAL_SPECS;
}

const recoloredCache = new Map<string, HTMLCanvasElement>();

function isVisorCyan(r: number, g: number, b: number): boolean {
  return b >= 60 && g >= 65 && r <= 105 && b + g - 2 * r >= 24;
}

function classifyGrey(r: number, g: number, b: number, maxLight = 172): ShadeKey | null {
  if (Math.abs(r - g) > 10 || Math.abs(g - b) > 10) return null;
  const lum = (r + g + b) / 3;
  if (lum >= 142 && lum <= maxLight) return 'L';
  if (lum >= 95 && lum < 142) return 'M';
  if (lum >= 63 && lum < 95) return 'D';
  return null;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t)
  ];
}

function sampleRamp(ramp: RgbRamp, t: number): Rgb {
  const c = clamp01(t);
  if (c <= 0.35) return mixRgb(ramp[0], ramp[1], c / 0.35);
  if (c <= 0.72) return mixRgb(ramp[1], ramp[2], (c - 0.35) / 0.37);
  return mixRgb(ramp[2], ramp[3], (c - 0.72) / 0.28);
}

/**
 * Génère un rendu pierre précieuse / métal taillé en larges facettes épurées (Option A)
 * à partir des coordonnées locales de frame (lx, ly) et de la luminance d'origine.
 */
function samplePreciousReliefRgb(
  materialId: PreciousMaterialId,
  lx: number,
  ly: number,
  baseLevel: number,
  cx: number,
  cy: number,
  halfR: number,
  facetScale: number
): Rgb {
  const spec = PRECIOUS_MATERIAL_SPECS[materialId];
  const dx = lx - cx;
  const dy = ly - cy;
  const u = dx * 0.8 + dy * 0.6;
  const v = dx * 0.6 - dy * 0.8;
  const cu = Math.floor(u / facetScale);
  const cv = Math.floor(v / facetScale);
  const fu = ((u % facetScale) + facetScale) % facetScale;
  const fv = ((v % facetScale) + facetScale) % facetScale;

  const h = Math.imul(cu * 374761393 + cv * 668265263, 1274126177) >>> 0;
  const nx = dx / halfR;
  const ny = dy / halfR;
  const diag = nx * 0.7 + ny * 0.7;

  const facetBias = ([-0.13, -0.04, 0.06, 0.16] as const)[h & 3];
  let relief = facetBias - 0.14 * diag;

  const onBevel = fu < 1 || fv < 1;
  if (onBevel && diag < 0.35) {
    relief += spec.bevelBoost;
  }

  let rgb = sampleRamp(spec.ramp, clamp01(baseLevel + relief));

  if (materialId === 'crystal') {
    if ((h & 3) === 1) rgb = mixRgb(rgb, spec.altTint!, spec.altStrength ?? 0.42);
    else if ((h & 3) === 2) rgb = mixRgb(rgb, [96, 232, 249], 0.25);
  } else if (spec.altTint && (h & 3) === 1) {
    rgb = mixRgb(rgb, spec.altTint, spec.altStrength ?? 0.22);
  } else if (spec.glintSparkle && onBevel && fu < 1 && fv < 1 && diag < 0.2) {
    rgb = [255, 255, 255];
  }

  return rgb;
}

const SHADE_BASE_LEVEL: Record<ShadeKey, number> = {
  L: 0.72,
  M: 0.48,
  D: 0.26
};

function recolorHunterImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  colorId: Exclude<CharacterColorId, 'base'>,
  palette: HunterColorPalette,
  frameSize = 64
): void {
  const preciousId = isPreciousMaterialId(colorId) ? colorId : null;
  for (let y = 0; y < height; y++) {
    const ly = frameSize > 0 ? y % frameSize : y;
    for (let x = 0; x < width; x++) {
      const lx = frameSize > 0 ? x % frameSize : x;
      const i = (y * width + x) * 4;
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

      if (preciousId) {
        const c = samplePreciousReliefRgb(preciousId, lx, ly, SHADE_BASE_LEVEL[shade], 30, 35, 22, 11);
        data[i] = c[0];
        data[i + 1] = c[1];
        data[i + 2] = c[2];
        continue;
      }

      let targetMap = palette.armor;
      if (ly >= 57 && palette.bootsArmor) {
        targetMap = palette.bootsArmor;
      } else if (ly >= 43 && ly <= 56 && palette.legsArmor) {
        targetMap = palette.legsArmor;
      }

      const c = targetMap[shade];
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
    }
  }
}

function recolorDroneImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  colorId: Exclude<CharacterColorId, 'base'>,
  palette: HunterColorPalette
): void {
  const splitY = Math.floor(height * 0.56);
  const preciousId = isPreciousMaterialId(colorId) ? colorId : null;
  const cx = width / 2;
  const cy = height / 2;
  const halfR = Math.max(10, Math.min(width, height) * 0.44);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] === 0) continue;

      const shade = classifyGrey(data[i], data[i + 1], data[i + 2], 195);
      if (!shade) continue;

      if (preciousId) {
        const c = samplePreciousReliefRgb(preciousId, x, y, SHADE_BASE_LEVEL[shade], cx, cy, halfR, 7);
        data[i] = c[0];
        data[i + 1] = c[1];
        data[i + 2] = c[2];
        continue;
      }

      const zoneMap = y >= splitY && palette.legsArmor ? palette.legsArmor : palette.armor;
      const c = zoneMap[shade];
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
    }
  }
}

function recolorDuckImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  colorId: Exclude<CharacterColorId, 'base'>,
  colors: DuckColorDef,
  frameSize = 32
): void {
  const preciousId = isPreciousMaterialId(colorId) ? colorId : null;
  for (let y = 0; y < height; y++) {
    const ly = frameSize > 0 ? y % frameSize : y;
    for (let x = 0; x < width; x++) {
      const lx = frameSize > 0 ? x % frameSize : x;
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
      if (preciousId) {
        const duckBaseLevel = 0.44 + clamp01((lum - 150) / 65) * 0.34;
        const c = samplePreciousReliefRgb(preciousId, lx, ly, duckBaseLevel, 15.5, 16, 11.5, 7);
        data[i] = c[0];
        data[i + 1] = c[1];
        data[i + 2] = c[2];
        continue;
      }

      let baseRgb = colors.main;
      if (colors.accent) {
        if (colors.pantStartY !== undefined) {
          baseRgb = ly >= colors.pantStartY ? colors.accent : colors.main;
        } else {
          // Dégradé doux des ailes / bas du plumage sans ligne de pantalon
          const t = Math.max(0, Math.min(1, (ly - 12) / 14));
          baseRgb = mixRgb(colors.main, colors.accent, t);
        }
      }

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
    recolorHunterImageData(imageData.data, w, h, colorId, HUNTER_PALETTES[colorId], 64);
  } else if (species === 'drone') {
    recolorDroneImageData(imageData.data, w, h, colorId, HUNTER_PALETTES[colorId]);
  } else {
    recolorDuckImageData(imageData.data, w, h, colorId, DUCK_PLUMAGE_BASE[colorId], 32);
  }

  ctx.putImageData(imageData, 0, 0);
  recoloredCache.set(key, offscreen);
  return offscreen;
}
