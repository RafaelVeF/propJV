import {
    WeaponType,
    WEAPONS,
    WEAPON_ORDER,
    getPlayerHurtbox,
    isAlive,
    PlayerRole,
    type Player,
    type PropCloneData,
    type Rectangle,
    type WeaponStatePayload
} from '@prop-hunt/shared';

// =========================================================================
// SYSTÈME DE COMBAT AUTORITAIRE
// Le client envoie seulement "je tire avec telle arme vers tel point".
// Tout le reste (droit de tirer, munitions, délais, qui est touché, dégâts)
// est calculé ici, côté serveur.
// =========================================================================

/** Hauteur (en px) à laquelle le chasseur tient son arme par rapport à ses pieds */
export const WEAPON_HOLD_OFFSET_Y = 14;

export const DEFAULT_MINE_RECHARGE_MS = 10_000;

export interface Point {
    x: number;
    y: number;
}

/**
 * Intersection segment / rectangle (méthode des "slabs").
 * Retourne la fraction t ∈ [0, 1] du segment à laquelle on entre dans le rectangle,
 * 0 si le départ est déjà dedans, ou null s'il n'y a pas d'intersection.
 */
export function segmentRectIntersection(from: Point, to: Point, rect: Rectangle): number | null {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    let tMin = 0;
    let tMax = 1;

    const axes: [number, number, number, number][] = [
        [from.x, dx, rect.x, rect.x + rect.width],
        [from.y, dy, rect.y, rect.y + rect.height]
    ];

    for (const [origin, delta, min, max] of axes) {
        if (Math.abs(delta) < 1e-9) {
            if (origin < min || origin > max) return null; // Parallèle et en dehors
        } else {
            let t1 = (min - origin) / delta;
            let t2 = (max - origin) / delta;
            if (t1 > t2) [t1, t2] = [t2, t1];
            tMin = Math.max(tMin, t1);
            tMax = Math.min(tMax, t2);
            if (tMin > tMax) return null;
        }
    }
    return tMin;
}

/** Première intersection du segment avec un mur, ou null si la ligne est dégagée */
export function firstWallHit(from: Point, to: Point, obstacles: Rectangle[]): number | null {
    let closest: number | null = null;
    for (const wall of obstacles) {
        const t = segmentRectIntersection(from, to, wall);
        if (t !== null && (closest === null || t < closest)) closest = t;
    }
    return closest;
}

export function hasLineOfSight(from: Point, to: Point, obstacles: Rectangle[]): boolean {
    const t = firstWallHit(from, to, obstacles);
    return t === null || t >= 0.999;
}

/** Point du rectangle le plus proche d'un point donné */
export function closestPointOnRect(p: Point, rect: Rectangle): Point {
    return {
        x: Math.max(rect.x, Math.min(p.x, rect.x + rect.width)),
        y: Math.max(rect.y, Math.min(p.y, rect.y + rect.height))
    };
}

/** Point de départ d'une attaque (l'arme dans la main du chasseur) */
export function getAttackOrigin(attacker: Player): Point {
    return { x: attacker.x, y: attacker.y - WEAPON_HOLD_OFFSET_Y };
}

/** Joueurs qu'un chasseur peut blesser : les props vivants (pas de tir allié) */
function getDamageableTargets(players: Iterable<Player>, attackerId: string): Player[] {
    const targets: Player[] = [];
    for (const p of players) {
        if (p.id !== attackerId && p.role === PlayerRole.PROP && isAlive(p)) targets.push(p);
    }
    return targets;
}

function hurtboxOf(p: Player): Rectangle {
    const prop = 'currentProp' in p ? p.currentProp : undefined;
    const variantIndex = 'variantIndex' in p ? p.variantIndex ?? 0 : 0;
    return getPlayerHurtbox(p.x, p.y, prop, variantIndex);
}

export type AttackImpactKind = 'hider' | 'decor_prop' | 'wall' | 'none';

export interface AttackResult {
    origin: Point;
    impact: Point;
    hits: { playerId: string; damage: number }[];
    impactKind: AttackImpactKind;
    hitCloneId?: string | null;
}

function cloneHurtbox(clone: PropCloneData): Rectangle {
    return getPlayerHurtbox(clone.x, clone.y, clone.prop, clone.variantIndex ?? 0);
}

