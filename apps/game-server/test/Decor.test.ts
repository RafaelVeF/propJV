import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  parseDecorLayout,
  pickRoomVariants,
  pickTourRoomVariants,
  getDecorObjects,
  getDecorColliders,
  getDecorSolidColliders,
  getDecorTableColliders,
  getDefaultSubMapName,
  findSubMap,
  splitFamilyName,
  slugifyPropFamily,
  toDecorInternalName,
  resolveAssetPath,
  isPointInPolygon,
  isPointInRoom,
  getPropCollisionRect,
  getPropWallRect,
  getCircleWallRect,
  HUNTER_HITBOX_RADIUS,
  TABLE_TUCK_CENTER_MARGIN,
  PROP_WALL_MIN_HEIGHT,
  OUTSIDE_ROOM,
  PlayerRole,
  DEFAULT_PROPS,
  type Player,
  type TiledMapLike
} from '@prop-hunt/shared';
import { isBlockedByRects, isRectMoveBlocked } from '../src/systems/collision.js';
import { updatePlayerPosition } from '../src/systems/movement.js';
import { canTakeShape, findFittingVariant } from '../src/systems/propFit.js';
import { resolvePistolShot, WEAPON_HOLD_OFFSET_Y } from '../src/systems/combat.js';

const FIRST_GID = 257;

/** Générateur pseudo-aléatoire reproductible pour les tests (congruence linéaire) */
let seed = 42;
const nextRandom = () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

/** Tuile d'un tileset "collection d'images", avec un rectangle de collision facultatif */
function tile(id: number, image: string, width: number, height: number, collision?: [number, number, number, number], properties?: { name: string; type: string; value: unknown }[]) {
  return {
    id,
    image,
    imagewidth: width,
    imageheight: height,
    properties,
    objectgroup: collision
      ? { objects: [{ id: 1, x: collision[0], y: collision[1], width: collision[2], height: collision[3] }] }
      : undefined
  };
}

const transformable = [{ name: 'transformable', type: 'bool', value: true }];

/** Objet tuile Tiled : positionné par son coin bas-gauche */
function placed(id: number, tileId: number, x: number, y: number, width = 32, height = 64) {
  return { id, gid: FIRST_GID + tileId, x, y, width, height };
}

/** Petite carte de test : 2 salles, 3 variantes, un tileset d'objets et 2 sous-cartes */
function makeMap(): TiledMapLike {
  return {
    tilewidth: 32,
    tileheight: 32,
    tilesets: [
      { firstgid: 1, source: '../tilesets/tileset_32_propjv.tsx' },
      {
        firstgid: FIRST_GID,
        name: 'Objet',
        tiles: [
          tile(0, '../props/decor/Locker_F.png', 32, 64, [2, 40, 28, 22], transformable),
          tile(1, '../props/decor/Locker_B.png', 32, 64, [2, 40, 28, 22]),
          tile(2, '../props/decor/Locker_L.png', 32, 64, [4, 36, 24, 26]),
          tile(3, '../props/chair/Chair_F.png', 32, 64, [6, 40, 20, 20]),
          tile(4, '../props/decor/Detente/Rug_H.png', 96, 64),
          tile(5, '../props/decor/Poster_BDE.png', 32, 32),
          tile(6, '../props/decor/WhiteBoard1.png', 64, 32, undefined, [{ name: 'nom', type: 'string', value: 'Tableau blanc' }]),
          tile(7, '../props/decor/WhiteBoard2.png', 64, 32)
        ]
      }
    ],
    layers: [
      { name: 'ground', type: 'tilelayer' },
      {
        name: 'Salles', type: 'objectgroup', objects: [
          { id: 1, name: 'cuisine', x: 0, y: 0, width: 300, height: 300 },
          { id: 2, name: 'bureau', x: 400, y: 0, width: 300, height: 300 },
          { id: 3, name: '', x: 900, y: 900, width: 0.5, height: 0.5 }          // clic sans glisser
        ]
      },
      {
        name: 'Objets_V1', type: 'objectgroup', objects: [
          placed(10, 0, 100, 164),              // casier dans la cuisine
          placed(11, 3, 500, 164),              // chaise de base dans le bureau
          placed(12, 5, 1000, 1000, 32, 32),    // poster hors de toute salle
          placed(13, 4, 150, 250, 96, 64),      // tapis dans la cuisine
          { id: 14, x: 120, y: 120, point: true } // pas une image : ignoré
        ]
      },
      {
        name: 'Objets_V2', type: 'objectgroup', objects: [
          placed(20, 1, 200, 200),
          placed(21, 2, 450, 250)
        ]
      },
      {
        name: 'objets v3', type: 'objectgroup', objects: [
          placed(30, 6, 50, 100, 64, 32)        // la variante 3 n'a rien dans le bureau
        ]
      },
      {
        name: 'Sous-cartes', type: 'group', offsetx: 4, layers: [
          {
            name: 'Cuisine seule', type: 'group', layers: [
              { name: 'Zone', type: 'objectgroup', objects: [{ id: 50, x: 0, y: 0, polygon: [{ x: 0, y: 0 }, { x: 320, y: 0 }, { x: 320, y: 320 }, { x: 0, y: 320 }] }] },
              { name: 'Fermeture', type: 'tilelayer', width: 4, height: 2, data: [0, 151, 0, 0, 0, 0, 0, 182] },
              {
                name: 'Spawns', type: 'objectgroup', objects: [
                  { id: 60, x: 40, y: 40, point: true, properties: [{ name: 'role', type: 'string', value: 'hunter' }] },
                  { id: 61, x: 80, y: 80, point: true, properties: [{ name: 'role', type: 'string', value: 'prop' }] }
                ]
              }
            ]
          },
          {
            name: 'Carte Entière', type: 'group', layers: [
              { name: 'Spawns', type: 'objectgroup', objects: [{ id: 70, name: 'hunter', x: 10, y: 10, point: true }] }
            ]
          }
        ]
      }
    ]
  } as TiledMapLike;
}

