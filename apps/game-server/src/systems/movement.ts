import { Player, getPropCollisionRect, getPropWallRect, type Rectangle } from '@prop-hunt/shared';
import { GAME_CONFIG } from '../config/game.js';
import { isValidMovement, isBlockedByRects, isRectMoveBlocked } from './collision.js';

export interface SpeedAnomalyInfo {
    playerId: string;
    expectedMax: number;
    measured: number;
    action: string;
}

export function updatePlayerPosition(
    player: Player,
    vx: number,
    vy: number,
    deltaTime: number,
    obstacles: Rectangle[] = [],
    speedMultiplier: number = 1,
    ignoreObstacles: boolean = false,
    onSpeedAnomaly?: (info: SpeedAnomalyInfo) => void,
    /** Obstacles de décor de la manche : bloquants, mais on peut toujours s'en dégager si on est dessus */
    decorObstacles: Rectangle[] = []
): void {
    // Vérification d'anomalie de vitesse (vecteur d'entrée anormalement grand)
    const rawVx = Number.isFinite(vx) ? vx : 0;
    const rawVy = Number.isFinite(vy) ? vy : 0;
    const rawMagnitude = Math.hypot(rawVx, rawVy);

    // Un client légitime envoie vx, vy dans [-1, 1] (norme max ~1.414 en diagonale)
    let normalizedVx = rawVx;
    let normalizedVy = rawVy;

    if (rawMagnitude > 1.5) {
        const expectedMax = GAME_CONFIG.PLAYER_SPEED;
        const measured = Math.round(rawMagnitude * GAME_CONFIG.PLAYER_SPEED);
        onSpeedAnomaly?.({
            playerId: player.id,
            expectedMax,
            measured,
            action: 'VELOCITY_CLAMPED',
        });
        normalizedVx = rawVx / rawMagnitude;
        normalizedVy = rawVy / rawMagnitude;
    } else if (normalizedVx !== 0 && normalizedVy !== 0) {
        normalizedVx *= Math.SQRT1_2;
        normalizedVy *= Math.SQRT1_2;
    }

    // Application de la vitesse maximale autorisée par le serveur
    const effectiveSpeed = GAME_CONFIG.PLAYER_SPEED * speedMultiplier;
    const finalVx = normalizedVx * effectiveSpeed;
    const finalVy = normalizedVy * effectiveSpeed;

    // Calcul des positions futures souhaitées
    const nextX = player.x + finalVx * deltaTime;
    const nextY = player.y + finalVy * deltaTime;

    // Récupération des dimensions de la carte et de la hitbox dynamique du joueur
    const mapWidth = GAME_CONFIG.MAP_WIDTH;
    const mapHeight = GAME_CONFIG.MAP_HEIGHT;
    const playerRadius = ('currentProp' in player && player.currentProp?.hitboxRadius)
        ? player.currentProp.hitboxRadius
        : GAME_CONFIG.PLAYER_RADIUS;

    const activeObstacles = ignoreObstacles ? [] : obstacles;
    const activeDecor = ignoreObstacles ? [] : decorObstacles;

    // Joueur transformé en un objet qui a une collision dans Tiled : deux rectangles
    //  - pied (celui de Tiled) contre les objets de décor ;
    //  - « murs » (le même, étiré vers le haut) contre les murs et les fermetures, pour ne pas y grimper.
    const prop = 'currentProp' in player ? player.currentProp : undefined;
    const variantIndex = 'variantIndex' in player ? player.variantIndex ?? 0 : 0;
    if (getPropCollisionRect(player.x, player.y, prop, variantIndex)) {
        const foot = (x: number, y: number) => getPropCollisionRect(x, y, prop, variantIndex)!;
        const wall = (x: number, y: number) => getPropWallRect(x, y, prop, variantIndex)!;
        const isBlocked = (fromX: number, fromY: number, toX: number, toY: number) =>
            isRectMoveBlocked(wall(fromX, fromY), wall(toX, toY), [activeObstacles], mapWidth, mapHeight) ||
            isRectMoveBlocked(foot(fromX, fromY), foot(toX, toY), [activeDecor], mapWidth, mapHeight);

        if (!isBlocked(player.x, player.y, nextX, player.y)) {
            player.x = nextX;
        }
        if (!isBlocked(player.x, player.y, player.x, nextY)) {
            player.y = nextY;
        }
        return;
    }

    // 1. Test et application du mouvement sur l'axe X (permet de glisser le long d'un obstacle vertical)
    if (isValidMovement(nextX, player.y, playerRadius, mapWidth, mapHeight, activeObstacles) &&
        !isBlockedByRects(player.x, player.y, nextX, player.y, playerRadius, activeDecor)) {
        player.x = nextX;
    }

    // 2. Test et application du mouvement sur l'axe Y (permet de glisser le long d'un obstacle horizontal)
    if (isValidMovement(player.x, nextY, playerRadius, mapWidth, mapHeight, activeObstacles) &&
        !isBlockedByRects(player.x, player.y, player.x, nextY, playerRadius, activeDecor)) {
        player.y = nextY;
    }
}