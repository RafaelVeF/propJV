/**
 * OBJETS DE DÉCOR, VARIANTES DE SALLES, PROPS TRANSFORMABLES ET SOUS-CARTES
 *
 * Tout est lu dans la carte Tiled, par le serveur ET par le client (même fichier, même résultat) :
 *
 *  - Tileset d'objets (collection d'images, ex : "Objet") : chaque tuile = une image d'objet.
 *    Ses rectangles de l'éditeur de collision deviennent les collisions de l'objet.
 *    Propriétés facultatives d'une tuile :
 *      transformable (bool) : les joueurs props peuvent se transformer en cet objet
 *      nom (string)         : nom affiché dans la roue de transformation
 *      pv (int)             : points de vie du prop
 *      famille (string)     : force la famille (sinon déduite du nom de fichier)
 *      sol (bool)           : objet posé au sol (tapis) : dessiné sous les joueurs
 *      table (bool)         : on peut ranger un siège contre (par défaut : familles Desk / Table)
 *      rangeable (bool)     : siège qui se range contre les tables (par défaut : familles Chair / Armchair / Stool)
 *    Les images d'une même famille sont ses orientations / variantes :
 *      Locker_F, Locker_R, Locker_B, Locker_L -> famille "Locker" (face, droite, dos, gauche)
 *      WhiteBoard1, WhiteBoard2              -> famille "WhiteBoard" (variantes 1 et 2)
 *    Une famille est transformable dès qu'une de ses tuiles l'est.
 *
 *  - Calque d'objets "Salles" : une forme par salle (rectangle, polygone, ellipse) ; son nom sert
 *    d'identifiant, plusieurs formes du même nom forment une seule salle.
 *  - Calques d'objets "Objets_V1", "Objets_V2"... : un agencement complet par variante.
 *    À chaque manche, le serveur tire une variante par salle parmi celles qui y ont des objets.
 *  - Groupe "Sous-cartes" : un sous-groupe par sous-carte, choisie par l'hôte dans le salon :
 *      Zone (calque d'objets)       : forme de la partie jouable (absente = toute la carte)
 *      Fermeture (calque de tuiles) : murs ajoutés pour fermer les passages vers le reste
 *      Spawns (calque d'objets)     : points avec la propriété role = "hunter" ou "prop"
 */
import { DEFAULT_PROPS, type PropDefinition, type PropVariant, type Rectangle } from './index.js';

export const DECOR_ROOMS_LAYER = 'Salles';
/** Nom des calques de variantes : "Objets_V1", "objets v2", "Objet-V3"... */
export const DECOR_VARIANT_LAYER_PATTERN = /^objets?[\s_-]*v(\d+)$/i;
/** Salle virtuelle pour les objets placés en dehors de tout rectangle "Salles" */
export const OUTSIDE_ROOM = '(hors salle)';
export const SUBMAPS_GROUP = 'Sous-cartes';
/** Dossier de la carte côté client : les chemins d'images du tileset sont relatifs à lui */
export const MAP_ASSETS_DIR = '/assets/maps/';
/** Identifiant des props générés depuis le tileset (les props de base vont de 1 à 99) */
const FAMILY_PROP_FIRST_ID = 1000;
const DECOR_INTERNAL_PREFIX = 'decor_';
const MAX_INTERNAL_NAME_LENGTH = 100;

/**
 * Normalise un nom de famille Tiled en slug SQL sûr : uniquement `[a-z0-9_]`,
 * sans tirets/espaces/accents en bordure, et tronqué pour que `decor_${slug}` fasse <= 100 caractères.
 */
export function slugifyPropFamily(family: string): string {
  const slug = family
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safe = slug || 'object';
  const maxSlugLength = MAX_INTERNAL_NAME_LENGTH - DECOR_INTERNAL_PREFIX.length;
  if (safe.length <= maxSlugLength) return safe;
  return safe.slice(0, maxSlugLength).replace(/_+$/g, '') || 'object';
}

/** Retourne l'identifiant interne SQL/télémétrie d'une famille Tiled (`decor_<slug>`, <= 100 caractères). */
export function toDecorInternalName(family: string): string {
  return `${DECOR_INTERNAL_PREFIX}${slugifyPropFamily(family)}`;
}

// =========================================================================
// Format JSON de Tiled (uniquement ce dont on a besoin)
// =========================================================================

interface TiledProperty {
  name: string;
  type?: string;
  value: unknown;
}

interface TiledObject {
  id: number;
  name?: string;
  type?: string;
  class?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  gid?: number;
  point?: boolean;
  ellipse?: boolean;
  /** Points du polygone, relatifs à (x, y) */
  polygon?: { x: number; y: number }[];
  /** Rotation en degrés autour de (x, y) */
  rotation?: number;
  properties?: TiledProperty[];
}