describe('Objets de décor, props transformables et sous-cartes', () => {

  it('1. Familles : orientation, numéro de variante ou nom seul', () => {
    assert.deepStrictEqual(splitFamilyName('Locker_F.png'), { family: 'Locker', variantKey: 'F' });
    assert.deepStrictEqual(splitFamilyName('Radiator_Low_R.png'), { family: 'Radiator_Low', variantKey: 'R' });
    assert.deepStrictEqual(splitFamilyName('WhiteBoard2.png'), { family: 'WhiteBoard', variantKey: '2' });
    assert.deepStrictEqual(splitFamilyName('PC_Desk2_F.png'), { family: 'PC_Desk2', variantKey: 'F' });
    assert.deepStrictEqual(splitFamilyName('Toilet_Partition_H_Left.png'), { family: 'Toilet_Partition_H_Left', variantKey: '' });
    assert.deepStrictEqual(splitFamilyName('TrashBin.png'), { family: 'TrashBin', variantKey: '' });
    assert.strictEqual(resolveAssetPath('../props/decor/Locker_F.png'), '/assets/props/decor/Locker_F.png');
  });

  it('2. Catalogue : une famille marquée transformable devient un prop avec ses orientations dans l\'ordre', () => {
    const { catalog } = parseDecorLayout(makeMap());
    const locker = catalog.props.find(p => p.internalName === 'decor_locker')!;
    assert.ok(locker, 'la famille Locker existe');
    assert.deepStrictEqual(locker.variants.map(v => v.assetPath.split('/').pop()), ['Locker_F.png', 'Locker_B.png', 'Locker_L.png']);
    assert.ok(catalog.transformable.includes(locker), 'une seule tuile marquée suffit pour toute la famille');
    assert.ok(locker.id >= 1000, 'identifiant hors de la plage des props de base');

    const board = catalog.props.find(p => p.internalName === 'decor_whiteboard')!;
    assert.strictEqual(board.displayName, 'Tableau blanc', 'propriété "nom"');
    assert.strictEqual(board.variants.length, 2);
    assert.ok(!catalog.transformable.includes(board), 'non marquée : simple décor');

    // Les props de base restent transformables, l'humain n'est jamais dans la roue
    assert.ok(DEFAULT_PROPS.slice(1).every(p => catalog.transformable.some(t => t.id === p.id)));
    assert.ok(!catalog.transformable.some(p => p.internalName === 'prop_human'));
  });

  it('3. Une image d\'un prop de base (Chair_F) réutilise ce prop au lieu d\'en créer un nouveau', () => {
    const layout = parseDecorLayout(makeMap());
    const chair = DEFAULT_PROPS.find(p => p.internalName === 'prop_chair')!;
    assert.ok(!layout.catalog.props.some(p => p.internalName === 'decor_chair'));
    const objects = getDecorObjects(layout, { bureau: 1 });
    assert.strictEqual(objects[0].prop.id, chair.id);
    assert.strictEqual(objects[0].variantIndex, 0);
    // ... en récupérant la collision dessinée dans Tiled pour cette image
    assert.deepStrictEqual(objects[0].prop.variants[0].collision, { x: 6, y: 40, width: 20, height: 20 });
    assert.ok(layout.catalog.transformable.includes(objects[0].prop));
  });

  it('3b. Joueur transformé : même hitbox que l\'objet dans Tiled, bloqué par les murs, jamais coincé', () => {
    const { catalog } = parseDecorLayout(makeMap());
    const locker = catalog.props.find(p => p.internalName === 'decor_locker')!;
    // Hitbox placée comme l'objet de décor : image 32x64 dont le bas est à y + hitboxRadius
    const rect = getPropCollisionRect(116, 164 - locker.hitboxRadius, locker, 0)!;
    assert.deepStrictEqual(rect, { x: 102, y: 140, width: 28, height: 22 });

    const wall = { x: 140, y: 100, width: 32, height: 100 };
    const player = { id: 'p', x: 116, y: 164 - locker.hitboxRadius, role: PlayerRole.PROP, health: 60, currentProp: locker, variantIndex: 0 } as unknown as Player;
    // Vers la droite : s'arrête au mur (bord droit de la hitbox à x = 130 + déplacement)
    for (let i = 0; i < 30; i++) updatePlayerPosition(player, 1, 0, 0.05, [wall]);
    const after = getPropCollisionRect(player.x, player.y, locker, 0)!;
    assert.ok(after.x + after.width <= wall.x + 0.001, 'la hitbox ne rentre pas dans le mur');
    assert.ok(after.x + after.width > wall.x - 10, 'il avance jusqu\'au mur');

    // Rotation qui élargit la hitbox dans le mur : il peut repartir à gauche, pas s'enfoncer
    const start = { from: { x: 120, y: 140, width: 28, height: 22 } };
    assert.ok(isRectMoveBlocked(start.from, { ...start.from, x: 125 }, [[wall]], 3000, 3000));
    assert.ok(!isRectMoveBlocked(start.from, { ...start.from, x: 115 }, [[wall]], 3000, 3000));
  });

  it('3d. Rectangle « murs » : au moins une tuile de haut, même bas que le pied', () => {
    // Pot : image 32x64, pied Tiled 16x12 tout en bas
    const plant = {
      id: 2001, internalName: 'decor_plant', displayName: 'Plante', health: 40, hitboxRadius: 9,
      assetPath: 'p.png', width: 32, height: 64,
      variants: [{ assetPath: 'p.png', width: 32, height: 64, collision: { x: 8, y: 50, width: 16, height: 12 } }]
    };
    const wallRect = getPropWallRect(100, 300, plant, 0)!;
    const foot = getPropCollisionRect(100, 300, plant, 0)!;
    assert.strictEqual(wallRect.height, PROP_WALL_MIN_HEIGHT, 'pied de 12 px étiré à une tuile');
    assert.strictEqual(wallRect.y + wallRect.height, foot.y + foot.height, 'même bas que le pied');
    assert.strictEqual(wallRect.x, foot.x);

    // Petit objet (image 32x32, pied 12x8) : le rectangle « murs » fait au moins une tuile de haut
    const can = {
      id: 2002, internalName: 'decor_can', displayName: 'Canette', health: 20, hitboxRadius: 8,
      assetPath: 'c.png', width: 32, height: 32,
      variants: [{ assetPath: 'c.png', width: 32, height: 32, collision: { x: 10, y: 22, width: 12, height: 8 } }]
    };
    const canWall = getPropWallRect(100, 300, can, 0)!;
    const canFoot = getPropCollisionRect(100, 300, can, 0)!;
    assert.strictEqual(canWall.height, PROP_WALL_MIN_HEIGHT, 'hauteur minimale d\'une tuile');
    assert.strictEqual(canWall.y + canWall.height, canFoot.y + canFoot.height, 'toujours le même bas que le pied');

    // Mur horizontal au-dessus : le pot s'arrête quand le haut de son rectangle « murs » le touche
    const wall = { x: 0, y: 200, width: 400, height: 32 };
    const player = { id: 'p', x: 100, y: 330, role: PlayerRole.PROP, health: 40, currentProp: plant, variantIndex: 0 } as unknown as Player;
    for (let i = 0; i < 60; i++) updatePlayerPosition(player, 0, -1, 0.05, [wall]);
    const stopped = getPropWallRect(player.x, player.y, plant, 0)!;
    assert.ok(stopped.y >= 232 - 0.001 && stopped.y < 232 + 11, `arrêté contre le mur (haut du rectangle à ${stopped.y})`);

    // Un grand pied (40 px) n'est pas modifié
    const tall = { ...plant, variants: [{ ...plant.variants[0], collision: { x: 4, y: 20, width: 24, height: 40 } }] };
    assert.deepStrictEqual(getPropWallRect(100, 300, tall, 0), getPropCollisionRect(100, 300, tall, 0));

    // Un objet du décor juste au-dessus du pied n'arrête que le pied : le pot peut glisser derrière
    const desk = { x: 80, y: 250, width: 60, height: 20 };
    const p2 = { id: 'p2', x: 100, y: 330, role: PlayerRole.PROP, health: 40, currentProp: plant, variantIndex: 0 } as unknown as Player;
    for (let i = 0; i < 60; i++) updatePlayerPosition(p2, 0, -1, 0.05, [], 1, false, undefined, [desk]);
    const foot2 = getPropCollisionRect(p2.x, p2.y, plant, 0)!;
    assert.ok(Math.abs(foot2.y - (desk.y + desk.height)) < 11, 'arrêté par le pied contre le bureau');
  });

  it('3c. Place pour se transformer / tourner : refus si la hitbox touche un nouvel obstacle', () => {
    // Table : face = large (96 de large), côté = étroite (32 de large)
    const table = {
      id: 2000, internalName: 'decor_table', displayName: 'Table', health: 100, hitboxRadius: 10,
      assetPath: 'f.png', width: 96, height: 64,
      variants: [
        { assetPath: 'f.png', width: 96, height: 64, collision: { x: 0, y: 34, width: 96, height: 30 } },
        { assetPath: 'v.png', width: 32, height: 96, collision: { x: 0, y: 66, width: 32, height: 30 } }
      ]
    };
    const human = DEFAULT_PROPS[0];
    const wall = { x: 140, y: 0, width: 32, height: 400 };     // mur à 40 px à droite du joueur
    const ctx = { x: 100, y: 200, currentProp: human, currentVariant: 0, walls: [wall], decor: [] as typeof wall[], tables: [] as typeof wall[], mapWidth: 3000, mapHeight: 3000 };

    assert.ok(!canTakeShape(ctx, table, 0), 'la table de face rentrerait dans le mur');
    assert.ok(canTakeShape(ctx, table, 1), 'de côté, elle tient');
    assert.strictEqual(findFittingVariant(ctx, table, 0), 1, 'on prend l\'orientation suivante qui tient');

    // Déjà en table de côté : la rotation vers la face est refusée (aucune autre orientation ne tient)
    const asTable = { ...ctx, currentProp: table, currentVariant: 1 };
    assert.strictEqual(findFittingVariant(asTable, table, 0), null);

    // Loin du mur : tout tient
    const free = { ...ctx, walls: [{ x: 900, y: 0, width: 32, height: 32 }] };
    assert.strictEqual(findFittingVariant(free, table, 0), 0);

    // Un obstacle que la forme actuelle touche déjà ne bloque pas (on ne coince jamais un joueur)
    const touching = { ...ctx, walls: [{ x: 105, y: 190, width: 20, height: 20 }] };
    assert.ok(canTakeShape(touching, human, 0));
  });

  it('3d bis. Chasseur : rectangle « murs » de 32 px au-dessus de ses pieds', () => {
    const wall = { x: 0, y: 200, width: 400, height: 32 };
    const hunter = { id: 'h', x: 100, y: 300, role: PlayerRole.HUNTER, health: 100 } as unknown as Player;
    for (let i = 0; i < 60; i++) updatePlayerPosition(hunter, 0, -1, 0.05, [wall]);
    const rect = getCircleWallRect(hunter.x, hunter.y, HUNTER_HITBOX_RADIUS);
    assert.strictEqual(rect.height, PROP_WALL_MIN_HEIGHT);
    assert.ok(rect.y >= 232 - 0.001 && rect.y < 232 + 11, `arrêté avec le haut du rectangle contre le mur (${rect.y})`);
    assert.ok(hunter.y - HUNTER_HITBOX_RADIUS > 232 + 10, 'le cercle seul aurait laissé le chasseur avancer plus loin');
  });

  it('3e. Sièges : ils se rangent contre une table (à moitié dessous), les autres objets non', () => {
    const { catalog } = parseDecorLayout(makeMap());
    const chair = catalog.props.find(p => p.internalName === 'prop_chair')!;
    const can = catalog.props.find(p => p.internalName === 'prop_can')!;
    const locker = catalog.props.find(p => p.internalName === 'decor_locker')!;
    assert.ok(chair.tucksUnderTables, 'chaise : siège par défaut (famille Chair)');
    assert.ok(!can.tucksUnderTables && !locker.tucksUnderTables);

    // Pied de la chaise : 20x20 ; pied du bureau juste au-dessus d'elle
    const desk = { x: 100, y: 100, width: 64, height: 30 };
    const move = (prop: typeof chair, decor: typeof desk[], tables: typeof desk[]) => {
      const p = { id: 'p', x: 132, y: 200, role: PlayerRole.PROP, health: 50, currentProp: prop, variantIndex: 0 } as unknown as Player;
      for (let i = 0; i < 40; i++) updatePlayerPosition(p, 0, -1, 0.05, [], 1, false, undefined, decor, tables);
      return getPropCollisionRect(p.x, p.y, prop, 0)!;
    };
    const chairFoot = move(chair, [], [desk]);
    const centerY = chairFoot.y + chairFoot.height / 2;
    const tucked = desk.y + desk.height - chairFoot.y;
    assert.ok(tucked > 0, 'la chaise entre sous le bureau');
    assert.ok(Math.abs(centerY - (desk.y + desk.height + TABLE_TUCK_CENTER_MARGIN)) < 1, `centre du pied au bord du bureau (${centerY})`);

    // Bureau fin (pied de 8 px, plus petit que celui de la chaise) : elle ne le traverse pas
    const thinDesk = { x: 100, y: 100, width: 64, height: 8 };
    const thinFoot = move(chair, [], [thinDesk]);
    assert.ok(thinFoot.y + thinFoot.height / 2 >= thinDesk.y + thinDesk.height, 'jamais de l\'autre côté du bureau');
    const lockerFoot = move(locker, [desk], []);
    assert.ok(lockerFoot.y >= desk.y + desk.height - 0.001, 'le casier s\'arrête contre le bureau');

    // Transformation : un siège rangé contre une table ne peut pas devenir un objet qui n'est pas un siège
    const footOffset = getPropCollisionRect(0, 0, chair, 0)!;
    const ctx = {
      x: chairFoot.x - footOffset.x, y: chairFoot.y - footOffset.y, currentProp: chair, currentVariant: 0,
      walls: [], decor: [], tables: [desk], mapWidth: 3000, mapHeight: 3000
    };
    assert.ok(canTakeShape(ctx, chair, 0), 'rester une chaise : autorisé');
    assert.ok(!canTakeShape(ctx, can, 0), 'chaise rangée -> canette : refusé (elle serait dans le bureau)');
  });

  it('3f. Propriétés table / rangeable dans Tiled', () => {
    const map = makeMap();
    const tiles = (map.tilesets![1] as { tiles: unknown[] }).tiles;
    tiles.push(tile(20, '../props/decor/Wood_Desk_F.png', 64, 64, [0, 30, 64, 30]));
    tiles.push(tile(21, '../props/decor/Round_Table_F.png', 64, 64, [0, 30, 64, 30], [{ name: 'table', type: 'bool', value: false }]));
    tiles.push(tile(22, '../props/decor/Office_Chair_F.png', 32, 64, [4, 44, 24, 18]));
    tiles.push(tile(23, '../props/decor/Mop_Bucket_F.png', 32, 32, [4, 20, 24, 10], [{ name: 'rangeable', type: 'bool', value: true }]));
    tiles.push(tile(24, '../props/decor/Tableau_Mur.png', 32, 32));
    (map.layers.find(l => l.name === 'Objets_V1') as { objects: unknown[] }).objects.push(
      placed(80, 20, 600, 600, 64, 64), placed(81, 21, 700, 600, 64, 64)
    );
    const layout = parseDecorLayout(map);
    const objects = getDecorObjects(layout, { [OUTSIDE_ROOM]: 1 });
    assert.strictEqual(objects.find(o => o.id === 'v1-80')!.table, true, 'Desk dans le nom : table par défaut');
    assert.strictEqual(objects.find(o => o.id === 'v1-81')!.table, false, 'table = false : pas une table');
    assert.strictEqual(getDecorTableColliders(objects).length, 1);
    assert.ok(!getDecorSolidColliders(objects).some(r => r.x === 600));
    assert.ok(layout.catalog.props.find(p => p.internalName === 'decor_office_chair')!.tucksUnderTables, 'Office Chair : siège par défaut');
    assert.ok(layout.catalog.props.find(p => p.internalName === 'decor_mop_bucket')!.tucksUnderTables, 'rangeable = true');
  });

  it('4. Lecture : salles, variantes par salle, objets hors salle et objets ignorés', () => {
    const layout = parseDecorLayout(makeMap());
    assert.deepStrictEqual([...layout.variantsByRoom.get('cuisine')!.keys()].sort(), [1, 2, 3]);
    assert.deepStrictEqual([...layout.variantsByRoom.get('bureau')!.keys()].sort(), [1, 2]);
    assert.deepStrictEqual([...layout.variantsByRoom.get(OUTSIDE_ROOM)!.keys()], [1]);
    assert.ok(layout.warnings.some(w => w.includes('#14')), 'objet sans image signalé');
    assert.ok(layout.warnings.some(w => w.includes('forme #3')), 'forme vide signalée');
    assert.strictEqual(layout.rooms.length, 2);
  });

  it('5. Position : l\'image garde sa place Tiled, les collisions viennent de l\'éditeur de collision', () => {
    const layout = parseDecorLayout(makeMap());
    const [locker] = getDecorObjects(layout, { cuisine: 1 }).filter(o => o.id === 'v1-10');
    assert.deepStrictEqual(locker.bounds, { x: 100, y: 100, width: 32, height: 64 });
    assert.deepStrictEqual(locker.collisions, [{ x: 102, y: 140, width: 28, height: 22 }]);
    assert.strictEqual(locker.x, 116, 'centre horizontal de l\'image');
    assert.strictEqual(locker.y + locker.prop.hitboxRadius, 164, 'bas de l\'image = bas du sprite dessiné');
  });

  it('6. Tapis : au sol, sans collision ; poster : traversable mais n\'arrête pas les tirs', () => {
    const layout = parseDecorLayout(makeMap());
    const objects = getDecorObjects(layout, { cuisine: 1, [OUTSIDE_ROOM]: 1 });
    const rug = objects.find(o => o.id === 'v1-13')!;
    const poster = objects.find(o => o.id === 'v1-12')!;
    assert.strictEqual(rug.ground, true);
    assert.deepStrictEqual(rug.collisions, []);
    assert.deepStrictEqual(poster.collisions, []);
    assert.strictEqual(getDecorColliders(objects).length, 1, 'seul le casier bloque');
  });

  it('7. Tirage : une variante par salle, uniquement parmi celles qui ont des objets dans la salle', () => {
    const layout = parseDecorLayout(makeMap());
    for (const r of [0, 0.5, 0.99]) {
      const variants = pickRoomVariants(layout, () => r);
      assert.ok([1, 2].includes(variants.bureau), 'le bureau ne tombe jamais sur la variante 3 vide');
      assert.ok([1, 2, 3].includes(variants.cuisine));
    }
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const v = pickRoomVariants(layout, nextRandom);
      seen.add(`${v.cuisine}-${v.bureau}`);
    }
    assert.strictEqual(seen.size, 6, 'toutes les combinaisons cuisine x bureau sortent');
  });

  it('7b. Variante imposée par la salle : "variante_partie" en partie, "variante_visite" pendant la visite, même vide', () => {
    const map = makeMap();
    const rooms = (map.layers as Array<{ name: string; objects?: Array<Record<string, unknown>> }>).find(l => l.name === 'Salles')!;
    const bureau = rooms.objects!.find(o => o.name === 'bureau')!;
    bureau.properties = [
      { name: 'variante_partie', type: 'int', value: 2 },
      { name: 'variante_visite', type: 'int', value: 3 }
    ];
    const layout = parseDecorLayout(map);
    for (const r of [0, 0.5, 0.99]) {
      assert.strictEqual(pickRoomVariants(layout, () => r).bureau, 2, 'toujours la V2 en partie');
    }
    const tour = pickTourRoomVariants(layout);
    assert.strictEqual(tour.bureau, 3, 'la V3 pendant la visite, même vide');
    assert.strictEqual(getDecorObjects(layout, tour).filter(o => o.room === 'bureau').length, 0, 'salle sans mobilier');
    assert.strictEqual(tour.cuisine, 1, 'les autres salles gardent leur plus petite variante');

    // Sans propriété : la visite prend la plus petite variante non vide
    const plain = pickTourRoomVariants(parseDecorLayout(makeMap()));
    assert.strictEqual(plain.bureau, 1);
  });

  it('8. Sous-cartes : zone, fermetures, spawns, décalage du groupe et carte entière par défaut', () => {
    const { subMaps, warnings } = parseDecorLayout(makeMap());
    assert.deepStrictEqual(subMaps.map(s => s.name), ['Cuisine seule', 'Carte Entière']);
    const kitchen = findSubMap(subMaps, 'Cuisine seule')!;
    assert.ok(kitchen.zone && isPointInRoom(kitchen.zone, 100, 100) && !isPointInRoom(kitchen.zone, 500, 100));
    assert.strictEqual(kitchen.zone!.x, 4, 'le décalage du groupe "Sous-cartes" est appliqué');
    assert.deepStrictEqual(kitchen.closures, [
      { x: 32, y: 0, width: 32, height: 32 },
      { x: 96, y: 32, width: 32, height: 32 }
    ]);
    assert.deepStrictEqual(kitchen.closureTiles, [{ index: 1, gid: 151 }, { index: 7, gid: 182 }]);
    assert.deepStrictEqual(kitchen.spawns.hunter, [{ x: 44, y: 40 }]);
    assert.deepStrictEqual(kitchen.spawns.prop, [{ x: 84, y: 80 }]);
    assert.strictEqual(findSubMap(subMaps, 'Carte Entière')!.spawns.hunter.length, 1, 'role lu dans le nom de l\'objet');
    assert.strictEqual(getDefaultSubMapName(subMaps), 'Carte Entière');
    assert.strictEqual(findSubMap(subMaps, 'inconnue'), null);
    assert.ok(!warnings.some(w => w.includes('spawn')));
  });

  it('9. Collision des objets : bloque en s\'approchant, mais on peut toujours se dégager', () => {
    const rect = { x: 100, y: 100, width: 40, height: 20 };
    // Approche par la gauche : bloqué au contact
    assert.ok(isBlockedByRects(80, 110, 90, 110, 15, [rect]));
    // Loin de l'objet : libre
    assert.ok(!isBlockedByRects(20, 110, 30, 110, 15, [rect]));
    // Apparu à moitié dedans : il peut ressortir...
    assert.ok(!isBlockedByRects(105, 110, 95, 110, 15, [rect]));
    // ...mais pas s'enfoncer davantage
    assert.ok(isBlockedByRects(105, 110, 112, 110, 15, [rect]));
  });

  it('10. Seul le rectangle de collision Tiled d\'un objet arrête une balle, pas son image entière', () => {
    const layout = parseDecorLayout(makeMap());
    const colliders = getDecorColliders(getDecorObjects(layout, { cuisine: 1 }));  // casier : image y 100-164, pied y 140-162
    const shoot = (y: number) => {
      const hunter = { id: 'h', x: 20, y: y + WEAPON_HOLD_OFFSET_Y, role: PlayerRole.HUNTER, health: 100 } as unknown as Player;
      const target = { id: 'p', x: 250, y, role: PlayerRole.PROP, health: 100, currentProp: DEFAULT_PROPS[3], variantIndex: 0 } as unknown as Player;
      return resolvePistolShot(hunter, { x: 250, y }, [hunter, target], colliders);
    };
    assert.strictEqual(shoot(150).hits.length, 0, 'trajectoire à travers le pied : arrêtée par le casier');
    assert.strictEqual(shoot(120).hits[0]?.playerId, 'p', 'trajectoire au niveau du haut de l\'image : la balle passe');
  });

  it('11. Polygone concave : un point dans le creux n\'appartient pas à la salle', () => {
    const l = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 40 }, { x: 40, y: 40 }, { x: 40, y: 100 }, { x: 0, y: 100 }];
    assert.ok(isPointInPolygon(20, 80, l));
    assert.ok(!isPointInPolygon(80, 80, l));
  });

  it('12. Normalisation family -> decor_<slug> : [a-z0-9_] uniquement et <= 100 caractères', () => {
    assert.strictEqual(toDecorInternalName('Étagère Café #2!'), 'decor_etagere_cafe_2');
    assert.strictEqual(toDecorInternalName('  ---   '), 'decor_object');
    assert.strictEqual(slugifyPropFamily('PC-Desk__V2'), 'pc_desk_v2');

    const veryLong = ` Super_Objet_${'ab_cd_'.repeat(30)}Fin `;
    const internalName = toDecorInternalName(veryLong);
    assert.ok(internalName.length <= 100, `longueur ${internalName.length} <= 100`);
    assert.match(internalName, /^decor_[a-z0-9_]+$/);
    assert.ok(!internalName.endsWith('_'));
  });

  it('13. Déduplication DEFAULT_PROPS / Tiled : l\'ajout d\'une nouvelle orientation enrichit le prop de base sans créer de doublon ni muter DEFAULT_PROPS', () => {
    const baseDeskBefore = DEFAULT_PROPS.find(p => p.internalName === 'prop_desk')!;
    const initialVariantsCount = baseDeskBefore.variants.length;

    const map = makeMap();
    const tiles = (map.tilesets![1] as { tiles: unknown[] }).tiles;
    // prop_desk n'a que Desk_F et Desk_R dans DEFAULT_PROPS ; on ajoute Desk_B et Desk_L dans Tiled
    tiles.push(
      tile(40, '../props/desk/Desk_F.png', 64, 32, [0, 12, 64, 20], transformable),
      tile(41, '../props/desk/Desk_B.png', 64, 32, [0, 12, 64, 20], transformable),
      tile(42, '../props/desk/Desk_L.png', 32, 64, [4, 32, 24, 30], transformable),
      // Deux variantes de nom de famille qui slugifient vers la même clé
      tile(43, '../props/decor/Machine1.png', 32, 64, undefined, [{ name: 'famille', type: 'string', value: 'Coffee-Bar' }]),
      tile(44, '../props/decor/Machine2.png', 32, 64, undefined, [{ name: 'famille', type: 'string', value: 'Coffee Bar' }])
    );

    const { catalog } = parseDecorLayout(map);
    assert.ok(!catalog.props.some(p => p.internalName === 'decor_desk'), 'aucun doublon decor_desk');
    const deskInCatalog = catalog.props.find(p => p.internalName === 'prop_desk')!;
    assert.strictEqual(deskInCatalog.variants.length, initialVariantsCount + 2, 'Desk_B et Desk_L ont été fusionnés');
    assert.strictEqual(DEFAULT_PROPS.find(p => p.internalName === 'prop_desk')!.variants.length, initialVariantsCount, 'DEFAULT_PROPS reste immuable');
    assert.strictEqual(catalog.byGid.get(FIRST_GID + 41)?.prop.internalName, 'prop_desk');

    const coffeeBars = catalog.props.filter(p => p.internalName === 'decor_coffee_bar');
    assert.strictEqual(coffeeBars.length, 1, 'les familles de même slug sont fusionnées');
    assert.strictEqual(coffeeBars[0].variants.length, 2);
  });
});
