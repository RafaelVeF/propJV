import { normalizePaletteAppearance, type CharacterColorId, type CharacterPaletteDefinition } from '@prop-hunt/shared';

export type CharacterSpecies = 'hunter' | 'duck' | 'drone';
type Rgb = readonly [number, number, number];

const paletteCatalog = new Map<string, CharacterPaletteDefinition>();
const recoloredCache = new Map<string, HTMLCanvasElement>();

/** Remplace atomiquement les teintes reçues de l'API et invalide les sprites calculés. */
export function setPaletteCatalog(palettes: CharacterPaletteDefinition[]): void {
  paletteCatalog.clear();
  for (const palette of palettes) {
    paletteCatalog.set(palette.colorId, {
      ...palette,
      appearance: normalizePaletteAppearance(palette.appearance, palette.colorId, palette.unlockSource, palette.primaryHex),
    });
  }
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
  const midpoint = clamp01((palette.appearance?.gradientMidpoint ?? 50) / 100);
  const balancedT = t < midpoint
    ? 0.5 * t / midpoint
    : 0.5 + 0.5 * (t - midpoint) / (1 - midpoint);
  return mix(first, fromHex(palette.secondaryHex), balancedT);
}

const finishCanvases = new Map<string, HTMLCanvasElement>();

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = fromHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawPixelStar(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, alpha: number, radius: number): void {
  ctx.fillStyle = rgba(color, alpha);
  ctx.fillRect(x - radius, y, radius * 2 + 1, 1);
  ctx.fillRect(x, y - radius, 1, radius * 2 + 1);
  ctx.fillRect(x - 1, y - 1, 3, 3);
  if (radius > 1) {
    ctx.fillRect(x - radius + 1, y - radius + 1, 1, 1);
    ctx.fillRect(x + radius - 1, y - radius + 1, 1, 1);
    ctx.fillRect(x - radius + 1, y + radius - 1, 1, 1);
    ctx.fillRect(x + radius - 1, y + radius - 1, 1, 1);
  }
}

/** Adds a moving, alpha-clipped sheen and small pixel glints to premium palettes. */
export function drawPaletteFinishOverlay(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sx: number, sy: number, sw: number, sh: number,
  dx: number, dy: number, dw: number, dh: number,
  colorId: CharacterColorId,
  now: number,
): void {
  const appearance = paletteCatalog.get(colorId)?.appearance;
  if (!appearance || appearance.finishStyle === 'STANDARD' || appearance.finishIntensity <= 0 || sw <= 0 || sh <= 0) return;

  const key = `${sw}x${sh}`;
  let canvas = finishCanvases.get(key);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    finishCanvases.set(key, canvas);
  }
  const overlay = canvas.getContext('2d');
  if (!overlay) return;

  overlay.clearRect(0, 0, sw, sh);
  overlay.globalCompositeOperation = 'source-over';

  const phase = (now % 2400) / 2400;
  const sweepX = (phase * 2.2 - 0.65) * sw;
  const sweep = overlay.createLinearGradient(sweepX, sh, sweepX + sw * 0.55, 0);
  sweep.addColorStop(0, rgba(appearance.highlightHex, 0));
  sweep.addColorStop(0.38, rgba(appearance.highlightHex, appearance.finishStyle === 'CRYSTAL' ? 0.12 : 0.05));
  sweep.addColorStop(0.52, rgba('#ffffff', appearance.finishStyle === 'CRYSTAL' ? 0.72 : 0.52));
  sweep.addColorStop(0.62, rgba(appearance.sparkleHex, appearance.finishStyle === 'CRYSTAL' ? 0.46 : 0.26));
  sweep.addColorStop(1, rgba(appearance.highlightHex, 0));
  overlay.fillStyle = sweep;
  overlay.fillRect(0, 0, sw, sh);

  const starColors = appearance.finishStyle === 'CRYSTAL'
    ? [appearance.sparkleHex, appearance.facetHex, appearance.highlightHex, appearance.sparkleHex]
    : [appearance.facetHex, appearance.sparkleHex, appearance.facetHex];
  starColors.forEach((color, index) => {
    const drift = phase * (index % 2 === 0 ? 0.74 : -0.56);
    const x = Math.floor((((0.16 + index * 0.21 + drift) % 0.68) + 0.12) * sw);
    const y = Math.floor((((0.2 + index * 0.17 + drift * 0.63) % 0.66) + 0.12) * sh);
    const pulse = 0.25 + 0.75 * ((Math.sin(now / (190 + index * 37) + index * 1.8) + 1) / 2);
    drawPixelStar(overlay, x, y, color, pulse, sw >= 48 ? 2 : 1);
  });

  // Clip both the moving reflection and the independent stars to the sprite alpha mask.
  overlay.globalCompositeOperation = 'destination-in';
  overlay.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  overlay.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.globalAlpha *= appearance.finishIntensity / 100;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, sw, sh, dx, dy, dw, dh);
  ctx.restore();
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

