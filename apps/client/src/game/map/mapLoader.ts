import { parseDecorLayout, type DecorLayout } from '@prop-hunt/shared';
import { sharedPropImages } from '../assets';

/**
 * Chargement des cartes, partagé par le jeu, les aperçus du vote et le préchargement :
 * chaque fichier .tmj n'est téléchargé et lu qu'une seule fois.
 */

export const TILESET_URL = '/assets/tilesets/PropJVTileSetMap32.png';

const mapData = new Map<string, Promise<any>>();
const layouts = new Map<string, Promise<DecorLayout>>();
const preloads = new Map<string, Promise<void>>();

export function fetchMapData(mapId: string): Promise<any> {
  if (!mapData.has(mapId)) {
    const request = fetch(`/assets/maps/${mapId}.tmj`).then(res => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    });
    request.catch(() => mapData.delete(mapId)); // Nouvel essai possible plus tard
    mapData.set(mapId, request);
  }
  return mapData.get(mapId)!;
}

export function fetchDecorLayout(mapId: string): Promise<DecorLayout> {
  if (!layouts.has(mapId)) {
    const request = fetchMapData(mapId).then(data => parseDecorLayout(data));
    request.catch(() => layouts.delete(mapId));
    layouts.set(mapId, request);
  }
  return layouts.get(mapId)!;
}

/** Attend qu'une image soit chargée (ou en échec : on ne bloque jamais sur une image manquante) */
function waitImage(img: HTMLImageElement): Promise<void> {
  if (img.complete) return Promise.resolve();
  return new Promise(resolve => {
    img.addEventListener('load', () => resolve(), { once: true });
    img.addEventListener('error', () => resolve(), { once: true });
  });
}

function cachedImage(path: string): HTMLImageElement {
  let img = sharedPropImages.get(path);
  if (!img) {
    img = new Image();
    img.src = path;
    sharedPropImages.set(path, img);
  }
  return img;
}

/**
 * Précharge tout ce qu'il faut pour jouer sur une carte : le fichier de carte, le tileset et
 * les images de tous les objets et props de la carte. Résolu quand tout est prêt.
 */
export function preloadMap(mapId: string): Promise<void> {
  if (!preloads.has(mapId)) {
    const request = (async () => {
      const layout = await fetchDecorLayout(mapId);
      const paths = new Set<string>([TILESET_URL]);
      layout.catalog.props.forEach(p => {
        if (p.assetPath) paths.add(p.assetPath);
        p.variants.forEach(v => v.assetPath && paths.add(v.assetPath));
      });
      await Promise.all([...paths].map(path => waitImage(cachedImage(path))));
    })();
    request.catch(() => preloads.delete(mapId));
    preloads.set(mapId, request);
  }
  return preloads.get(mapId)!;
}
