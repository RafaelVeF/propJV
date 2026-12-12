import { switchView } from './viewManager';
import { networkManager } from '../network/networkManager';
import { EmoteWheel } from '../game/ui/EmoteWheel';
import { LightingSystem } from '../game/render/lightingSystem';
import { drawProjectedShadows } from '../game/render/spriteShadows';
import { DEFAULT_PLAYABLE_TAUNTS, TauntWheel } from '../game/ui/TauntWheel';
import { TransformationWheel } from '../game/ui/TransformationWheel';
import {
  DEFAULT_HUNTER_EMOTES,
  DEFAULT_PROPS,
  GamePhase,
  MessageType,
  normalizeCharacterColorId,
  normalizeCharacterHatId,
  PlayerRole,
  type DayTimePayload,
  type EquippedTauntSlot,
  type HunterEmoteDefinition,
  type PropDefinition
} from '@prop-hunt/shared';
import { getSession } from '../services/authService';
import { fetchLockerOverview, loadGuestCharacterColors, loadGuestTauntSlots } from '../services/lockerService';
import { createGameState, VISION_RADIUS, type GameState } from '../game/state';
import { loadHunterSprites, loadDroneImages, loadEmoteImages, loadMineGroundImage, loadPropImages, loadWeaponImages, preloadPropImages } from '../game/assets';
import { fetchPaletteCatalog } from '../services/paletteService';
import { setPaletteCatalog } from '../game/render/paletteSwap';
import { syncDecor } from '../game/map/decorSync';
import { musicManager } from '../audio/MusicManager';
import { MapRenderer } from '../game/map/mapRenderer';
import { applyProximityFade, collectCharacters, drawCharacter, drawGroundDecor } from '../game/render/characterRenderer';
import { HunterAnimator } from '../game/render/hunterAnimation';
import { CombatEffects } from '../game/combat/combatEffects';
import { DroneController } from '../game/combat/droneController';
import { WeaponController } from '../game/combat/weaponController';
import { drawCrosshair } from '../game/combat/crosshair';
import { SpectatorController } from '../game/spectator/spectatorController';
import { ChatManager } from '../game/ui/ChatManager';
import { HudController } from '../game/ui/hudController';
import { MinimapController } from '../game/ui/Minimap';
import { RoundHud } from '../game/ui/roundHud';
import { updateStatusBar } from '../game/ui/statusBar';
import { renderGameView } from '../game/ui/gameTemplate';
import { VisualEffectsManager } from '../game/ui/VisualEffects';
import { registerGameNetworkHandlers } from '../game/network/gameNetwork';
import { findHoveredTransformableDecor, readMovementInput, registerGameInput } from '../game/input/gameInput';
import { screenToWorld } from '../game/state';
import { DevPerfOverlay } from '../game/ui/DevPerfOverlay';

/**
 * Écran de jeu. Ce fichier assemble les modules de src/game/ :
 *  - state.ts            : état partagé (joueurs, caméra, souris, phase...)
 *  - map/                : rendu de la carte et transparence des murs / piliers
 *  - render/             : rendu des personnages
 *  - combat/             : drones accompagnants, armes, effets visuels, réticule
 *  - spectator/          : mode spectateur après la mort
 *  - ui/                 : HTML de l'écran, HUD unifié, minimap, chat, VFX, manche
 *  - network/            : réception des messages du serveur
 *  - input/              : clavier et souris
 */
export function renderGame(): string {
  return renderGameView();
}