function resolveRayHit(
    attacker: Player,
    aim: Point,
    players: Iterable<Player>,
    walls: Rectangle[],
    range: number,
    damage: number,
    decorProps: Rectangle[] = [],
    clones: Iterable<PropCloneData> = []
): AttackResult {
    const origin = getAttackOrigin(attacker);
    const dx = aim.x - origin.x;
    const dy = aim.y - origin.y;
    const dist = Math.hypot(dx, dy);
    const dirX = dist > 1e-6 ? dx / dist : 1;
    const dirY = dist > 1e-6 ? dy / dist : 0;
    const end = {
        x: origin.x + dirX * range,
        y: origin.y + dirY * range
    };

    const wallT = firstWallHit(origin, end, walls);
    const decorT = decorProps.length > 0 ? firstWallHit(origin, end, decorProps) : null;

    let bestT = 1;
    let impactKind: AttackImpactKind = 'none';
    if (wallT !== null) {
        bestT = wallT;
        impactKind = 'wall';
    }
    if (decorT !== null && decorT < bestT) {
        bestT = decorT;
        impactKind = 'decor_prop';
    }

    let hitId: string | null = null;
    let hitCloneId: string | null = null;
    // Les clones passent en premier : un leurre posé sur son propriétaire doit encaisser le tir
    // (le propriétaire n'est touché que s'il est strictement plus proche).
    for (const clone of clones) {
        if (clone.ownerId === attacker.id) continue;
        const t = segmentRectIntersection(origin, end, cloneHurtbox(clone));
        if (t !== null && t < bestT) {
            bestT = t;
            hitId = null;
            hitCloneId = clone.id;
            impactKind = 'hider';
        }
    }
    for (const target of getDamageableTargets(players, attacker.id)) {
        const t = segmentRectIntersection(origin, end, hurtboxOf(target));
        if (t !== null && t < bestT) {
            bestT = t;
            hitId = target.id;
            hitCloneId = null;
            impactKind = 'hider';
        }
    }

    return {
        origin,
        impact: { x: origin.x + (end.x - origin.x) * bestT, y: origin.y + (end.y - origin.y) * bestT },
        hits: hitId ? [{ playerId: hitId, damage }] : [],
        impactKind,
        hitCloneId
    };
}

/**
 * PISTOLET : tir instantané en ligne droite (hitscan).
 * Touche le premier Hider sur la trajectoire, sauf si un mur ou un objet du décor est plus proche.
 * Distingue `hider`, `decor_prop`, `wall` et `none` pour n'appliquer la pénalité que sur un faux prop.
 */
export function resolvePistolShot(
    attacker: Player,
    aim: Point,
    players: Iterable<Player>,
    walls: Rectangle[],
    decorProps: Rectangle[] = [],
    clones: Iterable<PropCloneData> = []
): AttackResult {
    const weapon = WEAPONS[WeaponType.PISTOL];
    return resolveRayHit(attacker, aim, players, walls, weapon.range, weapon.damage, decorProps, clones);
}

/**
 * ZAP : rayon laser continu dans la direction visée, bloqué par les murs et les props.
 */
export function resolveZapBeam(
    attacker: Player,
    aim: Point,
    players: Iterable<Player>,
    walls: Rectangle[],
    decorProps: Rectangle[] = [],
    clones: Iterable<PropCloneData> = []
): { origin: Point; impact: Point; hitPlayerId: string | null; impactKind: AttackImpactKind; hitCloneId?: string | null } {
    const result = resolveRayHit(attacker, aim, players, walls, WEAPONS[WeaponType.ZAP].range, 0, decorProps, clones);
    return {
        origin: result.origin,
        impact: result.impact,
        hitPlayerId: result.hits[0]?.playerId ?? null,
        impactKind: result.impactKind,
        hitCloneId: result.hitCloneId ?? null
    };
}