interface TiledLayer {
  name: string;
  type: string;
  objects?: TiledObject[];
  layers?: TiledLayer[];
  data?: number[];
  width?: number;
  height?: number;
  offsetx?: number;
  offsety?: number;
  visible?: boolean;
}

interface TiledTile {
  id: number;
  image?: string;
  imagewidth?: number;
  imageheight?: number;
  properties?: TiledProperty[];
  objectgroup?: { objects?: TiledObject[] };
}

interface TiledTileset {
  firstgid: number;
  name?: string;
  source?: string;
  tiles?: TiledTile[];
}

export interface TiledMapLike {
  layers: TiledLayer[];
  tilesets?: TiledTileset[];
  tilewidth?: number;
  tileheight?: number;
}

/** Les 3 bits de poids fort d'un gid Tiled indiquent un retournement */
const GID_MASK = 0x1fffffff;

function getProperty(properties: TiledProperty[] | undefined, name: string): unknown {
  return properties?.find(p => p.name.toLowerCase() === name.toLowerCase())?.value;
}

function isTrue(value: unknown): boolean {
  return value === true || value === 'true' || value === 1;
}

/** Propriété booléenne si elle est renseignée (cochée ou décochée), sinon la valeur par défaut */
function booleanOr(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  return isTrue(value);
}

// =========================================================================
// Tileset d'objets -> familles -> props
// =========================================================================

/** Une image du tileset d'objets */
export interface DecorTile {
  gid: number;
  /** Chemin public de l'image (ex : /assets/props/decor/Locker_F.png) */
  image: string;
  width: number;
  height: number;
  /** Rectangles de collision, relatifs au coin haut-gauche de l'image */
  collisions: Rectangle[];
  family: string;
  /** Suffixe d'orientation / de variante (F, R, B, L, H, V, 1, 2...) ; '' si aucun */
  variantKey: string;
  transformable: boolean;
  ground: boolean;
  /** Table : on peut ranger un siège contre, à moitié dessous */
  table: boolean;
  /** Siège : un joueur transformé en lui peut se ranger contre une table */
  tuckable: boolean;
  /** Projette une ombre (propriété "ombre" de l'image, cochée par défaut) */
  castsShadow: boolean;
  properties?: TiledProperty[];
}

/** Ordre des orientations : celui des props existants (face, droite, dos, gauche) */
const ORIENTATION_ORDER = ['F', 'R', 'B', 'L', 'H', 'V'];
const ORIENTATION_NAMES: Record<string, string> = {
  F: 'Face (Sud)',
  R: 'Droite (Est)',
  B: 'Dos (Nord)',
  L: 'Gauche (Ouest)',
  H: 'Horizontal',
  V: 'Vertical'
};

