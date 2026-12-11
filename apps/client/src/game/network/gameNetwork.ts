import {
  DEFAULT_PROPS,
  DEFAULT_SEEKER_MAX_HP,
  GamePhase,
  MessageType,
  PlayerRole,
  PROP_CLONE_MAX_DEPLOYED,
  WeaponType,
  getPlayerHurtbox,
  resolveTauntAudioPath,
  type GrenadeExplodedPayload,
  type HunterEmotePayload,
  type HitboxTogglePayload,
  type KickedPayload,
  type LobbyStatePayload,
  type MineExplodedPayload,
  type MineRemovedPayload,
  type Player,
  type PlayerDiedPayload,
  type PlayerHitPayload,
  type PropCloneDestroyedPayload,
  type PropCloneSpawnedPayload,
  type PropCloneStatePayload,
  type PropDefinition,
  type PropWhistlePayload,
  type RoundEndPayload,
  type RoundStartPayload,
  type RoundTimerTickPayload,
  type ShotFiredPayload,
  type WeaponStatePayload,
  type ZapStatePayload,
  type ChatMessagePayload,
  type MapLayoutPayload
} from '@prop-hunt/shared';
import { networkManager } from '../../network/networkManager';
import { getPlayerRenderInfo, type GameState } from '../state';
import type { CombatEffects } from '../combat/combatEffects';
import type { DroneController } from '../combat/droneController';
import type { WeaponController } from '../combat/weaponController';
import type { HunterAnimator } from '../render/hunterAnimation';
import type { SpectatorController } from '../spectator/spectatorController';
import type { ChatManager } from '../ui/ChatManager';
import type { RoundHud } from '../ui/roundHud';
import type { VisualEffectsManager } from '../ui/VisualEffects';
import { tauntVolumeAt } from '../../audio/sfxVolume';

export interface GameNetworkDeps {
  state: GameState;
  viewGame: HTMLElement;
  weapons: WeaponController;
  effects: CombatEffects;
  hunterAnimator: HunterAnimator;
  drones: DroneController;
  vfx: VisualEffectsManager;
  chat: ChatManager;
  spectator: SpectatorController;
  roundHud: RoundHud;
  /** Rafraîchit le bandeau de statut (connexion + touches) */
  updateStatus: () => void;
  /** Retour visuel HUD quand le joueur local perd des PV (ex : pénalité de tir Seeker) */
  onLocalDamage?: (damage: number) => void;
  /** Revient à l'écran du salon. onlyIfInGame : uniquement si l'écran de jeu est affiché */
  returnToLobby: (onlyIfInGame: boolean) => void;
  /** Nettoie l'écran de jeu et ramène au menu principal si expulsé (/kick) */
  onKicked: (reason?: string) => void;
}

