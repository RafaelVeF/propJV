import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  PlayerRole,
  WeaponType,
  WEAPONS,
  DEFAULT_PROPS,
  getNextSpectateTarget,
  isAlive,
  type Player,
  type Rectangle
} from '@prop-hunt/shared';
import {
  segmentRectIntersection,
  hasLineOfSight,
  resolvePistolShot,
  resolveMeleeHit,
  resolveZapBeam,
  computeGrenadeLanding,
  computeMineLanding,
  shouldMineDetonate,
  resolveExplosion,
  explosionHitsDecorProp,
  HunterArsenal,
  WEAPON_HOLD_OFFSET_Y,
  findPickableMine
} from '../src/systems/combat.js';

const chair = DEFAULT_PROPS.find(p => p.internalName === 'prop_chair')!;

function hunter(x: number, y: number, id = 'hunter'): Player {
  return { id, name: id, x, y, health: 100, maxHealth: 100, role: PlayerRole.HUNTER };
}

function prop(x: number, y: number, id: string, health = chair.health): Player {
  return {
    id, name: id, x, y, health, maxHealth: chair.health,
    role: PlayerRole.PROP, isLocked: false, currentProp: chair, variantIndex: 0
  };
}

describe('Système de combat autoritaire', () => {

  it('1. segmentRectIntersection détecte l\'entrée dans un rectangle', () => {
    const rect: Rectangle = { x: 10, y: -5, width: 10, height: 10 };
    assert.strictEqual(segmentRectIntersection({ x: 0, y: 0 }, { x: 40, y: 0 }, rect), 0.25);
    assert.strictEqual(segmentRectIntersection({ x: 0, y: 20 }, { x: 40, y: 20 }, rect), null, 'Passe à côté');
    assert.strictEqual(segmentRectIntersection({ x: 0, y: 0 }, { x: 5, y: 0 }, rect), null, 'S\'arrête avant');
    assert.strictEqual(segmentRectIntersection({ x: 15, y: 0 }, { x: 40, y: 0 }, rect), 0, 'Départ à l\'intérieur');
  });

  it('2. Un mur bloque la ligne de vue', () => {
    const wall: Rectangle = { x: 50, y: -50, width: 10, height: 100 };
    assert.strictEqual(hasLineOfSight({ x: 0, y: 0 }, { x: 100, y: 0 }, [wall]), false);
    assert.strictEqual(hasLineOfSight({ x: 0, y: 0 }, { x: 40, y: 0 }, [wall]), true);
  });

  it('3. Pistolet : touche le premier prop sur la trajectoire', () => {
    const h = hunter(100, 100);
    const near = prop(200, 100 + WEAPON_HOLD_OFFSET_Y, 'near');
    const far = prop(300, 100 + WEAPON_HOLD_OFFSET_Y, 'far');
    const result = resolvePistolShot(h, { x: 400, y: 100 - WEAPON_HOLD_OFFSET_Y }, [h, near, far], []);
    assert.deepStrictEqual(result.hits, [{ playerId: 'near', damage: WEAPONS[WeaponType.PISTOL].damage }]);
  });

  it('4. Pistolet : un mur protège le prop, et un tir raté ne touche personne', () => {
    const h = hunter(100, 100);
    const target = prop(250, 100 + WEAPON_HOLD_OFFSET_Y, 'target');
    const wall: Rectangle = { x: 170, y: 0, width: 20, height: 200 };
    const aim = { x: 400, y: 100 - WEAPON_HOLD_OFFSET_Y };
    assert.strictEqual(resolvePistolShot(h, aim, [h, target], [wall]).hits.length, 0, 'Bloqué par le mur');
    assert.strictEqual(resolvePistolShot(h, { x: 100, y: 400 }, [h, target], []).hits.length, 0, 'Tir dans le vide');
  });

  it('5. Pistolet : portée limitée, pas de tir allié, pas de dégâts aux morts', () => {
    const h = hunter(0, 100);
    const aim = { x: 1000, y: 100 - WEAPON_HOLD_OFFSET_Y };
    const outOfRange = prop(WEAPONS[WeaponType.PISTOL].range + 60, 100 + WEAPON_HOLD_OFFSET_Y, 'far');
    const otherHunter = hunter(100, 100 + WEAPON_HOLD_OFFSET_Y, 'h2');
    const dead: Player = { ...prop(150, 100 + WEAPON_HOLD_OFFSET_Y, 'dead'), health: 0 };
    assert.strictEqual(resolvePistolShot(h, aim, [h, outOfRange, otherHunter, dead], []).hits.length, 0);
  });

  it('6. Pied de biche : touche seulement à portée et devant le chasseur', () => {
    const h = hunter(100, 100);
    const front = prop(140, 100, 'front');
    const behind = prop(60, 100, 'behind');
    const result = resolveMeleeHit(h, { x: 300, y: 100 - WEAPON_HOLD_OFFSET_Y }, [h, front, behind], []);
    assert.deepStrictEqual(result.hits.map(x => x.playerId), ['front']);

    const tooFar = prop(250, 100, 'tooFar');
    assert.strictEqual(resolveMeleeHit(h, { x: 300, y: 100 }, [h, tooFar], []).hits.length, 0);
  });

  it('7. Grenade : portée limitée et arrêtée par les murs', () => {
    const h = hunter(0, 100 + WEAPON_HOLD_OFFSET_Y);
    const range = WEAPONS[WeaponType.GRENADE].range;
    const { landing } = computeGrenadeLanding(h, { x: 2000, y: 100 }, []);
    assert.ok(Math.abs(landing.x - range) < 0.001, 'Limitée à la portée max');

    const wall: Rectangle = { x: 100, y: 0, width: 20, height: 200 };
    const blocked = computeGrenadeLanding(h, { x: 2000, y: 100 }, [wall]).landing;
    assert.ok(blocked.x < 100, 'S\'arrête devant le mur');
  });

  it('8. Grenade : d?g?ts d?gressifs, zone limit?e et murs protecteurs', () => {
    const center = { x: 200, y: 200 };
    const onTop = prop(200, 200, 'onTop');
    const edge = prop(200 + 60, 200, 'edge');
    const outside = prop(500, 200, 'outside');
    const explosion = resolveExplosion(center, 'hunter', [onTop, edge, outside], []);
    const hits = explosion.hits;
    assert.deepStrictEqual(explosion.hitCloneIds, []);
    const byId = Object.fromEntries(hits.map(h => [h.playerId, h.damage]));
    assert.strictEqual(byId.onTop, WEAPONS[WeaponType.GRENADE].damage);
    assert.ok(byId.edge > 0 && byId.edge < byId.onTop, 'Moins de d?g?ts en bordure');
    assert.strictEqual(byId.outside, undefined);

    const wall: Rectangle = { x: 215, y: 0, width: 10, height: 400 };
    const shielded = resolveExplosion(center, 'hunter', [edge], [wall]).hits;
    assert.strictEqual(shielded.length, 0, "Le mur prot?ge de l'explosion");
  });

  it('9. Arsenal : chargeur, délai entre tirs et rechargement automatique', () => {
    const arsenal = new HunterArsenal();
    const pistol = WEAPONS[WeaponType.PISTOL];
    let now = 1000;

    assert.strictEqual(arsenal.checkUse(WeaponType.PISTOL, now), null);
    arsenal.consume(WeaponType.PISTOL, now);
    assert.strictEqual(arsenal.checkUse(WeaponType.PISTOL, now + 10), 'COOLDOWN');

    for (let i = 1; i < pistol.magazineSize!; i++) {
      now += pistol.cooldownMs;
      assert.strictEqual(arsenal.checkUse(WeaponType.PISTOL, now), null);
      arsenal.consume(WeaponType.PISTOL, now);
    }
    assert.strictEqual(arsenal.getAmmo(), 0);
    now += pistol.cooldownMs;
    assert.strictEqual(arsenal.checkUse(WeaponType.PISTOL, now), 'RELOADING', 'Rechargement auto quand vide');

    now += pistol.reloadMs!;
    assert.strictEqual(arsenal.checkUse(WeaponType.PISTOL, now), null);
    assert.strictEqual(arsenal.getAmmo(), pistol.magazineSize);
  });

  it('10. Arsenal : la grenade a un long délai, indépendant du pistolet', () => {
    const arsenal = new HunterArsenal();
    arsenal.consume(WeaponType.GRENADE, 0);
    assert.strictEqual(arsenal.checkUse(WeaponType.GRENADE, 5000), 'COOLDOWN');
    assert.strictEqual(arsenal.checkUse(WeaponType.PISTOL, 5000), null);
    assert.strictEqual(arsenal.checkUse(WeaponType.GRENADE, WEAPONS[WeaponType.GRENADE].cooldownMs), null);

    const state = arsenal.getState(5000).weapons.find(w => w.weapon === WeaponType.GRENADE)!;
    assert.strictEqual(state.cooldownRemainingMs, WEAPONS[WeaponType.GRENADE].cooldownMs - 5000);
  });

  it('11. Mode spectateur : isAlive et changement de cible', () => {
    assert.strictEqual(isAlive({ role: PlayerRole.PROP, health: 10 }), true);
    assert.strictEqual(isAlive({ role: PlayerRole.SPECTATOR, health: 10 }), false);
    assert.strictEqual(isAlive({ role: PlayerRole.HUNTER, health: 0 }), false);

    assert.strictEqual(getNextSpectateTarget([], null), null);
    assert.strictEqual(getNextSpectateTarget(['b', 'a', 'c'], null), 'a');
    assert.strictEqual(getNextSpectateTarget(['a', 'b', 'c'], 'c', 1), 'a', 'Boucle à la fin');
    assert.strictEqual(getNextSpectateTarget(['a', 'b', 'c'], 'a', -1), 'c', 'Boucle au début');
    assert.strictEqual(getNextSpectateTarget(['a', 'b'], 'gone'), 'a', 'Cible disparue');
  });

  it('12. Zap : visée dynamique, murs bloquants, durée 3s, cooldown 5s et 30 DPS', () => {
    const h = hunter(100, 100);
    const eastProp = prop(220, 100 + WEAPON_HOLD_OFFSET_Y, 'east');
    const southProp = prop(100, 220 + WEAPON_HOLD_OFFSET_Y, 'south');
    const wall: Rectangle = { x: 150, y: 0, width: 20, height: 200 };

    // Suit la visée et reste bloqué par les murs
    assert.strictEqual(resolveZapBeam(h, { x: 400, y: 100 - WEAPON_HOLD_OFFSET_Y }, [h, eastProp, southProp], []).hitPlayerId, 'east');
    assert.strictEqual(resolveZapBeam(h, { x: 400, y: 100 - WEAPON_HOLD_OFFSET_Y }, [h, eastProp], [wall]).hitPlayerId, null);
    assert.strictEqual(resolveZapBeam(h, { x: 100, y: 400 }, [h, eastProp, southProp], []).hitPlayerId, 'south');

    // Durée 3s puis cooldown 5s
    const arsenal = new HunterArsenal();
    const zapDef = WEAPONS[WeaponType.ZAP];
    arsenal.consume(WeaponType.ZAP, 0);
    assert.strictEqual(arsenal.checkUse(WeaponType.ZAP, 1500), 'ACTIVE');
    assert.strictEqual(arsenal.checkUse(WeaponType.ZAP, zapDef.durationMs!), 'COOLDOWN');
    assert.strictEqual(arsenal.checkUse(WeaponType.ZAP, zapDef.durationMs! + zapDef.cooldownMs - 1), 'COOLDOWN');
    assert.strictEqual(arsenal.checkUse(WeaponType.ZAP, zapDef.durationMs! + zapDef.cooldownMs), null);

    // Accumulation à 30 DPS sur 3s à 20 TPS (0.05s / tick) -> 90 dégâts exacts
    let acc = 0;
    let totalDamage = 0;
    for (let tick = 0; tick < 60; tick++) {
      acc += zapDef.damage * 0.05;
      const dmg = Math.floor(acc);
      acc -= dmg;
      totalDamage += dmg;
    }
    assert.strictEqual(totalDamage, 90);
  });

  it('13. Mine : pose type grenade, max 5 actives, détection courte prop uniquement et explosion', () => {
    const h = hunter(0, 100 + WEAPON_HOLD_OFFSET_Y);
    const mineDef = WEAPONS[WeaponType.MINE];

    // Lancer court (plus court que la grenade) et blocage par les murs
    assert.ok(mineDef.range < WEAPONS[WeaponType.GRENADE].range);
    const { landing } = computeMineLanding(h, { x: 2000, y: 100 }, []);
    assert.ok(Math.abs(landing.x - mineDef.range) < 0.001);
    const wall: Rectangle = { x: mineDef.range / 2, y: 0, width: 20, height: 200 };
    assert.ok(computeMineLanding(h, { x: 2000, y: 100 }, [wall]).landing.x < mineDef.range / 2);

    // Détection : uniquement prop vivant à courte portée sans mur entre deux
    const minePos = { x: 200, y: 200 };
    const farProp = prop(280, 200, 'far');
    const nearHunter = hunter(205, 200, 'h2');
    const deadProp: Player = { ...prop(205, 200, 'dead'), health: 0 };
    assert.strictEqual(shouldMineDetonate(minePos, h.id, [h, farProp, nearHunter, deadProp], []), false);

    const onMine = prop(205, 200, 'victim');
    assert.strictEqual(shouldMineDetonate(minePos, h.id, [h, onMine], []), true);
    assert.strictEqual(shouldMineDetonate(minePos, h.id, [h, onMine], [{ x: 198, y: 180, width: 4, height: 40 }]), false);

    // Explosion de mine : dégâts de mine appliqués au prop proche uniquement
    const outOfBlast = prop(400, 200, 'outside');
    const mineExplosion = resolveExplosion(minePos, h.id, [onMine, outOfBlast], [], WeaponType.MINE);
    assert.deepStrictEqual(mineExplosion.hits, [{ playerId: 'victim', damage: mineDef.damage }]);
    assert.deepStrictEqual(mineExplosion.hitCloneIds, []);

    // Limite max 5 mines posées simultanément + recharge 10s
    const arsenal = new HunterArsenal();
    let now = 1000;
    for (let i = 0; i < mineDef.maxDeployed!; i++) {
      assert.strictEqual(arsenal.checkUse(WeaponType.MINE, now), null);
      arsenal.consume(WeaponType.MINE, now);
      now += mineDef.cooldownMs;
    }
    assert.strictEqual(arsenal.checkUse(WeaponType.MINE, now), 'MAX_DEPLOYED');
    // MODIFIEE
    arsenal.setDeployedMines(mineDef.maxDeployed! - 1, now);
    assert.strictEqual(arsenal.checkUse(WeaponType.MINE, now), 'NO_AMMO');
    const rechargeMs = (mineDef as { rechargeMs?: number }).rechargeMs ?? 10_000;
    now += rechargeMs;
    assert.strictEqual(arsenal.checkUse(WeaponType.MINE, now), null);
    // Fin modif
  });

  it('14. Distinction Hider / objet du décor / mur / vide pour la pénalité Seeker', () => {
    const seeker = hunter(0, 100, 'h1');
    const hider = prop(120, 100, 'p1');
    const wall: Rectangle = { x: 180, y: 60, width: 32, height: 80 };
    const decorProp: Rectangle = { x: 80, y: 70, width: 28, height: 36 };

    // Pistolet : touche un Hider (avant le mur) -> impactKind = 'hider'
    const hitHider = resolvePistolShot(seeker, { x: 120, y: 86 }, [seeker, hider], [wall], []);
    assert.strictEqual(hitHider.impactKind, 'hider');
    assert.strictEqual(hitHider.hits.length, 1);

    // Pistolet : touche un faux prop du décor -> impactKind = 'decor_prop' (pénalité)
    const hitDecor = resolvePistolShot(seeker, { x: 120, y: 86 }, [seeker], [wall], [decorProp]);
    assert.strictEqual(hitDecor.impactKind, 'decor_prop');
    assert.strictEqual(hitDecor.hits.length, 0);

    // Pistolet : touche un mur (pas de décor devant) -> impactKind = 'wall' (pas de pénalité)
    const hitWall = resolvePistolShot(seeker, { x: 200, y: 86 }, [seeker], [wall], []);
    assert.strictEqual(hitWall.impactKind, 'wall');
    assert.strictEqual(hitWall.hits.length, 0);

    // Pistolet : tir dans le vide -> impactKind = 'none' (pas de pénalité)
    const hitEmpty = resolvePistolShot(seeker, { x: 0, y: -100 }, [seeker], [wall], [decorProp]);
    assert.strictEqual(hitEmpty.impactKind, 'none');
    assert.strictEqual(hitEmpty.hits.length, 0);

    // Pied de biche : touche un objet du décor à portée -> 'decor_prop', dans le vide -> 'none'
    const closeDecor: Rectangle = { x: 28, y: 75, width: 24, height: 24 };
    const meleeDecor = resolveMeleeHit(seeker, { x: 40, y: 86 }, [seeker], [wall], [closeDecor]);
    assert.strictEqual(meleeDecor.impactKind, 'decor_prop');
    const meleeEmpty = resolveMeleeHit(seeker, { x: -40, y: 86 }, [seeker], [wall], [closeDecor]);
    assert.strictEqual(meleeEmpty.impactKind, 'none');

    // Zap : distingue 'decor_prop' vs 'wall'
    const zapDecor = resolveZapBeam(seeker, { x: 100, y: 86 }, [seeker], [wall], [decorProp]);
    assert.strictEqual(zapDecor.impactKind, 'decor_prop');
    const zapWall = resolveZapBeam(seeker, { x: 200, y: 86 }, [seeker], [wall], []);
    assert.strictEqual(zapWall.impactKind, 'wall');

    // Grenade : explosion proche d'un décor -> true, dans le vide ou derrière un mur -> false
    assert.strictEqual(explosionHitsDecorProp({ x: 90, y: 86 }, [wall], [decorProp]), true);
    assert.strictEqual(explosionHitsDecorProp({ x: 260, y: 86 }, [wall], [decorProp]), false);
  });

  it('15. Mine : ramassage par son chasseur et retour dans l\'inventaire', () => {
    const mineDef = WEAPONS[WeaponType.MINE];
    const radius = mineDef.pickupRadius!;
    const mines = [
      { id: 'a', hunterId: 'h1', x: 100, y: 100, armedAt: 1000 },
      { id: 'b', hunterId: 'h1', x: 120, y: 100, armedAt: 1000 },
      { id: 'c', hunterId: 'h2', x: 105, y: 100, armedAt: 1000 },
      { id: 'd', hunterId: 'h1', x: 300, y: 300, armedAt: 5000 }
    ];

    // La plus proche de ses propres mines, jamais celle d'un autre chasseur
    assert.strictEqual(findPickableMine(mines, 'h1', { x: 116, y: 100 }, 2000)?.id, 'b');
    assert.strictEqual(findPickableMine(mines, 'h2', { x: 100, y: 100 }, 2000)?.id, 'c');
    // Trop loin
    assert.strictEqual(findPickableMine(mines, 'h1', { x: 100, y: 100 + radius + 1 }, 2000), null);
    // Encore en vol (pas posée) : impossible à ramasser
    assert.strictEqual(findPickableMine(mines, 'h1', { x: 300, y: 300 }, 4000), null);
    assert.strictEqual(findPickableMine(mines, 'h1', { x: 300, y: 300 }, 5000)?.id, 'd');

    // Inventaire : 5 mines posées -> 0 en stock ; ramasser en rend une, utilisable aussitôt
    const arsenal = new HunterArsenal();
    let now = 1000;
    for (let i = 0; i < mineDef.maxDeployed!; i++) {
      arsenal.consume(WeaponType.MINE, now);
      now += mineDef.cooldownMs;
    }
    assert.strictEqual(arsenal.getMineCharges(), 0);
    arsenal.pickUpMine(now);
    assert.strictEqual(arsenal.getDeployedMines(), mineDef.maxDeployed! - 1);
    assert.strictEqual(arsenal.getMineCharges(), 1);
    assert.strictEqual(arsenal.checkUse(WeaponType.MINE, now), null);
    // Le total inventaire + carte ne dépasse jamais le maximum
    for (let i = 0; i < 10; i++) arsenal.pickUpMine(now);
    assert.strictEqual(arsenal.getDeployedMines(), 0);
    assert.strictEqual(arsenal.getMineCharges(), mineDef.maxDeployed!);
  });
});


