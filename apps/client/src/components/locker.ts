import {
  CHARACTER_COLOR_OPTIONS,
  CHARACTER_HAT_OPTIONS,
  DEFAULT_HUNTER_EMOTES,
  getCharacterColorOption,
  normalizeCharacterColorId,
  normalizeCharacterHatId,
  type CharacterColorId,
  type CharacterColorOption,
  type CharacterHatId,
  type CharacterPaletteDefinition,
  type EquippedTauntSlot,
  type HunterEmoteDefinition,
  type ShopItem
} from '@prop-hunt/shared';
import { getSession, onAuthChange } from '../services/authService';
import {
  fetchLockerOverview,
  loadGuestCharacterColors,
  loadGuestTauntSlots,
  saveGuestCharacterColors,
  saveGuestTauntSlots,
  updateCharacterColors,
  updateCharacterEquipment,
  updateEmoteSlots,
  updateTauntSlots
} from '../services/lockerService';
import { CharacterPodium } from './characterPodium';
import { LockerRadialWheel } from './lockerWheelCanvas';
import { getEquipmentHatCanvas } from '../game/render/hatOverlay';
import { getRecoloredSpriteSource, setPaletteCatalog } from '../game/render/paletteSwap';
import { fetchPaletteCatalog } from '../services/paletteService';
import { getTauntCanvasIcon } from '../game/ui/TauntWheel';
import { iconLock, renderItemSvgIcon } from './icons';
import { switchView } from './viewManager';
// Échappe aussi les guillemets : plusieurs valeurs sont placées dans des attributs (data-*, title)
import { escapeHtml } from '../utils/html';

export type LockerRoleTab = 'hunter' | 'prop';
export type HunterSubTab = 'color' | 'equipment' | 'drone' | 'emotes';
export type PropSubTab = 'color' | 'equipment' | 'taunts';

const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="Pièce" />';
const QUEST_COLOR_ORDER = ['gold', 'silver', 'iron', 'bronze', 'platinum', 'crystal', 'diamond'];

function sortColorOptions(options: CharacterColorOption[]): CharacterColorOption[] {
  return options.map((option, index) => ({ option, index })).sort((a, b) => {
    const rank = (option: CharacterColorOption) => option.id === 'base' ? 0
      : option.unlockSource === 'achievement' ? 1
        : option.unlockSource === 'free' ? 2 : 3;
    const groupOrder = rank(a.option) - rank(b.option);
    if (groupOrder !== 0) return groupOrder;
    if (a.option.unlockSource === 'achievement' && b.option.unlockSource === 'achievement') {
      const questOrder = (option: CharacterColorOption) => {
        const index = QUEST_COLOR_ORDER.indexOf(option.id);
        return index < 0 ? QUEST_COLOR_ORDER.length : index;
      };
      const questRank = questOrder(a.option) - questOrder(b.option);
      if (questRank !== 0) return questRank;
    }
    return a.index - b.index;
  }).map(entry => entry.option);
}

let runtimeColorOptions: CharacterColorOption[] = sortColorOptions(CHARACTER_COLOR_OPTIONS);

function applyPaletteCatalog(palettes: CharacterPaletteDefinition[]): void {
  setPaletteCatalog(palettes);
  const base = CHARACTER_COLOR_OPTIONS.find(option => option.id === 'base')!;
  runtimeColorOptions = sortColorOptions([base, ...palettes.map(palette => ({
    id: palette.colorId, label: palette.name, hunterBaseLabel: palette.name, propBaseLabel: palette.name,
    swatchHex: palette.swatchHex, swatchGradient: palette.swatchGradient, unlockSource: palette.unlockSource,
    achievementHint: palette.achievementHint, isActive: palette.isActive,
  }))]);
}

function renderColorOptionGroups(role: LockerRoleTab, activeColor: CharacterColorId, choiceKind: 'color' | 'drone'): string {
  const groups = [
    { key: 'base', title: 'Palette de base', options: runtimeColorOptions.filter(option => option.id === 'base') },
    { key: 'quest', title: 'Prestige et récompenses de quête', options: runtimeColorOptions.filter(option => option.id !== 'base' && option.unlockSource === 'achievement') },
    { key: 'free', title: 'Palettes offertes', options: runtimeColorOptions.filter(option => option.id !== 'base' && option.unlockSource === 'free') },
    { key: 'shop', title: 'Palettes de la boutique', options: runtimeColorOptions.filter(option => option.id !== 'base' && option.unlockSource === 'shop') },
  ];
  return groups.filter(group => group.options.length > 0).map(group => `
    <section class="fn-color-group" aria-labelledby="color-group-${choiceKind}-${group.key}">
      <h4 id="color-group-${choiceKind}-${group.key}" class="fn-color-group-title">${group.title}<span>${group.options.length}</span></h4>
      <div class="fn-color-circles-grid" role="group" aria-label="${group.title}">
        ${group.options.map(option => renderColorCircleItem(option, role, activeColor, choiceKind)).join('')}
      </div>
    </section>`).join('');
}

interface LockerState {
  balance: number;
  roleTab: LockerRoleTab;
  hunterSubTab: HunterSubTab;
  propSubTab: PropSubTab;
  hunterColor: CharacterColorId;
  propColor: CharacterColorId;
  droneColor: CharacterColorId;
  hunterHat: CharacterHatId;
  propHat: CharacterHatId;
  unlockedColors: CharacterColorId[];
  unlockedHats: CharacterHatId[];
  hoveredColor: CharacterColorId | null;
  hoveredDroneColor: CharacterColorId | null;
  hoveredHat: CharacterHatId | null;
  equippedSlots: (EquippedTauntSlot | null)[]; // 6 slots
  equippedEmoteSlots: (string | null)[]; // 6 slots
  ownedTaunts: ShopItem[];
  ownedEmotes: ShopItem[];
  selectedSlotIndex: number | null;
  selectedEmoteSlotIndex: number | null;
  currentlyPlayingTauntId: string | null;
  activeEmoteName: string | null;
  notificationMessage: string | null;
  isLoading: boolean;
}

const DEFAULT_TAUNT_ITEMS: ShopItem[] = [
  {
    id: 'taunt_1',
    numericId: 1,
    category: 'TAUNT',
    name: 'Cot-cot',
    description: 'Cooldown : 4s',
    price: 0,
    isDefault: true,
    isOwned: true,
    icon: 'bird',
    assetPath: '/assets/audio/chicken.ogg',
    cooldown: 4
  },
  {
    id: 'taunt_2',
    numericId: 2,
    category: 'TAUNT',
    name: 'Rire machiavélique',
    description: 'Cooldown : 8s',
    price: 150,
    isDefault: false,
    isOwned: true,
    icon: 'flame',
    assetPath: '/assets/audio/evil_laugh.ogg',
    cooldown: 8
  },
  {
    id: 'taunt_3',
    numericId: 3,
    category: 'TAUNT',
    name: 'Sifflement',
    description: 'Cooldown : 5s',
    price: 100,
    isDefault: false,
    isOwned: true,
    icon: 'music',
    assetPath: '/assets/audio/whistle.ogg',
    cooldown: 5
  },
  {
    id: 'taunt_4',
    numericId: 4,
    category: 'TAUNT',
    name: 'Klaxon de clown',
    description: 'Cooldown : 5s',
    price: 120,
    isDefault: false,
    isOwned: true,
    icon: 'megaphone',
    assetPath: '/assets/audio/horn.wav',
    cooldown: 5
  },
  {
    id: 'taunt_5',
    numericId: 5,
    category: 'TAUNT',
    name: 'Ressort Boing',
    description: 'Cooldown : 4.5s',
    price: 140,
    isDefault: false,
    isOwned: true,
    icon: 'music',
    assetPath: '/assets/audio/boing.wav',
    cooldown: 4.5
  },
  {
    id: 'taunt_6',
    numericId: 6,
    category: 'TAUNT',
    name: 'Coin-coin moqueur',
    description: 'Cooldown : 4s',
    price: 180,
    isDefault: false,
    isOwned: true,
    icon: 'bird',
    assetPath: '/assets/audio/duck_quack.wav',
    cooldown: 4
  }
];

