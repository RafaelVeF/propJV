import type { CharacterColorId, CharacterPaletteDefinition } from '@prop-hunt/shared';

export type CharacterSpecies = 'hunter' | 'duck' | 'drone';
type Rgb = readonly [number, number, number];

const paletteCatalog = new Map<string, CharacterPaletteDefinition>();
const recoloredCache = new Map<string, HTMLCanvasElement>();

/** Remplace atomiquement les teintes reçues de l'API et invalide les sprites calculés. */
export function setPaletteCatalog(palettes: CharacterPaletteDefinition[]): void {
  paletteCatalog.clear();
  for (const palette of palettes) paletteCatalog.set(palette.colorId, palette);
  recoloredCache.clear();
}

function clamp01(value: number): number { return Math.max(0, Math.min(1, value)); }
function mix(a: Rgb, b: Rgb, ratio: number): Rgb {
  return [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * ratio)) as unknown as Rgb;
}
function fromHex(hex: string): Rgb {
  return [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
}
function gradientPoint(palette: CharacterPaletteDefinition, x: number, y: number, width: number, height: number): Rgb {
  const first = fromHex(palette.primaryHex);
  if (palette.mode !== 'GRADIENT' || !palette.secondaryHex) return first;
  const angle = 135 * Math.PI / 180;
  const nx = width > 1 ? x / (width - 1) : 0;
  const ny = height > 1 ? y / (height - 1) : 0;
  const t = clamp01((nx * Math.cos(angle) + ny * Math.sin(angle) + 0.7) / 1.4);
  return mix(first, fromHex(palette.secondaryHex), t);
}
function applyShade(color: Rgb, shade: number): Rgb {
  return color.map(channel => Math.max(0, Math.min(255, Math.round(channel * shade)))) as unknown as Rgb;
}
function isVisor(r: number, g: number, b: number): boolean {
  return b >= 60 && g >= 65 && r <= 105 && b + g - 2 * r >= 24;
}
function forEachPixel(
  data: Uint8ClampedArray, width: number, height: number, frame: number,
  visit: (i: number, x: number, y: number, r: number, g: number, b: number) => void
): void {
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (data[i + 3] !== 0) visit(i, frame ? x % frame : x, frame ? y % frame : y, data[i], data[i + 1], data[i + 2]);
  }
}
function write(data: Uint8ClampedArray, i: number, color: Rgb): void {
  data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2];
}

function recolor(data: Uint8ClampedArray, width: number, height: number, species: CharacterSpecies, palette: CharacterPaletteDefinition): void {
  const frame = species === 'hunter' ? 64 : species === 'duck' ? 32 : 0;
  const eye = fromHex(palette.eyeHex);
  forEachPixel(data, width, height, frame, (i, x, y, r, g, b) => {
    if (species === 'hunter' && isVisor(r, g, b)) {
      const luminance = (r + g + b) / 3;
      write(data, i, applyShade(eye, luminance >= 150 ? 1.16 : luminance >= 105 ? 0.94 : 0.68));
      return;
    }
    if (species === 'hunter' || species === 'drone') {
      if (Math.abs(r - g) > 10 || Math.abs(g - b) > 10) return;
      const luminance = (r + g + b) / 3;
      if (luminance < (species === 'hunter' ? 63 : 50) || luminance > (species === 'hunter' ? 172 : 195)) return;
      const base = gradientPoint(palette, x, y, frame || width, frame || height);
      write(data, i, applyShade(base, luminance >= 142 ? 1.17 : luminance >= 95 ? 0.91 : 0.64));
      return;
    }
    const outlineOrEye = Math.max(r, g, b) < 60 || (r > 205 && g > 205 && b > 205);
    const beak = y <= 17 && b <= 20 && r - g >= 58;
    const foot = y >= 26 && b <= 75 && r - g >= 48;
    if (outlineOrEye || beak || foot) return;
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    const target = gradientPoint(palette, x, y, frame, frame);
    write(data, i, applyShade(target, Math.max(0.35, Math.min(1.22, luminance / 215))));
  });
}

/** Recolore depuis le catalogue partagé; le cache inclut la définition pour appliquer les edits à chaud. */
export function getRecoloredSpriteSource(
  img: HTMLImageElement,
  species: CharacterSpecies,
  colorId: CharacterColorId = 'base'
): CanvasImageSource {
  const palette = paletteCatalog.get(colorId);
  if (colorId === 'base' || !img.complete || !img.naturalWidth || !img.naturalHeight || !palette) return img;
  const key = `${species}:${colorId}:${JSON.stringify(palette)}:${img.currentSrc || img.src}`;
  const cached = recoloredCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return img;
  context.imageSmoothingEnabled = false;
  context.drawImage(img, 0, 0);
  try {
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    recolor(pixels.data, canvas.width, canvas.height, species, palette);
    context.putImageData(pixels, 0, 0);
  } catch { return img; }
  recoloredCache.set(key, canvas);
  return canvas;
}
