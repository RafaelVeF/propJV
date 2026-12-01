import {
  HUNTER_HITBOX_RADIUS,
  getCircleWallRect,
  type Rectangle
} from '@prop-hunt/shared';

export const TOUR_WALK_SPEED = 220;

interface TiledLayerNode {
  name?: string;
  type?: string;
  width?: number;
  data?: number[];
  layers?: TiledLayerNode[];
}

interface TiledMapDataLike {
  width?: number;
  height?: number;
  tilewidth?: number;
  tileheight?: number;
  layers?: TiledLayerNode[];
}

function findCollisionLayer(layers: TiledLayerNode[] | undefined): TiledLayerNode | null {
  if (!Array.isArray(layers)) return null;
  for (const layer of layers) {
    if (layer.type === 'group' && layer.layers) {
      const inner = findCollisionLayer(layer.layers);
      if (inner) return inner;
    }
    if (
      layer.type === 'tilelayer' &&
      (layer.name === 'Collision' || layer.name === 'Colision')
    ) {
      return layer;
    }
  }
  return null;
}

export function extractWallColliders(mapData: unknown): Rectangle[] {
  const map = (mapData && typeof mapData === 'object' ? mapData : null) as TiledMapDataLike | null;
  if (!map) return [];

  const tileW = map.tilewidth ?? 32;
  const tileH = map.tileheight ?? 32;
  const mapCols = map.width ?? 0;
  const collisionLayer = findCollisionLayer(map.layers);
  if (!collisionLayer?.data || mapCols <= 0) return [];

  const rects: Rectangle[] = [];
  const data = collisionLayer.data;
  for (let i = 0; i < data.length; i++) {
    if (data[i] > 0) {
      rects.push({
        x: (i % mapCols) * tileW,
        y: Math.floor(i / mapCols) * tileH,
        width: tileW,
        height: tileH
      });
    }
  }
  return rects;
}

function circleHitsRect(cx: number, cy: number, radius: number, rect: Rectangle): boolean {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

function rectsOverlapArea(a: Rectangle, b: Rectangle): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function isStepBlocked(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  radius: number,
  mapWidth: number,
  mapHeight: number,
  walls: readonly Rectangle[],
  decor: readonly Rectangle[]
): boolean {
  if (
    toX - radius < 0 ||
    toX + radius > mapWidth ||
    toY - radius < 0 ||
    toY + radius > mapHeight
  ) {
    return true;
  }

  const fromWallRect = getCircleWallRect(fromX, fromY, radius);
  const toWallRect = getCircleWallRect(toX, toY, radius);

  for (const wall of walls) {
    if (circleHitsRect(toX, toY, radius, wall)) return true;
    const nextOverlap = rectsOverlapArea(toWallRect, wall);
    if (nextOverlap > 0 && nextOverlap > rectsOverlapArea(fromWallRect, wall) + 1e-6) {
      return true;
    }
  }

  for (const rect of decor) {
    if (!circleHitsRect(toX, toY, radius, rect)) continue;
    const prevClosestX = Math.max(rect.x, Math.min(fromX, rect.x + rect.width));
    const prevClosestY = Math.max(rect.y, Math.min(fromY, rect.y + rect.height));
    const nextClosestX = Math.max(rect.x, Math.min(toX, rect.x + rect.width));
    const nextClosestY = Math.max(rect.y, Math.min(toY, rect.y + rect.height));
    const prevDistSq = (fromX - prevClosestX) ** 2 + (fromY - prevClosestY) ** 2;
    const nextDistSq = (toX - nextClosestX) ** 2 + (toY - nextClosestY) ** 2;
    if (nextDistSq < prevDistSq) {
      return true;
    }
  }

  return false;
}

export function stepTourPlayerPosition(
  pos: { x: number; y: number },
  vx: number,
  vy: number,
  dtSec: number,
  mapWidth: number,
  mapHeight: number,
  walls: readonly Rectangle[],
  decor: readonly Rectangle[],
  speed = TOUR_WALK_SPEED,
  radius = HUNTER_HITBOX_RADIUS
): void {
  if (vx === 0 && vy === 0) return;

  let nx = vx;
  let ny = vy;
  if (nx !== 0 && ny !== 0) {
    nx *= Math.SQRT1_2;
    ny *= Math.SQRT1_2;
  }

  const targetX = pos.x + nx * speed * dtSec;
  const targetY = pos.y + ny * speed * dtSec;

  if (!isStepBlocked(pos.x, pos.y, targetX, pos.y, radius, mapWidth, mapHeight, walls, decor)) {
    pos.x = targetX;
  }
  if (!isStepBlocked(pos.x, pos.y, pos.x, targetY, radius, mapWidth, mapHeight, walls, decor)) {
    pos.y = targetY;
  }
}

export function findSafeArrivalPosition(
  desiredX: number,
  desiredY: number,
  mapWidth: number,
  mapHeight: number,
  walls: readonly Rectangle[],
  decor: readonly Rectangle[],
  radius = HUNTER_HITBOX_RADIUS + 4
): { x: number; y: number } {
  const isPositionClear = (x: number, y: number): boolean => {
    if (x - radius < 0 || x + radius > mapWidth || y - radius < 0 || y + radius > mapHeight) {
      return false;
    }
    const wallRect = getCircleWallRect(x, y, radius);
    for (const w of walls) {
      if (circleHitsRect(x, y, radius, w) || rectsOverlapArea(wallRect, w) > 0) return false;
    }
    for (const d of decor) {
      if (circleHitsRect(x, y, radius, d)) return false;
    }
    return true;
  };

  if (walls.length === 0 && decor.length === 0) {
    return { x: desiredX, y: desiredY };
  }
  if (isPositionClear(desiredX, desiredY)) {
    return { x: desiredX, y: desiredY };
  }

  for (let dist = 16; dist <= 192; dist += 16) {
    for (let dx = -dist; dx <= dist; dx += 16) {
      for (let dy = -dist; dy <= dist; dy += 16) {
        if (Math.abs(dx) !== dist && Math.abs(dy) !== dist) continue;
        const cx = desiredX + dx;
        const cy = desiredY + dy;
        if (isPositionClear(cx, cy)) {
          return { x: cx, y: cy };
        }
      }
    }
  }

  return { x: desiredX, y: desiredY };
}
