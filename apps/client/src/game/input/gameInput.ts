import { MessageType, PlayerRole, PRECISION_CLICK_TRANSFORM_RANGE, findPickupableClone, isHumanPropName, type DecorObject } from '@prop-hunt/shared';
import { musicManager } from '../../audio/MusicManager';
import { networkManager } from '../../network/networkManager';
import type { EmoteWheel } from '../ui/EmoteWheel';
import type { ChatManager } from '../ui/ChatManager';
import type { HudController } from '../ui/hudController';
import type { MinimapController } from '../ui/Minimap';
import type { TauntWheel } from '../ui/TauntWheel';
import type { TransformationWheel } from '../ui/TransformationWheel';
import type { GameState } from '../state';
import { WeaponController } from '../combat/weaponController';
import type { SpectatorController } from '../spectator/spectatorController';

export interface GameInputDeps {
  state: GameState;
  canvas: HTMLCanvasElement;
  viewGame: HTMLElement;
  transformationWheel: TransformationWheel;
  emoteWheel: EmoteWheel;
  tauntWheel: TauntWheel;
  weapons: WeaponController;
  spectator: SpectatorController;
  chat: ChatManager;
  hud: HudController;
  minimap: MinimapController;
}

function isInputTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

/**
 * Clavier et souris de l'écran de jeu.
 * Les touches de déplacement (ZQSD / flèches) sont seulement mémorisées dans state.keys :
 * c'est la boucle de jeu qui les lit et envoie l'intention de mouvement au serveur.
 */