export function initGame(): void {
  const viewMain = document.getElementById('view-main');
  const viewLobby = document.getElementById('view-lobby');
  const viewGame = document.getElementById('view-game');
  const wsStatus = document.getElementById('ws-status');
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const devOverlay = new DevPerfOverlay();
  let lastUpdateMs = 0;

  if (!canvas || !viewGame || !viewMain) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Démarrage / arrêt automatique de la musique à l'entrée / sortie de la vue jeu
  const viewObserver = new MutationObserver(() => {
    if (viewGame.classList.contains('active')) {
      musicManager.start();
    } else {
      musicManager.stop(true);
    }
  });
  viewObserver.observe(viewGame, { attributes: true, attributeFilter: ['class'] });

  // Au chargement initial hors partie, lance la musique d'ambiance lobby.mp3
  if (!viewGame.classList.contains('active')) {
    musicManager.startLobbyMusic();
  }

  // Redimensionnement du canvas
  const resize = () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.imageSmoothingEnabled = false; // Pixel art net
  };
  window.addEventListener('resize', resize);
  resize();

  // --- Ressources et état ---
  const state = createGameState();
  const propImages = loadPropImages();
  const weaponImages = loadWeaponImages();
  const mineGroundImage = loadMineGroundImage();
  const droneImages = loadDroneImages();
  const hunterSprites = loadHunterSprites();
  const refreshPalettes = () => { void fetchPaletteCatalog().then(setPaletteCatalog).catch(() => undefined); };
  refreshPalettes();
  window.setInterval(() => {
    if (document.visibilityState === 'visible') refreshPalettes();
  }, 60_000);
  const emoteImages = loadEmoteImages();
  const hunterAnimator = new HunterAnimator();
  const map = new MapRenderer();
  map.load();

  // --- Modules ---
  const effects = new CombatEffects();
  const drones = new DroneController();
  const vfx = new VisualEffectsManager();
  const lighting = new LightingSystem();
  networkManager.on(MessageType.ROUND_START, (payload) => {
    lighting.onRoundStart(payload.hidingDuration, payload.roundDuration);
    state.isPrecisionMode = false;
    state.hoveredDecor = null;
    canvas.style.cursor = 'default';
  });
  networkManager.on(MessageType.ROUND_TIMER_TICK, (payload) => {
    lighting.syncWithRoundTimer(payload.phase, payload.timeRemaining);
  });
  // Moment de la journée figé ou relancé par l'hôte (/daytime), et réglage du salon à l'arrivée
  networkManager.on<DayTimePayload>(MessageType.DAY_TIME_SET, (payload) => {
    lighting.setFrozenTime(typeof payload?.frozenAt === 'number' ? payload.frozenAt : null);
    lighting.setTimeSpeed(typeof payload?.speed === 'number' ? payload.speed : 1);
  });
  const transformationWheel = createTransformationWheel(state, propImages, vfx);
  const emoteWheel = new EmoteWheel({
    emotesList: DEFAULT_HUNTER_EMOTES,
    emoteImages,
    getHunterColor: () => state.player.hunterColor,
    onSelectEmote: (emote) => {
      if (!networkManager.localPlayerId) return;
      hunterAnimator.playEmote(networkManager.localPlayerId, emote.id);
      networkManager.send(MessageType.HUNTER_EMOTE, {
        playerId: networkManager.localPlayerId,
        emoteId: emote.id
      });
    }
  });
  const tauntWheel = new TauntWheel({
    onSelectTaunt: (taunt) => {
      if (!networkManager.localPlayerId) return;
      networkManager.send(MessageType.PROP_WHISTLE, {
        playerId: networkManager.localPlayerId,
        soundKey: taunt.internalName || taunt.audioPath
      });
    }
  });

  const syncLockerPreferences = () => {
    if (!getSession()) {
      const guest = loadGuestCharacterColors();
      state.player.hunterColor = guest.hunterColor;
      state.player.propColor = guest.propColor;
      state.player.droneColor = guest.droneColor;
      state.player.hunterHat = guest.hunterHat;
      state.player.propHat = guest.propHat;
      const guestTaunts = loadGuestTauntSlots()
        .map((id) => DEFAULT_PLAYABLE_TAUNTS.find((t) => t.tauntId === id))
        .filter((t): t is EquippedTauntSlot => Boolean(t));
      tauntWheel.setItems(guestTaunts);
      return;
    }

    void fetchLockerOverview()
      .then((overview) => {
        if (!overview?.success) return;
        state.player.hunterColor = normalizeCharacterColorId(overview.hunterColor);
        state.player.propColor = normalizeCharacterColorId(overview.propColor);
        state.player.droneColor = normalizeCharacterColorId(overview.droneColor);
        state.player.hunterHat = normalizeCharacterHatId(overview.hunterHat);
        state.player.propHat = normalizeCharacterHatId(overview.propHat);
        if (Array.isArray(overview.equippedEmoteSlots)) {
          const equipped = overview.equippedEmoteSlots
            .map((id) => DEFAULT_HUNTER_EMOTES.find((e) => e.id === id))
            .filter((e): e is HunterEmoteDefinition => Boolean(e));
          if (equipped.length > 0) {
            emoteWheel.setItems(equipped);
          }
        }
        if (Array.isArray(overview.equippedTauntSlots)) {
          const equippedTaunts = overview.equippedTauntSlots.filter(
            (slot): slot is EquippedTauntSlot => Boolean(slot)
          );
          tauntWheel.setItems(equippedTaunts);
        }
      })
      .catch(() => {
        // Repli silencieux sur les valeurs actuelles
      });
  };

  syncLockerPreferences();
  const gameViewObserver = new MutationObserver(() => {
    if (viewGame.classList.contains('active') && !viewGame.classList.contains('hidden')) {
      syncLockerPreferences();
    }
  });
  gameViewObserver.observe(viewGame, { attributes: true, attributeFilter: ['class'] });
  const weapons = new WeaponController(state, canvas, document.getElementById('weapon-hud'), weaponImages, droneImages);
  const roundHud = new RoundHud();
  const minimap = new MinimapController(state, map);

  const chat = new ChatManager({
    onSendMessage: (text: string) => {
      networkManager.send(MessageType.CHAT_MESSAGE, { text });
    },
    getLocalPlayerId: () => networkManager.localPlayerId,
    getPlayerNames: () => {
      const names = Array.from(state.otherPlayers.values())
        .map(op => op.name)
        .filter((n): n is string => Boolean(n));
      if (state.localPlayerName) names.unshift(state.localPlayerName);
      return Array.from(new Set(names));
    }
  });
  chat.mount(viewGame);

  const cleanupSession = () => {
    state.showHitbox = false;
    state.isPrecisionMode = false;
    state.hoveredDecor = null;
    canvas.style.cursor = 'default';
    minimap.setFullMapOpen(false);
    drones.clear();
    emoteWheel.close();
    tauntWheel.close();
    chat.close();
    chat.clearMessages();
    musicManager.stop();
    state.showDevOverlay = false;
  };

  const hud = new HudController(state, {
    onLeaveGame: () => {
      cleanupSession();
      networkManager.send(MessageType.LEAVE_ROOM, {});
      switchView(viewGame, viewMain);
    }
  });

  const updateStatus = () => updateStatusBar(wsStatus, state);
  const spectator = new SpectatorController(state, () => {
    if (state.spectator.active) {
      state.isPrecisionMode = false;
      state.hoveredDecor = null;
      canvas.style.cursor = 'default';
    }
    if (state.spectator.active && transformationWheel.getIsOpen()) transformationWheel.toggle();
    if (state.spectator.active && emoteWheel.getIsOpen()) emoteWheel.close();
    if (state.spectator.active && tauntWheel.getIsOpen()) tauntWheel.close();
    weapons.updateHud();
    updateStatus();
  });

  registerGameNetworkHandlers({
    state,
    viewGame,
    weapons,
    effects,
    drones,
    vfx,
    chat,
    hunterAnimator,
    spectator,
    roundHud,
    updateStatus,
    onLocalDamage: (damage) => hud.triggerHealthDamageFlash(damage),
    returnToLobby: (onlyIfInGame) => {
      if (!viewLobby) return;
      if (onlyIfInGame && !viewGame.classList.contains('active')) return;
      hud.setPauseMenuOpen(false);
      minimap.setFullMapOpen(false);
      emoteWheel.close();
      tauntWheel.close();
      chat.close();
      chat.clearMessages();
      switchView(viewGame, viewLobby);
    },
    onKicked: (reason) => {
      if (!viewGame.classList.contains('active')) return;
      hud.setPauseMenuOpen(false);
      cleanupSession();
      spectator.exit();
      roundHud.hideRoundEnd();
      roundHud.hideBlindfold();
      switchView(viewGame, viewMain);
      alert(reason || "Vous avez été expulsé de la partie par l'hôte.");
    }
  });

  registerGameInput({
    state,
    canvas,
    viewGame,
    transformationWheel,
    emoteWheel,
    tauntWheel,
    weapons,
    spectator,
    chat,
    hud,
    minimap
  });

  // --- Boucle de jeu ---
  let lastVx = 0;
  let lastVy = 0;
  let lastVfxTime = performance.now();

  /** Entrées, envoi de l'intention de mouvement, interpolation et mise à jour des drones / animations */
  const update = () => {
    const { player } = state;
    const freezeMovement = transformationWheel.getIsOpen() || emoteWheel.getIsOpen() || tauntWheel.getIsOpen() || chat.getIsOpen();
    let { vx, vy } = freezeMovement ? { vx: 0, vy: 0 } : readMovementInput(state);

    if (spectator.isActive) {
      spectator.updateCamera(vx, vy);
      vx = 0;
      vy = 0;
    } else if ((vx !== lastVx || vy !== lastVy) && networkManager.localPlayerId) {
      networkManager.send(MessageType.PLAYER_MOVE, {
        playerId: networkManager.localPlayerId,
        x: player.x,
        y: player.y,
        vx,
        vy
      });
      lastVx = vx;
      lastVy = vy;
    }

    const lerpFactor = 0.3;
    // Téléportation (fin de la salle d'attente des chasseurs, /tp) : saut direct, sans glisser
    // à travers les murs
    const TELEPORT_SNAP_DISTANCE = 256;
    if (Math.hypot(player.targetX - player.x, player.targetY - player.y) > TELEPORT_SNAP_DISTANCE) {
      player.x = player.targetX;
      player.y = player.targetY;
    }
    player.x += (player.targetX - player.x) * lerpFactor;
    player.y += (player.targetY - player.y) * lerpFactor;

    const remoteVelocities = new Map<string, { dx: number; dy: number }>();
    state.otherPlayers.forEach((op, id) => {
      if (Math.hypot(op.targetX - op.x, op.targetY - op.y) > TELEPORT_SNAP_DISTANCE) {
        op.x = op.targetX;
        op.y = op.targetY;
      }
      const dx = op.targetX - op.x;
      const dy = op.targetY - op.y;
      op.x += dx * lerpFactor;
      op.y += dy * lerpFactor;
      remoteVelocities.set(id, { dx, dy });
    });

    drones.sync(state, vx, vy, remoteVelocities);
    weapons.syncActiveZap();
    hunterAnimator.sync(state, vx, vy, remoteVelocities);
  };

  // Catalogue des props (props de base + objets transformables du tileset), connu une fois la carte chargée
  // La carte jouée est celle choisie par le vote (annoncée par le serveur avec la disposition du décor)
  let catalogLayout: ReturnType<MapRenderer['getDecorLayout']> = null;
  const transformablePropIds = new Set<number>();

  const applyMapData = () => {
    if (state.mapLayout && state.mapLayout.mapId && state.mapLayout.mapId !== map.getMapId()) {
      map.loadMap(state.mapLayout.mapId);
      state.appliedMapLayout = null;
    }
    const layout = map.getDecorLayout();
    if (layout && layout !== catalogLayout) {
      catalogLayout = layout;
      transformablePropIds.clear();
      layout.catalog.transformable.forEach((p) => transformablePropIds.add(p.id));
      preloadPropImages(propImages, layout.catalog.props);
      lighting.setMapLighting(map.getLightSources(), map.getLightWallGrid(), map.getLightBlockers());
      transformationWheel.setItems(layout.catalog.transformable);
    }
    syncDecor(state, layout);
  };

  /** Rendu d'une image complète */
  const render = (dtVfx: number) => {
    const tFrameStart = performance.now();
    applyMapData();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    applyCamera(ctx, canvas, state);

    // 1. Sol et murs (+ fermetures de la sous-carte), puis objets posés au sol (tapis)
    const tMapStart = performance.now();
    map.drawGround(ctx, state.subMap);
    map.drawNightLayer(ctx, lighting.getNightFactor());
    effects.drawMines(ctx, mineGroundImage);
    drawGroundDecor(ctx, state.decor, propImages);
    lighting.drawBeamDust(ctx, state.view, canvas.width, canvas.height);
    const mapMs = performance.now() - tMapStart;

    // 2. Personnages triés par profondeur
    // Seuls les objets de décor proches de l'écran sont dessinés (la carte en compte un millier)
    const halfW = canvas.width / 2 / state.view.zoom + 128;
    const halfH = canvas.height / 2 / state.view.zoom + 192;
    const viewport = { x: state.view.camX - halfW, y: state.view.camY - halfH, width: halfW * 2, height: halfH * 2 };

    // Mode pr?cision Prop: surlignage d?cor au survol
    if (state.localPlayerRole === PlayerRole.PROP && state.isPrecisionMode && state.player.health > 0) {
      const worldMouseX = state.view.camX - halfW + state.mouse.x / state.view.zoom;
      const worldMouseY = state.view.camY - halfH + state.mouse.y / state.view.zoom;
      state.hoveredDecor = findHoveredTransformableDecor(state, worldMouseX, worldMouseY, state.decor, new Set(state.availableProps.map(p => p.id)));
      canvas.style.cursor = state.hoveredDecor?.inRange ? 'pointer' : 'crosshair';
    } else if (state.hoveredDecor) {
      state.hoveredDecor = null;
      if (!emoteWheel.getIsOpen() && !transformationWheel.getIsOpen() && !tauntWheel.getIsOpen()) canvas.style.cursor = 'default';
    }

    if (state.hoveredDecor) {
      const { decor, inRange } = state.hoveredDecor;
      const b = decor.bounds;
      ctx.save();
      ctx.strokeStyle = inRange ? 'rgba(56, 189, 248, 0.95)' : 'rgba(239, 68, 68, 0.9)';
      ctx.lineWidth = 2 / state.view.zoom;
      ctx.strokeRect(b.x, b.y, b.width, b.height);
      ctx.restore();
    }

    const characters = collectCharacters(state, hunterAnimator, viewport);
    applyProximityFade(characters, state.camera.x, state.camera.y - 16);

    const tShadowsStart = performance.now();
    drawProjectedShadows(
      ctx,
      characters,
      propImages,
      lighting,
      hunterSprites,
      emoteImages,
      viewport
    );
    const shadowsMs = performance.now() - tShadowsStart;

    characters.forEach(c => drawCharacter(ctx, c, propImages, state.showHitbox, hunterSprites, emoteImages));

    // Mode Précision : surbrillance de l'objet de décor transformable sous le curseur
    if (
      state.localPlayerRole === PlayerRole.PROP &&
      state.isPrecisionMode &&
      state.player.health > 0 &&
      !state.spectator.active
    ) {
      const worldMouse = screenToWorld(state, canvas, state.mouse.x, state.mouse.y);
      const hovered = findHoveredTransformableDecor(
        state,
        worldMouse.x,
        worldMouse.y,
        state.decor,
        transformablePropIds
      );
      state.hoveredDecor = hovered;
      if (hovered) {
        const b = hovered.decor.bounds;
        ctx.save();
        ctx.strokeStyle = hovered.inRange ? '#38bdf8' : '#ef4444';
        ctx.lineWidth = 2 / state.view.zoom;
        ctx.strokeRect(b.x, b.y, b.width, b.height);
        ctx.restore();
      }
    } else {
      state.hoveredDecor = null;
    }

    // 3. Drones accompagnants + armes orientées, aides à la visée, effets combat et VFX monde
    weapons.drawHeldWeapons(ctx, effects, drones);
    effects.draw(ctx);
    if (state.localPlayerRole === PlayerRole.HUNTER && state.currentPhase === GamePhase.HUNTING && state.player.health > 0) {
      effects.drawMinePickupHint(ctx, networkManager.localPlayerId, state.player.x, state.player.y);
    }
    if (
      state.localPlayerRole === PlayerRole.PROP &&
      state.player.health > 0 &&
      (state.currentPhase === GamePhase.HIDING || state.currentPhase === GamePhase.HUNTING)
    ) {
      effects.drawClonePickupHint(ctx, state.clones.values(), networkManager.localPlayerId, state.player.x, state.player.y);
    }
    vfx.updateAndDrawWorld(ctx, dtVfx);

    // 4. Calque "above" (haut des murs / piliers), transparent autour du point de vue
    map.drawAbove(ctx, state.camera.x, state.camera.y - 16);

    // 5. Hors de la sous-carte jouée : assombri
    map.drawOutsideZone(ctx, state.subMap?.zone ?? null);

    ctx.restore();

    const tLightStart = performance.now();
    lighting.update(dtVfx);
    lighting.render(ctx, canvas.width, canvas.height, state.view);
    const lightingMs = performance.now() - tLightStart;

    // 5. Vignette & flash d'impact en espace écran
    vfx.updateAndDrawScreen(ctx, canvas.width, canvas.height, dtVfx);

    // 6. Réticule, HUD unifié, roues radiales et minimap
    const wheelOpen = transformationWheel.getIsOpen() || emoteWheel.getIsOpen() || tauntWheel.getIsOpen();
    if (!wheelOpen) drawCrosshair(ctx, state, weapons, effects);
    weapons.updateHud();
    if (wheelOpen) {
      canvas.style.cursor = 'default';
    } else if (state.localPlayerRole === PlayerRole.PROP && state.isPrecisionMode && state.player.health > 0 && !state.spectator.active) {
      canvas.style.cursor = 'crosshair';
    } else {
      canvas.style.cursor = 'default';
    }
    if (transformationWheel.getIsOpen()) {
      transformationWheel.setCurrentEquippedPropId(state.player.currentProp.id);
      transformationWheel.render(ctx, canvas.width, canvas.height);
    } else if (emoteWheel.getIsOpen()) {
      emoteWheel.render(ctx, canvas.width, canvas.height);
    } else if (tauntWheel.getIsOpen()) {
      tauntWheel.render(ctx, canvas.width, canvas.height);
    }
    hud.update(state);
    drawPrecisionModeBadge(ctx, canvas, state);
    minimap.render();

    const totalMs = performance.now() - tFrameStart;
    if (state.showDevOverlay) {
      devOverlay.recordFrame({
        updateMs: lastUpdateMs,
        mapMs,
        shadowsMs,
        lightingMs,
        totalMs,
        drawnEntities: characters.length,
        totalDecor: state.decor.length
      });
      devOverlay.render(ctx, networkManager.getStats());
    }

  };

  const gameLoop = () => {
    const nowPerf = performance.now();
    const dtVfx = Math.min(0.05, (nowPerf - lastVfxTime) / 1000);
    lastVfxTime = nowPerf;

    if (viewGame.classList.contains('active')) {
      const tUpd = performance.now();
      update();
      lastUpdateMs = performance.now() - tUpd;
      render(dtVfx);
    }
    requestAnimationFrame(gameLoop);
  };
  requestAnimationFrame(gameLoop);
}