function isRectInMeleeArc(
    origin: Point,
    aimAngle: number,
    halfArc: number,
    range: number,
    rect: Rectangle,
    blockingObstacles: Rectangle[]
): { dist: number; point: Point } | null {
    const point = closestPointOnRect(origin, rect);
    const dist = Math.hypot(point.x - origin.x, point.y - origin.y);
    if (dist > range) return null;

    if (dist > 4) {
        const angle = Math.atan2(point.y - origin.y, point.x - origin.x);
        let diff = Math.abs(angle - aimAngle);
        if (diff > Math.PI) diff = 2 * Math.PI - diff;
        if (diff > halfArc) return null;
    }
    if (!hasLineOfSight(origin, point, blockingObstacles)) return null;
    return { dist, point };
}

/**
 * PIED DE BICHE : coup au corps à corps dans un arc devant le chasseur.
 * Frappe le Hider le plus proche dans l'arc et à portée, sinon détecte si un objet du décor est touché.
 */
export function resolveMeleeHit(
    attacker: Player,
    aim: Point,
    players: Iterable<Player>,
    walls: Rectangle[],
    decorProps: Rectangle[] = [],
    clones: Iterable<PropCloneData> = []
): AttackResult {
    const weapon = WEAPONS[WeaponType.CROWBAR];
    const origin = getAttackOrigin(attacker);
    const aimAngle = Math.atan2(aim.y - origin.y, aim.x - origin.x);
    const halfArc = ((weapon.arcDegrees ?? 90) * Math.PI) / 360;
    const allObstacles = decorProps.length > 0 ? walls.concat(decorProps) : walls;

    let best: { id: string; dist: number; point: Point; isClone: boolean } | null = null;
    // Comme pour les tirs : un clone qui chevauche son propriétaire encaisse le coup.
    for (const clone of clones) {
        if (clone.ownerId === attacker.id) continue;
        const hit = isRectInMeleeArc(origin, aimAngle, halfArc, weapon.range, cloneHurtbox(clone), allObstacles);
        if (hit && (!best || hit.dist < best.dist)) {
            best = { id: clone.id, dist: hit.dist, point: hit.point, isClone: true };
        }
    }
    for (const target of getDamageableTargets(players, attacker.id)) {
        const hit = isRectInMeleeArc(origin, aimAngle, halfArc, weapon.range, hurtboxOf(target), allObstacles);
        if (hit && (!best || hit.dist < best.dist)) {
            best = { id: target.id, dist: hit.dist, point: hit.point, isClone: false };
        }
    }

    if (best) {
        return {
            origin,
            impact: best.point,
            hits: best.isClone ? [] : [{ playerId: best.id, damage: weapon.damage }],
            impactKind: 'hider',
            hitCloneId: best.isClone ? best.id : null
        };
    }

    // Aucun Hider touch? : v?rifie si le coup atteint un objet/prop du d?cor (sans mur devant)
    let bestDecor: { dist: number; point: Point } | null = null;
    for (const decorRect of decorProps) {
        const hit = isRectInMeleeArc(origin, aimAngle, halfArc, weapon.range, decorRect, walls);
        if (hit && (!bestDecor || hit.dist < bestDecor.dist)) {
            bestDecor = hit;
        }
    }

    const swingPoint = {
        x: origin.x + Math.cos(aimAngle) * weapon.range,
        y: origin.y + Math.sin(aimAngle) * weapon.range
    };
    return {
        origin,
        impact: bestDecor ? bestDecor.point : swingPoint,
        hits: [],
        impactKind: bestDecor ? 'decor_prop' : 'none',
        hitCloneId: null
    };
}

/**
 * Calcul commun du point d'atterrissage d'un projectile lancé (limité par la portée et arrêté par les murs).
 */
export function computeThrowLanding(attacker: Player, aim: Point, obstacles: Rectangle[], range: number): { origin: Point; landing: Point } {
    const origin = getAttackOrigin(attacker);
    const dx = aim.x - origin.x;
    const dy = aim.y - origin.y;
    const dist = Math.hypot(dx, dy);
    const travel = Math.min(dist, range);
    const dirX = dist > 1e-6 ? dx / dist : 1;
    const dirY = dist > 1e-6 ? dy / dist : 0;
    let landing = { x: origin.x + dirX * travel, y: origin.y + dirY * travel };

    const wallT = firstWallHit(origin, landing, obstacles);
    if (wallT !== null) {
        // Le projectile s'arrête juste devant le mur (4 px de marge)
        const stopDist = Math.max(0, travel * wallT - 4);
        landing = { x: origin.x + dirX * stopDist, y: origin.y + dirY * stopDist };
    }
    return { origin, landing };
}

