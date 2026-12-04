import {
  PROP_CLONE_COOLDOWN_MS,
  PROP_CLONE_HP_COST_RATIO,
  PROP_CLONE_MAX_DEPLOYED,
  PROP_CLONE_MIN_HP_COST
} from '@prop-hunt/shared';

export function getPropCloneCost(maxHealth: number): number {
  return Math.max(PROP_CLONE_MIN_HP_COST, Math.round(maxHealth * PROP_CLONE_HP_COST_RATIO));
}

export function canDeployPropClone(params: {
  now: number;
  nextAvailableAt: number;
  deployedCount: number;
  playerHealth: number;
  maxHealth: number;
  isHuman: boolean;
}): { ok: boolean; cost: number } {
  const cost = getPropCloneCost(params.maxHealth);
  if (params.isHuman) return { ok: false, cost };
  if (params.now < params.nextAvailableAt) return { ok: false, cost };
  if (params.deployedCount >= PROP_CLONE_MAX_DEPLOYED) return { ok: false, cost };
  if (params.playerHealth <= cost) return { ok: false, cost };
  return { ok: true, cost };
}

export function nextPropCloneCooldown(now: number): number {
  return now + PROP_CLONE_COOLDOWN_MS;
}
