import { Player, getCircleWallRect, getPropCollisionRect, getPropWallRect, tuckDepth, type Rectangle } from '@prop-hunt/shared';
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
    decorObstacles: Rectangle[] = [],
    /**
     * Tables contre lesquelles le joueur (transformé en siège) peut se ranger : son pied peut y entrer
     * tant que son centre reste dehors (voir tuckDepth). Pour les autres joueurs, les tables sont dans decorObstacles.
     */
    tuckTables: Rectangle[] = []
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
        const activeTables = ignoreObstacles ? [] : tuckTables;
        // Siège rangé contre une table : il y entre jusqu'à la moitié de son pied, jamais au-delà
        // (il ne peut donc pas la traverser), et peut toujours en ressortir
        const tooDeepUnderTable = (from: Rectangle, to: Rectangle) => activeTables.some(table => {
            const next = tuckDepth(to, table);
            return next > 0 && next > tuckDepth(from, table) + 1e-6;
        });
        const isBlocked = (fromX: number, fromY: number, toX: number, toY: number) =>
            isRectMoveBlocked(wall(fromX, fromY), wall(toX, toY), [activeObstacles], mapWidth, mapHeight) ||
            isRectMoveBlocked(foot(fromX, fromY), foot(toX, toY), [activeDecor], mapWidth, mapHeight) ||
            tooDeepUnderTable(foot(fromX, fromY), foot(toX, toY));

        // Si le pas complet est bloqué, on avance quand même au plus près (recherche par dichotomie) :
        // le joueur vient au contact des obstacles au lieu de s'arrêter jusqu'à un pas avant
        const farthest = (fromX: number, fromY: number, toX: number, toY: number): number => {
            if (!isBlocked(fromX, fromY, toX, toY)) return 1;
            let lo = 0;
            let hi = 1;
            for (let i = 0; i < 6; i++) {
                const mid = (lo + hi) / 2;
                if (isBlocked(fromX, fromY, fromX + (toX - fromX) * mid, fromY + (toY - fromY) * mid)) hi = mid;
                else lo = mid;
            }
            return lo;
        };
        player.x += (nextX - player.x) * farthest(player.x, player.y, nextX, player.y);
        player.y += (nextY - player.y) * farthest(player.x, player.y, player.x, nextY);
        return;
    }

    // 1. Test et application du mouvement sur l'axe X (permet de glisser le long d'un obstacle vertical)
    // Joueur avec un cercle (chasseur, humain) : cercle contre tout, plus un rectangle « murs » contre
    // les murs et les fermetures, pour que son sprite ne passe pas par-dessus un mur en arrivant par le bas
    const wallRectAt = (x: number, y: number) => getCircleWallRect(x, y, playerRadius);
    const isWallBlocked = (fromX: number, fromY: number, toX: number, toY: number) =>
        isRectMoveBlocked(wallRectAt(fromX, fromY), wallRectAt(toX, toY), [activeObstacles], mapWidth, mapHeight);

    if (isValidMovement(nextX, player.y, playerRadius, mapWidth, mapHeight, activeObstacles) &&
        !isWallBlocked(player.x, player.y, nextX, player.y) &&
        !isBlockedByRects(player.x, player.y, nextX, player.y, playerRadius, activeDecor)) {
        player.x = nextX;
    }

    // 2. Test et application du mouvement sur l'axe Y (permet de glisser le long d'un obstacle horizontal)
    if (isValidMovement(player.x, nextY, playerRadius, mapWidth, mapHeight, activeObstacles) &&
        !isWallBlocked(player.x, player.y, player.x, nextY) &&
        !isBlockedByRects(player.x, player.y, player.x, nextY, playerRadius, activeDecor)) {
        player.y = nextY;
    }
}