/**
 * GRENADE : calcule le point d'atterrissage (limité par la portée et arrêté par les murs).
 */
export function computeGrenadeLanding(attacker: Player, aim: Point, obstacles: Rectangle[]): { origin: Point; landing: Point } {
    return computeThrowLanding(attacker, aim, obstacles, WEAPONS[WeaponType.GRENADE].range);
}

/**
 * MINE : calcule le point de pose de la mine (même fonctionnement que la grenade).
 */
export function computeMineLanding(attacker: Player, aim: Point, obstacles: Rectangle[]): { origin: Point; landing: Point } {
    return computeThrowLanding(attacker, aim, obstacles, WEAPONS[WeaponType.MINE].range);
}

/**
 * Vérifie si un prop vivant passe dans le rayon de détection d'une mine armée.
 */
export function shouldMineDetonate(
    minePos: Point,
    hunterId: string,
    players: Iterable<Player>,
    walls: Rectangle[],
    triggerRadius: number = WEAPONS[WeaponType.MINE].triggerRadius ?? 22,
    decorProps: Rectangle[] = []
): boolean {
    const blockers = decorProps.length > 0 ? walls.concat(decorProps) : walls;
    for (const target of getDamageableTargets(players, hunterId)) {
        const point = closestPointOnRect(minePos, hurtboxOf(target));
        const dist = Math.hypot(point.x - minePos.x, point.y - minePos.y);
        if (dist <= triggerRadius && hasLineOfSight(minePos, point, blockers)) {
            return true;
        }
    }
    return false;
}

/**
 * EXPLOSION (grenade / mine) : dégâts de zone, dégressifs avec la distance, bloqués par les murs.
 */
export function resolveExplosion(
    center: Point,
    attackerId: string,
    players: Iterable<Player>,
    obstacles: Rectangle[],
    weaponType: WeaponType.GRENADE | WeaponType.MINE = WeaponType.GRENADE,
    clones: Iterable<PropCloneData> = []
): { hits: { playerId: string; damage: number }[]; hitCloneIds: string[] } {
    const weapon = WEAPONS[weaponType];
    const radius = weapon.blastRadius ?? 80;
    const edgeRatio = weapon.edgeDamageRatio ?? 0.35;
    const hits: { playerId: string; damage: number }[] = [];
    const hitCloneIds: string[] = [];

    for (const target of getDamageableTargets(players, attackerId)) {
        const point = closestPointOnRect(center, hurtboxOf(target));
        const dist = Math.hypot(point.x - center.x, point.y - center.y);
        if (dist > radius) continue;
        if (!hasLineOfSight(center, point, obstacles)) continue;
        const falloff = 1 - (1 - edgeRatio) * (dist / radius);
        hits.push({ playerId: target.id, damage: Math.round(weapon.damage * falloff) });
    }
    for (const clone of clones) {
        if (clone.ownerId === attackerId) continue;
        const point = closestPointOnRect(center, cloneHurtbox(clone));
        const dist = Math.hypot(point.x - center.x, point.y - center.y);
        if (dist > radius) continue;
        if (!hasLineOfSight(center, point, obstacles)) continue;
        hitCloneIds.push(clone.id);
    }
    return { hits, hitCloneIds };
}

export function explosionHitsDecorProp(
    center: Point,
    walls: Rectangle[],
    decorProps: Rectangle[],
    weaponType: WeaponType.GRENADE | WeaponType.MINE = WeaponType.GRENADE
): boolean {
    const radius = WEAPONS[weaponType].blastRadius ?? 80;
    for (const rect of decorProps) {
        const point = closestPointOnRect(center, rect);
        const dist = Math.hypot(point.x - center.x, point.y - center.y);
        if (dist <= radius && hasLineOfSight(center, point, walls)) {
            return true;
        }
    }
    return false;
}

// =========================================================================
// ARSENAL D'UN CHASSEUR : munitions, rechargement, zap continu, mines et délais
// =========================================================================

/** Mine posée, telle que la voit la fonction de ramassage */
export interface PickableMine extends Point {
    id: string;
    hunterId: string;
    /** Moment où la mine a fini sa course et est posée au sol */
    armedAt: number;
}

