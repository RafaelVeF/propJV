import {
  DEFAULT_PROPS,
  HUNTER_HITBOX_RADIUS,
  getCharacterColorOption,
  normalizeCharacterColorId,
  normalizeCharacterHatId,
  type CharacterColorId,
  type CharacterHatId,
  getDecorColliders,
  getDecorObjects,
  pickTourRoomVariants,
  type DecorLayout,
  type DecorObject,
  type Rectangle
} from '@prop-hunt/shared';
import tourDatasetJson from '../data/tourPoints.json';
import freeplayDatasetJson from '../data/freeplayContent.json';
import { musicManager } from '../audio/MusicManager';
import {
  loadHunterSprites,
  loadPropImages,
  preloadPropImages
} from '../game/assets';
import { MapRenderer } from '../game/map/mapRenderer';
import {
  applyProximityFade,
  drawCharacter,
  drawGroundDecor,
  type RenderableCharacter
} from '../game/render/characterRenderer';
import { HunterAnimator } from '../game/render/hunterAnimation';
import { LightingSystem } from '../game/render/lightingSystem';
import { drawProjectedShadows } from '../game/render/spriteShadows';
import { VISION_RADIUS } from '../game/state';
import { buildMapSnapshot } from '../game/ui/Minimap';
import { InfoPoint, PhotoSpotMarker, drawCameraGlyph } from '../game/tour/InfoPoint';
import { TourManager } from '../game/tour/TourManager';
import {
  extractWallColliders,
  findSafeArrivalPosition,
  stepTourPlayerPosition
} from '../game/tour/localPhysics';
import { TourHud, renderGuidedTourTemplate } from '../game/tour/tourHud';
import { resolveTourPoints } from '../game/tour/tourLoader';
import type {
  ResolvedTourPoint,
  TourDataset,
  TourPhotoSpot,
  TourProgressSnapshot
} from '../game/tour/tourTypes';
import { DialogueBox } from '../game/tour/DialogueBox';
import { DialogueManager } from '../game/tour/DialogueManager';
import { FreeplayEntity } from '../game/tour/FreeplayEntity';
import type { FreeplayDataset } from '../game/tour/freeplayTypes';
import { DuckMuseum } from '../game/tour/DuckMuseum';
import { AVATAR_FLAG, drawDuckAvatar } from '../game/tour/duckAvatar';
import { QuestJournal } from '../game/tour/questJournal';
import {
  QuestTracker,
  createLocalAchievementStore,
  type TrackerEvent,
  type TrackerSnapshot
} from '../game/tour/QuestTracker';
import { syncVisitAchievements } from '../services/visitAchievementsSync';
import {
  isVisitProgressSaved,
  loadVisitProgress,
  resetVisitProgress,
  saveVisitProgress
} from '../services/visitProgressService';
import type { VisitProgress } from '@prop-hunt/shared';
import { fetchLockerOverview, loadGuestCharacterColors } from '../services/lockerService';

/**
 * Apparence du visiteur : celle choisie dans le casier (tenue, couleurs et chapeaux du Hunter
 * et du Canard), comme en partie. Lue au lancement de la visite.
 */
interface VisitorAppearance {
  skinId?: number;
  hunterColor: CharacterColorId;
  hunterHat: CharacterHatId;
  propColor: CharacterColorId;
  propHat: CharacterHatId;
}

let visitorAppearance: VisitorAppearance = { ...loadGuestCharacterColors() };

function syncVisitorAppearance(): void {
  visitorAppearance = { ...loadGuestCharacterColors() };
  if (!isVisitProgressSaved()) return;
  void fetchLockerOverview()
    .then((overview) => {
      if (!overview?.success) return;
      visitorAppearance = {
        skinId: overview.activeClassId ?? undefined,
        hunterColor: normalizeCharacterColorId(overview.hunterColor),
        hunterHat: normalizeCharacterHatId(overview.hunterHat),
        propColor: normalizeCharacterColorId(overview.propColor),
        propHat: normalizeCharacterHatId(overview.propHat)
      };
    })
    .catch(() => {
      // Apparence de base si le casier n'est pas joignable
    });
}

/** Flag posé par le PNJ du bureau 7 : la progression est remise à zéro à la fin du dialogue */
const RESET_PROGRESS_FLAG = 'reset_requested';
/** Délai avant l'envoi d'une sauvegarde (regroupe les changements rapprochés) */
const SAVE_DELAY_MS = 1200;

/** Point d'intérêt "quête" ou "musée" sur la minimap et le plan */
interface QuestMapMarker {
  id: string;
  kind: 'quest' | 'museum';
  /** unknown : PNJ pas encore rencontré (« ? ») ; active : quête en cours (« ! ») ; done : terminée */
  state: 'unknown' | 'active' | 'done';
  x: number;
  y: number;
  title: string;
  subtitle: string;
}

const QUEST_MARKER_COLORS: Record<QuestMapMarker['state'], string> = {
  unknown: '#fbbf24',
  active: '#38bdf8',
  done: '#4ade80'
};

const QUEST_MARKER_GLYPHS: Record<QuestMapMarker['state'], string> = {
  unknown: '?',
  active: '!',
  done: '✓'
};

/**
 * Points des PNJ à quêtes (« ? » tant qu'on ne leur a pas parlé, puis leur nom et l'étape en cours)
 * et du musée des canards. Les quêtes cachées n'apparaissent qu'une fois découvertes.
 */
function buildQuestMarkers(snapshot: TrackerSnapshot, museumCenter: { x: number; y: number } | null): QuestMapMarker[] {
  const markers: QuestMapMarker[] = [];
  const entities = new Map(FREEPLAY_DATA.entities.map((e) => [e.id, e]));
  for (const q of snapshot.quests) {
    if (q.def.hidden && !q.started) continue;
    const giverId = Array.isArray(q.def.giver) ? q.def.giver[0] : q.def.giver;
    const giver = giverId ? entities.get(giverId) : undefined;
    if (!giver) continue;
    const state: QuestMapMarker['state'] = !q.started ? 'unknown' : q.completed ? 'done' : 'active';
    const next = q.steps.find((step) => !step.done);
    const progress = next?.progress ? ` (${next.progress.have} / ${next.progress.total})` : '';
    markers.push({
      id: `quest:${q.def.id}`,
      kind: 'quest',
      state,
      x: giver.position.x,
      y: giver.position.y,
      title: state === 'unknown' ? "Quelqu'un a besoin d'aide ?" : `${giver.name} — ${q.def.title}`,
      subtitle:
        state === 'unknown'
          ? 'Va lui parler pour découvrir sa quête'
          : state === 'done'
            ? 'Quête terminée ✓'
            : `À faire : ${next?.label ?? ''}${progress}`
    });
  }
  if (museumCenter && FREEPLAY_DATA.collection) {
    const found = snapshot.collection.filter((c) => c.found).length;
    const total = snapshot.collection.length;
    markers.push({
      id: 'museum',
      kind: 'museum',
      state: found === total ? 'done' : 'active',
      x: museumCenter.x,
      y: museumCenter.y,
      title: 'Musée du Canard',
      subtitle: `Canards exposés : ${found} / ${total}`
    });
  }
  return markers;
}