function buildDefaultOwnedEmotes(): ShopItem[] {
  return DEFAULT_HUNTER_EMOTES.map((def, idx) => ({
    id: `emote_${def.id}`,
    numericId: idx + 1,
    category: 'EMOTE',
    name: def.name,
    description: `Émote du Chasseur (${def.frameCount} frames).`,
    price: 0,
    isDefault: true,
    isOwned: true,
    icon: def.id,
    assetPath: def.assetPath,
    previewFrame: def.previewFrame
  }));
}

const guestDefaults = typeof window !== 'undefined'
  ? loadGuestCharacterColors()
  : {
      hunterColor: 'base' as CharacterColorId,
      propColor: 'base' as CharacterColorId,
      droneColor: 'base' as CharacterColorId,
      hunterHat: 'none' as CharacterHatId,
      propHat: 'none' as CharacterHatId
    };

const state: LockerState = {
  balance: 0,
  roleTab: 'hunter',
  hunterSubTab: 'color',
  propSubTab: 'color',
  hunterColor: guestDefaults.hunterColor,
  propColor: guestDefaults.propColor,
  droneColor: guestDefaults.droneColor,
  hunterHat: guestDefaults.hunterHat,
  propHat: guestDefaults.propHat,
  unlockedColors: ['base'],
  unlockedHats: ['none'],
  hoveredColor: null,
  hoveredDroneColor: null,
  hoveredHat: null,
  equippedSlots: [null, null, null, null, null, null],
  equippedEmoteSlots: Array.from({ length: 6 }, (_, i) => DEFAULT_HUNTER_EMOTES[i]?.id ?? null),
  ownedTaunts: DEFAULT_TAUNT_ITEMS,
  ownedEmotes: buildDefaultOwnedEmotes(),
  selectedSlotIndex: null,
  selectedEmoteSlotIndex: null,
  currentlyPlayingTauntId: null,
  activeEmoteName: null,
  notificationMessage: null,
  isLoading: false
};

let podiumInstance: CharacterPodium | null = null;
let activeWheel: LockerRadialWheel<any> | null = null;
let currentAudio: HTMLAudioElement | null = null;
let audioTimeoutId: number | null = null;

const emoteImgCache = new Map<string, HTMLImageElement>();

function getEmoteImage(assetPath: string): HTMLImageElement {
  let img = emoteImgCache.get(assetPath);
  if (!img) {
    img = new Image();
    img.src = assetPath;
    img.addEventListener('load', () => {
      activeWheel?.scheduleRender();
      refreshAvailableEmoteThumbnails();
    });
    emoteImgCache.set(assetPath, img);
  }
  return img;
}

function showNotification(msg: string): void {
  state.notificationMessage = msg;
  const el = document.getElementById('locker-toast');
  if (el) {
    el.textContent = msg;
    el.classList.add('show');
    window.setTimeout(() => {
      if (state.notificationMessage === msg) {
        el.classList.remove('show');
      }
    }, 3200);
  }
}

function getEmoteKey(item: ShopItem): string {
  return item.id.replace(/^emote_/, '');
}

function getColorLabel(role: LockerRoleTab, colorId: CharacterColorId): string {
  const opt = runtimeColorOptions.find((c) => c.id === colorId);
  if (!opt) return 'Base';
  return role === 'hunter' ? opt.hunterBaseLabel : opt.propBaseLabel;
}

function stopAudio(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  if (audioTimeoutId !== null) {
    window.clearTimeout(audioTimeoutId);
    audioTimeoutId = null;
  }
  state.currentlyPlayingTauntId = null;
}

function playTauntAudio(audioPath: string, itemId: string): void {
  if (state.currentlyPlayingTauntId === itemId) {
    stopAudio();
    renderAvailableSection();
    return;
  }

  stopAudio();
  state.currentlyPlayingTauntId = itemId;
  renderAvailableSection();

  try {
    const audio = new Audio(audioPath);
    audio.volume = 0.65;
    currentAudio = audio;
    audio.addEventListener('ended', () => {
      if (state.currentlyPlayingTauntId === itemId) {
        state.currentlyPlayingTauntId = null;
        renderAvailableSection();
      }
    });
    audio.play().catch(() => {
      audioTimeoutId = window.setTimeout(() => {
        state.currentlyPlayingTauntId = null;
        renderAvailableSection();
      }, 1500);
    });
  } catch {
    state.currentlyPlayingTauntId = null;
    renderAvailableSection();
  }
}

function getHatLabel(hatId: CharacterHatId): string {
  return CHARACTER_HAT_OPTIONS.find((h) => h.id === hatId)?.name ?? 'Aucun';
}

function isColorUnlocked(colorId: CharacterColorId): boolean {
  return colorId === 'base' || (Boolean(getSession()) && state.unlockedColors.includes(colorId));
}

function isPaletteAchievement(colorId: CharacterColorId): boolean {
  return runtimeColorOptions.find(option => option.id === colorId)?.unlockSource === 'achievement';
}

function isHatUnlocked(hatId: CharacterHatId): boolean {
  return hatId === 'none' || (Boolean(getSession()) && state.unlockedHats.includes(hatId));
}

function syncPodiumDisplay(): void {
  const isHunter = state.roleTab === 'hunter';
  const equippedColor = isHunter ? state.hunterColor : state.propColor;
  const equippedHat = isHunter ? state.hunterHat : state.propHat;
  const shownColor = state.hoveredColor ?? equippedColor;
  const shownDroneColor = state.hoveredDroneColor ?? state.droneColor;
  const shownHat = state.hoveredHat ?? equippedHat;

  if (podiumInstance) {
    podiumInstance.setCharacterMode(isHunter ? 'hunter' : 'duck');
    podiumInstance.setClass(1);
    podiumInstance.setColor(shownColor);
    podiumInstance.setShowDrone(isHunter);
    podiumInstance.setDroneColor(shownDroneColor);
    podiumInstance.setHat(shownHat);
    if (!isHunter || state.hunterSubTab !== 'emotes' || state.hoveredColor) {
      if (!isHunter) {
        podiumInstance.setEmote(null);
        state.activeEmoteName = null;
      }
    }
  }

  const badgeEl = document.getElementById('locker-podium-badge');
  const titleEl = document.getElementById('locker-podium-title');
  const subEl = document.getElementById('locker-podium-sub');
  const stopEmoteBtn = document.getElementById('btn-locker-stop-emote') as HTMLButtonElement | null;

  if (badgeEl) {
    badgeEl.textContent = isHunter ? 'HUNTER' : 'PROP';
    badgeEl.className = `fn-rarity-tag ${isHunter ? 'role-hunter' : 'role-prop'}`;
  }
  if (titleEl) {
    titleEl.textContent = isHunter ? 'Chasseur' : 'Prop';
  }
  if (subEl) {
    const colorText = getColorLabel(state.roleTab, shownColor);
    const hatText = shownHat !== 'none' ? ` • ${getHatLabel(shownHat)}` : '';
    if (state.hoveredColor && state.hoveredColor !== equippedColor) {
      const lockSuffix = isColorUnlocked(state.hoveredColor)
        ? ''
        : isPaletteAchievement(state.hoveredColor)
          ? ' (???)'
          : ' (Boutique)';
      subEl.textContent = `Aperçu visuel : ${colorText}${lockSuffix}`;
    } else if (isHunter && state.hoveredDroneColor && state.hoveredDroneColor !== state.droneColor) {
      const lockSuffix = isColorUnlocked(state.hoveredDroneColor)
        ? ''
        : isPaletteAchievement(state.hoveredDroneColor)
          ? ' (???)'
          : ' (Boutique)';
      subEl.textContent = `Aperçu Drone : ${getColorLabel('hunter', state.hoveredDroneColor)}${lockSuffix}`;
    } else if (state.hoveredHat && state.hoveredHat !== equippedHat) {
      const lockSuffix = isHatUnlocked(state.hoveredHat) ? '' : ' (Boutique)';
      subEl.textContent = `Aperçu visuel : ${getHatLabel(state.hoveredHat)}${lockSuffix}`;
    } else if (isHunter && state.hunterSubTab === 'drone') {
      subEl.textContent = `Drone : ${getColorLabel('hunter', shownDroneColor)} • Chasseur : ${colorText}${hatText}`;
    } else if (isHunter && state.activeEmoteName) {
      subEl.textContent = `Émote : ${state.activeEmoteName} • ${colorText}${hatText}`;
    } else {
      subEl.textContent = `Couleur : ${colorText}${hatText}`;
    }
  }
  if (stopEmoteBtn) {
    stopEmoteBtn.style.display = isHunter && state.activeEmoteName ? 'inline-flex' : 'none';
  }
}