/**
 * Mine que le chasseur peut ramasser : une des siennes, déjà posée au sol, à moins de
 * `radius` px de lui. S'il y en a plusieurs, la plus proche. null sinon.
 */
export function findPickableMine<T extends PickableMine>(
    mines: readonly T[],
    hunterId: string,
    hunterPos: Point,
    now: number,
    radius: number = WEAPONS[WeaponType.MINE].pickupRadius ?? 36
): T | null {
    let best: T | null = null;
    let bestDist = radius;
    for (const mine of mines) {
        if (mine.hunterId !== hunterId || now < mine.armedAt) continue;
        const dist = Math.hypot(mine.x - hunterPos.x, mine.y - hunterPos.y);
        if (dist <= bestDist) {
            best = mine;
            bestDist = dist;
        }
    }
    return best;
}

export type UseRefusal = 'COOLDOWN' | 'RELOADING' | 'NO_AMMO' | 'ACTIVE' | 'MAX_DEPLOYED';

export class HunterArsenal {
    private ammo: number;
    private reloadEndsAt = 0;
    private zapEndsAt = 0;
    private mineCharges: number;
    private deployedMines = 0;
    private nextMineRechargeAt = 0;
    private readonly nextUseAt = new Map<WeaponType, number>();

    constructor() {
        this.ammo = WEAPONS[WeaponType.PISTOL].magazineSize ?? 0;
        this.mineCharges = this.getMaxTotalMines();
    }

    private getMaxTotalMines(): number {
        return WEAPONS[WeaponType.MINE].maxDeployed ?? 5;
    }

    private getMineRechargeDurationMs(): number {
        const def = WEAPONS[WeaponType.MINE] as { rechargeMs?: number; cooldownMs: number };
        return def.rechargeMs ?? DEFAULT_MINE_RECHARGE_MS;
    }

    /** Démarre ou arrête la régénération des mines selon le plafond (inventaire + carte < 5) */
    private syncMineRechargeTimer(now: number): void {
        const maxTotal = this.getMaxTotalMines();
        if (this.mineCharges + this.deployedMines >= maxTotal) {
            this.nextMineRechargeAt = 0;
        } else if (this.nextMineRechargeAt === 0) {
            this.nextMineRechargeAt = now + this.getMineRechargeDurationMs();
        }
    }

    /** Termine un rechargement ou une émission Zap si son délai est écoulé. Retourne true si l'état a changé. */
    public update(now: number): boolean {
        let changed = false;
        if (this.reloadEndsAt > 0 && now >= this.reloadEndsAt) {
            this.ammo = WEAPONS[WeaponType.PISTOL].magazineSize ?? 0;
            this.reloadEndsAt = 0;
            changed = true;
        }
        if (this.zapEndsAt > 0 && now >= this.zapEndsAt) {
            this.zapEndsAt = 0;
            changed = true;
        }

        const maxTotal = this.getMaxTotalMines();
        if (this.nextMineRechargeAt > 0 && now >= this.nextMineRechargeAt) {
            const rechargeMs = this.getMineRechargeDurationMs();
            while (
                this.nextMineRechargeAt > 0 &&
                now >= this.nextMineRechargeAt &&
                this.mineCharges + this.deployedMines < maxTotal
            ) {
                this.mineCharges += 1;
                changed = true;
                if (this.mineCharges + this.deployedMines < maxTotal) {
                    this.nextMineRechargeAt += rechargeMs;
                } else {
                    this.nextMineRechargeAt = 0;
                }
            }
        }

        return changed;
    }

    public getAmmo(): number {
        return this.ammo;
    }

    public isReloading(now: number): boolean {
        return this.reloadEndsAt > now;
    }

    public isZapActive(now: number): boolean {
        return this.zapEndsAt > now;
    }

    public getMineCharges(): number {
        return this.mineCharges;
    }

    /**
     * Le chasseur a ramassé une de ses mines : elle quitte la carte et revient dans son
     * inventaire (sans dépasser le plafond inventaire + carte).
     */
    public pickUpMine(now: number): void {
        this.deployedMines = Math.max(0, this.deployedMines - 1);
        this.mineCharges = Math.min(this.getMaxTotalMines() - this.deployedMines, this.mineCharges + 1);
        this.syncMineRechargeTimer(now);
    }

