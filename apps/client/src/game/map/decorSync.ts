import { findSubMap, getDecorObjects, type DecorLayout } from '@prop-hunt/shared';
import type { GameState } from '../state';

/**
 * Applique la dernière disposition reçue du serveur dès que la carte est chargée :
 * objets de décor de la manche et sous-carte jouée. Retourne true si quelque chose a changé.
 */
export function syncDecor(state: GameState, layout: DecorLayout | null): boolean {
  if (!layout || !state.mapLayout || state.mapLayout === state.appliedMapLayout) return false;
  state.decor = getDecorObjects(layout, state.mapLayout.roomVariants);
  state.subMap = findSubMap(layout.subMaps, state.mapLayout.subMap);
  state.appliedMapLayout = state.mapLayout;
  console.log(
    `[DÉCOR] Nouvelle disposition : ${state.decor.length} objets, carte : ${state.subMap?.name ?? 'entière'}`,
    state.mapLayout.roomVariants
  );
  return true;
}