function renderBalance(): void {
  const balEl = document.getElementById('locker-balance-val');
  if (balEl) balEl.textContent = String(state.balance);
}

function refreshAvailableEmoteThumbnails(): void {
  const canvases = document.querySelectorAll<HTMLCanvasElement>('[data-emote-thumb-id]');
  canvases.forEach((canvas) => {
    const emoteId = canvas.dataset.emoteThumbId;
    const def = DEFAULT_HUNTER_EMOTES.find((e) => e.id === emoteId);
    if (!def) return;
    const img = getEmoteImage(def.assetPath);
    if (!img.complete || img.naturalWidth === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const source = getRecoloredSpriteSource(img, 'hunter', state.hunterColor);
    ctx.drawImage(source, 0, 0, def.frameWidth, def.frameHeight, 4, 4, canvas.width - 8, canvas.height - 8);
  });
}

function drawCanvasTauntIcon(
  ctx: CanvasRenderingContext2D,
  item: EquippedTauntSlot,
  cx: number,
  cy: number,
  size: number
): void {
  const iconCanvas = getTauntCanvasIcon(item.icon);
  ctx.save();
  ctx.drawImage(iconCanvas, cx - size / 2, cy - size / 2, size, size);
  ctx.restore();
}

function drawCanvasEmoteIcon(
  ctx: CanvasRenderingContext2D,
  def: HunterEmoteDefinition,
  cx: number,
  cy: number,
  size: number
): void {
  const img = getEmoteImage(def.assetPath);
  if (img.complete && img.naturalWidth > 0) {
    const source = getRecoloredSpriteSource(img, 'hunter', state.hunterColor);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 0, 0, def.frameWidth, def.frameHeight, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = 'rgba(248, 113, 113, 0.25)';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

async function handleSelectColor(role: LockerRoleTab, colorId: CharacterColorId): Promise<void> {
  if (!isColorUnlocked(colorId)) {
    const hint = getCharacterColorOption(colorId)?.achievementHint;
    showNotification(
      isPaletteAchievement(colorId)
        ? `Couleur verrouillée — ${hint || '???'}`
        : 'Couleur verrouillée — achetez-la dans la Boutique pour la débloquer !'
    );
    return;
  }

  if (role === 'hunter') {
    state.hunterColor = colorId;
  } else {
    state.propColor = colorId;
  }
  state.hoveredColor = null;
  saveGuestCharacterColors(state.hunterColor, state.propColor, state.hunterHat, state.propHat, state.droneColor);
  syncPodiumDisplay();
  updateColorSwatchesActiveState();

  const label = getColorLabel(role, colorId);
  if (!getSession()) {
    showNotification(`${role === 'hunter' ? 'Hunter' : 'Prop'} : couleur ${label} active.`);
    return;
  }

  try {
    const payload = role === 'hunter' ? { hunterColor: colorId } : { propColor: colorId };
    const res = await updateCharacterColors(payload);
    if (res.success) {
      showNotification(`${role === 'hunter' ? 'Hunter' : 'Prop'} : ${label} équipée !`);
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.';
    showNotification(message);
  }
}

function updateHatCardsActiveState(): void {
  const activeHat = state.roleTab === 'hunter' ? state.hunterHat : state.propHat;
  document.querySelectorAll<HTMLButtonElement>('[data-hat-choice]').forEach((btn) => {
    if (btn.classList.contains('is-locked')) return;
    const id = btn.dataset.hatChoice as CharacterHatId;
    const isActive = id === activeHat;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
    const pill = btn.querySelector('.fn-hat-status-pill');
    if (pill) {
      pill.textContent = isActive ? 'ÉQUIPÉ' : 'ÉQUIPER';
    }
  });
}

async function handleSelectHat(role: LockerRoleTab, hatId: CharacterHatId): Promise<void> {
  if (!isHatUnlocked(hatId)) {
    showNotification("Chapeau verrouillé — achetez-le dans la Boutique pour l'équiper !");
    return;
  }

  if (role === 'hunter') {
    state.hunterHat = hatId;
  } else {
    state.propHat = hatId;
  }
  state.hoveredHat = null;
  saveGuestCharacterColors(state.hunterColor, state.propColor, state.hunterHat, state.propHat, state.droneColor);
  syncPodiumDisplay();
  updateHatCardsActiveState();

  const label = getHatLabel(hatId);
  if (!getSession()) {
    showNotification(`${label} équipé.`);
    return;
  }

  try {
    const payload = role === 'hunter' ? { hunterHat: hatId } : { propHat: hatId };
    const res = await updateCharacterEquipment(payload);
    if (res.success) {
      showNotification(`${role === 'hunter' ? 'Hunter' : 'Prop'} : ${label} !`);
    }
  } catch (err: unknown) {
    showNotification(err instanceof Error ? err.message : "Erreur lors de la sauvegarde de l'équipement.");
  }
}

async function handleSelectDroneColor(colorId: CharacterColorId): Promise<void> {
  if (!isColorUnlocked(colorId)) {
    const hint = getCharacterColorOption(colorId)?.achievementHint;
    showNotification(
      isPaletteAchievement(colorId)
        ? `Couleur verrouillée — ${hint || '???'}`
        : "Couleur verrouillée — achetez-la dans la Boutique pour l'équiper sur votre Drone !"
    );
    return;
  }

  state.droneColor = colorId;
  state.hoveredDroneColor = null;
  saveGuestCharacterColors(state.hunterColor, state.propColor, state.hunterHat, state.propHat, state.droneColor);
  syncPodiumDisplay();
  document.querySelectorAll<HTMLButtonElement>('[data-drone-choice]').forEach((btn) => {
    if (btn.classList.contains('is-locked')) return;
    const isActive = (btn.dataset.droneChoice as CharacterColorId) === state.droneColor;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
    const pill = btn.querySelector('.fn-hat-status-pill');
    if (pill) pill.textContent = isActive ? 'ÉQUIPÉ' : 'ÉQUIPER';
  });

  const label = getColorLabel('hunter', colorId);
  if (!getSession()) {
    showNotification(`Drone : ${label}.`);
    return;
  }

  try {
    const res = await updateCharacterColors({ droneColor: colorId });
    if (res.success) {
      showNotification(`Drone : ${label} équipé !`);
    }
  } catch (err: unknown) {
    showNotification(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du drone.');
  }
}

function updateColorSwatchesActiveState(): void {
  const activeColor = state.roleTab === 'hunter' ? state.hunterColor : state.propColor;
  document.querySelectorAll<HTMLButtonElement>('[data-color-choice]').forEach((btn) => {
    const id = btn.dataset.colorChoice as CharacterColorId;
    btn.classList.toggle('is-active', id === activeColor);
    btn.setAttribute('aria-pressed', String(id === activeColor));
  });
}

async function equipEmoteToSlot(emoteId: string, explicitSlot?: number): Promise<void> {
  const nextSlots = [...state.equippedEmoteSlots];
  let targetSlot = explicitSlot !== undefined ? explicitSlot : state.selectedEmoteSlotIndex;

  if (targetSlot === null) {
    const firstEmpty = nextSlots.indexOf(null);
    if (firstEmpty !== -1) {
      targetSlot = firstEmpty;
    } else {
      showNotification('La roue d’émotes est pleine : retirez une émote (✕ ou clic droit) ou cliquez un quartier.');
      return;
    }
  }

  const prevIdx = nextSlots.indexOf(emoteId);
  if (prevIdx !== -1) nextSlots[prevIdx] = null;
  nextSlots[targetSlot] = emoteId;

  state.equippedEmoteSlots = nextSlots;
  state.selectedEmoteSlotIndex = null;

  const def = DEFAULT_HUNTER_EMOTES.find((e) => e.id === emoteId);
  if (def && podiumInstance) {
    podiumInstance.setEmote(def.id);
    state.activeEmoteName = def.name;
    syncPodiumDisplay();
  }

  activeWheel?.render();
  renderAvailableSection();
  updateWheelToolbarStatus();

  if (!getSession()) {
    showNotification(`${def?.name || 'Émote'} placée dans le slot #${targetSlot + 1}.`);
    return;
  }

  try {
    const res = await updateEmoteSlots(nextSlots);
    if (res.success && res.equippedEmoteSlots) {
      state.equippedEmoteSlots = res.equippedEmoteSlots;
    }
    showNotification(`${def?.name || 'Émote'} équipée sur le slot #${targetSlot + 1} !`);
  } catch (err: unknown) {
    showNotification(err instanceof Error ? err.message : "Erreur lors de l'équipement.");
  }
}

async function clearEmoteSlot(slotIndex: number): Promise<void> {
  const current = state.equippedEmoteSlots[slotIndex];
  if (!current) return;

  const nextSlots = [...state.equippedEmoteSlots];
  nextSlots[slotIndex] = null;
  state.equippedEmoteSlots = nextSlots;
  if (state.selectedEmoteSlotIndex === slotIndex) {
    state.selectedEmoteSlotIndex = null;
  }

  activeWheel?.render();
  renderAvailableSection();
  updateWheelToolbarStatus();

  if (!getSession()) {
    showNotification(`Slot d'émote #${slotIndex + 1} libéré.`);
    return;
  }

  try {
    const res = await updateEmoteSlots(nextSlots);
    if (res.success && res.equippedEmoteSlots) {
      state.equippedEmoteSlots = res.equippedEmoteSlots;
    }
    showNotification(`Slot d'émote #${slotIndex + 1} libéré !`);
  } catch (err: unknown) {
    showNotification(err instanceof Error ? err.message : 'Erreur lors du retrait.');
  }
}

async function equipTauntToSlot(tauntId: number, explicitSlot?: number): Promise<void> {
  const nextSlotIds: (number | null)[] = state.equippedSlots.map((s) => (s ? s.tauntId : null));
  let targetSlot = explicitSlot !== undefined ? explicitSlot : state.selectedSlotIndex;

  if (targetSlot === null) {
    const firstEmpty = nextSlotIds.indexOf(null);
    if (firstEmpty !== -1) {
      targetSlot = firstEmpty;
    } else {
      showNotification('La roue de taunts est pleine : retirez un taunt (✕ ou clic droit) ou cliquez un quartier.');
      return;
    }
  }

  const prevIdx = nextSlotIds.indexOf(tauntId);
  if (prevIdx !== -1) nextSlotIds[prevIdx] = null;
  nextSlotIds[targetSlot] = tauntId;

  const item = state.ownedTaunts.find((t) => t.numericId === tauntId);
  const optimisticSlots: (EquippedTauntSlot | null)[] = nextSlotIds.map((id, idx) => {
    if (!id) return null;
    const found = state.ownedTaunts.find((t) => t.numericId === id);
    if (!found) return null;
    return {
      slot: idx + 1,
      tauntId: found.numericId,
      internalName: found.id,
      displayName: found.name,
      audioPath: found.assetPath || '/assets/audio/whistle.ogg',
      icon: found.icon || 'megaphone',
      cooldown: found.cooldown ?? 5
    };
  });

  state.equippedSlots = optimisticSlots;
  state.selectedSlotIndex = null;
  activeWheel?.render();
  renderAvailableSection();
  updateWheelToolbarStatus();

  if (!getSession()) {
    saveGuestTauntSlots(nextSlotIds);
    showNotification(`${item?.name || 'Taunt'} placé dans le slot #${targetSlot + 1}.`);
    return;
  }

  try {
    const res = await updateTauntSlots(nextSlotIds);
    if (res.success && res.equippedTauntSlots) {
      state.equippedSlots = res.equippedTauntSlots;
    }
    showNotification(`${item?.name || 'Taunt'} équipé sur le slot #${targetSlot + 1} !`);
  } catch (err: unknown) {
    showNotification(err instanceof Error ? err.message : "Erreur lors de l'équipement.");
  }
}

async function clearTauntSlot(slotIndex: number): Promise<void> {
  if (!state.equippedSlots[slotIndex]) return;

  const nextSlotIds: (number | null)[] = state.equippedSlots.map((s) => (s ? s.tauntId : null));
  nextSlotIds[slotIndex] = null;
  state.equippedSlots[slotIndex] = null;
  if (state.selectedSlotIndex === slotIndex) {
    state.selectedSlotIndex = null;
  }

  activeWheel?.render();
  renderAvailableSection();
  updateWheelToolbarStatus();

  if (!getSession()) {
    saveGuestTauntSlots(nextSlotIds);
    showNotification(`Slot de taunt #${slotIndex + 1} libéré.`);
    return;
  }

  try {
    const res = await updateTauntSlots(nextSlotIds);
    if (res.success && res.equippedTauntSlots) {
      state.equippedSlots = res.equippedTauntSlots;
    }
    showNotification(`Slot de taunt #${slotIndex + 1} libéré !`);
  } catch (err: unknown) {
    showNotification(err instanceof Error ? err.message : 'Erreur lors du retrait.');
  }
}

function updateWheelToolbarStatus(): void {
  const statusEl = document.getElementById('locker-wheel-status');
  const removeBtn = document.getElementById('btn-locker-wheel-remove') as HTMLButtonElement | null;
  if (!statusEl) return;

  const isEmote = state.roleTab === 'hunter';
  const selIdx = isEmote ? state.selectedEmoteSlotIndex : state.selectedSlotIndex;

  if (selIdx === null) {
    statusEl.textContent = 'Survolez ou cliquez un quartier de la roue (✕ ou clic droit pour retirer).';
    if (removeBtn) removeBtn.style.display = 'none';
    return;
  }

  const slotItem = isEmote ? state.equippedEmoteSlots[selIdx] : state.equippedSlots[selIdx];
  if (slotItem) {
    const label = isEmote
      ? (DEFAULT_HUNTER_EMOTES.find((e) => e.id === slotItem)?.name ?? String(slotItem))
      : (slotItem as EquippedTauntSlot).displayName;
    statusEl.textContent = `Slot #${selIdx + 1} : ${label} — choisissez un élément ci-dessous pour remplacer`;
    if (removeBtn) removeBtn.style.display = 'inline-flex';
  } else {
    statusEl.textContent = `Slot #${selIdx + 1} vide — cliquez un élément non équipé ci-dessous`;
    if (removeBtn) removeBtn.style.display = 'none';
  }
}

function renderAvailableSection(): void {
  const host = document.getElementById('locker-available-list');
  const countEl = document.getElementById('locker-available-count');
  if (!host) return;

  if (state.roleTab === 'hunter' && state.hunterSubTab === 'emotes') {
    const equippedSet = new Set(state.equippedEmoteSlots.filter((id): id is string => Boolean(id)));
    const unequipped = state.ownedEmotes.filter((e) => !equippedSet.has(getEmoteKey(e)));
    if (countEl) countEl.textContent = String(unequipped.length);

    if (unequipped.length === 0) {
      host.innerHTML = `
        <div class="fn-locker-empty-box">
          Toutes vos émotes sont actuellement équipées dans la roue.
          <span class="fn-locker-empty-sub">Retirez une émote depuis la roue (clic sur ✕ ou clic droit sur un quartier) pour la faire apparaître ici.</span>
        </div>
      `;
      return;
    }

    host.innerHTML = `
      <div class="fn-available-grid">
        ${unequipped.map((item) => {
          const emoteKey = getEmoteKey(item);
          return `
            <div class="fn-available-card" draggable="true" data-available-emote="${escapeHtml(emoteKey)}" title="Cliquer ou glisser vers la roue">
              <canvas class="fn-emote-mini-canvas" width="64" height="64" data-emote-thumb-id="${escapeHtml(emoteKey)}"></canvas>
              <div class="fn-available-info">
                <div class="fn-available-name">${escapeHtml(item.name)}</div>
                <div class="fn-available-hint">Non équipée · Cliquer ou glisser</div>
              </div>
              <button type="button" class="fn-preview-mini-btn" data-preview-emote="${escapeHtml(emoteKey)}" title="Aperçu sur le Hunter">▶</button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    refreshAvailableEmoteThumbnails();

    host.querySelectorAll<HTMLElement>('[data-available-emote]').forEach((card) => {
      const emoteKey = card.dataset.availableEmote!;
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer?.setData('text/plain', emoteKey);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-preview-emote]')) return;
        void equipEmoteToSlot(emoteKey);
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-preview-emote]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const emoteKey = btn.dataset.previewEmote!;
        const def = DEFAULT_HUNTER_EMOTES.find((em) => em.id === emoteKey);
        if (def && podiumInstance) {
          podiumInstance.setEmote(def.id);
          state.activeEmoteName = def.name;
          syncPodiumDisplay();
        }
      });
    });
    return;
  }

  if (state.roleTab === 'prop' && state.propSubTab === 'taunts') {
    const equippedIds = new Set(
      state.equippedSlots.filter((s): s is EquippedTauntSlot => Boolean(s)).map((s) => s.tauntId)
    );
    const unequipped = state.ownedTaunts.filter((t) => !equippedIds.has(t.numericId));
    if (countEl) countEl.textContent = String(unequipped.length);

    if (unequipped.length === 0) {
      host.innerHTML = `
        <div class="fn-locker-empty-box">
          Tous vos taunts sont actuellement équipés dans la roue.
          <span class="fn-locker-empty-sub">Retirez un taunt depuis la roue (clic sur ✕ ou clic droit sur un quartier) pour le rendre disponible ici.</span>
        </div>
      `;
      return;
    }

    host.innerHTML = `
      <div class="fn-available-grid">
        ${unequipped.map((item) => {
          const isPlaying = state.currentlyPlayingTauntId === item.id;
          return `
            <div class="fn-available-card role-prop" draggable="true" data-available-taunt="${item.numericId}" title="Cliquer ou glisser vers la roue">
              <div class="fn-taunt-mini-icon">${renderItemSvgIcon(item.icon || 'megaphone', 22, 'fn-svg-icon')}</div>
              <div class="fn-available-info">
                <div class="fn-available-name">${escapeHtml(item.name)}</div>
                <div class="fn-available-hint">Non équipé · Recharge ${item.cooldown ?? 5}s</div>
              </div>
              <button type="button" class="fn-preview-mini-btn ${isPlaying ? 'playing' : ''}" data-preview-taunt="${escapeHtml(item.id)}" data-audio="${escapeHtml(item.assetPath || '/assets/audio/whistle.ogg')}" title="Écouter le taunt">
                ${isPlaying ? '⏹' : '▶'}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;

    host.querySelectorAll<HTMLElement>('[data-available-taunt]').forEach((card) => {
      const tauntId = Number(card.dataset.availableTaunt);
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer?.setData('text/plain', String(tauntId));
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-preview-taunt]')) return;
        void equipTauntToSlot(tauntId);
      });
    });

    host.querySelectorAll<HTMLButtonElement>('[data-preview-taunt]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        playTauntAudio(btn.dataset.audio!, btn.dataset.previewTaunt!);
      });
    });
  }
}