    public getDeployedMines(): number {
        return this.deployedMines;
    }

    public setDeployedMines(count: number, now: number = Date.now()): void {
        this.deployedMines = Math.max(0, count);
        const maxTotal = this.getMaxTotalMines();
        if (this.mineCharges + this.deployedMines > maxTotal) {
            this.mineCharges = Math.max(0, maxTotal - this.deployedMines);
        }
        this.syncMineRechargeTimer(now);
    }

    /** Vérifie si l'arme peut être utilisée maintenant (null = autorisé) */
    public checkUse(weapon: WeaponType, now: number): UseRefusal | null {
        this.update(now);
        if (weapon === WeaponType.ZAP && this.isZapActive(now)) return 'ACTIVE';
        if (now < (this.nextUseAt.get(weapon) ?? 0)) return 'COOLDOWN';
        if (weapon === WeaponType.PISTOL) {
            if (this.isReloading(now)) return 'RELOADING';
            if (this.ammo <= 0) return 'NO_AMMO';
        }
        if (weapon === WeaponType.MINE) {
            if (this.deployedMines >= this.getMaxTotalMines()) return 'MAX_DEPLOYED';
            if (this.mineCharges <= 0) return 'NO_AMMO';
        }
        if (weapon === WeaponType.MINE) {
            const maxMines = WEAPONS[WeaponType.MINE].maxDeployed ?? 5;
            if (this.deployedMines >= maxMines) return 'MAX_DEPLOYED';
        }
        return null;
    }

    /** Consomme une utilisation (à appeler après checkUse). Recharge automatiquement un chargeur vide. */
    public consume(weapon: WeaponType, now: number): void {
        if (weapon === WeaponType.ZAP) {
            const duration = WEAPONS[WeaponType.ZAP].durationMs ?? 3000;
            this.zapEndsAt = now + duration;
            this.nextUseAt.set(weapon, this.zapEndsAt + WEAPONS[WeaponType.ZAP].cooldownMs);
            return;
        }
        this.nextUseAt.set(weapon, now + WEAPONS[weapon].cooldownMs);
        if (weapon === WeaponType.PISTOL) {
            this.ammo = Math.max(0, this.ammo - 1);
            if (this.ammo === 0) this.startReload(now);
        } else if (weapon === WeaponType.MINE) {
            this.mineCharges = Math.max(0, this.mineCharges - 1);
            this.deployedMines += 1;
            this.syncMineRechargeTimer(now);
        }
    }

    /** Lance un rechargement du pistolet. Retourne false s'il est déjà plein ou en cours. */
    public startReload(now: number): boolean {
        const magazine = WEAPONS[WeaponType.PISTOL].magazineSize ?? 0;
        if (this.isReloading(now) || this.ammo >= magazine) return false;
        this.reloadEndsAt = now + (WEAPONS[WeaponType.PISTOL].reloadMs ?? 0);
        return true;
    }

    public getState(now: number): WeaponStatePayload {
        this.update(now);
        return {
            weapons: WEAPON_ORDER.map(weapon => {
                const def = WEAPONS[weapon];
                const isZap = weapon === WeaponType.ZAP;
                const isMine = weapon === WeaponType.MINE;
                const activeRemainingMs = isZap ? Math.max(0, this.zapEndsAt - now) : undefined;
                const cooldownTarget = isZap ? Math.max(now, this.zapEndsAt) : now;
                const reloadRemainingMs = weapon === WeaponType.PISTOL
                    ? Math.max(0, this.reloadEndsAt - now)
                    : isMine && this.nextMineRechargeAt > 0
                        ? Math.max(0, this.nextMineRechargeAt - now) : 0;
                return {
                    weapon,
                    ammo: isMine ? this.mineCharges : def.magazineSize !== undefined ? this.ammo : undefined,
                    magazineSize: isMine ? this.getMaxTotalMines() : def.magazineSize,
                    deployedCount: isMine ? this.deployedMines : undefined,
                    maxDeployed: def.maxDeployed,
                    activeRemainingMs,
                    cooldownRemainingMs: Math.max(0, (this.nextUseAt.get(weapon) ?? 0) - cooldownTarget),
                    reloadRemainingMs
                };
            })
        };
    }
}