function drawQuestMarker(
  ctx: CanvasRenderingContext2D,
  marker: QuestMapMarker,
  x: number,
  y: number,
  radius: number,
  highlighted: boolean,
  museumIcon: HTMLImageElement | null
): void {
  const color = marker.kind === 'museum' ? '#fbbf24' : QUEST_MARKER_COLORS[marker.state];
  if (highlighted) {
    ctx.beginPath();
    ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 13, 24, 0.94)';
  ctx.fill();
  ctx.lineWidth = highlighted ? 2.4 : radius > 6 ? 2 : 1.4;
  ctx.strokeStyle = color;
  ctx.stroke();

  if (marker.kind === 'museum' && museumIcon?.complete && museumIcon.naturalWidth > 0) {
    const size = radius * 1.7;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(museumIcon, x - size / 2, y - size / 2, size, size);
    ctx.restore();
    return;
  }
  ctx.font = `800 ${Math.max(7, Math.round(radius * 1.05))}px Outfit, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(marker.kind === 'museum' ? '★' : QUEST_MARKER_GLYPHS[marker.state], x, y + 0.5);
}
import { switchView } from './viewManager';

const FREEPLAY_DATA = freeplayDatasetJson as FreeplayDataset;
const TOUR_DATA = tourDatasetJson as TourDataset;
const LOCAL_VISITOR_ID = 'jpo-visitor';
const MINIMAP_WORLD_VIEW_RADIUS = 520;

export function renderGuidedTour(): string {
  return renderGuidedTourTemplate(TOUR_DATA.meta);
}

interface ActiveTourSession {
  shutdown: () => void;
}

export function initGuidedTour(): void {
  const viewMain = document.getElementById('view-main');
  const viewTour = document.getElementById('view-tour');
  if (!viewTour || !viewMain) return;

  let activeSession: ActiveTourSession | null = null;

  const ensureStarted = () => {
    if (activeSession) return;
    activeSession = mountTourSession(viewTour, () => {
      shutdownCurrent();
      switchView(viewTour, viewMain);
    });
  };

  const shutdownCurrent = () => {
    if (!activeSession) return;
    activeSession.shutdown();
    activeSession = null;
  };

  const observer = new MutationObserver(() => {
    const isVisible =
      viewTour.classList.contains('active') && !viewTour.classList.contains('hidden');
    if (isVisible) {
      ensureStarted();
    } else {
      shutdownCurrent();
    }
  });
  observer.observe(viewTour, { attributes: true, attributeFilter: ['class'] });

  if (viewTour.classList.contains('active') && !viewTour.classList.contains('hidden')) {
    ensureStarted();
  }
}

function mountTourSession(
  viewTour: HTMLElement,
  onExitToMainMenu: () => void
): ActiveTourSession {
  const canvas = document.getElementById('tour-canvas') as HTMLCanvasElement | null;
  const minimapCanvas = document.getElementById('tour-minimap-canvas') as HTMLCanvasElement | null;
  const fullMapCanvas = document.getElementById('tour-fullmap-canvas') as HTMLCanvasElement | null;

  const ctx = canvas?.getContext('2d') ?? null;
  const minimapCtx = minimapCanvas?.getContext('2d') ?? null;
  const fullMapCtx = fullMapCanvas?.getContext('2d') ?? null;

  const abortController = new AbortController();
  const { signal } = abortController;

  const propImages = loadPropImages();
  const hunterSprites = loadHunterSprites();
  const hunterAnimator = new HunterAnimator();

  const map = new MapRenderer();
  map.loadMap(TOUR_DATA.meta.mapId || 'map_01_32p');
  // Même éclairage qu'en partie : cycle jour / nuit, lampes, fenêtres et ombres.
  // Pas de manche ici, le cycle tourne librement à partir du plein jour.
  const lighting = new LightingSystem();

  let debugCoordsEnabled =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).get('debugTour') === '1';
  let fullMapHoveredPointId: string | null = null;
  let fullMapHoveredExtra: { pointId: string; index: number } | null = null;
  let fullMapHoveredPhotoId: string | null = null;
  let appliedMapRef: unknown = null;
  let appliedLayoutRef: DecorLayout | null = null;
  let wallColliders: Rectangle[] = [];
  let decorObjects: DecorObject[] = [];
  let decorColliders: Rectangle[] = [];
  let mapSnapshot: HTMLCanvasElement | null = null;
  let initialSpawnApplied = false;

  const playerPos = {
    x: TOUR_DATA.meta.startSpawn.x,
    y: TOUR_DATA.meta.startSpawn.y
  };
  const keys: Record<string, boolean> = {};
  const mouse = { x: 0, y: 0, inside: false };
  const viewTransform = { camX: playerPos.x, camY: playerPos.y, zoom: 1 };

  let infoPoints: InfoPoint[] = [];
  let nearestPointInRange: InfoPoint | null = null;
  const photoSpotMarkers: PhotoSpotMarker[] = (TOUR_DATA.photoSpots ?? []).map(
    (spot, idx) => new PhotoSpotMarker(spot, idx)
  );
  let nearestPhotoSpotInRange: PhotoSpotMarker | null = null;
  let questMarkers: QuestMapMarker[] = [];

  /**
   * Instancie un InfoPoint interactif pour le marqueur principal ET chaque extraMarker
   * (ex. TP 1 à TP 10, et les 2 zones Sanitaires), tout en partageant le même `point.id`
   * dans la progression du TourManager.
   */
  const rebuildInfoPoints = (resolved: ResolvedTourPoint[]) => {
    infoPoints.forEach((ip) => ip.destroy());
    const created: InfoPoint[] = [];
    for (const pt of resolved) {
      created.push(new InfoPoint(pt, pt.position, pt.markerLabel || pt.title, false, 0));
      pt.extraMarkers.forEach((extra, idx) => {
        created.push(
          new InfoPoint(
            pt,
            { x: extra.x, y: extra.y },
            extra.label || pt.markerLabel || pt.title,
            true,
            idx + 1,
            extra.title,
            extra.description,
            extra.imageUrl
          )
        );
      });
    }
    infoPoints = created;
  };

  const initialResolved = resolveTourPoints(TOUR_DATA.points);
  rebuildInfoPoints(initialResolved);

  const syncMarkersWithSnapshot = (snapshot: TourProgressSnapshot) => {
    const nextId = snapshot.nextPoint?.id ?? null;
    for (const ip of infoPoints) {
      ip.syncStatus(snapshot.visitedIds.has(ip.point.id), ip.point.id === nextId);
    }
  };

  const hud = new TourHud({
    onExitTour: () => onExitToMainMenu(),
    onClosePointModal: () => manager.closeActivePoint(),
    onOpenFullMap: () => {
      clearMovementKeys();
    },
    onCloseFullMap: () => {
      fullMapHoveredPointId = null;
      fullMapHoveredExtra = null;
      fullMapHoveredPhotoId = null;
    },
    onFullMapLegendHover: (pointId) => {
      fullMapHoveredPointId = pointId;
      fullMapHoveredExtra = null;
      fullMapHoveredPhotoId = null;
    }
  });

  // Suivi des quêtes, de la collection et des succès (journal, touche J)
  const questTracker = new QuestTracker(
    FREEPLAY_DATA.quests ?? [],
    FREEPLAY_DATA.achievements ?? [],
    FREEPLAY_DATA.collection,
    createLocalAchievementStore()
  );
  const journal = new QuestJournal(FREEPLAY_DATA.collection, (open) => {
    if (open) clearMovementKeys();
  });
  journal.bind();

  // Salle d'exposition des canards : une statue apparaît sur son socle dès que le canard est ramassé
  const duckMuseum = new DuckMuseum(FREEPLAY_DATA.collection?.items ?? []);
  const museumIcon = new Image();
  museumIcon.src = FREEPLAY_DATA.collection?.items.find((i) => i.material === 'or')?.icon ?? '/assets/interactibles/canard_dore.png';
  let trackerSnapshot: TrackerSnapshot | null = null;
  let fullMapHoveredQuestId: string | null = null;

  const describeTrackerEvent = (event: TrackerEvent): { text: string; tone: 'quest' | 'achievement' } => {
    switch (event.type) {
      case 'quest_started':
        return {
          text: event.quest.hidden ? `Quête cachée découverte : ${event.quest.title}` : `Nouvelle quête : ${event.quest.title}`,
          tone: 'quest'
        };
      case 'quest_step':
        return { text: `${event.quest.title} · ${event.step.label} ✓`, tone: 'quest' };
      case 'quest_completed':
        return { text: `Quête terminée : ${event.quest.title}`, tone: 'quest' };
      case 'collectible_found':
        return { text: `${event.item.name} exposé au musée (${event.found} / ${event.total})`, tone: 'quest' };
      case 'achievement':
        return { text: `Succès débloqué : ${event.achievement.title}`, tone: 'achievement' };
    }
  };

  // --- Sauvegarde de la progression sur le compte du joueur (joueur connecté uniquement)
  /** Vrai une fois la progression du compte chargée : avant, on n'enregistre rien (pas d'écrasement) */
  let progressReady = false;
  /** Rechargement ou remise à zéro en cours : pas d'annonces ni de sauvegarde intermédiaire */
  let restoring = false;
  let sessionClosed = false;
  let saveTimer: number | null = null;

  const collectProgress = (): VisitProgress => {
    const flags: VisitProgress['flags'] = {};
    for (const [key, value] of Object.entries(dialogueManager.getFlags())) {
      if (key !== RESET_PROGRESS_FLAG) flags[key] = value;
    }
    return { version: 1, flags, visited: manager.getVisitedIds() };
  };

  const scheduleSave = () => {
    if (!progressReady || restoring || sessionClosed) return;
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      // Message fixe : le texte de l'erreur peut venir du serveur (pas de données externes dans les logs)
      saveVisitProgress(collectProgress())
        .then((colors) => {
          // Canards trouvés : skins de même matière débloqués dans le casier
          for (const color of colors) {
            const label = getCharacterColorOption(color)?.label ?? color;
            hud.showToast(`Skin « ${label} » débloqué dans le casier !`, 'achievement');
          }
        })
        .catch(() => console.warn('[TOUR] Sauvegarde de la progression impossible'));
    }, SAVE_DELAY_MS);
  };

  /** Envoie tout de suite une sauvegarde en attente (sortie de la visite) */
  const flushSave = () => {
    if (saveTimer === null) return;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    saveVisitProgress(collectProgress(), true).catch(() => undefined);
  };

  /** PNJ du bureau 7 : quêtes, objets, canards et lieux repartent de zéro (les succès restent) */
  const performProgressReset = () => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    restoring = true;
    dialogueManager.replaceFlags({});
    manager.reset();
    restoring = false;
    refreshTracker();
    hud.showToast('Progression de la visite remise à zéro', 'quest');
    if (isVisitProgressSaved()) {
      resetVisitProgress().catch(() =>
        console.warn('[TOUR] Remise à zéro sur le compte impossible')
      );
    }
  };

  /** Recalcule quêtes et succès après chaque changement (flags, lieux découverts) */
  const refreshTracker = () => {
    const { snapshot, events } = questTracker.update(dialogueManager.getFlags(), { silent: restoring });
    trackerSnapshot = snapshot;
    journal.sync(snapshot);
    // Succès débloqués : envoyés au compte du joueur s'il est connecté (menu Succès, catégorie Visite)
    if (events.some((e) => e.type === 'achievement')) void syncVisitAchievements();
    for (const event of events) {
      const { text, tone } = describeTrackerEvent(event);
      hud.showToast(text, tone);
    }
    if (events.length > 0) journal.flagNews();
  };

  const manager = new TourManager(initialResolved, {
    onProgressChanged: (snapshot) => {
      syncMarkersWithSnapshot(snapshot);
      hud.syncProgress(manager.getPoints(), snapshot);
      questTracker.setTourComplete(snapshot.isCompleted);
      refreshTracker();
      scheduleSave();
    },
    onPointOpened: (point, snapshot, isFirstVisit, markerOverride) => {
      clearMovementKeys();
      syncMarkersWithSnapshot(snapshot);
      hud.syncProgress(manager.getPoints(), snapshot);
      hud.showPointModal(point, snapshot, markerOverride);
      if (isFirstVisit) {
        hud.showDiscoveryToast(point, snapshot);
      }
      questTracker.setTourComplete(snapshot.isCompleted);
      refreshTracker();
    },
    onPointClosed: (snapshot) => {
      hud.hidePointModal();
      syncMarkersWithSnapshot(snapshot);
      hud.syncProgress(manager.getPoints(), snapshot);
    },
    onTourCompleted: (snapshot) => {
      clearMovementKeys();
      hud.syncProgress(manager.getPoints(), snapshot);
      hud.setSummaryOpen(true);
    }
  });

  hud.bind();
  syncMarkersWithSnapshot(manager.getSnapshot());
  hud.syncProgress(manager.getPoints(), manager.getSnapshot());

  musicManager.start();

  const freeplayEntities: FreeplayEntity[] = FREEPLAY_DATA.entities.map(
    (def, idx) => new FreeplayEntity(def, idx)
  );
  let nearestEntityInRange: FreeplayEntity | null = null;

  const dialogueBox = new DialogueBox({
    onAdvance: () => dialogueManager.advance(),
    onSelectChoice: (idx) => dialogueManager.selectChoice(idx),
    onClose: () => dialogueManager.close()
  });

  const dialogueManager = new DialogueManager(FREEPLAY_DATA, {
    onStateChanged: (state) => {
      if (state) clearMovementKeys();
      dialogueBox.render(state);
      // Fin du dialogue de remise à zéro (bureau 7) : on applique une fois la fenêtre fermée
      if (!state && dialogueManager.getFlags()[RESET_PROGRESS_FLAG]) performProgressReset();
    },
    onFlagsChanged: () => {
      refreshTracker();
      scheduleSave();
    }
  });

  dialogueBox.bind();
  refreshTracker();
  void syncVisitAchievements();
  syncVisitorAppearance();

  // Reprise de la progression enregistrée sur le compte. Ce qui a été fait pendant le chargement
  // (quelques secondes au plus) est fusionné avec la sauvegarde plutôt qu'écrasé.
  if (isVisitProgressSaved()) {
    loadVisitProgress()
      .then((saved) => {
        if (sessionClosed) return;
        if (saved && (Object.keys(saved.flags).length > 0 || saved.visited.length > 0)) {
          restoring = true;
          dialogueManager.replaceFlags({ ...saved.flags, ...dialogueManager.getFlags() });
          manager.restoreVisited([...new Set([...saved.visited, ...manager.getVisitedIds()])]);
          restoring = false;
          refreshTracker();
          hud.showToast('Progression de la visite reprise', 'quest');
        }
        progressReady = true;
        // Une sauvegarde tout de suite : débloque les skins des canards déjà trouvés auparavant
        scheduleSave();
      })
      .catch(() => {
        console.warn('[TOUR] Progression du compte non chargée');
        hud.showToast('Progression non chargée : elle ne sera pas enregistrée pour cette visite', 'quest');
      });
  }
  dialogueManager.startIntroIfConfigured();

  function clearMovementKeys(): void {
    for (const k of Object.keys(keys)) {
      keys[k] = false;
    }
  }

  function isMovementBlocked(): boolean {
    return hud.isBlockingMovement() || dialogueManager.isOpen() || journal.isOpen();
  }

  function movePlayerSafely(desiredX: number, desiredY: number): void {
    const { width, height } = map.getMapDimensions();
    const safe = findSafeArrivalPosition(
      desiredX,
      desiredY,
      width,
      height,
      wallColliders,
      decorColliders
    );
    playerPos.x = safe.x;
    playerPos.y = safe.y;
  }

  function syncLoadedMapData(): void {
    const rawMap = map.getMapData();
    const layout = map.getDecorLayout();

    if (rawMap && rawMap !== appliedMapRef) {
      appliedMapRef = rawMap;
      wallColliders = extractWallColliders(rawMap);
      // Emplacements des statues posés dans Tiled (calque "Musee"), s'il existe
      if (duckMuseum.applyTiledPlacements(rawMap) && decorObjects.length > 0) {
        decorColliders = [...getDecorColliders(decorObjects), ...duckMuseum.getColliders()];
      }
      mapSnapshot = null;

      const resolvedFromTiled = resolveTourPoints(TOUR_DATA.points, rawMap);
      rebuildInfoPoints(resolvedFromTiled);
      manager.setPoints(resolvedFromTiled, true);
      syncMarkersWithSnapshot(manager.getSnapshot());
    }

    if (layout && layout !== appliedLayoutRef) {
      appliedLayoutRef = layout;
      preloadPropImages(propImages, layout.catalog.props);
      lighting.setMapLighting(map.getLightSources(), map.getLightWallGrid(), map.getLightBlockers());

      // Pas de hasard pendant la visite : plus petite variante de chaque salle, sauf "variante_visite"
      const fixedRoomVariants = pickTourRoomVariants(layout);
      // Option : la salle du musée peut être vidée de son mobilier pour laisser place aux socles
      const museumRoom = FREEPLAY_DATA.collection?.clearRoomDecor ? FREEPLAY_DATA.collection.roomName : undefined;
      decorObjects = getDecorObjects(layout, fixedRoomVariants).filter((d) => !museumRoom || d.room !== museumRoom);
      decorColliders = [...getDecorColliders(decorObjects), ...duckMuseum.getColliders()];

      if (!initialSpawnApplied) {
        initialSpawnApplied = true;
        movePlayerSafely(TOUR_DATA.meta.startSpawn.x, TOUR_DATA.meta.startSpawn.y);
      }
    }

    if (!mapSnapshot && rawMap) {
      mapSnapshot = buildMapSnapshot(rawMap, map.getTilesetImage(), []);
    }
  }

  function screenToWorldCoords(sx: number, sy: number): { x: number; y: number } {
    if (!canvas) return { x: playerPos.x, y: playerPos.y };
    return {
      x: viewTransform.camX + (sx - canvas.width / 2) / viewTransform.zoom,
      y: viewTransform.camY + (sy - canvas.height / 2) / viewTransform.zoom
    };
  }

  function logDebugCoordinates(source: string, x: number, y: number): void {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const tileW = map.getMapData()?.tilewidth ?? 32;
    const tileH = map.getMapData()?.tileheight ?? 32;
    const tx = Math.floor(rx / tileW);
    const ty = Math.floor(ry / tileH);
    console.log(
      `[TourDebug] ${source} -> { "x": ${rx}, "y": ${ry} } (tuile ${tx}, ${ty})`
    );
  }

  function findFullMapHover(clientX: number, clientY: number): {
    kind: 'primary';
    point: ResolvedTourPoint;
    cssX: number;
    cssY: number;
  } | {
    kind: 'extra';
    point: ResolvedTourPoint;
    index: number;
    label: string;
    cssX: number;
    cssY: number;
  } | {
    kind: 'photo';
    spot: TourPhotoSpot;
    cssX: number;
    cssY: number;
  } | {
    kind: 'quest';
    marker: QuestMapMarker;
    cssX: number;
    cssY: number;
  } | null {
    if (!fullMapCanvas) return null;
    const rect = fullMapCanvas.getBoundingClientRect();
    const cssX = clientX - rect.left;
    const cssY = clientY - rect.top;
    const scaleX = fullMapCanvas.width / Math.max(1, rect.width);
    const scaleY = fullMapCanvas.height / Math.max(1, rect.height);
    const cx = cssX * scaleX;
    const cy = cssY * scaleY;

    const { width: mapW, height: mapH } = map.getMapDimensions();
    const mapScaleX = fullMapCanvas.width / Math.max(1, mapW);
    const mapScaleY = fullMapCanvas.height / Math.max(1, mapH);

    for (const marker of photoSpotMarkers) {
      const px = marker.position.x * mapScaleX;
      const py = marker.position.y * mapScaleY;
      if ((cx - px) ** 2 + (cy - py) ** 2 <= 14 ** 2) {
        return { kind: 'photo', spot: marker.spot, cssX, cssY };
      }
    }

    for (const marker of questMarkers) {
      const px = marker.x * mapScaleX;
      const py = marker.y * mapScaleY;
      if ((cx - px) ** 2 + (cy - py) ** 2 <= 13 ** 2) {
        return { kind: 'quest', marker, cssX, cssY };
      }
    }

    for (const p of manager.getPoints()) {
      const px = p.position.x * mapScaleX;
      const py = p.position.y * mapScaleY;
      if ((cx - px) ** 2 + (cy - py) ** 2 <= 15 ** 2) {
        return { kind: 'primary', point: p, cssX, cssY };
      }
    }

    for (const p of manager.getPoints()) {
      for (let i = 0; i < p.extraMarkers.length; i++) {
        const extra = p.extraMarkers[i];
        const ex = extra.x * mapScaleX;
        const ey = extra.y * mapScaleY;
        if ((cx - ex) ** 2 + (cy - ey) ** 2 <= 14 ** 2) {
          return {
            kind: 'extra',
            point: p,
            index: i,
            label: extra.label || p.markerLabel || p.title,
            cssX,
            cssY
          };
        }
      }
    }

    return null;
  }

  const resize = () => {
    if (!canvas || !ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.imageSmoothingEnabled = false;
  };
  window.addEventListener('resize', resize, { signal });
  resize();

  fullMapCanvas?.addEventListener(
    'mousemove',
    (e) => {
      if (!fullMapCanvas) return;
      const hit = findFullMapHover(e.clientX, e.clientY);
      if (!hit) {
        fullMapHoveredPointId = null;
        fullMapHoveredExtra = null;
        fullMapHoveredPhotoId = null;
        fullMapHoveredQuestId = null;
        fullMapCanvas.style.cursor = debugCoordsEnabled ? 'crosshair' : 'default';
        hud.hideFullMapTooltip();
        return;
      }

      fullMapCanvas.style.cursor = 'default';
      const rect = fullMapCanvas.getBoundingClientRect();
      const clampedX = Math.max(12, Math.min(rect.width - 210, hit.cssX + 14));
      const clampedY = Math.max(12, Math.min(rect.height - 62, hit.cssY - 12));

      if (hit.kind === 'quest') {
        fullMapHoveredPointId = null;
        fullMapHoveredExtra = null;
        fullMapHoveredPhotoId = null;
        fullMapHoveredQuestId = hit.marker.id;
        hud.showFullMapTooltip(hit.marker.title, hit.marker.subtitle, clampedX, clampedY);
        return;
      }
      fullMapHoveredQuestId = null;

      if (hit.kind === 'photo') {
        fullMapHoveredPointId = null;
        fullMapHoveredExtra = null;
        fullMapHoveredPhotoId = hit.spot.id;
        hud.showFullMapTooltip(hit.spot.title, 'Point photo', clampedX, clampedY);
      } else if (hit.kind === 'primary') {
        fullMapHoveredPointId = hit.point.id;
        fullMapHoveredExtra = null;
        fullMapHoveredPhotoId = null;
        const visited = manager.isVisited(hit.point.id);
        const heading =
          hit.point.markerLabel && hit.point.markerLabel !== hit.point.title
            ? `${hit.point.markerLabel} — ${hit.point.title}`
            : hit.point.title;
        const hasPhoto = Boolean(hit.point.imageUrl?.trim());
        hud.showFullMapTooltip(
          heading,
          `${hit.point.category} · ${visited ? 'Découvert ✓' : 'À découvrir'}${hasPhoto ? ' · Photo' : ''}`,
          clampedX,
          clampedY
        );
      } else {
        fullMapHoveredPointId = hit.point.id;
        fullMapHoveredExtra = { pointId: hit.point.id, index: hit.index };
        fullMapHoveredPhotoId = null;
        const visited = manager.isVisited(hit.point.id);
        const extra = hit.point.extraMarkers[hit.index];
        const hasPhoto = Boolean(extra?.imageUrl?.trim());
        const heading =
          hit.point.id === 'tp_rooms' && hit.label !== hit.point.title
            ? `${hit.label} — ${hit.point.title}`
            : hit.label;
        hud.showFullMapTooltip(
          heading,
          `${hit.point.category} · ${visited ? 'Découvert ✓' : 'À découvrir'}${hasPhoto ? ' · Photo' : ''}`,
          clampedX,
          clampedY
        );
      }
    },
    { signal }
  );

  fullMapCanvas?.addEventListener(
    'mouseleave',
    () => {
      fullMapHoveredPointId = null;
      fullMapHoveredExtra = null;
      fullMapHoveredQuestId = null;
      hud.hideFullMapTooltip();
    },
    { signal }
  );

  // Plan en lecture seule (clic utilisé uniquement pour le mode debug en dev)
  fullMapCanvas?.addEventListener(
    'click',
    (e) => {
      if (!fullMapCanvas || !import.meta.env.DEV || !debugCoordsEnabled) return;
      const rect = fullMapCanvas.getBoundingClientRect();
      const { width: mapW, height: mapH } = map.getMapDimensions();
      const wx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * mapW;
      const wy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * mapH;
      logDebugCoordinates('Plan (clic)', wx, wy);
    },
    { signal }
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (!viewTour.classList.contains('active')) return;

      if (dialogueManager.isOpen()) {
        dialogueBox.handleKeyDown(e);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (journal.isOpen()) {
          journal.setOpen(false);
          return;
        }
        if (hud.isLightboxOpen()) {
          hud.closeLightbox();
          return;
        }
        if (manager.getActivePoint()) {
          manager.closeActivePoint();
          return;
        }
        if (hud.isSummaryOpen()) {
          hud.setSummaryOpen(false);
          return;
        }
        if (hud.isFullMapOpen()) {
          hud.setFullMapOpen(false);
          fullMapHoveredPointId = null;
          fullMapHoveredExtra = null;
          fullMapHoveredPhotoId = null;
          return;
        }
        onExitToMainMenu();
        return;
      }

      const lower = e.key.toLowerCase();

      if (lower === 'j' && !e.repeat) {
        if (journal.isOpen() || !hud.isBlockingMovement()) {
          e.preventDefault();
          journal.toggle();
        }
        return;
      }
      if (journal.isOpen()) return;

      if (lower === 'm' && !e.repeat) {
        if (!manager.getActivePoint() && !hud.isSummaryOpen() && !hud.isLightboxOpen()) {
          e.preventDefault();
          const nextOpen = !hud.isFullMapOpen();
          hud.setFullMapOpen(nextOpen);
          if (nextOpen) clearMovementKeys();
        }
        return;
      }

      if ((lower === 'e' || e.key === 'Enter') && !e.repeat) {
        if (hud.isLightboxOpen()) {
          e.preventDefault();
          hud.closeLightbox();
          return;
        }
        if (manager.getActivePoint()) {
          e.preventDefault();
          manager.closeActivePoint();
          return;
        }
        if (!isMovementBlocked() && nearestEntityInRange) {
          e.preventDefault();
          clearMovementKeys();
          dialogueManager.interactWithEntity(nearestEntityInRange.def);
          return;
        }
        if (!isMovementBlocked() && nearestPhotoSpotInRange) {
          e.preventDefault();
          clearMovementKeys();
          const { spot } = nearestPhotoSpotInRange;
          hud.openLightbox(spot.imageUrl, spot.title, spot.caption);
          return;
        }
        if (!isMovementBlocked() && nearestPointInRange) {
          e.preventDefault();
          manager.openPoint(
            nearestPointInRange.point.id,
            nearestPointInRange.getMarkerOverride()
          );
          return;
        }
      }

      if (import.meta.env.DEV && e.key === 'F9' && !e.repeat) {
        e.preventDefault();
        debugCoordsEnabled = !debugCoordsEnabled;
        if (!debugCoordsEnabled) {
          hud.updateDebugBadge(false);
        } else {
          console.log('[TourDebug] Mode placement activé : cliquez sur la carte/le plan ou appuyez sur [C] pour logger les coordonnées JSON.');
        }
        return;
      }

      if (import.meta.env.DEV && debugCoordsEnabled && lower === 'c' && !e.repeat) {
        e.preventDefault();
        logDebugCoordinates('Joueur', playerPos.x, playerPos.y);
        return;
      }

      if (!isMovementBlocked()) {
        keys[lower] = true;
      }
    },
    { signal }
  );

  window.addEventListener(
    'keyup',
    (e) => {
      keys[e.key.toLowerCase()] = false;
    },
    { signal }
  );

  canvas?.addEventListener(
    'mousemove',
    (e) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.inside = true;
    },
    { signal }
  );

  canvas?.addEventListener(
    'mouseleave',
    () => {
      mouse.inside = false;
      for (const ip of infoPoints) ip.setHovered(false);
      for (const entity of freeplayEntities) entity.setHovered(false);
    },
    { signal }
  );

  canvas?.addEventListener(
    'mousedown',
    (e) => {
      if (e.button !== 0 || isMovementBlocked() || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const world = screenToWorldCoords(e.clientX - rect.left, e.clientY - rect.top);
      const elapsedSec = performance.now() * 0.001;

      if (import.meta.env.DEV && debugCoordsEnabled) {
        logDebugCoordinates('Monde (clic)', world.x, world.y);
      }

      const currentFlags = dialogueManager.getFlags();
      for (const entity of freeplayEntities) {
        if (!entity.isVisible(currentFlags)) continue;
        if (entity.containsWorldPoint(world.x, world.y)) {
          e.preventDefault();
          clearMovementKeys();
          dialogueManager.interactWithEntity(entity.def);
          return;
        }
      }

      for (const marker of photoSpotMarkers) {
        if (marker.containsWorldPoint(world.x, world.y, elapsedSec)) {
          e.preventDefault();
          clearMovementKeys();
          hud.openLightbox(marker.spot.imageUrl, marker.spot.title, marker.spot.caption);
          return;
        }
      }

      for (const ip of infoPoints) {
        if (ip.containsWorldPoint(world.x, world.y, elapsedSec)) {
          e.preventDefault();
          manager.openPoint(ip.point.id, ip.getMarkerOverride());
          return;
        }
      }
    },
    { signal }
  );

  let rafId: number | null = null;
  let lastFrameMs = performance.now();

  const tick = (nowMs: number) => {
    const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    const elapsedSec = nowMs * 0.001;

    syncLoadedMapData();

    let vx = 0;
    let vy = 0;
    if (!isMovementBlocked()) {
      if (keys['z'] || keys['w'] || keys['arrowup']) vy -= 1;
      if (keys['s'] || keys['arrowdown']) vy += 1;
      if (keys['q'] || keys['a'] || keys['arrowleft']) vx -= 1;
      if (keys['d'] || keys['arrowright']) vx += 1;
    }

    if (vx !== 0 || vy !== 0) {
      hud.dismissWelcomeHint();
    }

    const { width: mapW, height: mapH } = map.getMapDimensions();
    stepTourPlayerPosition(
      playerPos,
      vx,
      vy,
      dtSec,
      mapW,
      mapH,
      wallColliders,
      decorColliders
    );

    hunterAnimator.syncLocalActor(LOCAL_VISITOR_ID, vx, vy);

    nearestPointInRange = null;
    nearestPhotoSpotInRange = null;
    nearestEntityInRange = null;
    let bestDistSq = Number.POSITIVE_INFINITY;
    const mouseWorld = mouse.inside ? screenToWorldCoords(mouse.x, mouse.y) : null;
    let anyHovered = false;

    for (const ip of infoPoints) {
      const distSq = ip.checkProximity(playerPos.x, playerPos.y);
      if (distSq !== null && distSq < bestDistSq) {
        bestDistSq = distSq;
        nearestPointInRange = ip;
        nearestPhotoSpotInRange = null;
        nearestEntityInRange = null;
      }

      const hovered =
        !isMovementBlocked() &&
        mouseWorld !== null &&
        ip.containsWorldPoint(mouseWorld.x, mouseWorld.y, elapsedSec);
      ip.setHovered(hovered);
      if (hovered) anyHovered = true;
    }

    for (const marker of photoSpotMarkers) {
      const distSq = marker.checkProximity(playerPos.x, playerPos.y);
      if (distSq !== null && distSq < bestDistSq) {
        bestDistSq = distSq;
        nearestPhotoSpotInRange = marker;
        nearestPointInRange = null;
        nearestEntityInRange = null;
      }

      const hovered =
        !isMovementBlocked() &&
        mouseWorld !== null &&
        marker.containsWorldPoint(mouseWorld.x, mouseWorld.y, elapsedSec);
      marker.setHovered(hovered);
      if (hovered) anyHovered = true;
    }

    const currentFlags = dialogueManager.getFlags();
    for (const entity of freeplayEntities) {
      if (!entity.isVisible(currentFlags)) {
        entity.setHovered(false);
        continue;
      }
      const distSq = entity.checkProximity(playerPos.x, playerPos.y);
      if (distSq !== null && distSq < bestDistSq) {
        bestDistSq = distSq;
        nearestEntityInRange = entity;
        nearestPointInRange = null;
        nearestPhotoSpotInRange = null;
      }

      const hovered =
        !isMovementBlocked() &&
        mouseWorld !== null &&
        entity.containsWorldPoint(mouseWorld.x, mouseWorld.y);
      entity.setHovered(hovered);
      if (hovered) anyHovered = true;
    }

    for (const ip of infoPoints) {
      ip.updatePromptFade(dtSec, ip === nearestPointInRange);
    }
    for (const marker of photoSpotMarkers) {
      marker.updatePromptFade(dtSec, marker === nearestPhotoSpotInRange);
    }
    for (const entity of freeplayEntities) {
      entity.updatePromptFade(dtSec, entity === nearestEntityInRange);
    }

    if (canvas) {
      canvas.style.cursor = anyHovered
        ? 'pointer'
        : debugCoordsEnabled
          ? 'crosshair'
          : 'default';
    }

    if (import.meta.env.DEV && debugCoordsEnabled) {
      const tileW = map.getMapData()?.tilewidth ?? 32;
      const tileH = map.getMapData()?.tileheight ?? 32;
      const px = Math.round(playerPos.x);
      const py = Math.round(playerPos.y);
      const tx = Math.floor(px / tileW);
      const ty = Math.floor(py / tileH);
      hud.updateDebugBadge(
        true,
        `DEBUG [F9] · Joueur (${px}, ${py}) · Tuile (${tx}, ${ty}) · Clic / [C] = log`
      );
    }

    const snapshot = manager.getSnapshot();
    questMarkers = trackerSnapshot ? buildQuestMarkers(trackerSnapshot, duckMuseum.getCenter()) : [];

    if (canvas && ctx) {
      renderTourWorld(
        ctx,
        canvas,
        map,
        propImages,
        hunterSprites,
        hunterAnimator,
        decorObjects,
        infoPoints,
        nearestPointInRange,
        photoSpotMarkers,
        nearestPhotoSpotInRange,
        freeplayEntities,
        currentFlags,
        playerPos,
        viewTransform,
        elapsedSec,
        duckMuseum,
        lighting,
        dtSec
      );
    }

    if (minimapCanvas && minimapCtx) {
      renderTourMinimap(
        minimapCtx,
        minimapCanvas,
        mapSnapshot,
        mapW,
        mapH,
        playerPos.x,
        playerPos.y,
        infoPoints,
        photoSpotMarkers,
        snapshot,
        questMarkers,
        museumIcon
      );
    }

    if (hud.isFullMapOpen() && fullMapCanvas && fullMapCtx) {
      renderTourFullMap(
        fullMapCtx,
        fullMapCanvas,
        mapSnapshot,
        mapW,
        mapH,
        playerPos.x,
        playerPos.y,
        manager.getPoints(),
        photoSpotMarkers,
        snapshot,
        fullMapHoveredPointId,
        fullMapHoveredExtra,
        fullMapHoveredPhotoId,
        questMarkers,
        fullMapHoveredQuestId,
        museumIcon
      );
    }

    rafId = window.requestAnimationFrame(tick);
  };

  rafId = window.requestAnimationFrame(tick);

  return {
    shutdown: () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      abortController.abort();
      infoPoints.forEach((ip) => ip.destroy());
      infoPoints = [];
      photoSpotMarkers.forEach((m) => m.destroy());
      manager.destroy();
      flushSave();
      sessionClosed = true;
      hud.destroy();
      journal.destroy();
      dialogueBox.destroy();
      hunterAnimator.clear();
      musicManager.stop(true);
    }
  };
}

function renderTourWorld(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  map: MapRenderer,
  propImages: Map<string, HTMLImageElement>,
  hunterSprites: ReturnType<typeof loadHunterSprites>,
  hunterAnimator: HunterAnimator,
  decorObjects: DecorObject[],
  infoPoints: readonly InfoPoint[],
  nearestPointInRange: InfoPoint | null,
  photoSpotMarkers: readonly PhotoSpotMarker[],
  nearestPhotoSpotInRange: PhotoSpotMarker | null,
  freeplayEntities: readonly FreeplayEntity[],
  flags: Readonly<Record<string, boolean | string | number>>,
  playerPos: { x: number; y: number },
  viewTransform: { camX: number; camY: number; zoom: number },
  elapsedSec: number,
  duckMuseum: DuckMuseum,
  lighting: LightingSystem,
  dtSec: number
): void {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();

  const zoom = Math.min(canvas.width, canvas.height) / (VISION_RADIUS * 2.15);
  viewTransform.camX = playerPos.x;
  viewTransform.camY = playerPos.y;
  viewTransform.zoom = zoom;

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-playerPos.x, -playerPos.y);

  map.drawGround(ctx, null);
  map.drawNightLayer(ctx, lighting.getNightFactor());
  drawGroundDecor(ctx, decorObjects, propImages);
  lighting.drawBeamDust(ctx, viewTransform, canvas.width, canvas.height);

  for (const ip of infoPoints) {
    ip.drawGroundZone(ctx, elapsedSec);
  }
  for (const marker of photoSpotMarkers) {
    marker.drawGroundZone(ctx, elapsedSec);
  }
  for (const entity of freeplayEntities) {
    if (!entity.isVisible(flags)) continue;
    entity.drawGroundZone(ctx, elapsedSec);
  }

  const halfW = canvas.width / 2 / zoom + 128;
  const halfH = canvas.height / 2 / zoom + 192;
  const minX = playerPos.x - halfW;
  const maxX = playerPos.x + halfW;
  const minY = playerPos.y - halfH;
  const maxY = playerPos.y + halfH;

  const renderables: RenderableCharacter[] = [];
  for (const d of decorObjects) {
    if (d.ground) continue;
    if (
      d.bounds.x + d.bounds.width < minX ||
      d.bounds.x > maxX ||
      d.bounds.y + d.bounds.height < minY ||
      d.bounds.y > maxY
    ) {
      continue;
    }
    renderables.push({
      x: d.x,
      y: d.y,
      prop: d.prop,
      variantIndex: d.variantIndex,
      health: d.prop.health,
      maxHealth: d.prop.health,
      lastHitTimestamp: undefined,
      bodyColor: '#a855f7',
      glowColor: '#7c3aed',
      fadeKey: `decor:${d.id}`,
      label: `Décor : ${d.prop.displayName}`
    });
  }

  renderables.push({
    x: playerPos.x,
    y: playerPos.y,
    prop: { ...DEFAULT_PROPS[0], hitboxRadius: HUNTER_HITBOX_RADIUS },
    variantIndex: 0,
    health: 100,
    maxHealth: 100,
    lastHitTimestamp: undefined,
    bodyColor: '#38bdf8',
    glowColor: '#0284c7',
    label: 'Visiteur',
    hunterAnim: hunterAnimator.get(LOCAL_VISITOR_ID),
    skinId: visitorAppearance.skinId,
    hunterColor: visitorAppearance.hunterColor,
    hunterHat: visitorAppearance.hunterHat
  });

  applyProximityFade(renderables, playerPos.x, playerPos.y - 16);

  // Ombres portées (soleil, fenêtres, lampes) du décor et du visiteur, sous les sprites
  drawProjectedShadows(ctx, renderables, propImages, lighting, hunterSprites, undefined, {
    x: minX,
    y: minY,
    width: halfW * 2,
    height: halfH * 2
  });

  // Tri en profondeur commun : décor, visiteur, PNJ, objets à ramasser et statues du musée.
  // (Avant, PNJ et objets étaient dessinés après tout le reste et passaient devant le mobilier.)
  const nowMs = Date.now();
  // Apparence du visiteur choisie auprès du PNJ de la salle TP9 : robot (par défaut) ou canard des props
  const visitorIsDuck = flags[AVATAR_FLAG] === 'duck';
  const drawables: Array<{ y: number; draw: () => void }> = renderables.map((r) => ({
    y: r.y + r.prop.hitboxRadius,
    draw: () => {
      if (visitorIsDuck && r.label === 'Visiteur' && drawDuckAvatar(ctx, r.x, r.y, r.prop.hitboxRadius, nowMs, visitorAppearance.propColor, visitorAppearance.propHat)) {
        return;
      }
      drawCharacter(ctx, r, propImages, false, hunterSprites);
    }
  }));
  for (const entity of freeplayEntities) {
    if (!entity.isVisible(flags)) continue;
    const { x, y } = entity.position;
    if (x < minX || x > maxX || y < minY || y > maxY) continue;
    drawables.push({ y, draw: () => entity.drawBody(ctx, hunterSprites, nowMs) });
  }
  for (const item of duckMuseum.getDrawables(ctx, flags, elapsedSec)) {
    drawables.push(item);
  }
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();

  map.drawAbove(ctx, playerPos.x, playerPos.y - 16);
  ctx.restore();

  // Lumière par-dessus le monde. Les repères (points d'intérêt, PNJ, étiquettes) viennent
  // après pour rester lisibles la nuit.
  lighting.update(dtSec);
  lighting.render(ctx, canvas.width, canvas.height, viewTransform);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-playerPos.x, -playerPos.y);

  duckMuseum.drawLabels(ctx, flags, playerPos.x, playerPos.y);
  for (const ip of infoPoints) {
    ip.drawFloatingMarker(ctx, elapsedSec, ip === nearestPointInRange);
  }
  for (const marker of photoSpotMarkers) {
    marker.drawFloatingMarker(ctx, elapsedSec, marker === nearestPhotoSpotInRange);
  }
  for (const entity of freeplayEntities) {
    if (!entity.isVisible(flags)) continue;
    entity.drawFloatingPrompt(ctx, elapsedSec);
  }

  ctx.restore();
}

function drawMinimapDot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  mx: number,
  my: number,
  color: string
): boolean {
  const dx = mx - cx;
  const dy = my - cy;
  if (dx * dx + dy * dy > (radius + 10) ** 2) return false;

  ctx.beginPath();
  ctx.arc(mx, my, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#090e1c';
  ctx.stroke();
  return true;
}

function renderTourMinimap(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  snapshot: HTMLCanvasElement | null,
  mapW: number,
  mapH: number,
  playerX: number,
  playerY: number,
  infoPoints: readonly InfoPoint[],
  photoSpotMarkers: readonly PhotoSpotMarker[],
  progress: TourProgressSnapshot,
  questMarkers: readonly QuestMapMarker[],
  museumIcon: HTMLImageElement | null
): void {
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) / 2 - 2;
  const scale = radius / MINIMAP_WORLD_VIEW_RADIUS;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#090e1c';
  ctx.fillRect(0, 0, w, h);

  if (snapshot) {
    const drawW = mapW * scale;
    const drawH = mapH * scale;
    const ox = cx - playerX * scale;
    const oy = cy - playerY * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(snapshot, ox, oy, drawW, drawH);
  }

  for (const ip of infoPoints) {
    const mx = cx + (ip.position.x - playerX) * scale;
    const my = cy + (ip.position.y - playerY) * scale;
    const visited = progress.visitedIds.has(ip.point.id);
    const color = visited ? '#4ade80' : ip.point.optional ? '#fbbf24' : '#c084fc';
    if (!drawMinimapDot(ctx, cx, cy, radius, mx, my, color)) continue;

    if (ip.point.id === 'tp_rooms' && ip.displayLabel) {
      ctx.font = '800 8px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(ip.displayLabel, mx, my - 5);
    }
  }

  for (const marker of photoSpotMarkers) {
    const mx = cx + (marker.position.x - playerX) * scale;
    const my = cy + (marker.position.y - playerY) * scale;
    drawMinimapDot(ctx, cx, cy, radius, mx, my, '#2dd4bf');
  }

  for (const marker of questMarkers) {
    const mx = cx + (marker.x - playerX) * scale;
    const my = cy + (marker.y - playerY) * scale;
    if ((mx - cx) ** 2 + (my - cy) ** 2 > (radius + 10) ** 2) continue;
    drawQuestMarker(ctx, marker, mx, my, marker.kind === 'museum' ? 7.5 : 5.5, false, museumIcon);
  }

  // Joueur au centre
  ctx.beginPath();
  ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.restore();
}

function drawTpPillMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  color: string,
  highlighted: boolean
): void {
  ctx.save();
  ctx.font = highlighted ? '800 10px Outfit, sans-serif' : '800 9px Outfit, sans-serif';
  const textW = ctx.measureText(label).width;
  const pillW = Math.ceil(textW + 10);
  const pillH = highlighted ? 18 : 16;
  const px = Math.round(x - pillW / 2);
  const py = Math.round(y - pillH / 2);

  if (highlighted) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.beginPath();
    ctx.roundRect(px - 3, py - 3, pillW + 6, pillH + 6, 7);
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(9, 13, 24, 0.94)';
  ctx.strokeStyle = color;
  ctx.lineWidth = highlighted ? 2.2 : 1.6;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 5);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = highlighted ? '#f8fafc' : color;
  ctx.fillText(label, x, y + 0.5);
  ctx.restore();
}

function drawPhotoCornerBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  parentRadius: number
): void {
  const bx = x + parentRadius * 0.78;
  const by = y - parentRadius * 0.78;
  ctx.beginPath();
  ctx.arc(bx, by, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = '#2dd4bf';
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = '#090e1c';
  ctx.stroke();
}

function drawNumberedMapPin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  radius: number,
  highlighted: boolean
): void {
  if (highlighted) {
    ctx.beginPath();
    ctx.arc(x, y, radius + 4.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 13, 24, 0.94)';
  ctx.fill();
  ctx.lineWidth = highlighted ? 2.7 : 2.1;
  ctx.strokeStyle = color;
  ctx.stroke();

  ctx.font = '800 10.5px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + 0.5);
}

function drawOptionalStarMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  visited: boolean,
  highlighted: boolean
): void {
  const color = visited ? '#4ade80' : '#fbbf24';
  const radius = highlighted ? 11.5 : 9.5;

  if (highlighted) {
    ctx.beginPath();
    ctx.arc(x, y, radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 13, 24, 0.94)';
  ctx.fill();
  ctx.lineWidth = highlighted ? 2.4 : 1.9;
  ctx.strokeStyle = color;
  ctx.stroke();

  ctx.font = '800 10px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(visited ? '✓' : '★', x, y + 0.5);
}

function renderTourFullMap(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  snapshot: HTMLCanvasElement | null,
  mapW: number,
  mapH: number,
  playerX: number,
  playerY: number,
  points: readonly ResolvedTourPoint[],
  photoSpotMarkers: readonly PhotoSpotMarker[],
  progress: TourProgressSnapshot,
  hoveredPointId: string | null,
  hoveredExtra: { pointId: string; index: number } | null,
  hoveredPhotoId: string | null,
  questMarkers: readonly QuestMapMarker[],
  hoveredQuestId: string | null,
  museumIcon: HTMLImageElement | null
): void {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, w, h);

  if (snapshot) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(snapshot, 0, 0, w, h);
  }

  const scaleX = w / Math.max(1, mapW);
  const scaleY = h / Math.max(1, mapH);

  // Numéro d'étape obligatoire par POI (pour réutiliser le même badge sur les extraMarkers, ex. étape 5)
  const requiredNumById = new Map<string, number>();
  let reqCounter = 0;
  for (const p of points) {
    if (!p.optional) {
      reqCounter += 1;
      requiredNumById.set(p.id, reqCounter);
    }
  }

  // 1. Marqueurs secondaires : TP 2..TP 10 (badges nommés), 2e Sanitaires (★), autres bureaux profs (badge 5)
  for (const p of points) {
    if (p.extraMarkers.length === 0) continue;
    const visited = progress.visitedIds.has(p.id);
    const parentHovered = hoveredPointId === p.id;
    const stepNum = requiredNumById.get(p.id);

    p.extraMarkers.forEach((extra, idx) => {
      const ex = extra.x * scaleX;
      const ey = extra.y * scaleY;
      const isThisHovered =
        hoveredExtra?.pointId === p.id && hoveredExtra.index === idx;
      const highlighted = isThisHovered || (parentHovered && hoveredExtra === null);

      if (p.optional) {
        drawOptionalStarMarker(ctx, ex, ey, visited, highlighted);
        if (extra.imageUrl?.trim()) {
          drawPhotoCornerBadge(ctx, ex, ey, highlighted ? 11.5 : 9.5);
        }
      } else if (p.id === 'tp_rooms') {
        const color = visited ? '#4ade80' : '#c084fc';
        drawTpPillMarker(
          ctx,
          ex,
          ey,
          extra.label || p.markerLabel || p.title,
          color,
          highlighted
        );
      } else {
        const color = visited ? '#4ade80' : '#c084fc';
        const radius = highlighted ? 12 : 9.5;
        drawNumberedMapPin(
          ctx,
          ex,
          ey,
          visited ? '✓' : String(stepNum ?? p.order),
          color,
          radius,
          highlighted
        );
      }
    });
  }

  // 2. Marqueurs principaux (TP 1 en badge nommé, Sanitaires en ★, autres en pastilles numérotées)
  let reqNum = 0;
  for (const p of points) {
    if (!p.optional) reqNum += 1;
    const x = p.position.x * scaleX;
    const y = p.position.y * scaleY;
    const visited = progress.visitedIds.has(p.id);
    const isHovered = hoveredPointId === p.id && hoveredExtra === null;
    const color = visited ? '#4ade80' : p.optional ? '#fbbf24' : '#c084fc';

    if (p.id === 'tp_rooms') {
      drawTpPillMarker(ctx, x, y, p.markerLabel || 'TP 1', color, isHovered);
      continue;
    }

    if (p.optional) {
      drawOptionalStarMarker(ctx, x, y, visited, isHovered);
      if (p.imageUrl?.trim()) {
        drawPhotoCornerBadge(ctx, x, y, isHovered ? 11.5 : 9.5);
      }
      continue;
    }

    const radius = isHovered ? 12.5 : 10;
    drawNumberedMapPin(ctx, x, y, visited ? '✓' : String(reqNum), color, radius, isHovered);

    if (p.imageUrl?.trim()) {
      drawPhotoCornerBadge(ctx, x, y, radius);
    }
  }

  // 2b. Points photo (icône appareil photo distincte)
  for (const marker of photoSpotMarkers) {
    const px = marker.position.x * scaleX;
    const py = marker.position.y * scaleY;
    const isHovered = hoveredPhotoId === marker.spot.id;
    const radius = isHovered ? 12 : 10;

    if (isHovered) {
      ctx.beginPath();
      ctx.arc(px, py, radius + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(45, 212, 191, 0.26)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(9, 13, 24, 0.94)';
    ctx.fill();
    ctx.lineWidth = isHovered ? 2.6 : 2;
    ctx.strokeStyle = '#2dd4bf';
    ctx.stroke();

    ctx.save();
    ctx.translate(px, py);
    drawCameraGlyph(ctx, '#2dd4bf', isHovered ? 0.86 : 0.74);
    ctx.restore();
  }

  // 2c. PNJ à quêtes (« ? », « ! », ✓) et musée des canards
  for (const marker of questMarkers) {
    const highlighted = hoveredQuestId === marker.id;
    const r = marker.kind === 'museum' ? (highlighted ? 13 : 11) : highlighted ? 10.5 : 8.5;
    drawQuestMarker(ctx, marker, marker.x * scaleX, marker.y * scaleY, r, highlighted, museumIcon);
  }

  // 3. Position actuelle du visiteur
  const vx = playerX * scaleX;
  const vy = playerY * scaleY;
  ctx.beginPath();
  ctx.arc(vx, vy, 12, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(vx, vy, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
}// MARKER_TEST_b71c