function renderGemFacetOverlay(colorId: CharacterColorId): string {
  if (!isPaletteAchievement(colorId)) return '';

  const crownHighlight =
    colorId === 'diamond' || colorId === 'silver' || colorId === 'platinum'
      ? 'rgba(255, 255, 255, 0.52)'
      : colorId === 'crystal'
        ? 'rgba(186, 245, 255, 0.48)'
        : colorId === 'gold'
          ? 'rgba(255, 250, 196, 0.45)'
          : colorId === 'bronze'
            ? 'rgba(254, 215, 170, 0.36)'
            : 'rgba(203, 213, 225, 0.32)';
  const altBevel =
    colorId === 'crystal'
      ? 'rgba(212, 104, 244, 0.42)'
      : colorId === 'platinum'
        ? 'rgba(190, 170, 252, 0.28)'
        : 'rgba(255, 255, 255, 0.14)';
  const shadowBevel =
    colorId === 'crystal'
      ? 'rgba(30, 42, 118, 0.45)'
      : colorId === 'diamond'
        ? 'rgba(14, 72, 136, 0.44)'
        : colorId === 'bronze'
          ? 'rgba(52, 22, 8, 0.46)'
          : 'rgba(15, 23, 42, 0.42)';
  const tableStroke =
    colorId === 'iron' || colorId === 'bronze'
      ? 'rgba(255, 255, 255, 0.32)'
      : 'rgba(255, 255, 255, 0.62)';

  return `
    <span class="fn-gem-facets" aria-hidden="true">
      <svg viewBox="0 0 64 64" preserveAspectRatio="none">
        <polygon points="0,0 44,0 18,18 0,44" fill="${crownHighlight}" />
        <polygon points="44,0 64,0 64,40 45,20" fill="${altBevel}" />
        <polygon points="64,22 64,64 22,64 46,46" fill="${shadowBevel}" />
        <polygon points="18,18 46,18 46,46 18,46" fill="rgba(255,255,255,0.16)" stroke="${tableStroke}" stroke-width="1.4" />
        <path d="M21 15 L22.5 19.5 L27 21 L22.5 22.5 L21 27 L19.5 22.5 L15 21 L19.5 19.5 Z" fill="#ffffff" opacity="0.92" />
      </svg>
    </span>
  `;
}

