import type { CharacterColorId, CharacterHatId } from '@prop-hunt/shared';
import { drawPlayerDuck } from '../render/playerCharacterAnimation';

/**
 * Apparence « canard » du visiteur (choisie auprès de Léon, salle TP9) : c'est le canard des props
 * sous leur forme humaine en partie (sprites /assets/characters/Duck, module playerCharacterAnimation),
 * avec ses animations dans les 8 directions.
 */

/** Flag des dialogues qui choisit l'apparence du visiteur ('duck' ou 'robot') */
export const AVATAR_FLAG = 'avatar';

const VISITOR_DUCK_ID = 'jpo-visitor-duck';

/**
 * Dessine le visiteur en canard (x, y = centre de la hitbox, comme en partie).
 * Renvoie false si les images ne sont pas encore chargées (le robot est alors dessiné).
 */
export function drawDuckAvatar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    nowMs: number,
    colorId: CharacterColorId = 'base',
    hatId: CharacterHatId = 'none'
): boolean {
    // Ombre au sol identique à celle des personnages en partie
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y + radius - 2, radius + 2, radius * 0.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fill();
    ctx.restore();
    return drawPlayerDuck(ctx, VISITOR_DUCK_ID, x, y, radius, nowMs, 1, colorId, hatId);
}
