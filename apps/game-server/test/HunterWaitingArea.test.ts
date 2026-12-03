import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HUNTER_WAITING_AREAS, getHunterWaitingPoint } from '../src/config/maps.js';
import { GAME_CONFIG } from '../src/config/game.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MAP_TMJ_PATH = path.resolve(__dirname, '../../client/public/assets/maps/map_01_32p.tmj');

interface TiledLayer { name: string; type: string; data?: number[] }
interface TiledMap { width: number; tilewidth: number; tileheight: number; layers: TiledLayer[] }

/** Le cercle du joueur touche-t-il une tuile du calque Collision ? */
function touchesWall(map: TiledMap, collision: number[], x: number, y: number, radius: number): boolean {
  const minTx = Math.floor((x - radius) / map.tilewidth);
  const maxTx = Math.floor((x + radius) / map.tilewidth);
  const minTy = Math.floor((y - radius) / map.tileheight);
  const maxTy = Math.floor((y + radius) / map.tileheight);
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (collision[ty * map.width + tx]) return true;
    }
  }
  return false;
}

describe("Salle d'attente des chasseurs", () => {
  it('donne une place différente à chaque chasseur, sans chevauchement', () => {
    const points = Array.from({ length: 16 }, (_, i) => getHunterWaitingPoint('map_01_32p', i)!);
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const d = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
        assert.ok(d >= GAME_CONFIG.PLAYER_RADIUS * 2, `chasseurs ${i} et ${j} trop proches (${d.toFixed(1)} px)`);
      }
    }
  });

  it("place les chasseurs sur l'herbe de la cour, loin des murs et des rochers", () => {
    const map = JSON.parse(fs.readFileSync(MAP_TMJ_PATH, 'utf8')) as TiledMap;
    const collision = map.layers.find((l) => l.name === 'Collision')?.data ?? [];
    assert.ok(HUNTER_WAITING_AREAS.map_01_32p, 'salle d\'attente définie pour map_01_32p');
    for (let i = 0; i < 16; i++) {
      const p = getHunterWaitingPoint('map_01_32p', i)!;
      assert.equal(
        touchesWall(map, collision, p.x, p.y, GAME_CONFIG.PLAYER_RADIUS),
        false,
        `chasseur ${i} en (${p.x}, ${p.y}) dans un mur`
      );
    }
  });

  it("renvoie null pour une carte sans salle d'attente (ancien comportement)", () => {
    assert.equal(getHunterWaitingPoint('map_01_16p', 0), null);
  });
});