function finishBaseColor(color: Rgb, x: number, y: number, width: number, height: number, palette: CharacterPaletteDefinition): Rgb {
  const appearance = palette.appearance;
  if (!appearance || appearance.finishStyle === 'STANDARD') return color;
  const highlight = fromHex(appearance.highlightHex);
  const sparkle = fromHex(appearance.sparkleHex);
  const facetColor = fromHex(appearance.facetHex);
  const u = width > 1 ? x / (width - 1) : 0;
  const v = height > 1 ? y / (height - 1) : 0;
  const strength = clamp01(appearance.finishIntensity / 100);

  if (appearance.finishStyle === 'METALLIC') {
    // Narrow alternating reflection bands make the flat palette read as polished metal.
    const band = ((u * 1.15 + v * 0.58) * 2.2) % 1;
    const warmReflection = Math.max(0, 1 - Math.abs(band - 0.19) / 0.13) * 0.42 * strength;
    const specular = Math.max(0, 1 - Math.abs(band - 0.63) / 0.075) * 0.9 * strength;
    return mix(mix(color, sparkle, warmReflection), highlight, specular);
  }

  // Triangular planes give the crystal and diamond a visibly cut, faceted surface.
  const cellSize = 6;
  const tileX = Math.floor(x / cellSize);
  const tileY = Math.floor(y / cellSize);
  const localX = (x % cellSize) / cellSize;
  const localY = (y % cellSize) / cellSize;
  const flipped = (tileX + tileY) % 2 === 1;
  const diagonal = flipped ? localX - localY : localX + localY - 1;
  const upperTriangle = flipped ? diagonal > 0 : diagonal < 0;
  if (Math.abs(diagonal) < 0.12) return mix(color, highlight, 0.72 * strength);

  const facet = (tileX * 3 + tileY * 5 + (upperTriangle ? 0 : 1)) % 5;
  const tone = facet === 0 ? facetColor : facet === 1 ? sparkle : facet === 2 ? highlight :
    facet === 3 && palette.secondaryHex ? fromHex(palette.secondaryHex) : color;
  const facetStrength = ([0.68, 0.58, 0.46, 0.4, 0.08][facet] ?? 0.18) * strength;
  return mix(color, tone, facetStrength);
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
      const shaded = applyShade(base, luminance >= 142 ? 1.17 : luminance >= 95 ? 0.91 : 0.64);
      write(data, i, finishBaseColor(shaded, x, y, frame || width, frame || height, palette));
      return;
    }
    const outlineOrEye = Math.max(r, g, b) < 60 || (r > 205 && g > 205 && b > 205);
    const beak = y <= 17 && b <= 20 && r - g >= 58;
    const foot = y >= 26 && b <= 75 && r - g >= 48;
    if (outlineOrEye || beak || foot) return;
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
    const target = gradientPoint(palette, x, y, frame, frame);
    const shaded = applyShade(target, Math.max(0.35, Math.min(1.22, luminance / 215)));
    write(data, i, finishBaseColor(shaded, x, y, frame, frame, palette));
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