function renderColorCircleItem(
  opt: CharacterColorOption,
  role: LockerRoleTab,
  activeColor: CharacterColorId,
  choiceKind: 'color' | 'drone' = 'color'
): string {
  const hex = role === 'prop' && opt.propSwatchHex ? opt.propSwatchHex : opt.swatchHex;
  const circleBg = opt.swatchGradient || hex;
  const label = role === 'hunter' ? opt.hunterBaseLabel : opt.propBaseLabel;
  const unlocked = isColorUnlocked(opt.id);
  const isAchievement = opt.unlockSource === 'achievement';
  const isActive = opt.id === activeColor && unlocked;
  const dataAttr = choiceKind === 'drone' ? 'data-drone-choice' : 'data-color-choice';
  const equipVerb = choiceKind === 'drone' ? 'Équiper sur le Drone' : 'Équiper';
  const lockDesc = !opt.isActive
    ? 'Palette archivée'
    : isAchievement
    ? (opt.achievementHint || '???')
    : 'Disponible en Boutique';
  const lockTag = !opt.isActive
    ? '<span class="fn-locked-tag">Archivée</span>'
    : isAchievement
    ? '<span class="fn-locked-tag is-achievement">???</span>'
    : '<span class="fn-locked-tag">Boutique</span>';

  return `
    <div class="fn-color-choice-wrap">
      <button
        type="button"
        class="fn-color-circle ${isActive ? 'is-active' : ''} ${isAchievement ? `is-textured is-gem-${opt.id}` : ''} ${unlocked ? '' : isAchievement ? 'is-locked is-achievement' : 'is-locked'}"
        ${dataAttr}="${opt.id}"
        aria-label="${escapeHtml(label)}${unlocked ? '' : ` (${escapeHtml(lockDesc)})`}"
        aria-pressed="${isActive}"
        title="${unlocked ? `${equipVerb} : ${escapeHtml(label)}` : `Aperçu au survol · ${escapeHtml(lockDesc)}`}"
        style="background: ${circleBg};"
      >
        ${renderGemFacetOverlay(opt.id)}
        <span class="fn-color-check" aria-hidden="true">✔</span>
        ${unlocked ? '' : `<span class="fn-color-lock ${isAchievement ? 'is-achievement' : ''}" aria-hidden="true">${iconLock(13)}</span>`}
      </button>
      <span class="fn-color-name">${escapeHtml(label)}</span>
      ${unlocked ? '' : lockTag}
    </div>
  `;
}

