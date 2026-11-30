import { type Rectangle, type Circle } from '@prop-hunt/shared';

/**
 * Vérifie si une position future (sous forme de cercle, ex: un joueur) 
 * se trouve dans les limites de la carte, peu importe ses dimensions.
 */
export function isWithinMapBounds(
    x: number,
    y: number,
    radius: number,
    mapWidth: number,
    mapHeight: number
): boolean {
    return (
        x - radius >= 0 &&
        x + radius <= mapWidth &&
        y - radius >= 0 &&
        y + radius <= mapHeight
    );
}

/**
 * Vérifie la collision entre deux cercles (ex: joueur/joueur ou projectile/joueur).
 */
export function checkCircleCollision(c1: Circle, c2: Circle): boolean {
    const dx = c1.x - c2.x;
    const dy = c1.y - c2.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    return distance < c1.radius + c2.radius;
}

/**
 * Vérifie la collision entre un cercle et un obstacle rectangulaire (ex: un mur ou un décor).
 */
export function checkCircleRectCollision(circle: Circle, rect: Rectangle): boolean {
    // Trouve le point le plus proche du cercle sur le rectangle
    const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.width));
    const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.height));

    // Calcule la distance entre ce point et le centre du cercle
    const dx = circle.x - closestX;
    const dy = circle.y - closestY;

    return (dx * dx + dy * dy) < (circle.radius * circle.radius);
}

/**
 * Fonction générique globale pour valider si un déplacement vers (newX, newY) est valide
 * par rapport aux limites de la carte et à une liste optionnelle d'obstacles.
 */
export function isValidMovement(
    newX: number,
    newY: number,
    radius: number,
    mapWidth: number,
    mapHeight: number,
    obstacles: Rectangle[]
): boolean {
    // 1. Vérification des bordures de la map
    if (!isWithinMapBounds(newX, newY, radius, mapWidth, mapHeight)) {
        return false;
    }

    // 2. Vérification de la collision avec chaque obstacle de la map (chargé depuis le JSON Tiled)
    const playerCircle: Circle = { x: newX, y: newY, radius };
    for (const obstacle of obstacles) {
        if (checkCircleRectCollision(playerCircle, obstacle)) {
            return false; // Collision détectée avec un mur/décor
        }
    }

    return true;
}

/**
 * Obstacles de décor (rectangles de collision des objets de la manche) : bloque un déplacement
 * qui ferait chevaucher un objet en s'en rapprochant. Un joueur déjà superposé à un objet
 * (ex : objet tiré au sort sur un point d'apparition) peut donc toujours s'en dégager.
 */
export function isBlockedByRects(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    radius: number,
    rects: Rectangle[]
): boolean {
    for (const rect of rects) {
        const nextDist = distanceToRect(toX, toY, rect);
        if (nextDist >= radius) continue;
        // Déjà à l'intérieur : on autorise tout ce qui ne s'enfonce pas davantage
        if (nextDist < distanceToRect(fromX, fromY, rect) || isInsideRect(toX, toY, rect) && penetration(toX, toY, rect) > penetration(fromX, fromY, rect)) {
            return true;
        }
    }
    return false;
}

/** Surface commune de deux rectangles (0 s'ils se touchent seulement par un bord) */
function overlapArea(a: Rectangle, b: Rectangle): number {
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return w > 0 && h > 0 ? w * h : 0;
}

/** Ce qui dépasse de la carte (0 si le rectangle est entièrement dedans) */
function outsideMap(r: Rectangle, mapWidth: number, mapHeight: number): number {
    return Math.max(0, -r.x) + Math.max(0, r.x + r.width - mapWidth) + Math.max(0, -r.y) + Math.max(0, r.y + r.height - mapHeight);
}

/**
 * Déplacement d'un joueur transformé dont la hitbox est un rectangle (celui de l'objet dans Tiled).
 * Bloqué s'il le ferait entrer davantage dans un obstacle ou sortir de la carte. S'il chevauche déjà
 * quelque chose (ex : après une rotation qui élargit sa hitbox contre un mur), il peut toujours s'en dégager.
 */
export function isRectMoveBlocked(
    from: Rectangle,
    to: Rectangle,
    obstacleGroups: Rectangle[][],
    mapWidth: number,
    mapHeight: number
): boolean {
    if (outsideMap(to, mapWidth, mapHeight) > outsideMap(from, mapWidth, mapHeight)) return true;
    for (const obstacles of obstacleGroups) {
        for (const obstacle of obstacles) {
            const next = overlapArea(to, obstacle);
            if (next > 0 && next > overlapArea(from, obstacle) + 1e-6) return true;
        }
    }
    return false;
}

function isInsideRect(x: number, y: number, rect: Rectangle): boolean {
    return x > rect.x && x < rect.x + rect.width && y > rect.y && y < rect.y + rect.height;
}

/** Distance entre un point et le rectangle (0 si le point est dedans) */
function distanceToRect(x: number, y: number, rect: Rectangle): number {
    const closestX = Math.max(rect.x, Math.min(x, rect.x + rect.width));
    const closestY = Math.max(rect.y, Math.min(y, rect.y + rect.height));
    return Math.hypot(x - closestX, y - closestY);
}

/** Profondeur d'un point à l'intérieur du rectangle (distance au bord le plus proche) */
function penetration(x: number, y: number, rect: Rectangle): number {
    if (!isInsideRect(x, y, rect)) return 0;
    return Math.min(x - rect.x, rect.x + rect.width - x, y - rect.y, rect.y + rect.height - y);
}