describe('Clone combat', () => {
  it('tir pistolet d?truit le clone au premier impact, pas de d?g?t joueur', () => {
    const h = hunter(100, 100);
    const target = prop(200, 100, 'victim');
    const clone: PropCloneData = { id: 'c1', ownerId: 'victim', x: 150, y: 100, prop: target.currentProp!, variantIndex: 0 };
    const result = resolvePistolShot(h, { x: 300, y: 100 }, [h, target], [], [], [clone]);
    assert.strictEqual(result.hitCloneId, 'c1');
    assert.deepStrictEqual(result.hits, []);
    assert.strictEqual(result.impactKind, 'hider');
});

  it('explosion touche clone et joueur, retourne hitCloneIds', () => {
    const h = hunter(0, 0);
    const p = prop(100, 100, 'p1');
    const clone: PropCloneData = { id: 'c2', ownerId: 'p1', x: 110, y: 100, prop: p.currentProp!, variantIndex: 0 };
    const out = resolveExplosion({ x: 100, y: 100 }, h.id, [p], [], WeaponType.GRENADE, [clone]);
    assert.ok(out.hits.some(hit => hit.playerId === 'p1'));
    assert.deepStrictEqual(out.hitCloneIds, ['c2']);
});

  it('tir pistolet : un clone qui chevauche son propri?taire encaisse le tir', () => {
    // Cas r?el : le clone est pos? exactement sur le prop. Le chasseur vise cette forme :
    // c'est le leurre qui doit dispara?tre, pas le joueur qui doit ?tre touch?.
    const h = hunter(100, 100);
    const target = prop(200, 100, 'victim');
    const clone: PropCloneData = { id: 'overlap', ownerId: 'victim', x: target.x, y: target.y, prop: target.currentProp!, variantIndex: 0 };
    const result = resolvePistolShot(h, { x: 300, y: 100 }, [h, target], [], [], [clone]);
    assert.strictEqual(result.hitCloneId, 'overlap');
    assert.deepStrictEqual(result.hits, []);
  });

  it('tir pistolet : un joueur strictement devant le clone reste touch?', () => {
    const h = hunter(100, 100);
    const target = prop(150, 100, 'victim');
    const clone: PropCloneData = { id: 'behind', ownerId: 'victim', x: 220, y: 100, prop: target.currentProp!, variantIndex: 0 };
    const result = resolvePistolShot(h, { x: 300, y: 100 }, [h, target], [], [], [clone]);
    assert.strictEqual(result.hitCloneId, null);
    assert.deepStrictEqual(result.hits, [{ playerId: 'victim', damage: WEAPONS[WeaponType.PISTOL].damage }]);
  });

  it('melee : un clone qui chevauche son propri?taire encaisse le coup', () => {
    const h = hunter(100, 100);
    const target = prop(140, 100, 'victim');
    const clone: PropCloneData = { id: 'overlap-melee', ownerId: 'victim', x: target.x, y: target.y, prop: target.currentProp!, variantIndex: 0 };
    const result = resolveMeleeHit(h, { x: 200, y: 100 }, [h, target], [], [], [clone]);
    assert.strictEqual(result.hitCloneId, 'overlap-melee');
    assert.deepStrictEqual(result.hits, []);
  });

  it('melee priorise clone si devant, pas de p?nalit? decor', () => {
    const h = hunter(100, 100);
    const target = prop(170, 100, 'victim');
    const clone: PropCloneData = { id: 'c3', ownerId: 'victim', x: 140, y: 100, prop: target.currentProp!, variantIndex: 0 };
    const result = resolveMeleeHit(h, { x: 200, y: 100 }, [h, target], [], [], [clone]);
    assert.strictEqual(result.hitCloneId, 'c3');
    assert.deepStrictEqual(result.hits, []);
    assert.notStrictEqual(result.impactKind, 'decor_prop');
});
});