function bindColorCircleEvents(
  area: HTMLElement,
  selector: string,
  datasetKey: 'colorChoice' | 'droneChoice',
  getHovered: () => CharacterColorId | null,
  setHovered: (value: CharacterColorId | null) => void,
  onSelect: (colorId: CharacterColorId) => Promise<void>
): void {
  area.querySelectorAll<HTMLButtonElement>(selector).forEach((btn) => {
    const colorId = btn.dataset[datasetKey] as CharacterColorId;
    btn.addEventListener('mouseenter', () => {
      setHovered(colorId);
      syncPodiumDisplay();
    });
    btn.addEventListener('focus', () => {
      setHovered(colorId);
      syncPodiumDisplay();
    });
    btn.addEventListener('mouseleave', () => {
      if (getHovered() === colorId) {
        setHovered(null);
        syncPodiumDisplay();
      }
    });
    btn.addEventListener('blur', () => {
      if (getHovered() === colorId) {
        setHovered(null);
        syncPodiumDisplay();
      }
    });
    btn.addEventListener('click', () => {
      void onSelect(colorId);
    });
  });
}

function renderColorSubTab(area: HTMLElement, role: LockerRoleTab): void {
  const activeColor = role === 'hunter' ? state.hunterColor : state.propColor;
  const title = role === 'hunter' ? 'Couleur du Hunter' : 'Couleur du Prop';
  const subtitle = role === 'hunter'
    ? 'Survolez un rond pour un aperçu en direct sur le Hunter. Cliquez pour équiper.'
    : 'Survolez un rond pour un aperçu en direct sur le Prop. Cliquez pour équiper.';

  area.innerHTML = `
    <div class="fn-section-block">
      <div class="fn-section-header">
        <span class="fn-section-title">${title}</span>
        <span class="fn-section-sub">Aperçu temps réel Méthode 2</span>
      </div>
      <p class="fn-color-lead">${subtitle}</p>

      <div class="fn-color-option-groups">${renderColorOptionGroups(role, activeColor, 'color')}</div>
    </div>
  `;

  bindColorCircleEvents(
    area,
    '[data-color-choice]',
    'colorChoice',
    () => state.hoveredColor,
    (value) => {
      state.hoveredColor = value;
    },
    (colorId) => handleSelectColor(role, colorId)
  );
}