/** Abonne l'écran de jeu à tous les messages du serveur */
export function registerGameNetworkHandlers(deps: GameNetworkDeps): void {
  const { state, viewGame, weapons, effects, drones, hunterAnimator, vfx, chat, spectator, roundHud, updateStatus, onLocalDamage, returnToLobby, onKicked } = deps;
  const { player, otherPlayers } = state;

  networkManager.onOpen(updateStatus);
  networkManager.onClose(updateStatus);
  updateStatus();

  // --- CHAT & ADMINISTRATION ---

  networkManager.on<ChatMessagePayload>(MessageType.CHAT_MESSAGE, (payload) => {
    if (!viewGame.classList.contains('active') || viewGame.classList.contains('hidden')) return;
    chat.addMessage(payload);
  });

  networkManager.on<HitboxTogglePayload>(MessageType.HITBOX_TOGGLE, (payload) => {
    state.showHitbox = payload?.enabled !== undefined ? payload.enabled : !state.showHitbox;
  });

  networkManager.on<KickedPayload>(MessageType.KICKED, (payload) => {
    onKicked(payload?.reason);
  });

  // --- JOUEURS ---

  networkManager.on(MessageType.WELCOME, (payload) => {
    if (payload.player?.name) {
      state.localPlayerName = payload.player.name;
    }
    if (payload.player.currentProp) {
      player.currentProp = payload.player.currentProp;
    }
    if ('variantIndex' in payload.player && payload.player.variantIndex !== undefined) {
      player.variantIndex = payload.player.variantIndex;
    }
    player.health = payload.player.health ?? player.currentProp.health;
    player.maxHealth = payload.player.maxHealth ?? player.currentProp.health;
    player.lastHitTimestamp = payload.player.lastHitTimestamp ?? 0;
    player.skinId = payload.player.skinId;
    if (payload.player.hunterColor) player.hunterColor = payload.player.hunterColor;
    if (payload.player.propColor) player.propColor = payload.player.propColor;
    if (payload.player.droneColor) player.droneColor = payload.player.droneColor;
    if (payload.player.hunterHat) player.hunterHat = payload.player.hunterHat;
    if (payload.player.propHat) player.propHat = payload.player.propHat;
    console.log('[WS] Bienvenue ! Mon ID joueur :', networkManager.localPlayerId, `(HP: ${player.health}/${player.maxHealth})`);
  });

  networkManager.on(MessageType.PLAYER_JOINED, (payload) => {
    const newP: Player = payload.player;
    const propDef = ('currentProp' in newP && newP.currentProp) ? newP.currentProp : DEFAULT_PROPS[0];
    otherPlayers.set(newP.id, {
      x: newP.x,
      y: newP.y,
      targetX: newP.x,
      targetY: newP.y,
      health: newP.health ?? propDef.health,
      maxHealth: ('maxHealth' in newP && newP.maxHealth) ? newP.maxHealth : propDef.health,
      lastHitTimestamp: newP.lastHitTimestamp ?? 0,
      name: newP.name,
      currentProp: propDef,
      variantIndex: ('variantIndex' in newP && newP.variantIndex !== undefined) ? newP.variantIndex : 0,
      role: newP.role,
      skinId: newP.skinId,
      hunterColor: newP.hunterColor,
      propColor: newP.propColor,
      droneColor: newP.droneColor,
      hunterHat: newP.hunterHat,
      propHat: newP.propHat
    });
    console.log('[WS] Nouveau joueur rejoint :', newP.id);
  });

  networkManager.on(MessageType.PLAYER_LEFT, (payload) => {
    otherPlayers.delete(payload.playerId);
    effects.hunterAim.delete(payload.playerId);
    effects.zaps.delete(payload.playerId);
    drones.delete(payload.playerId);
    console.log('[WS] Joueur déconnecté :', payload.playerId);
    if (spectator.isActive && payload.playerId === state.spectator.targetId) spectator.cycleTarget(1);
  });

  networkManager.on(MessageType.TRANSFORM_PROP, (payload) => {
    const newProp: PropDefinition | undefined = payload.currentProp || DEFAULT_PROPS.find(p =>
      (payload.propId !== undefined && p.id === payload.propId) ||
      (payload.spriteKey && p.internalName === payload.spriteKey)
    );
    if (!newProp) return;

    if (payload.playerId === networkManager.localPlayerId) {
      player.currentProp = newProp;
      if (payload.variantIndex !== undefined) {
        player.variantIndex = payload.variantIndex;
      }
      player.maxHealth = newProp.health;
      if (player.health > newProp.health) {
        player.health = newProp.health;
      }
      const isHumanRevert = newProp.internalName === DEFAULT_PROPS[0].internalName;
      if (payload.rejected || isHumanRevert) {
        state.isPrecisionMode = false;
        state.hoveredDecor = null;
        if (viewGame) {
          const canvas = viewGame.querySelector('#game-canvas') as HTMLCanvasElement | null;
          if (canvas) canvas.style.cursor = 'default';
        }
      }
      if (payload.rejected) {
        // Pas assez de place : le serveur renvoie la forme actuelle (le chat affiche la raison)
        console.log(`[PROP] Transformation refusée, retour à : ${newProp.displayName} (orientation: ${player.variantIndex})`);
        return;
      }
      vfx.spawnTransformPoof(player.x, player.y);
      console.log(`[PROP] Transformation réussie en : ${newProp.displayName} (orientation: ${player.variantIndex}) (${player.health}/${player.maxHealth} HP)`);
    } else if (otherPlayers.has(payload.playerId)) {
      const op = otherPlayers.get(payload.playerId)!;
      op.currentProp = newProp;
      if (payload.variantIndex !== undefined) {
        op.variantIndex = payload.variantIndex;
      }
      op.maxHealth = newProp.health;
      if (op.health > newProp.health) {
        op.health = newProp.health;
      }
      vfx.spawnTransformPoof(op.x, op.y);
    }
  });

  networkManager.on<PlayerHitPayload & { playerId?: string }>(MessageType.PLAYER_HIT, (payload) => {
    const targetId = payload.targetPlayerId || payload.playerId;
    const hitTime = payload.lastHitTimestamp || Date.now();
    const victim = targetId ? getPlayerRenderInfo(state, targetId, networkManager.localPlayerId) : null;
    if (victim && payload.damage > 0) {
      const box = getPlayerHurtbox(victim.x, victim.y, victim.prop, victim.variantIndex);
      effects.addDamageNumber(victim.x, box.y - 4, payload.damage, targetId === networkManager.localPlayerId ? '#f87171' : '#fde68a');
    }
    if (targetId === networkManager.localPlayerId) {
      player.lastHitTimestamp = hitTime;
      if (payload.maxHealth !== undefined) {
        player.maxHealth = payload.maxHealth;
      }
      if (payload.damage > 0) {
        vfx.triggerDamageFlash();
        onLocalDamage?.(payload.damage);
      }
      if (payload.health !== undefined) {
        player.health = payload.health;
      } else {
        player.health = Math.max(0, player.health - (payload.damage || 10));
      }
      console.log(`[COMBAT] Dégâts subis : -${payload.damage} HP (Vie restante : ${player.health}/${player.maxHealth})`);
    } else if (targetId && otherPlayers.has(targetId)) {
      const op = otherPlayers.get(targetId)!;
      op.lastHitTimestamp = hitTime;
      if (payload.maxHealth !== undefined) {
        op.maxHealth = payload.maxHealth;
      }
      if (payload.health !== undefined) {
        op.health = payload.health;
      } else {
        op.health = Math.max(0, op.health - (payload.damage || 10));
      }
    }
  });

  networkManager.on(MessageType.GAME_STATE_UPDATE, (payload) => {
    const playersList = payload.players as Player[];
    const currentIds = new Set<string>();
    playersList.forEach(p => {
      currentIds.add(p.id);
      if (p.id === networkManager.localPlayerId) {
        player.targetX = p.x;
        player.targetY = p.y;
        if (p.name) state.localPlayerName = p.name;
        if (p.skinId !== undefined) player.skinId = p.skinId;
        if (p.hunterColor !== undefined) player.hunterColor = p.hunterColor;
        if (p.propColor !== undefined) player.propColor = p.propColor;
        if (p.droneColor !== undefined) player.droneColor = p.droneColor;
        if (p.hunterHat !== undefined) player.hunterHat = p.hunterHat;
        if (p.propHat !== undefined) player.propHat = p.propHat;
        if (p.health !== undefined) player.health = p.health;
        if ('maxHealth' in p && p.maxHealth !== undefined) player.maxHealth = p.maxHealth;
        if ('lastHitTimestamp' in p && p.lastHitTimestamp !== undefined) player.lastHitTimestamp = p.lastHitTimestamp;
        if ('currentProp' in p && p.currentProp) {
          player.currentProp = p.currentProp;
        }
        if ('variantIndex' in p && p.variantIndex !== undefined) {
          player.variantIndex = p.variantIndex;
        }
        // Synchronisation spectateur & changement de rôle (/swap)
        if (p.role === PlayerRole.SPECTATOR && !spectator.isActive && state.currentPhase !== GamePhase.LOBBY) {
          spectator.enter();
        } else if (p.role !== PlayerRole.SPECTATOR) {
          if (spectator.isActive) {
            spectator.exit();
          }
          if (p.role !== state.localPlayerRole) {
            state.localPlayerRole = p.role;
            weapons.updateHud();
            updateStatus();
            roundHud.syncBlindfold(state.currentPhase, state.localPlayerRole);
          }
        }
      } else {
        const propDef = ('currentProp' in p && p.currentProp) ? p.currentProp : DEFAULT_PROPS[0];
        const pVariantIndex = ('variantIndex' in p && p.variantIndex !== undefined) ? p.variantIndex : 0;
        const op = otherPlayers.get(p.id);
        if (op) {
          op.targetX = p.x;
          op.targetY = p.y;
          if (p.health !== undefined) op.health = p.health;
          if ('maxHealth' in p && p.maxHealth !== undefined) op.maxHealth = p.maxHealth;
          if ('lastHitTimestamp' in p && p.lastHitTimestamp !== undefined) op.lastHitTimestamp = p.lastHitTimestamp;
          op.currentProp = propDef;
          op.variantIndex = pVariantIndex;
          op.role = p.role;
          if (p.skinId !== undefined) op.skinId = p.skinId;
          if (p.hunterColor !== undefined) op.hunterColor = p.hunterColor;
          if (p.propColor !== undefined) op.propColor = p.propColor;
          if (p.droneColor !== undefined) op.droneColor = p.droneColor;
          if (p.hunterHat !== undefined) op.hunterHat = p.hunterHat;
          if (p.propHat !== undefined) op.propHat = p.propHat;
        } else {
          otherPlayers.set(p.id, {
            x: p.x,
            y: p.y,
            targetX: p.x,
            targetY: p.y,
            health: p.health ?? propDef.health,
            maxHealth: ('maxHealth' in p && p.maxHealth) ? p.maxHealth : propDef.health,
            lastHitTimestamp: p.lastHitTimestamp ?? 0,
            name: p.name,
            currentProp: propDef,
            variantIndex: pVariantIndex,
            role: p.role,
            skinId: p.skinId,
            hunterColor: p.hunterColor,
            propColor: p.propColor,
            droneColor: p.droneColor,
            hunterHat: p.hunterHat,
            propHat: p.propHat
          });
        }
      }
    });
    // Nettoyage des joueurs qui ne sont plus dans le state
    otherPlayers.forEach((_, id) => {
      if (!currentIds.has(id)) otherPlayers.delete(id);
    });
    spectator.ensureValidTarget();
  });

  // --- DÉCOR : disposition des objets tirée par le serveur (une variante par salle) ---

  // Le serveur n'envoie que la variante tirée par salle et la sous-carte : les objets eux-mêmes
  // sont lus dans la carte Tiled déjà chargée par le client (voir syncDecor)
  networkManager.on<MapLayoutPayload>(MessageType.MAP_LAYOUT, (payload) => {
    state.mapLayout = { mapId: payload.mapId, roomVariants: payload.roomVariants ?? {}, subMap: payload.subMap ?? null };
  });

  // --- COMBAT : résultats calculés par le serveur ---

  networkManager.on<WeaponStatePayload>(MessageType.WEAPON_STATE, (payload) => {
    weapons.applyServerState(payload);
  });

  networkManager.on<ShotFiredPayload>(MessageType.HUNTER_SHOOT, (payload) => {
    const hit = payload.hitPlayerIds.length > 0;
    if (hit && payload.hunterId === networkManager.localPlayerId) effects.hitMarkerAt = Date.now();
    const dronePos = drones.getOrigin(payload.hunterId, payload.originX, payload.originY);
    const angle = Math.atan2(payload.impactY - dronePos.y, payload.impactX - dronePos.x);
    drones.triggerRecoil(payload.hunterId);
    const muzzle = drones.getMuzzle(dronePos.x, dronePos.y, angle, payload.weapon);
    effects.addShot({
      ...payload,
      originX: muzzle.x,
      originY: muzzle.y,
      angle,
      hit
    });
  });

  const triggerExplosionFeedback = (x: number, y: number, hunterId: string, hitPlayerIds: string[]) => {
    const dist = Math.hypot(x - state.view.camX, y - state.view.camY);
    if (dist < 400) state.screenShake = Math.max(state.screenShake, 6 * (1 - dist / 400));
    if (hitPlayerIds.length > 0 && hunterId === networkManager.localPlayerId) effects.hitMarkerAt = Date.now();
  };
  
  networkManager.on<HunterEmotePayload>(MessageType.HUNTER_EMOTE, (payload) => {
    if (payload.playerId && payload.playerId !== networkManager.localPlayerId) {
      hunterAnimator.playEmote(payload.playerId, payload.emoteId);
    }
  });

  networkManager.on<PropWhistlePayload>(MessageType.PROP_WHISTLE, (payload) => {
    const isSelf = payload.playerId === networkManager.localPlayerId;
    const emitter = isSelf ? player : otherPlayers.get(payload.playerId);
    const px = emitter ? emitter.x : state.view.camX;
    const py = emitter ? emitter.y : state.view.camY;

    // Portée limitée : plein volume tout près, silence au-delà de TAUNT_MAX_HEARING_DISTANCE
    const dist = isSelf ? 0 : Math.hypot(px - state.view.camX, py - state.view.camY);
    const volume = tauntVolumeAt(dist);
    if (volume <= 0.005) return;
    const audio = new Audio(resolveTauntAudioPath(payload.soundKey));
    audio.volume = volume;
    void audio.play().catch(() => {
      // Lecture audio bloquée ou indisponible dans l'environnement courant
    });
  });

  networkManager.on<GrenadeExplodedPayload>(MessageType.GRENADE_EXPLODED, (payload) => {
    effects.addExplosion(payload.grenadeId, payload.x, payload.y, payload.radius);
    triggerExplosionFeedback(payload.x, payload.y, payload.hunterId, payload.hitPlayerIds);
  });

  networkManager.on<MineExplodedPayload>(MessageType.MINE_EXPLODED, (payload) => {
    effects.addMineExplosion(payload.mineId, payload.x, payload.y, payload.radius);
    triggerExplosionFeedback(payload.x, payload.y, payload.hunterId, payload.hitPlayerIds);
  });

  networkManager.on<MineRemovedPayload>(MessageType.MINE_REMOVED, (payload) => {
    effects.removeMine(payload.mineId);
  });

  networkManager.on<ZapStatePayload>(MessageType.ZAP_STATE, (payload) => {
    const dronePos = drones.getOrigin(payload.hunterId, payload.originX, payload.originY);
    const angle = Math.atan2(payload.impactY - dronePos.y, payload.impactX - dronePos.x);
    const muzzle = drones.getMuzzle(dronePos.x, dronePos.y, angle, WeaponType.ZAP);
    effects.setZapState(payload, muzzle.x, muzzle.y, angle);
    if (payload.active && payload.hitPlayerId && payload.hunterId === networkManager.localPlayerId) {
      effects.hitMarkerAt = Date.now();
    }
  });

    networkManager.on<PropCloneSpawnedPayload>(MessageType.PROP_CLONE_SPAWNED, (payload) => {
    state.clones.set(payload.clone.id, payload.clone);
    if (payload.clone.ownerId === networkManager.localPlayerId) {
      state.player.health = payload.ownerHealth;
      state.player.maxHealth = payload.ownerMaxHealth;
      state.player.lastHitTimestamp = Date.now();
      vfx.spawnTransformPoof(payload.clone.x, payload.clone.y);
    }
  });

  networkManager.on<PropCloneDestroyedPayload>(MessageType.PROP_CLONE_DESTROYED, (payload) => {
    state.clones.delete(payload.cloneId);
    vfx.spawnTransformPoof(payload.x, payload.y);
  });

  networkManager.on<PropCloneStatePayload>(MessageType.PROP_CLONE_STATE, (payload) => {
    state.propCloneState = {
      deployedCount: payload.deployedCount,
      maxDeployed: payload.maxDeployed,
      cooldownEndsAt: performance.now() + Math.max(0, payload.cooldownRemainingMs)
    };
  });

networkManager.on<PlayerDiedPayload>(MessageType.PLAYER_DIED, (payload) => {
    for (const [id, clone] of state.clones) {
      if (clone.ownerId === payload.playerId) state.clones.delete(id);
    }
    effects.spawnDeathEffect(payload.x, payload.y, payload.playerName);
    drones.delete(payload.playerId);
    console.log(`[MORT] ${payload.playerName} est mort${payload.killerName ? ` (tué par ${payload.killerName})` : ''}`);
    if (payload.playerId === networkManager.localPlayerId) {
      state.isPrecisionMode = false;
      state.hoveredDecor = null;
      if (viewGame) {
        const canvas = viewGame.querySelector('#game-canvas') as HTMLCanvasElement | null;
        if (canvas) canvas.style.cursor = 'default';
      }
      spectator.enter(payload);
    } else {
      const op = otherPlayers.get(payload.playerId);
      if (op) {
        op.role = PlayerRole.SPECTATOR;
        op.health = 0;
      }
      spectator.onOtherPlayerGone(payload.playerId);
    }
  });

  // --- MANCHES ---

  networkManager.on<RoundStartPayload>(MessageType.ROUND_START, (payload) => {
    state.localPlayerRole = payload.role;
    state.currentPhase = GamePhase.HIDING;
    const startMaxHp =
      payload.role === PlayerRole.HUNTER
        ? (payload.seekerMaxHp ?? DEFAULT_SEEKER_MAX_HP)
        : DEFAULT_PROPS[0].health;
    player.health = startMaxHp;
    player.maxHealth = startMaxHp;
    player.isLocked = false;
    state.isPrecisionMode = false;
    state.hoveredDecor = null;
    if (viewGame) {
      const canvas = viewGame.querySelector('#game-canvas') as HTMLCanvasElement | null;
      if (canvas) canvas.style.cursor = 'default';
    }
    spectator.exit();
    weapons.resetView();
    weapons.select(WeaponType.PISTOL);
    effects.resetRound();
    drones.clear();
    updateStatus();
    roundHud.showRoundStart(payload);
  });

  networkManager.on<RoundTimerTickPayload>(MessageType.ROUND_TIMER_TICK, (payload) => {
    const previousPhase = state.currentPhase;
    state.currentPhase = payload.phase;
    roundHud.showTimer(payload.phase, payload.timeRemaining, state.localPlayerRole);

    if (previousPhase !== state.currentPhase) {
      weapons.updateHud();
      if (state.currentPhase === GamePhase.LOBBY) spectator.exit();
    }

    // Retour automatique au salon lorsque le serveur repasse en LOBBY depuis une phase de jeu
    if (payload.phase === GamePhase.LOBBY && previousPhase !== GamePhase.LOBBY) {
      roundHud.hideRoundEnd();
      roundHud.hideBlindfold();
      returnToLobby(true);
    }
  });

  networkManager.on<RoundEndPayload>(MessageType.ROUND_END, (payload) => {
    state.currentPhase = GamePhase.ROUND_END;
    state.clones.clear();
    state.propCloneState = { deployedCount: 0, maxDeployed: PROP_CLONE_MAX_DEPLOYED, cooldownEndsAt: 0 };
    weapons.updateHud();
    effects.resetRound();
    roundHud.showRoundEnd(payload);
  });

  networkManager.on<LobbyStatePayload>(MessageType.LOBBY_STATE, (payload) => {
    if (payload.roomKey?.startsWith('FREEPLAY-')) {
      state.localPlayerRole = PlayerRole.PROP;
      state.currentPhase = GamePhase.LOBBY;
      roundHud.showFreeplay();
      state.clones.clear();
      state.propCloneState = { deployedCount: 0, maxDeployed: PROP_CLONE_MAX_DEPLOYED, cooldownEndsAt: 0 };
    }
  });
}
