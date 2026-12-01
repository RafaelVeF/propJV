import { DEFAULT_HUNTER_EMOTES, DEFAULT_PROPS, getHunterEmoteAssetPath, WEAPON_ORDER, WEAPONS, type WeaponType } from '@prop-hunt/shared';
import { HUNTER_SPRITE_SPECS } from './render/hunterSpriteSpecs';

function loadImage(src: string): HTMLImageElement {
  const img = new Image();
  img.src = src;
  return img;
}

/** Précharge les textures de props (y compris toutes les orientations/variantes), indexées par chemin */
export function loadPropImages(): Map<string, HTMLImageElement> {
  const propImages = new Map<string, HTMLImageElement>();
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

/** Précharge les sprites des armes (rifle, wave_gun, launcher) */
export function loadWeaponImages(): Map<WeaponType, HTMLImageElement> {
  const weaponImages = new Map<WeaponType, HTMLImageElement>();
  WEAPON_ORDER.forEach(type => {
    const path = WEAPONS[type].iconPath;
    if (path) weaponImages.set(type, loadImage(path));
  });
  return weaponImages;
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
    sprites[key] = loadImage(assetPath);
  });
  return sprites;
}

/** Précharge toutes les variantes de skins de Chasseur disponibles */
export function loadAllHunterSkinSprites(): Map<string, HunterSprites> {
  const skins = new Map<string, HunterSprites>();
  skins.set('Hunter', loadHunterSprites('Hunter'));
  skins.set('Black_Hunter', loadHunterSprites('Black_Hunter'));
  skins.set('Cowboy_Hunter', loadHunterSprites('Cowboy_Hunter'));
  return skins;
}

/** Précharge les sprite sheets d'emotes des Chasseurs (base + skins), indexées par assetPath */
export function loadEmoteImages(): Map<string, HTMLImageElement> {
  const emoteImages = new Map<string, HTMLImageElement>();
  const skinIds = [1, 3, 4];
  DEFAULT_HUNTER_EMOTES.forEach(e => {
    if (!e.assetPath) return;
    skinIds.forEach(skinId => {
      const path = getHunterEmoteAssetPath(e.assetPath, skinId);
      if (!emoteImages.has(path)) {
        emoteImages.set(path, loadImage(path));
      }
    });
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