function renderEquipmentSubTab(area: HTMLElement, role: LockerRoleTab): void {
  const activeHat = role === 'hunter' ? state.hunterHat : state.propHat;
  const species = role === 'hunter' ? 'hunter' : 'duck';
  const title = role === 'hunter' ? 'Équipement du Hunter' : 'Équipement du Prop';
  const subtitle = role === 'hunter'
    ? 'Survolez un équipement pour l’aperçu en direct sur le Hunter. Cliquez pour équiper.'
    : 'Survolez un équipement pour l’aperçu en direct sur le Prop. Cliquez pour équiper.';

  area.innerHTML = `
    <div class="fn-section-block">
      <div class="fn-section-header">
        <span class="fn-section-title">${title}</span>
        <span class="fn-section-sub">Calque Méthode 2</span>
      </div>
      <p class="fn-color-lead">${subtitle}</p>

      <div class="fn-equipment-grid" role="group" aria-label="${title}">
        ${CHARACTER_HAT_OPTIONS.map((opt) => {
          const unlocked = isHatUnlocked(opt.id);
          const isActive = opt.id === activeHat && unlocked;
          return `
            <button
              type="button"
              class="fn-equipment-card ${isActive ? 'is-active' : ''} ${unlocked ? '' : 'is-locked'}"
              data-hat-choice="${opt.id}"
              aria-pressed="${isActive}"
            >
              <div class="fn-equipment-preview">
                ${
                  opt.id !== 'none'
                    ? `<canvas class="fn-hat-preview-canvas" width="76" height="40" data-hat-preview="${opt.id}"></canvas>`
                    : '<span class="fn-hat-none-glyph" aria-hidden="true">∅</span>'
                }
              </div>
              <div class="fn-equipment-meta">
                <span class="fn-equipment-title">${escapeHtml(opt.name)}</span>
                <span class="fn-equipment-desc">${escapeHtml(opt.description)}</span>
              </div>
              <span class="fn-hat-status-pill">${unlocked ? (isActive ? 'ÉQUIPÉ' : 'ÉQUIPER') : `${iconLock(12)} BOUTIQUE`}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>
  `;

  area.querySelectorAll<HTMLCanvasElement>('[data-hat-preview]').forEach((previewCanvas) => {
    const hatId = previewCanvas.dataset.hatPreview as Exclude<CharacterHatId, 'none'> | undefined;
    if (!hatId || hatId === ('none' as string)) return;
    const hatImg = getEquipmentHatCanvas(hatId, species, false);
    const pctx = previewCanvas.getContext('2d');
    if (pctx) {
      pctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      pctx.imageSmoothingEnabled = false;
      const scale = Math.min(Math.floor(previewCanvas.width / hatImg.width), Math.floor(previewCanvas.height / hatImg.height), 4);
      const dw = hatImg.width * scale;
      const dh = hatImg.height * scale;
      pctx.drawImage(
        hatImg,
        Math.round((previewCanvas.width - dw) / 2),
        Math.round((previewCanvas.height - dh) / 2),
        dw,
        dh
      );
    }
  });

  area.querySelectorAll<HTMLButtonElement>('[data-hat-choice]').forEach((btn) => {
    const hatId = btn.dataset.hatChoice as CharacterHatId;
    btn.addEventListener('mouseenter', () => {
      state.hoveredHat = hatId;
      syncPodiumDisplay();
    });
    btn.addEventListener('focus', () => {
      state.hoveredHat = hatId;
      syncPodiumDisplay();
    });
    btn.addEventListener('mouseleave', () => {
      if (state.hoveredHat === hatId) {
        state.hoveredHat = null;
        syncPodiumDisplay();
      }
    });
    btn.addEventListener('blur', () => {
      if (state.hoveredHat === hatId) {
        state.hoveredHat = null;
        syncPodiumDisplay();
      }
    });
    btn.addEventListener('click', () => {
      void handleSelectHat(role, hatId);
    });
  });
}

function renderDroneSubTab(area: HTMLElement): void {
  area.innerHTML = `
    <div class="fn-section-block">
      <div class="fn-section-header">
        <span class="fn-section-title">Drone du Hunter</span>
        <span class="fn-section-sub">Aperçu temps réel Méthode 2</span>
      </div>
      <p class="fn-color-lead">Survolez un rond pour un aperçu en direct sur votre Drone. Cliquez pour équiper.</p>

      <div class="fn-color-option-groups">${renderColorOptionGroups('hunter', state.droneColor, 'drone')}</div>
    </div>
  `;

  bindColorCircleEvents(
    area,
    '[data-drone-choice]',
    'droneChoice',
    () => state.hoveredDroneColor,
    (value) => {
      state.hoveredDroneColor = value;
    },
    (colorId) => handleSelectDroneColor(colorId)
  );
}

function renderWheelSubTab(area: HTMLElement, mode: 'emotes' | 'taunts'): void {
  const isEmote = mode === 'emotes';
  const title = isEmote ? 'Roue des Émotes (6 emplacements)' : 'Roue des Taunts (6 emplacements)';
  const listTitle = isEmote ? 'Émotes disponibles (non équipées)' : 'Taunts disponibles (non équipés)';

  area.innerHTML = `
    <div class="fn-wheel-studio">
      <div class="fn-wheel-pane">
        <div class="fn-section-header">
          <span class="fn-section-title">${title}</span>
          <span class="fn-section-sub">Style roue en jeu</span>
        </div>
        <div class="fn-wheel-canvas-wrap">
          <canvas id="locker-radial-canvas" width="340" height="340" aria-label="${title}"></canvas>
        </div>
        <div class="fn-wheel-toolbar">
          <span class="fn-wheel-status" id="locker-wheel-status"></span>
          <button type="button" class="fn-wheel-remove-btn" id="btn-locker-wheel-remove" style="display: none;">
            Retirer du slot
          </button>
        </div>
      </div>

      <div class="fn-available-pane">
        <div class="fn-section-header">
          <span class="fn-section-title">${listTitle}</span>
          <span class="fn-available-badge" id="locker-available-count">0</span>
        </div>
        <div id="locker-available-list"></div>
      </div>
    </div>
  `;

  const wheelCanvas = document.getElementById('locker-radial-canvas') as HTMLCanvasElement | null;
  if (wheelCanvas) {
    if (isEmote) {
      activeWheel = new LockerRadialWheel<HunterEmoteDefinition>({
        canvas: wheelCanvas,
        slotCount: 6,
        accentColor: '#f87171',
        accentSoftBg: 'rgba(248, 113, 113, 0.22)',
        idleTitle: 'ROUE ÉMOTES',
        idleSubtitle: '6 emplacements',
        getSlots: () =>
          state.equippedEmoteSlots.map((id) =>
            id ? DEFAULT_HUNTER_EMOTES.find((e) => e.id === id) ?? null : null
          ),
        getSelectedSlotIndex: () => state.selectedEmoteSlotIndex,
        getItemLabel: (def) => def.name,
        getItemSubLabel: () => 'Clic droit / ✕ : retirer',
        drawItemVisual: (ctx, def, cx, cy, size) => drawCanvasEmoteIcon(ctx, def, cx, cy, size),
        onSelectSlot: (idx) => {
          state.selectedEmoteSlotIndex = state.selectedEmoteSlotIndex === idx ? null : idx;
          const id = state.equippedEmoteSlots[idx];
          const def = id ? DEFAULT_HUNTER_EMOTES.find((e) => e.id === id) : null;
          if (def && podiumInstance) {
            podiumInstance.setEmote(def.id);
            state.activeEmoteName = def.name;
            syncPodiumDisplay();
          }
          activeWheel?.render();
          updateWheelToolbarStatus();
        },
        onClearSlot: (idx) => void clearEmoteSlot(idx),
        onDropItem: (idx, emoteKey) => void equipEmoteToSlot(emoteKey, idx)
      });
    } else {
      activeWheel = new LockerRadialWheel<EquippedTauntSlot>({
        canvas: wheelCanvas,
        slotCount: 6,
        accentColor: '#38bdf8',
        accentSoftBg: 'rgba(56, 189, 248, 0.22)',
        idleTitle: 'ROUE TAUNTS',
        idleSubtitle: '6 emplacements',
        getSlots: () => state.equippedSlots,
        getSelectedSlotIndex: () => state.selectedSlotIndex,
        getItemLabel: (slot) => slot.displayName,
        getItemSubLabel: (slot) => `${slot.cooldown}s • ✕ retirer`,
        drawItemVisual: (ctx, slot, cx, cy, size) => drawCanvasTauntIcon(ctx, slot, cx, cy, size),
        onSelectSlot: (idx) => {
          state.selectedSlotIndex = state.selectedSlotIndex === idx ? null : idx;
          const slot = state.equippedSlots[idx];
          if (slot) {
            playTauntAudio(slot.audioPath, `taunt_slot_${slot.tauntId}`);
          }
          activeWheel?.render();
          updateWheelToolbarStatus();
        },
        onClearSlot: (idx) => void clearTauntSlot(idx),
        onDropItem: (idx, payload) => {
          const tauntId = Number(payload);
          if (!Number.isNaN(tauntId) && tauntId > 0) {
            void equipTauntToSlot(tauntId, idx);
          }
        }
      });
    }
  }

  const removeBtn = document.getElementById('btn-locker-wheel-remove');
  removeBtn?.addEventListener('click', () => {
    if (isEmote && state.selectedEmoteSlotIndex !== null) {
      void clearEmoteSlot(state.selectedEmoteSlotIndex);
    } else if (!isEmote && state.selectedSlotIndex !== null) {
      void clearTauntSlot(state.selectedSlotIndex);
    }
  });

  renderAvailableSection();
  updateWheelToolbarStatus();
}

function renderLockerContent(): void {
  activeWheel?.destroy();
  activeWheel = null;

  const shell = document.getElementById('locker-folder-shell');
  if (shell) {
    shell.classList.toggle('theme-hunter', state.roleTab === 'hunter');
    shell.classList.toggle('theme-prop', state.roleTab === 'prop');
  }

  document.querySelectorAll<HTMLButtonElement>('[data-role-tab]').forEach((btn) => {
    const isActive = btn.dataset.roleTab === state.roleTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  const subTabsBar = document.getElementById('locker-subtabs-bar');
  if (subTabsBar) {
    if (state.roleTab === 'hunter') {
      subTabsBar.innerHTML = `
        <button type="button" class="fn-subtab-btn ${state.hunterSubTab === 'color' ? 'active' : ''}" data-sub-tab="color">
          COULEUR
        </button>
        <button type="button" class="fn-subtab-btn ${state.hunterSubTab === 'equipment' ? 'active' : ''}" data-sub-tab="equipment">
          ÉQUIPEMENT
        </button>
        <button type="button" class="fn-subtab-btn ${state.hunterSubTab === 'drone' ? 'active' : ''}" data-sub-tab="drone">
          DRONE
        </button>
        <button type="button" class="fn-subtab-btn ${state.hunterSubTab === 'emotes' ? 'active' : ''}" data-sub-tab="emotes">
          ÉMOTES
        </button>
      `;
    } else {
      subTabsBar.innerHTML = `
        <button type="button" class="fn-subtab-btn ${state.propSubTab === 'color' ? 'active' : ''}" data-sub-tab="color">
          COULEUR
        </button>
        <button type="button" class="fn-subtab-btn ${state.propSubTab === 'equipment' ? 'active' : ''}" data-sub-tab="equipment">
          ÉQUIPEMENT
        </button>
        <button type="button" class="fn-subtab-btn ${state.propSubTab === 'taunts' ? 'active' : ''}" data-sub-tab="taunts">
          TAUNTS
        </button>
      `;
    }

    subTabsBar.querySelectorAll<HTMLButtonElement>('[data-sub-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sub = btn.dataset.subTab!;
        state.hoveredColor = null;
        state.hoveredDroneColor = null;
        state.hoveredHat = null;
        if (state.roleTab === 'hunter') {
          state.hunterSubTab =
            sub === 'emotes'
              ? 'emotes'
              : sub === 'equipment'
                ? 'equipment'
                : sub === 'drone'
                  ? 'drone'
                  : 'color';
          if (state.hunterSubTab !== 'emotes') {
            podiumInstance?.setEmote(null);
            state.activeEmoteName = null;
          }
        } else {
          state.propSubTab = sub === 'taunts' ? 'taunts' : sub === 'equipment' ? 'equipment' : 'color';
        }
        renderLockerContent();
      });
    });
  }

  syncPodiumDisplay();

  const area = document.getElementById('locker-content-area');
  if (!area) return;

  if (state.isLoading && getSession()) {
    area.innerHTML = '<div class="fn-loading-box">Chargement de votre équipement...</div>';
    return;
  }

  if (state.roleTab === 'hunter') {
    if (state.hunterSubTab === 'color') {
      renderColorSubTab(area, 'hunter');
    } else if (state.hunterSubTab === 'equipment') {
      renderEquipmentSubTab(area, 'hunter');
    } else if (state.hunterSubTab === 'drone') {
      renderDroneSubTab(area);
    } else {
      renderWheelSubTab(area, 'emotes');
    }
  } else {
    if (state.propSubTab === 'color') {
      renderColorSubTab(area, 'prop');
    } else if (state.propSubTab === 'equipment') {
      renderEquipmentSubTab(area, 'prop');
    } else {
      renderWheelSubTab(area, 'taunts');
    }
  }
}

export function renderLocker(): string {
  return `
    <div id="view-locker" class="view modal-view locker-modal fn-locker-view hidden">
      <header class="local-top-bar">
        <div class="local-top-inner">
          <div class="local-top-left">
            <button type="button" class="local-back-btn" id="btn-back-main-from-locker" title="Retour au menu">
              ← RETOUR
            </button>
          </div>

          <h1 class="local-brand-title">
            <span class="purple-text">CASIER</span>
            <span class="stats-header-sep">&amp;</span>
            <span class="blue-text">ÉQUIPEMENT</span>
          </h1>

          <div class="local-top-right fn-locker-top-actions">
            <div class="profile-balance-widget" id="locker-currency-pill" title="Votre solde actuel de pièces d'or">
              ${COIN_ICON_HTML}
              <div class="balance-text-group">
                <span class="balance-amount" id="locker-balance-val">0</span>
                <span class="balance-label">pièces</span>
              </div>
            </div>
            <button type="button" class="local-back-btn fn-locker-shop-btn" id="btn-goto-shop-from-locker">
              BOUTIQUE →
            </button>
          </div>
        </div>
      </header>

      <div id="locker-toast" class="locker-toast" role="status" aria-live="polite"></div>

      <div class="fn-locker-body">
        <!-- GAUCHE : Podium du personnage de base (Hunter ou Canard) -->
        <aside class="fn-podium-showcase">
          <div class="fn-podium-frame">
            <canvas id="locker-podium-canvas" class="fn-podium-canvas" width="340" height="420"></canvas>
            <div class="fn-podium-info-box">
              <div class="fn-rarity-tag role-hunter" id="locker-podium-badge">HUNTER</div>
              <h2 class="podium-skin-name" id="locker-podium-title">Chasseur</h2>
              <p class="podium-skin-role" id="locker-podium-sub">Couleur : Gris</p>
            </div>
            <div class="fn-podium-controls">
              <button type="button" class="fn-podium-btn" id="btn-locker-turn-left" title="Pivoter le personnage">
                ← Pivoter
              </button>
              <button type="button" class="fn-podium-btn" id="btn-locker-turn-right" title="Pivoter le personnage">
                Pivoter →
              </button>
              <button type="button" class="fn-podium-btn" id="btn-locker-stop-emote" style="display: none;">
                Arrêter l'émote
              </button>
            </div>
          </div>
        </aside>

        <!-- DROITE : Onglets style dossier (Hunter rouge pâle / Prop bleu clair) -->
        <section class="fn-loadout-panel fn-locker-folder-shell theme-hunter" id="locker-folder-shell">
          <div class="fn-folder-tabs" role="tablist" aria-label="Équipes du casier">
            <button type="button" class="fn-folder-tab fn-folder-hunter active" data-role-tab="hunter" role="tab" aria-selected="true">
              <span class="fn-folder-dot hunter" aria-hidden="true"></span>
              <span>HUNTER</span>
            </button>
            <button type="button" class="fn-folder-tab fn-folder-prop" data-role-tab="prop" role="tab" aria-selected="false">
              <span class="fn-folder-dot prop" aria-hidden="true"></span>
              <span>PROP</span>
            </button>
          </div>

          <div class="fn-folder-body">
            <div class="fn-subtabs-bar" id="locker-subtabs-bar"></div>
            <div class="fn-loadout-scroll" id="locker-content-area"></div>
          </div>
        </section>
      </div>
    </div>
  `;
}

async function loadLockerData(): Promise<void> {
  try { applyPaletteCatalog(await fetchPaletteCatalog()); } catch { /* conserve le dernier catalogue accessible */ }
  if (!getSession()) {
    const guest = loadGuestCharacterColors();
    const guestTauntIds = loadGuestTauntSlots();
    state.balance = 0;
    state.hunterColor = guest.hunterColor;
    state.propColor = guest.propColor;
    state.droneColor = guest.droneColor;
    state.hunterHat = guest.hunterHat;
    state.propHat = guest.propHat;
    state.unlockedColors = ['base'];
    state.unlockedHats = ['none'];
    state.ownedTaunts = DEFAULT_TAUNT_ITEMS;
    state.equippedSlots = guestTauntIds.map((id, idx) => {
      if (!id) return null;
      const found = DEFAULT_TAUNT_ITEMS.find((t) => t.numericId === id);
      if (!found) return null;
      return {
        slot: idx + 1,
        tauntId: found.numericId,
        internalName: found.id,
        displayName: found.name,
        audioPath: found.assetPath || '/assets/audio/whistle.ogg',
        icon: found.icon || 'megaphone',
        cooldown: found.cooldown ?? 5
      };
    });
    state.equippedEmoteSlots = Array.from({ length: 6 }, (_, i) => DEFAULT_HUNTER_EMOTES[i]?.id ?? null);
    state.ownedEmotes = buildDefaultOwnedEmotes();
    renderBalance();
    renderLockerContent();
    return;
  }

  state.isLoading = true;
  renderLockerContent();

  try {
    const data = await fetchLockerOverview();
    if (data.success) {
      state.balance = data.balance;
      state.equippedSlots = Array.from({ length: 6 }, (_, i) => data.equippedTauntSlots?.[i] ?? null);
      state.equippedEmoteSlots =
        data.equippedEmoteSlots && data.equippedEmoteSlots.length === 6
          ? data.equippedEmoteSlots
          : Array.from({ length: 6 }, (_, i) => DEFAULT_HUNTER_EMOTES[i]?.id ?? null);
      state.ownedTaunts = data.ownedTaunts;
      state.ownedEmotes = data.ownedEmotes.length > 0 ? data.ownedEmotes : buildDefaultOwnedEmotes();
      state.unlockedColors = Array.isArray(data.unlockedColors)
        ? data.unlockedColors.map((c) => normalizeCharacterColorId(c))
        : ['base'];
      state.unlockedHats = Array.isArray(data.unlockedHats)
        ? data.unlockedHats.map((h) => normalizeCharacterHatId(h))
        : ['none'];
      state.hunterColor = normalizeCharacterColorId(data.hunterColor);
      state.propColor = normalizeCharacterColorId(data.propColor);
      state.droneColor = normalizeCharacterColorId(data.droneColor);
      state.hunterHat = normalizeCharacterHatId(data.hunterHat);
      state.propHat = normalizeCharacterHatId(data.propHat);
      renderBalance();
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur lors du chargement du casier.';
    showNotification(msg);
  } finally {
    state.isLoading = false;
    renderLockerContent();
  }
}

export function initLocker(): void {
  const viewMain = document.getElementById('view-main');
  const viewLocker = document.getElementById('view-locker');
  const viewShop = document.getElementById('view-shop');
  const btnBack = document.getElementById('btn-back-main-from-locker');
  const btnGoShop = document.getElementById('btn-goto-shop-from-locker');

  const canvas = document.getElementById('locker-podium-canvas') as HTMLCanvasElement | null;
  if (canvas) {
    podiumInstance = new CharacterPodium({
      canvas,
      initialClassId: 1,
      initialMode: 'hunter',
      initialColor: state.hunterColor,
      initialDroneColor: state.droneColor,
      initialHat: state.hunterHat,
      showDrone: true,
      initialFacing: 1,
      glowColor: 'coral'
    });
  }

  btnBack?.addEventListener('click', () => {
    stopAudio();
    switchView(viewLocker, viewMain);
  });

  btnGoShop?.addEventListener('click', () => {
    stopAudio();
    if (viewShop) switchView(viewLocker, viewShop);
  });

  document.getElementById('btn-locker-turn-left')?.addEventListener('click', () => {
    podiumInstance?.toggleFacing(-1);
  });

  document.getElementById('btn-locker-turn-right')?.addEventListener('click', () => {
    podiumInstance?.toggleFacing(1);
  });

  document.getElementById('btn-locker-stop-emote')?.addEventListener('click', () => {
    podiumInstance?.setEmote(null);
    state.activeEmoteName = null;
    syncPodiumDisplay();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-role-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextRole: LockerRoleTab = btn.dataset.roleTab === 'prop' ? 'prop' : 'hunter';
      if (state.roleTab === nextRole) return;
      state.roleTab = nextRole;
      state.hoveredColor = null;
      state.hoveredHat = null;
      stopAudio();
      if (nextRole === 'prop') {
        podiumInstance?.setEmote(null);
        state.activeEmoteName = null;
      }
      renderLockerContent();
    });
  });

  if (viewLocker) {
    const observer = new MutationObserver(() => {
      const isVisible = viewLocker.classList.contains('active') && !viewLocker.classList.contains('hidden');
      if (isVisible) {
        podiumInstance?.start();
        void loadLockerData();
      } else {
        podiumInstance?.stop();
        stopAudio();
      }
    });
    observer.observe(viewLocker, { attributes: true, attributeFilter: ['class'] });
  }

  onAuthChange(() => {
    if (viewLocker?.classList.contains('active')) {
      void loadLockerData();
    }
  });

  renderLockerContent();
}
