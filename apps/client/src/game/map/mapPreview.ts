import { findSubMap, getDecorObjects, type DecorLayout, type MapVoteOption } from '@prop-hunt/shared';
import { fetchDecorLayout, fetchMapData, TILESET_URL } from './mapLoader';

/**
 * Aperçus des cartes pour l'écran de vote.
 *  1. Image fournie, si elle existe : /assets/maps/previews/<carte>/<sous-carte>.png
 *     (ou /assets/maps/previews/<carte>.png pour une carte sans sous-carte) ;
 *  2. sinon miniature générée depuis la carte Tiled : sol, murs, objets de décor (variante 1),
 *     cadrée sur la zone de la sous-carte et assombrie autour.
 */

const PREVIEW_WIDTH = 320;
const PREVIEW_HEIGHT = 180;
/** Échelle du rendu complet de la carte servant à découper les miniatures */
const RENDER_SCALE = 0.25;

interface RenderedMap {
  canvas: HTMLCanvasElement;
  layout: DecorLayout;
  width: number;
  height: number;
}

const renderedMaps = new Map<string, Promise<RenderedMap | null>>();
const previews = new Map<string, Promise<string | null>>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function getProvidedPreviewUrl(option: MapVoteOption): string | null {
  if (!option.mapId) return null;
  const file = option.subMap ? `${option.mapId}/${encodeURIComponent(option.subMap)}.png` : `${option.mapId}.png`;
  return `/assets/maps/previews/${file}`;
}

/** Rendu complet (réduit) d'une carte : fait une seule fois par carte */
function renderMap(mapId: string): Promise<RenderedMap | null> {
  if (!renderedMaps.has(mapId)) {
    renderedMaps.set(mapId, (async () => {
      try {
        const [data, layout, tileset] = await Promise.all([fetchMapData(mapId), fetchDecorLayout(mapId), loadImage(TILESET_URL)]);
        if (!tileset) return null;
        const tileW: number = data.tilewidth;
        const tileH: number = data.tileheight;
        const width = data.width * tileW;
        const height = data.height * tileH;

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * RENDER_SCALE);
        canvas.height = Math.round(height * RENDER_SCALE);
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(RENDER_SCALE, RENDER_SCALE);

        const cols = Math.floor(tileset.width / tileW);
        const drawTileLayer = (layer: any) => {
          for (let i = 0; i < layer.data.length; i++) {
            const gid = layer.data[i] & 0x1fffffff;
            if (!gid || gid > cols * Math.floor(tileset.height / tileH)) continue;
            const id = gid - 1;
            ctx.drawImage(tileset, (id % cols) * tileW, Math.floor(id / cols) * tileH, tileW, tileH,
              (i % layer.width) * tileW, Math.floor(i / layer.width) * tileH, tileW, tileH);
          }
        };
        const tileLayers = (data.layers as any[]).filter(l => l.type === 'tilelayer');
        tileLayers.filter(l => l.name !== 'above').forEach(drawTileLayer);

        // Objets de décor : première variante de chaque salle, triés par profondeur
        const firstVariants: Record<string, number> = {};
        layout.variantsByRoom.forEach((variants, room) => {
          firstVariants[room] = Math.min(...variants.keys());
        });
        const objects = getDecorObjects(layout, firstVariants).sort((a, b) => Number(b.ground) - Number(a.ground) || a.y - b.y);
        const paths = [...new Set(objects.map(o => (o.prop.variants[o.variantIndex] ?? o.prop.variants[0]).assetPath))];
        const images = new Map<string, HTMLImageElement | null>();
        await Promise.all(paths.map(async p => images.set(p, await loadImage(p))));
        for (const o of objects) {
          const img = images.get((o.prop.variants[o.variantIndex] ?? o.prop.variants[0]).assetPath);
          if (img) ctx.drawImage(img, o.bounds.x, o.bounds.y, o.bounds.width, o.bounds.height);
        }

        tileLayers.filter(l => l.name === 'above').forEach(drawTileLayer);
        return { canvas, layout, width, height };
      } catch (err) {
        console.warn(`[VOTE] Aperçu impossible pour la carte ${mapId}`, err);
        return null;
      }
    })());
  }
  return renderedMaps.get(mapId)!;
}

/** Miniature générée : cadrée sur la zone de la sous-carte (ou toute la carte), le reste assombri */
async function generatePreview(option: MapVoteOption): Promise<string | null> {
  const rendered = await renderMap(option.mapId!);
  if (!rendered) return null;
  const zone = findSubMap(rendered.layout.subMaps, option.subMap)?.zone ?? null;

  // Cadre : toute la zone de la sous-carte (avec une petite marge) ou toute la carte, sans rien couper :
  // le cadre est élargi au format 16/9 et les bords hors carte restent sombres
  const margin = 32;
  let x = zone ? zone.x - margin : 0;
  let y = zone ? zone.y - margin : 0;
  let w = zone ? zone.width + margin * 2 : rendered.width;
  let h = zone ? zone.height + margin * 2 : rendered.height;
  const ratio = PREVIEW_WIDTH / PREVIEW_HEIGHT;
  if (w / h > ratio) { const nh = w / ratio; y -= (nh - h) / 2; h = nh; } else { const nw = h * ratio; x -= (nw - w) / 2; w = nw; }

  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW_WIDTH;
  canvas.height = PREVIEW_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);
  const k = PREVIEW_WIDTH / w;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(rendered.canvas, x * RENDER_SCALE, y * RENDER_SCALE, w * RENDER_SCALE, h * RENDER_SCALE, 0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT);

  if (zone) {
    ctx.save();
    ctx.scale(k, k);
    ctx.translate(-x, -y);
    ctx.beginPath();
    ctx.rect(x - 10, y - 10, w + 20, h + 20);
    if (zone.ellipse) {
      ctx.ellipse(zone.x + zone.width / 2, zone.y + zone.height / 2, zone.width / 2, zone.height / 2, 0, 0, Math.PI * 2);
    } else if (zone.polygon) {
      zone.polygon.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
    } else {
      ctx.rect(zone.x, zone.y, zone.width, zone.height);
    }
    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.fill('evenodd');
    ctx.restore();
  }
  return canvas.toDataURL('image/png');
}

/** Aperçu d'une option de vote (null pour « Aléatoire » ou si la carte ne peut pas être dessinée) */
export function getMapPreview(option: MapVoteOption): Promise<string | null> {
  if (!option.mapId) return Promise.resolve(null);
  if (!previews.has(option.id)) {
    previews.set(option.id, (async () => {
      const provided = getProvidedPreviewUrl(option);
      if (provided && (await loadImage(provided))) return provided;
      return generatePreview(option);
    })());
  }
  return previews.get(option.id)!;
}