function drawPrecisionModeBadge(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: GameState): void {
  if (state.localPlayerRole !== PlayerRole.PROP || !state.isPrecisionMode || state.player.health <= 0 || state.spectator.active) {
    return;
  }

  const hovered = state.hoveredDecor;
  const hoveredLabel = hovered
    ? hovered.inRange
      ? `Cible : ${hovered.decor.prop.displayName}`
      : `Trop loin : ${hovered.decor.prop.displayName}`
    : 'Survolez un objet transformable';

  const title = 'MODE PRÉCISION ACTIF';
  const subtitle = `[SHIFT] désactiver • [Clic gauche] copier • ${hoveredLabel}`;
  ctx.save();
  ctx.font = '700 13px sans-serif';
  const width = Math.max(ctx.measureText(title).width, ctx.measureText(subtitle).width) + 28;
  const x = canvas.width / 2 - width / 2;
  const y = canvas.height - 84;
  const height = 50;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.strokeStyle = hovered?.inRange ? 'rgba(56, 189, 248, 0.9)' : 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width / 2, y + 16);
  ctx.font = '12px sans-serif';
  ctx.fillStyle = hovered ? (hovered.inRange ? '#7dd3fc' : '#fca5a5') : '#94a3b8';
  ctx.fillText(subtitle, canvas.width / 2, y + 34);
  ctx.restore();
}