export function registerGameInput(deps: GameInputDeps): void {
  const { state, canvas, viewGame, transformationWheel, emoteWheel, tauntWheel, weapons, spectator, chat, hud, minimap } = deps;
  const { keys, mouse, player } = state;

  const getActiveWheel = () => (
    transformationWheel.getIsOpen()
      ? transformationWheel
      : emoteWheel.getIsOpen()
        ? emoteWheel
        : tauntWheel.getIsOpen()
          ? tauntWheel
          : null
  );

  window.addEventListener('keydown', (e) => {
    // Si l'utilisateur est en train de saisir du texte dans un champ de formulaire ou un élément éditable
    if (isInputTarget(e.target) || isInputTarget(document.activeElement)) {
      return;
    }

    // Les entrées de jeu ne doivent être actives que lorsque la vue de jeu est affichée
    if (!viewGame.classList.contains('active')) {
      return;
    }

    // 0. Si le chat est ouvert, il capture toute la saisie clavier
    if (chat.getIsOpen()) {
      return;
    }

    const key = (e.key ?? '').toLowerCase();

    if (key === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (!e.repeat) {
        state.showDevOverlay = !state.showDevOverlay;
        console.log('[DEV] Touche P -> showDevOverlay =', state.showDevOverlay);
      }
      return;
    }

    // E et F ouvrent ou ferment les roues une seule fois par appui
    const repeatKey = (e.key ?? '').toLowerCase();
    if (['a', 'c', 'e', 'f', 'shift'].includes(repeatKey) && e.repeat) {
      e.preventDefault();
      return;
    }

    if (e.key === 'Escape' && state.isFullMapOpen) {
      minimap.setFullMapOpen(false);
      return;
    }

    // 1. Si une roue (transformation ou emotes) est ouverte, elle capture les touches en priorité
    const activeWheel = getActiveWheel();
    if (activeWheel?.handleKeyDown(e)) {
      e.preventDefault();
      return;
    }

    if (e.key === 'Escape' && viewGame.classList.contains('active')) {
      hud.setPauseMenuOpen(!state.isPauseMenuOpen);
      return;
    }

    if (key === 't' && viewGame.classList.contains('active') && !state.isPauseMenuOpen && !state.isFullMapOpen) {
      e.preventDefault();
      Object.keys(keys).forEach(k => { keys[k] = false; });
      chat.open();
      return;
    }

    keys[key] = true;

    if (key === 'm' && viewGame.classList.contains('active')) {
      musicManager.toggleMute();
    }

    // 2. Mode spectateur : on ne contrôle plus que la caméra
    if (spectator.isActive) {
      if (!viewGame.classList.contains('active')) return;
      if (e.key === 'ArrowRight') spectator.cycleTarget(1);
      if (e.key === 'ArrowLeft') spectator.cycleTarget(-1);
      if (e.key === ' ') {
        e.preventDefault();
        spectator.toggleFreeCam();
      }
      return;
    }

    // 3. Chasseur : sélection d'arme (1..5), rechargement (R), roue d'emotes (E) et ramassage d'une mine (F)
    if (state.localPlayerRole === PlayerRole.HUNTER) {
      if (key === 'e' && player.health > 0) {
        emoteWheel.toggle();
        return;
      }
      const slotWeapon = WeaponController.weaponForKey(e.key, e.code);
      if (slotWeapon) {
        weapons.select(slotWeapon);
        return;
      }
      if (key === 'r') {
        weapons.requestReload();
        return;
      }
      if (key === 'f') {
        weapons.requestMinePickup();
        return;
      }
    }

    // 4. Prop : clone (A), récupération clone (C), précision (Shift), verrouillage (Espace), roue transformation (E), taunts (F), rotation (R)
    if ((key === 'a' || key === 'c') && !e.ctrlKey && !e.metaKey && state.localPlayerRole === PlayerRole.PROP && player.health > 0) {
      const myId = networkManager.localPlayerId;
      const reachableClone = myId ? findPickupableClone(state.clones.values(), myId, player) : null;
      // C : près d'un de ses clones, on le reprend et la charge est rendue.
      if (key === 'c') {
        e.preventDefault();
        if (reachableClone) {
          networkManager.send(MessageType.PROP_CLONE_PICKUP, {});
        }
        return;
      }
      // A seul : pose d'un nouveau clone (si les conditions serveur sont remplies). Ctrl/Meta+A est réservé au navigateur.
      if (!e.ctrlKey && !e.metaKey && !isHumanPropName(player.currentProp.internalName)) {
        networkManager.send(MessageType.PROP_CLONE, {});
      }
      return;
    }
    if (key === 'shift' && state.localPlayerRole === PlayerRole.PROP && player.health > 0) {
      state.isPrecisionMode = !state.isPrecisionMode;
      if (!state.isPrecisionMode) {
        state.hoveredDecor = null;
      }
      canvas.style.cursor = state.isPrecisionMode ? 'crosshair' : 'default';
      if (networkManager.localPlayerId) {
        networkManager.send(MessageType.PROP_PRECISION_MODE, {
          playerId: networkManager.localPlayerId,
          enabled: state.isPrecisionMode
        });
      }
      return;
    }
    if (key === ' ' && state.localPlayerRole === PlayerRole.PROP && player.health > 0) {
      e.preventDefault();
      player.isLocked = !player.isLocked;
      if (networkManager.localPlayerId) {
        networkManager.send(MessageType.PROP_LOCK, {
          playerId: networkManager.localPlayerId,
          isLocked: player.isLocked
        });
      }
      return;
    }
    if (key === 'e' && state.localPlayerRole === PlayerRole.PROP) {
      transformationWheel.toggle(player.currentProp.id);
      return;
    }
    if (key === 'f' && state.localPlayerRole === PlayerRole.PROP && player.health > 0) {
      tauntWheel.toggle();
      return;
    }
    if (key === 'r' && state.localPlayerRole === PlayerRole.PROP) {
      rotateProp(state);
    }

    // 5. Debug (K) : s'infliger des dégâts pour tester la barre de vie et la régénération
    if (key === 'k') {
      applyDebugSelfDamage(state, 15);
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[(e.key ?? '').toLowerCase()] = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    mouse.inside = true;
    getActiveWheel()?.handleMouseMove(e.clientX, e.clientY, canvas);
  });

  canvas.addEventListener('mouseleave', () => { mouse.inside = false; });

  canvas.addEventListener('mousedown', (e) => {
    const activeWheel = getActiveWheel();
    if (activeWheel) {
      if (activeWheel.handleClick(e.clientX, e.clientY, canvas)) e.stopPropagation();
      return;
    }
    if (spectator.isActive) {
      if (e.button === 0) spectator.cycleTarget(1);
      if (e.button === 2) spectator.cycleTarget(-1);
      return;
    }
    if (e.button === 0 && state.localPlayerRole === PlayerRole.HUNTER) {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      weapons.tryAttack();
    }
    if (e.button === 0 && state.localPlayerRole === PlayerRole.PROP && state.isPrecisionMode && player.health > 0) {
      const hovered = state.hoveredDecor;
      if (hovered && hovered.inRange && networkManager.localPlayerId) {
        const targetProp = hovered.decor.prop;
        const targetVariant = hovered.decor.variantIndex;
        player.currentProp = targetProp;
        player.variantIndex = targetVariant;
        networkManager.send(MessageType.TRANSFORM_PROP, {
          playerId: networkManager.localPlayerId,
          propId: targetProp.id,
          variantIndex: targetVariant,
          spriteKey: targetProp.internalName
        });
      }
    }
  });

  canvas.addEventListener('contextmenu', (e) => {
    if (spectator.isActive || state.localPlayerRole === PlayerRole.HUNTER) e.preventDefault();
  });

  canvas.addEventListener('wheel', (e) => {
    const activeWheel = getActiveWheel();
    if (activeWheel) {
      if (activeWheel.handleWheel(e)) e.preventDefault();
      return;
    }
    if (spectator.isActive) {
      e.preventDefault();
      spectator.zoomBy(e.deltaY);
      return;
    }
    if (state.localPlayerRole === PlayerRole.HUNTER) {
      e.preventDefault();
      weapons.cycle(e.deltaY > 0 ? 1 : -1);
    }
  }, { passive: false });
}

/** Intention de déplacement d'après les touches enfoncées (non normalisée : le serveur s'en charge) */
export function readMovementInput(state: GameState): { vx: number; vy: number } {
  const { keys } = state;
  let vx = 0;
  let vy = 0;
  if (keys['z'] || keys['arrowup']) { vy -= 1; }
  if (keys['s'] || keys['arrowdown']) { vy += 1; }
  if (keys['q'] || keys['arrowleft']) { vx -= 1; }
  if (keys['d'] || keys['arrowright']) { vx += 1; }
  return { vx, vy };
}

/** Touche R (prop) : passe à l'orientation suivante du prop actuel */
function rotateProp(state: GameState): void {
  const { player } = state;
  const variants = player.currentProp.variants || [];
  if (variants.length <= 1) {
    console.log(`[PROP] ${player.currentProp.displayName} n'a pas d'autre orientation disponible.`);
    return;
  }
  player.variantIndex = (player.variantIndex + 1) % variants.length;
  const currentVariant = variants[player.variantIndex];
  console.log(`[PROP] Rotation : ${player.currentProp.displayName} -> ${currentVariant.orientationName || `Variante ${player.variantIndex}`} (${currentVariant.width}x${currentVariant.height})`);
  if (networkManager.localPlayerId) {
    networkManager.send(MessageType.TRANSFORM_PROP, {
      playerId: networkManager.localPlayerId,
      propId: player.currentProp.id,
      variantIndex: player.variantIndex,
      spriteKey: player.currentProp.internalName
    });
  }
}

/** Touche K (debug) : le serveur n'accepte ces dégâts que sur soi-même (GAME_CONFIG.DEBUG_SELF_DAMAGE) */
function applyDebugSelfDamage(state: GameState, damage: number): void {
  const { player } = state;
  player.health = Math.max(0, player.health - damage);
  player.lastHitTimestamp = Date.now();
  console.log(`[TEST] Dégâts appliqués : -${damage} HP (Vie restante: ${player.health}/${player.maxHealth}) - Régénération dans 10s`);
  if (networkManager.localPlayerId) {
    networkManager.send(MessageType.PLAYER_HIT, {
      targetPlayerId: networkManager.localPlayerId,
      damage,
      lastHitTimestamp: player.lastHitTimestamp
    });
  }
}

export function findHoveredTransformableDecor(
  state: GameState,
  worldX: number,
  worldY: number,
  decorObjects: DecorObject[],
  transformableIds: Set<number>
): { decor: DecorObject; inRange: boolean } | null {
  if (!state.mouse.inside) return null;
  let best: DecorObject | null = null;
  for (const obj of decorObjects) {
    if (!transformableIds.has(obj.prop.id)) continue;
    const b = obj.bounds;
    if (worldX >= b.x && worldX <= b.x + b.width && worldY >= b.y && worldY <= b.y + b.height) {
      if (!best || obj.y > best.y) best = obj;
    }
  }
  if (!best) return null;
  const dist = Math.hypot(best.x - state.player.x, best.y - state.player.y);
  return { decor: best, inRange: dist <= PRECISION_CLICK_TRANSFORM_RANGE };
} 
