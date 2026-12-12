import { DEFAULT_HUNTER_EMOTES, DEFAULT_PROPS, WEAPON_ORDER, WEAPONS, WeaponType, type PropDefinition } from '@prop-hunt/shared';
import { HUNTER_SPRITE_SPECS } from './render/hunterSpriteSpecs';

function loadImage(src: string): HTMLImageElement {
  const img = new Image();
  img.src = src;
  return img;
}

/**
 * Cache unique des textures de props et d'objets, indexées par chemin. Partagé entre l'écran de jeu
 * et le préchargement de la carte votée (écran de vote), pour arriver en jeu avec tout déjà chargé.
 */
export const sharedPropImages = new Map<string, HTMLImageElement>();

/** Précharge les textures de props (y compris toutes les orientations/variantes), indexées par chemin */
export function loadPropImages(): Map<string, HTMLImageElement> {
  const propImages = sharedPropImages;
  DEFAULT_PROPS.forEach(p => {
    p.variants?.forEach(v => {
      if (v.assetPath && !propImages.has(v.assetPath)) {
        propImages.set(v.assetPath, loadImage(v.assetPath));
      }
    });
    if (p.assetPath && !propImages.has(p.assetPath)) {
      propImages.set(p.assetPath, loadImage(p.assetPath));
    }
  });
  return propImages;
}

/** Ajoute au cache les images de props qui n'y sont pas encore (props générés depuis le tileset) */
export function preloadPropImages(propImages: Map<string, HTMLImageElement>, props: PropDefinition[]): void {
  props.forEach(p => {
    [p.assetPath, ...(p.variants ?? []).map(v => v.assetPath)].forEach(path => {
      if (path && !propImages.has(path)) propImages.set(path, loadImage(path));
    });
  });
}

/** Précharge les sprites des armes (rifle, wave_gun, launcher) */
export function loadWeaponImages(): Map<WeaponType, HTMLImageElement> {
  const weaponImages = new Map<WeaponType, HTMLImageElement>();
  WEAPON_ORDER.forEach(type => {
    const path = WEAPONS[type].iconPath;
    if (path) weaponImages.set(type, loadImage(path));
  });
  return weaponImages;
}

/** Précharge le sprite de la mine posée au sol */
export function loadMineGroundImage(): HTMLImageElement | undefined {
  const path = WEAPONS[WeaponType.MINE].groundIconPath;
  return path ? loadImage(path) : undefined;
}

export type HunterSpriteKey =
  | 'idle_left'
  | 'idle_right'
  | 'idle_north'
  | 'move_n'
  | 'move_nw'
  | 'move_ne'
  | 'move_s'
  | 'move_sw'
  | 'move_se'
  | 'move_w'
  | 'move_e';

export type HunterSprites = Record<HunterSpriteKey, HTMLImageElement>;

/** Précharge les sprite sheets du Chasseur pour un dossier de skin donné */
export function loadHunterSprites(folderName = 'Hunter'): HunterSprites {
  const sprites = {} as HunterSprites;
  (Object.keys(HUNTER_SPRITE_SPECS) as HunterSpriteKey[]).forEach(key => {
    const assetPath = HUNTER_SPRITE_SPECS[key].assetPath.replace('/assets/characters/Hunter/', `/assets/characters/${folderName}/`);
    const image = loadImage(assetPath);
    if (folderName !== 'Hunter') {
      image.onerror = () => { image.onerror = null; image.src = HUNTER_SPRITE_SPECS[key].assetPath; };
    }
    sprites[key] = image;
  });
  return sprites;
}

/** Précharge les sprite sheets d'emotes des Chasseurs (base + skins), indexées par assetPath */
export function loadEmoteImages(): Map<string, HTMLImageElement> {
  const emoteImages = new Map<string, HTMLImageElement>();
  DEFAULT_HUNTER_EMOTES.forEach(e => {
    if (!e.assetPath) return;
    if (!emoteImages.has(e.assetPath)) {
      emoteImages.set(e.assetPath, loadImage(e.assetPath));
    }
  });
  return emoteImages;
}

export interface DroneImages {
  ready: HTMLImageElement;
  reloading: HTMLImageElement;
}

/** Précharge les sprites des drones accompagnants (prêt / en rechargement) */
export function loadDroneImages(): DroneImages {
  return {
    ready: loadImage('/assets/drones/drone_ready.png'),
    reloading: loadImage('/assets/drones/drone_reloading.png')
  };
}

/** Une image est utilisable si elle est chargée et valide */
export function isImageReady(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}