/** Résout un chemin d'image relatif à la carte en chemin public : "../props/a.png" -> "/assets/props/a.png" */
export function resolveAssetPath(relative: string, baseDir: string = MAP_ASSETS_DIR): string {
  if (/^(https?:)?\//.test(relative)) return relative;
  const parts = baseDir.split('/').filter(Boolean);
  for (const part of relative.replace(/\\/g, '/').split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return '/' + parts.join('/');
}

/**
 * Famille et variante d'après le nom de fichier :
 *   Locker_F -> (Locker, F) · Rug_H -> (Rug, H) · WhiteBoard2 -> (WhiteBoard, 2) · TrashBin -> (TrashBin, '')
 */
export function splitFamilyName(fileName: string): { family: string; variantKey: string } {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '');
  const orientation = /^(.+?)_(F|B|L|R|H|V)$/i.exec(base);
  if (orientation) return { family: orientation[1], variantKey: orientation[2].toUpperCase() };
  const numbered = /^(.*?[a-z])(\d+)$/i.exec(base);
  if (numbered) return { family: numbered[1], variantKey: numbered[2] };
  return { family: base, variantKey: '' };
}

/** Lit les tuiles "image" de tous les tilesets intégrés à la carte, indexées par gid */
export function parseDecorTiles(map: TiledMapLike, baseDir: string = MAP_ASSETS_DIR): Map<number, DecorTile> {
  const tiles = new Map<number, DecorTile>();
  for (const tileset of map.tilesets ?? []) {
    for (const tile of tileset.tiles ?? []) {
      if (!tile.image) continue;
      const fileName = tile.image.replace(/\\/g, '/').split('/').pop() ?? tile.image;
      const forcedFamily = getProperty(tile.properties, 'famille');
      const split = splitFamilyName(fileName);
      // Famille forcée : la fin du nom de fichier sert de nom de variante (Toilet_Partition_H_Left -> "H_Left")
      const baseName = fileName.replace(/\.[a-z0-9]+$/i, '');
      if (typeof forcedFamily === 'string' && forcedFamily.trim() && baseName.toLowerCase().startsWith(`${forcedFamily.trim().toLowerCase()}_`)) {
        split.variantKey = baseName.slice(forcedFamily.trim().length + 1);
      }
      const collisions = (tile.objectgroup?.objects ?? [])
        .filter(o => (o.width ?? 0) > 0 && (o.height ?? 0) > 0)
        .map(o => ({ x: o.x, y: o.y, width: o.width!, height: o.height! }));
      tiles.set(tileset.firstgid + tile.id, {
        gid: tileset.firstgid + tile.id,
        image: resolveAssetPath(tile.image, baseDir),
        width: tile.imagewidth ?? 32,
        height: tile.imageheight ?? 32,
        collisions,
        family: typeof forcedFamily === 'string' && forcedFamily.trim() ? forcedFamily.trim() : split.family,
        variantKey: split.variantKey,
        transformable: isTrue(getProperty(tile.properties, 'transformable')),
        ground: isTrue(getProperty(tile.properties, 'sol')) || /^(rug|tapis)/i.test(split.family),
        table: booleanOr(getProperty(tile.properties, 'table'), /(^|_)(desk|table)\d*(_|$)/i.test(split.family)),
        tuckable: booleanOr(getProperty(tile.properties, 'rangeable'), /(^|_)(chair|armchair|stool)\d*(_|$)/i.test(split.family)),
        castsShadow: booleanOr(getProperty(tile.properties, 'ombre'), true),
        properties: tile.properties
      });
    }
  }
  return tiles;
}

function variantRank(key: string): number {
  const i = ORIENTATION_ORDER.indexOf(key);
  if (i >= 0) return i;
  if (/^\d+$/.test(key)) return 100 + Number(key);
  return key === '' ? -1 : 1000;
}

/** "Coffee_Machine_Red" -> "Coffee Machine Red" */
function humanize(family: string): string {
  return family.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
}

/** Rectangle englobant toutes les collisions d'une image (un seul rectangle par prop joué) */
function collisionBox(tile: DecorTile | undefined): PropVariant['collision'] {
  if (!tile || tile.ground || tile.collisions.length === 0) return undefined;
  const minX = Math.min(...tile.collisions.map(c => c.x));
  const minY = Math.min(...tile.collisions.map(c => c.y));
  const maxX = Math.max(...tile.collisions.map(c => c.x + c.width));
  const maxY = Math.max(...tile.collisions.map(c => c.y + c.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Rayon du cercle de collision d'un prop joué, d'après le rectangle de collision de l'objet */
function radiusFromTile(tile: DecorTile): number {
  const box = tile.collisions[0];
  const size = box ? Math.min(box.width, box.height) : Math.min(tile.width, tile.height) / 2;
  return Math.max(8, Math.min(22, Math.round(size / 2)));
}

/** PV par défaut : selon la taille de l'objet (1 tuile = 40 PV, 150 PV au maximum) */
function healthFromTile(tile: DecorTile): number {
  const tilesCovered = (tile.width * tile.height) / (32 * 32);
  return Math.max(30, Math.min(150, Math.round(20 + 20 * tilesCovered)));
}

/** Catalogue des props : props de base + une entrée par famille d'objets du tileset */
export interface PropCatalog {
  /** Tous les props connus (base + familles), pour dessiner n'importe quel objet ou joueur */
  props: PropDefinition[];
  /** Props proposés dans la roue de transformation (sans l'humain) */
  transformable: PropDefinition[];
  /** gid d'une tuile -> prop de sa famille et index de sa variante */
  byGid: Map<number, { prop: PropDefinition; variantIndex: number }>;
}

/**
 * Construit le catalogue des props :
 *  - les props de base (DEFAULT_PROPS) restent tels quels et toujours transformables ;
 *  - chaque famille du tileset devient un prop dont les variantes sont ses images.
 *    Si toutes ses images sont celles d'un prop de base (ex : Chair_F...), c'est ce prop qui est utilisé.
 */
export function buildPropCatalog(tiles: Map<number, DecorTile>): PropCatalog {
  const byGid = new Map<number, { prop: PropDefinition; variantIndex: number }>();
  const familiesBySlug = new Map<string, { labelSource: string; tiles: DecorTile[] }>();
  for (const tile of tiles.values()) {
    const slug = slugifyPropFamily(tile.family);
    let entry = familiesBySlug.get(slug);
    if (!entry) {
      entry = { labelSource: tile.family, tiles: [] };
      familiesBySlug.set(slug, entry);
    }
    entry.tiles.push(tile);
  }

  // Props de base clonés (pour ne jamais muter DEFAULT_PROPS) + collisions dessinées dans Tiled
  const tileByImage = new Map([...tiles.values()].map(t => [t.image, t]));
  const baseProps: PropDefinition[] = DEFAULT_PROPS.map(p => {
    const ownTiles = p.variants.map(v => tileByImage.get(v.assetPath)).filter((t): t is DecorTile => t !== undefined);
    return {
      ...p,
      tucksUnderTables: ownTiles.length > 0 ? ownTiles.some(t => t.tuckable) : p.tucksUnderTables,
      variants: p.variants.map(v => {
        const tile = tileByImage.get(v.assetPath);
        return {
          ...v,
          collision: collisionBox(tile) ?? v.collision,
          ...(tile && !tile.castsShadow ? { noShadow: true } : {})
        };
      })
    };
  });

  const props: PropDefinition[] = [...baseProps];
  const transformable: PropDefinition[] = baseProps.filter(p => p.internalName !== 'prop_human');

  const toOrientationName = (variantKey: string): string =>
    ORIENTATION_NAMES[variantKey] ??
    (/^\d+$/.test(variantKey) ? `Variante ${variantKey}` : variantKey ? humanize(variantKey) : 'Face');

  const slugs = [...familiesBySlug.keys()].sort((a, b) => a.localeCompare(b));
  slugs.forEach((slug, index) => {
    const { labelSource, tiles: rawMembers } = familiesBySlug.get(slug)!;
    const members = rawMembers.sort((a, b) => variantRank(a.variantKey) - variantRank(b.variantKey) || a.image.localeCompare(b.image));

    // Déduplication avec DEFAULT_PROPS : si au moins une image correspond à un prop de base
    // ou si le nom interne correspond (`prop_${slug}`), on enrichit ce prop de base avec
    // d'éventuelles nouvelles orientations Tiled au lieu de créer un doublon `decor_*`.
    const baseProp = baseProps.find(
      p => p.internalName !== 'prop_human' &&
        (members.some(t => p.variants.some(v => v.assetPath === t.image)) || p.internalName === `prop_${slug}`)
    );
    if (baseProp) {
      for (const t of members) {
        let variantIndex = baseProp.variants.findIndex(v => v.assetPath === t.image);
        if (variantIndex === -1) {
          baseProp.variants.push({
            assetPath: t.image,
            width: t.width,
            height: t.height,
            collision: collisionBox(t),
            orientationName: toOrientationName(t.variantKey),
            ...(t.castsShadow ? {} : { noShadow: true })
          });
          variantIndex = baseProp.variants.length - 1;
        }
        byGid.set(t.gid, { prop: baseProp, variantIndex });
      }
      if (members.some(t => t.tuckable)) {
        baseProp.tucksUnderTables = true;
      }
      return;
    }

    const first = members[0];
    const nameValue = members.map(t => getProperty(t.properties, 'nom')).find(v => typeof v === 'string' && v.trim());
    const healthValue = Number(members.map(t => getProperty(t.properties, 'pv')).find(v => v !== undefined));
    const variants: PropVariant[] = members.map(t => ({
      assetPath: t.image,
      width: t.width,
      height: t.height,
      collision: collisionBox(t),
      orientationName: toOrientationName(t.variantKey),
      ...(t.castsShadow ? {} : { noShadow: true })
    }));
    const prop: PropDefinition = {
      id: FAMILY_PROP_FIRST_ID + index,
      internalName: toDecorInternalName(labelSource),
      displayName: typeof nameValue === 'string' ? nameValue.trim() : humanize(labelSource),
      health: Number.isFinite(healthValue) && healthValue > 0 ? Math.round(healthValue) : healthFromTile(first),
      hitboxRadius: radiusFromTile(first),
      variants,
      assetPath: variants[0].assetPath,
      width: variants[0].width,
      height: variants[0].height,
      tucksUnderTables: members.some(t => t.tuckable)
    };
    props.push(prop);
    if (members.some(t => t.transformable)) transformable.push(prop);
    members.forEach((t, variantIndex) => byGid.set(t.gid, { prop, variantIndex }));
  });

  return { props, transformable, byGid };
}

export function findCatalogProp(catalog: PropCatalog, propId: number | undefined, internalName?: string): PropDefinition | undefined {
  if (internalName !== undefined && internalName !== '') {
    const byName = catalog.props.find(p => p.internalName === internalName);
    if (byName) return byName;
  }
  if (propId !== undefined) {
    return catalog.props.find(p => p.id === propId);
  }
  return undefined;
}

// =========================================================================
// Salles et variantes d'agencement
// =========================================================================

/** Un objet de décor posé sur la carte */
export interface DecorObject {
  id: string;
  /** Prop de la famille de l'objet (même rendu qu'un joueur transformé en cet objet) */
  prop: PropDefinition;
  variantIndex: number;
  /** Point au sol (comme pour un joueur) : le bas de l'image est à y + prop.hitboxRadius */
  x: number;
  y: number;
  /** Salle à laquelle l'objet appartient */
  room: string;
  /** Posé au sol (tapis) : dessiné sous les joueurs, sans collision */
  ground: boolean;
  /** Rectangles de collision en coordonnées monde (bloquent les déplacements) */
  collisions: Rectangle[];
  /** Table : on peut ranger un siège contre */
  table: boolean;
  /** Rectangle de l'image en coordonnées monde (affichage, transparence de proximité) */
  bounds: Rectangle;
  /** Pas d'ombre projetée : propriété "ombre" décochée sur l'objet posé (ou sur son image) */
  noShadow?: boolean;
}

/** Zone d'une salle (ou d'une sous-carte). Plusieurs zones peuvent porter le même nom. */
export interface DecorRoom {
  name: string;
  /** Rectangle englobant (test rapide avant le test précis) */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Contour de la zone en coordonnées monde (rectangle et polygone) */
  polygon?: { x: number; y: number }[];
  /** Zone elliptique (outil Ellipse de Tiled) */
  ellipse?: boolean;
  /**
   * Variante imposée pour cette salle (propriétés entières de la salle dans le calque "Salles") :
   * - "variante_partie" : toujours cette variante en partie, au lieu du tirage au hasard ;
   * - "variante_visite" : toujours cette variante pendant la visite libre.
   * La variante imposée est utilisée même si elle est vide dans cette salle (salle sans mobilier).
   */
  gameVariant?: number;
  tourVariant?: number;
}

/** Résultat de la lecture de la carte */
export interface DecorLayout {
  rooms: DecorRoom[];
  /** salle -> numéro de variante (1, 2, 3...) -> objets */
  variantsByRoom: Map<string, Map<number, DecorObject[]>>;
  catalog: PropCatalog;
  subMaps: SubMap[];
  /** Objets ignorés, formes douteuses... pour aider à corriger la carte */
  warnings: string[];
}

/** Serveur -> clients : variante tirée pour chaque salle et sous-carte jouée (la carte fait le reste) */
export interface MapLayoutPayload {
  /** Carte jouée (nom du fichier .tmj sans extension) */
  mapId: string;
  roomVariants: Record<string, number>;
  /** Nom de la sous-carte jouée, null = toute la carte */
  subMap: string | null;
}

/** Calque avec le décalage cumulé de ses groupes parents (propriété "Décalage" de Tiled) */
interface PlacedLayer {
  layer: TiledLayer;
  offsetX: number;
  offsetY: number;
}

/** Aplatit les groupes de calques de Tiled en cumulant leurs décalages */
function flattenLayers(layers: TiledLayer[], offsetX = 0, offsetY = 0): PlacedLayer[] {
  return layers.flatMap(l => {
    const ox = offsetX + (l.offsetx ?? 0);
    const oy = offsetY + (l.offsety ?? 0);
    return l.type === 'group' && l.layers ? flattenLayers(l.layers, ox, oy) : [{ layer: l, offsetX: ox, offsetY: oy }];
  });
}

/** Point dans un polygone quelconque (méthode du lancer de rayon) */
export function isPointInPolygon(x: number, y: number, polygon: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function isPointInRoom(room: DecorRoom, x: number, y: number): boolean {
  if (x < room.x || x > room.x + room.width || y < room.y || y > room.y + room.height) return false;
  if (room.ellipse) {
    const rx = room.width / 2;
    const ry = room.height / 2;
    const dx = (x - (room.x + rx)) / rx;
    const dy = (y - (room.y + ry)) / ry;
    return dx * dx + dy * dy <= 1;
  }
  return room.polygon ? isPointInPolygon(x, y, room.polygon) : true;
}

function findRoom(rooms: DecorRoom[], x: number, y: number): string {
  const room = rooms.find(r => isPointInRoom(r, x, y));
  return room ? room.name : OUTSIDE_ROOM;
}

/**
 * Convertit une forme en zone : rectangle, polygone (outil Polygone de Tiled) ou ellipse.
 * Les points d'un polygone sont relatifs à l'objet et tournent avec lui. Les formes vides
 * (un clic sans glisser dans Tiled, quelques pixels) sont ignorées.
 */
/** Numéro de variante (1, 2, …) lu dans une propriété de salle, ou undefined s'il est absent ou invalide */
function variantProperty(properties: TiledProperty[] | undefined, name: string): number | undefined {
  const raw = getProperty(properties, name);
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? value : undefined;
}

function toRoom(obj: TiledObject, index: number, offsetX = 0, offsetY = 0): DecorRoom | null {
  const room = toRoomShape(obj, index, offsetX, offsetY);
  if (!room) return null;
  const gameVariant = variantProperty(obj.properties, 'variante_partie');
  const tourVariant = variantProperty(obj.properties, 'variante_visite');
  if (gameVariant !== undefined) room.gameVariant = gameVariant;
  if (tourVariant !== undefined) room.tourVariant = tourVariant;
  return room;
}

function toRoomShape(obj: TiledObject, index: number, offsetX = 0, offsetY = 0): DecorRoom | null {
  const name = obj.name?.trim() || `salle_${index + 1}`;
  const angle = ((obj.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const ox = obj.x + offsetX;
  const oy = obj.y + offsetY;
  const toWorld = (px: number, py: number) => ({ x: ox + px * cos - py * sin, y: oy + px * sin + py * cos });

  let points: { x: number; y: number }[];
  if (obj.polygon && obj.polygon.length >= 3) {
    points = obj.polygon.map(p => toWorld(p.x, p.y));
  } else if ((obj.width ?? 0) >= 4 && (obj.height ?? 0) >= 4) {
    const w = obj.width!;
    const h = obj.height!;
    if (obj.ellipse && angle === 0) {
      return { name, x: ox, y: oy, width: w, height: h, ellipse: true };
    }
    points = [toWorld(0, 0), toWorld(w, 0), toWorld(w, h), toWorld(0, h)];
  } else {
    return null; // Point ou forme vide : pas une zone
  }

  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { name, x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY, polygon: points };
}

/**
 * Objet tuile de Tiled -> objet de décor. Tiled place un objet tuile par son coin bas-gauche ;
 * l'objet garde la taille de son image (un objet étiré dans Tiled n'est pas redimensionné).
 */
function toDecorObject(
  obj: TiledObject,
  tile: DecorTile,
  entry: { prop: PropDefinition; variantIndex: number },
  id: string,
  offsetX: number,
  offsetY: number
): Omit<DecorObject, 'room'> {
  const left = obj.x + offsetX;
  const bottom = obj.y + offsetY;
  const top = bottom - tile.height;
  return {
    id,
    prop: entry.prop,
    variantIndex: entry.variantIndex,
    x: left + tile.width / 2,
    y: bottom - entry.prop.hitboxRadius,
    ground: tile.ground,
    table: tile.table && !tile.ground,
    collisions: tile.ground ? [] : tile.collisions.map(c => ({ x: left + c.x, y: top + c.y, width: c.width, height: c.height })),
    bounds: { x: left, y: top, width: tile.width, height: tile.height },
    // La propriété posée sur l'objet l'emporte sur celle de l'image
    ...(booleanOr(getProperty(obj.properties, 'ombre'), tile.castsShadow) ? {} : { noShadow: true })
  };
}

/** Lit les calques "Salles" et "Objets_Vn", le tileset d'objets et les sous-cartes */
export function parseDecorLayout(map: TiledMapLike, baseDir: string = MAP_ASSETS_DIR): DecorLayout {
  const placed = flattenLayers(map.layers ?? []);
  const warnings: string[] = [];
  const tiles = parseDecorTiles(map, baseDir);
  const catalog = buildPropCatalog(tiles);

  const roomsLayer = placed.find(p => p.layer.type === 'objectgroup' && p.layer.name.toLowerCase() === DECOR_ROOMS_LAYER.toLowerCase());
  const rooms: DecorRoom[] = [];
  (roomsLayer?.layer.objects ?? []).forEach((o, i) => {
    const room = toRoom(o, i, roomsLayer!.offsetX, roomsLayer!.offsetY);
    if (room) rooms.push(room);
    else warnings.push(`[${DECOR_ROOMS_LAYER}] forme #${o.id} ignorée : vide ou trop petite`);
  });

  const variantsByRoom = new Map<string, Map<number, DecorObject[]>>();
  for (const { layer, offsetX, offsetY } of placed) {
    const match = layer.type === 'objectgroup' ? DECOR_VARIANT_LAYER_PATTERN.exec(layer.name) : null;
    if (!match) continue;
    const variantNumber = Number(match[1]);

    for (const obj of layer.objects ?? []) {
      const gid = (obj.gid ?? 0) & GID_MASK;
      const tile = tiles.get(gid);
      const entry = catalog.byGid.get(gid);
      if (!tile || !entry) {
        warnings.push(`[${layer.name}] objet #${obj.id} ignoré : ce n'est pas une image du tileset d'objets`);
        continue;
      }
      if (Math.abs(obj.rotation ?? 0) >= 1) {
        warnings.push(`[${layer.name}] objet #${obj.id} (${tile.family}) : rotation de ${obj.rotation}° ignorée, utilisez une variante d'orientation`);
      }
      const decor = toDecorObject(obj, tile, entry, `v${variantNumber}-${obj.id}`, offsetX, offsetY);
      const room = findRoom(rooms, decor.x, decor.y);

      if (!variantsByRoom.has(room)) variantsByRoom.set(room, new Map());
      const roomVariants = variantsByRoom.get(room)!;
      if (!roomVariants.has(variantNumber)) roomVariants.set(variantNumber, []);
      roomVariants.get(variantNumber)!.push({ ...decor, room });
    }
  }

  const subMaps = parseSubMaps(map, warnings);
  return { rooms, variantsByRoom, catalog, subMaps, warnings };
}

/**
 * Tire une variante au hasard pour chaque salle.
 * `random` renvoie un nombre dans [0, 1[ : le serveur fournit un générateur cryptographique.
 * Seules les variantes qui contiennent au moins un objet dans la salle sont candidates
 * (une salle oubliée dans une variante ne se retrouve donc pas vide par accident).
 */
export function pickRoomVariants(layout: DecorLayout, random: () => number): Record<string, number> {
  const roomVariants: Record<string, number> = {};
  const forced = forcedVariants(layout, 'game');
  const roomNames = [...layout.variantsByRoom.keys()].sort((a, b) => a.localeCompare(b));
  for (const roomName of roomNames) {
    // Variante imposée ("variante_partie") : pas de tirage, et le générateur n'est pas consommé
    // pour que les autres salles gardent le même tirage qu'avant
    if (forced.has(roomName)) continue;
    const candidates = [...layout.variantsByRoom.get(roomName)!.keys()].sort((a, b) => a - b);
    if (candidates.length === 0) continue;
    roomVariants[roomName] = candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
  }
  for (const [roomName, variant] of forced) roomVariants[roomName] = variant;
  return roomVariants;
}

/** Salles dont la variante est imposée, en partie ('game') ou pendant la visite ('tour') */
function forcedVariants(layout: DecorLayout, mode: 'game' | 'tour'): Map<string, number> {
  const forced = new Map<string, number>();
  for (const room of layout.rooms) {
    const variant = mode === 'game' ? room.gameVariant : room.tourVariant;
    if (variant !== undefined) forced.set(room.name, variant);
  }
  return forced;
}

/**
 * Variantes de la visite libre : pas de hasard, chaque salle prend sa plus petite variante non vide
 * (en pratique Objets_V1), sauf les salles qui imposent la leur avec "variante_visite".
 */
export function pickTourRoomVariants(layout: DecorLayout): Record<string, number> {
  const roomVariants: Record<string, number> = {};
  for (const [roomName, variants] of layout.variantsByRoom) {
    const first = [...variants.keys()].sort((a, b) => a - b)[0];
    if (first !== undefined) roomVariants[roomName] = first;
  }
  for (const [roomName, variant] of forcedVariants(layout, 'tour')) roomVariants[roomName] = variant;
  return roomVariants;
}

/** Objets de la manche, d'après la variante tirée pour chaque salle */
export function getDecorObjects(layout: DecorLayout, roomVariants: Record<string, number>): DecorObject[] {
  const objects: DecorObject[] = [];
  for (const [roomName, variant] of Object.entries(roomVariants)) {
    objects.push(...(layout.variantsByRoom.get(roomName)?.get(variant) ?? []));
  }
  return objects;
}

/** Rectangles de collision (pied des objets) : ils bloquent les déplacements et les tirs */
export function getDecorColliders(objects: DecorObject[]): Rectangle[] {
  return objects.flatMap(o => o.collisions);
}

/** Rectangles de collision sans les tables (un siège rangé contre une table est limité à part) */
export function getDecorSolidColliders(objects: DecorObject[]): Rectangle[] {
  return objects.filter(o => !o.table).flatMap(o => o.collisions);
}

/** Rectangles de collision des tables seules */
export function getDecorTableColliders(objects: DecorObject[]): Rectangle[] {
  return objects.filter(o => o.table).flatMap(o => o.collisions);
}

// =========================================================================
// Sous-cartes
// =========================================================================

export interface SpawnPoint {
  x: number;
  y: number;
}

export interface SubMap {
  name: string;
  /** Partie jouable ; absente = toute la carte */
  zone: DecorRoom | null;
  /** Murs de fermeture : rectangles de collision (une tuile chacun) */
  closures: Rectangle[];
  /** Tuiles de fermeture à dessiner (index dans la grille de la carte, gid) */
  closureTiles: { index: number; gid: number }[];
  spawns: { hunter: SpawnPoint[]; prop: SpawnPoint[] };
}

/** Infos d'une sous-carte pour le salon (choix de l'hôte) */
export interface SubMapInfo {
  name: string;
}

function findGroup(layers: TiledLayer[], name: string): { layer: TiledLayer; offsetX: number; offsetY: number } | null {
  for (const l of layers) {
    if (l.type !== 'group') continue;
    if (l.name.trim().toLowerCase() === name.toLowerCase()) return { layer: l, offsetX: l.offsetx ?? 0, offsetY: l.offsety ?? 0 };
    const inner = findGroup(l.layers ?? [], name);
    if (inner) return { layer: inner.layer, offsetX: (l.offsetx ?? 0) + inner.offsetX, offsetY: (l.offsety ?? 0) + inner.offsetY };
  }
  return null;
}

/** Lit le groupe "Sous-cartes" : un sous-groupe par sous-carte (Zone, Fermeture, Spawns) */
export function parseSubMaps(map: TiledMapLike, warnings: string[] = []): SubMap[] {
  const root = findGroup(map.layers ?? [], SUBMAPS_GROUP);
  if (!root) return [];
  const tileW = map.tilewidth ?? 32;
  const tileH = map.tileheight ?? 32;
  const subMaps: SubMap[] = [];

  for (const group of root.layer.layers ?? []) {
    if (group.type !== 'group') continue;
    const name = group.name.trim();
    const children = flattenLayers(group.layers ?? [], root.offsetX + (group.offsetx ?? 0), root.offsetY + (group.offsety ?? 0));
    const subMap: SubMap = { name, zone: null, closures: [], closureTiles: [], spawns: { hunter: [], prop: [] } };

    for (const { layer, offsetX, offsetY } of children) {
      const kind = layer.name.trim().toLowerCase();
      if (layer.type === 'objectgroup' && kind.startsWith('zone')) {
        const shapes = (layer.objects ?? []).map((o, i) => toRoom(o, i, offsetX, offsetY)).filter((r): r is DecorRoom => r !== null);
        if (shapes.length > 1) warnings.push(`[${SUBMAPS_GROUP}/${name}] plusieurs formes dans Zone : seule la première est utilisée`);
        subMap.zone = shapes[0] ? { ...shapes[0], name } : null;
      } else if (layer.type === 'tilelayer' && kind.startsWith('fermeture')) {
        const width = layer.width ?? 0;
        (layer.data ?? []).forEach((gid, index) => {
          if (!gid || width === 0) return;
          subMap.closureTiles.push({ index, gid: gid & GID_MASK });
          subMap.closures.push({ x: (index % width) * tileW, y: Math.floor(index / width) * tileH, width: tileW, height: tileH });
        });
      } else if (layer.type === 'objectgroup' && kind.startsWith('spawn')) {
        for (const o of layer.objects ?? []) {
          const role = String(getProperty(o.properties, 'role') ?? o.name ?? '').trim().toLowerCase();
          const point = { x: o.x + offsetX + (o.width ?? 0) / 2, y: o.y + offsetY + (o.height ?? 0) / 2 };
          if (role === 'hunter' || role === 'chasseur') subMap.spawns.hunter.push(point);
          else if (role === 'prop') subMap.spawns.prop.push(point);
          else warnings.push(`[${SUBMAPS_GROUP}/${name}] spawn #${o.id} ignoré : propriété role "hunter" ou "prop" attendue`);
        }
      }
    }
    subMaps.push(subMap);
  }
  return subMaps;
}

/** Sous-carte par défaut : celle qui n'a pas de zone (la carte entière), sinon aucune */
export function getDefaultSubMapName(subMaps: SubMap[]): string | null {
  return subMaps.find(s => s.zone === null)?.name ?? null;
}

export function findSubMap(subMaps: SubMap[], name: string | null | undefined): SubMap | null {
  if (!name) return null;
  return subMaps.find(s => s.name === name) ?? null;
}