/** Place la caméra : centrée sur le joueur local (ou le joueur suivi en spectateur), avec zoom et secousse */
function applyCamera(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, state: GameState): void {
  const { camera, player, spectator } = state;
  if (!spectator.active) {
    camera.x = player.x;
    camera.y = player.y;
  }
  const zoom = (Math.min(canvas.width, canvas.height) / (VISION_RADIUS * 2)) * (spectator.active ? spectator.zoom : 1);

  const shakeX = state.screenShake > 0.1 ? (Math.random() - 0.5) * state.screenShake : 0;
  const shakeY = state.screenShake > 0.1 ? (Math.random() - 0.5) * state.screenShake : 0;
  state.screenShake *= 0.88;

  state.view.camX = camera.x;
  state.view.camY = camera.y;
  state.view.zoom = zoom;
  ctx.translate(canvas.width / 2 + shakeX, canvas.height / 2 + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-camera.x, -camera.y);
}

/** Roue radiale de transformation des Props (8 slots, paginée) */
function createTransformationWheel(
  state: GameState,
  propImages: Map<string, HTMLImageElement>,
  vfx: VisualEffectsManager
): TransformationWheel {
  const { player } = state;
  const wheel: TransformationWheel = new TransformationWheel({
    propsList: DEFAULT_PROPS.filter(p => p.internalName !== 'prop_human'),
    baseProp: DEFAULT_PROPS[0],
    propImages,
    onTransform: (targetProp: PropDefinition, isRevertToBase: boolean) => {
      player.currentProp = targetProp;
      player.variantIndex = 0;
      player.maxHealth = targetProp.health;
      if (player.health > targetProp.health) {
        player.health = targetProp.health;
      }
      wheel.setCurrentEquippedPropId(targetProp.id);
      vfx.spawnTransformPoof(player.x, player.y);

      console.log(isRevertToBase
        ? `[PROP] Retour humain : ${targetProp.displayName} (${player.health}/${player.maxHealth} HP)`
        : `[PROP] Transformation : ${targetProp.displayName} (${player.health}/${player.maxHealth} HP)`);

      if (networkManager.localPlayerId) {
        networkManager.send(MessageType.TRANSFORM_PROP, {
          playerId: networkManager.localPlayerId,
          propId: targetProp.id,
          variantIndex: 0,
          spriteKey: targetProp.internalName,
          currentProp: targetProp
        });
      }
    }
  });
  return wheel;
}
