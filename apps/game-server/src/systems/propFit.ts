import { getCircleWallRect, getPropCollisionRect, getPropWallRect, tuckDepth, type PropDefinition, type Rectangle } from '@prop-hunt/shared';
import { GAME_CONFIG } from '../config/game.js';
import { checkCircleRectCollision } from './collision.js';

/** Forme de collision d'un joueur : rectangle de l'objet (Tiled) ou cercle */
type CollisionShape = { rect: Rectangle } | { circle: { x: number; y: number; radius: number } };

/** Forme utilisée contre les objets (pied Tiled) ou contre les murs (pied étiré vers le haut) */
function shapeOf(x: number, y: number, prop: PropDefinition | undefined, variantIndex: number, against: 'decor' | 'walls'): CollisionShape {
    const rect = against === 'walls' ? getPropWallRect(x, y, prop, variantIndex) : getPropCollisionRect(x, y, prop, variantIndex);
    if (rect) return { rect };
    const radius = prop?.hitboxRadius || GAME_CONFIG.PLAYER_RADIUS;
    // Cercle (humain) : contre les murs, son rectangle « murs » (même règle que pendant les déplacements)
    if (against === 'walls') return { rect: getCircleWallRect(x, y, radius) };
    return { circle: { x, y, radius } };
}

function overlaps(shape: CollisionShape, obstacle: Rectangle): boolean {
    if ('circle' in shape) return checkCircleRectCollision(shape.circle, obstacle);
    const r = shape.rect;
    return r.x < obstacle.x + obstacle.width && r.x + r.width > obstacle.x &&
        r.y < obstacle.y + obstacle.height && r.y + r.height > obstacle.y;
}

function isInsideMap(shape: CollisionShape, mapWidth: number, mapHeight: number): boolean {
    const box = 'rect' in shape
        ? shape.rect
        : { x: shape.circle.x - shape.circle.radius, y: shape.circle.y - shape.circle.radius, width: shape.circle.radius * 2, height: shape.circle.radius * 2 };
    return box.x >= 0 && box.y >= 0 && box.x + box.width <= mapWidth && box.y + box.height <= mapHeight;
}

export interface FitContext {
    x: number;
    y: number;
    currentProp: PropDefinition | undefined;
    currentVariant: number;
    /** Murs et fermetures (testés avec le rectangle « murs ») */
    walls: Rectangle[];
    /** Objets de décor hors tables (testés avec le pied Tiled) */
    decor: Rectangle[];
    /** Tables : un siège peut s'y ranger à moitié dessous, les autres objets non */
    tables: Rectangle[];
    mapWidth: number;
    mapHeight: number;
}

/**
 * Le joueur a-t-il la place de prendre cette forme là où il se trouve ?
 * Refusé si la nouvelle hitbox touche un mur ou un objet que l'actuelle ne touche pas :
 * un joueur déjà au contact d'un obstacle (ex : apparu dessus) n'est donc jamais bloqué par lui.
 */
export function canTakeShape(ctx: FitContext, prop: PropDefinition, variantIndex: number): boolean {
    for (const [against, obstacles] of [['walls', ctx.walls], ['decor', ctx.decor]] as const) {
        const next = shapeOf(ctx.x, ctx.y, prop, variantIndex, against);
        const current = shapeOf(ctx.x, ctx.y, ctx.currentProp, ctx.currentVariant, against);
        if (against === 'walls' && !isInsideMap(next, ctx.mapWidth, ctx.mapHeight) && isInsideMap(current, ctx.mapWidth, ctx.mapHeight)) return false;
        for (const obstacle of obstacles) {
            if (overlaps(next, obstacle) && !overlaps(current, obstacle)) return false;
        }
    }
    // Tables : un siège peut y entrer tant que le centre de son pied reste dehors. Un autre objet ne peut pas
    // y apparaître, y compris un siège rangé contre une table qui voudrait devenir autre chose (il serait coincé).
    const next = shapeOf(ctx.x, ctx.y, prop, variantIndex, 'decor');
    const current = shapeOf(ctx.x, ctx.y, ctx.currentProp, ctx.currentVariant, 'decor');
    const currentIsTucked = Boolean(ctx.currentProp?.tucksUnderTables);
    for (const table of ctx.tables) {
        if (!overlaps(next, table)) continue;
        if (prop.tucksUnderTables && 'rect' in next) {
            if (tuckDepth(next.rect, table) > 0) return false;
        } else if (currentIsTucked || !overlaps(current, table)) {
            return false;
        }
    }
    return true;
}

/**
 * Orientation à appliquer : celle demandée si elle tient, sinon la suivante qui tient (dans l'ordre
 * des orientations). Pour une simple rotation, l'orientation actuelle n'est pas proposée.
 * Retourne null si aucune ne tient : la transformation est refusée.
 */
export function findFittingVariant(ctx: FitContext, prop: PropDefinition, requestedVariant: number): number | null {
    const count = Math.max(1, prop.variants.length);
    const start = requestedVariant >= 0 && requestedVariant < count ? requestedVariant : 0;
    const isRotation = ctx.currentProp?.id === prop.id;
    for (let i = 0; i < count; i++) {
        const variant = (start + i) % count;
        if (isRotation && variant === ctx.currentVariant) continue;
        if (canTakeShape(ctx, prop, variant)) return variant;
    }
    return null;
}
