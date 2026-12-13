import { switchView } from './viewManager';
import { escapeHtml } from '../utils/html';
import { fetchShopCatalog, buyShopItem } from '../services/shopService';
import { getSession, onAuthChange } from '../services/authService';
import {
  DEFAULT_HUNTER_EMOTES,
  SHOP_HAT_CATALOG,
  type CharacterColorId,
  type CharacterHatId,
  type CharacterPaletteDefinition,
  type ShopItem,
  type ShopItemCategory
} from '@prop-hunt/shared';
import { CharacterPodium, type PodiumCharacterMode } from './characterPodium';
import { getEquipmentHatCanvas } from '../game/render/hatOverlay';
import { drawPaletteFinishOverlay, getRecoloredSpriteSource } from '../game/render/paletteSwap';
import { setPaletteCatalog } from '../game/render/paletteSwap';
import { fetchPaletteCatalog } from '../services/paletteService';
import {
  iconPalette,
  iconHat,
  iconVolume2,
  iconAudioLines,
  iconPlay,
  iconSparkles,
  iconEye,
  iconCheck,
  iconX,
  iconLock,
  iconShoppingBag,
  renderItemSvgIcon
} from './icons';

const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="Pièce" />';

interface ShopState {
  balance: number;
  selectedFilter: string; // 'all' | 'COLOR' | 'HAT' | 'TAUNT' | 'EMOTE'
  items: ShopItem[];
  currentlyPlayingId: string | null;
  notificationMessage: string | null;
  isLoading: boolean;
  purchasingItemId: string | null;
  inspectedItem: ShopItem | null;
  inspectRoleMode: PodiumCharacterMode;
}

const state: ShopState = {
  balance: 0,
  selectedFilter: 'all',
  items: [],
  currentlyPlayingId: null,
  notificationMessage: null,
  isLoading: false,
  purchasingItemId: null,
  inspectedItem: null,
  inspectRoleMode: 'hunter'
};

let shopPodiumInstance: CharacterPodium | null = null;
let currentAudioInstance: HTMLAudioElement | null = null;
let toastTimeout: number | null = null;
let shopHunterPreviewImg: HTMLImageElement | null = null;
let shopDuckPreviewImg: HTMLImageElement | null = null;
let fetchPaletteCatalogCache: CharacterPaletteDefinition[] = [];

const SHOP_CATEGORIES = new Set<ShopItemCategory>(['TAUNT', 'EMOTE', 'COLOR', 'HAT']);
const SHOP_COLOR_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
const SHOP_ITEM_ID_PATTERN = /^(?:taunt|color|hat|emote)_[a-z0-9_-]{1,90}$/;
const SAFE_ASSET_PATH_PATTERN = /^\/assets\/[a-z0-9/_-]+\.(?:ogg|wav|mp3)$/i;
const SHOP_HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const SHOP_GRADIENT_PATTERN = /^linear-gradient\(\s*(?:360|3[0-5]\d|[12]\d\d|\d?\d)deg\s*,\s*(?:#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*,\s*){1,4}#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*\)$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeAssetPath(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= 255 && !value.includes('..') && SAFE_ASSET_PATH_PATTERN.test(value)
    ? value
    : undefined;
}

function normalizeShopItem(value: unknown): ShopItem | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !SHOP_ITEM_ID_PATTERN.test(value.id) ||
      typeof value.category !== 'string' || !SHOP_CATEGORIES.has(value.category as ShopItemCategory) ||
      !Number.isSafeInteger(value.numericId) || Number(value.numericId) < 1 ||
      typeof value.name !== 'string' || value.name.length < 1 || value.name.length > 100 ||
      typeof value.description !== 'string' || value.description.length > 1000 ||
      !Number.isSafeInteger(value.price) || Number(value.price) < 0 || Number(value.price) > 1_000_000 ||
      typeof value.isOwned !== 'boolean') {
    return null;
  }

  const category = value.category as ShopItemCategory;
  const numericId = Number(value.numericId);
  const price = Number(value.price);
  if (value.isDefault !== undefined && typeof value.isDefault !== 'boolean') return null;

  const item: ShopItem = {
    id: value.id,
    numericId,
    category,
    name: value.name,
    description: value.description,
    price,
    icon: typeof value.icon === 'string' && /^[a-z_-]{1,30}$/i.test(value.icon) ? value.icon : 'megaphone',
    isOwned: value.isOwned,
    isDefault: value.isDefault === true,
  };

  if (category === 'COLOR') {
    if (typeof value.colorId !== 'string' || !SHOP_COLOR_ID_PATTERN.test(value.colorId) ||
        value.id !== `color_${value.colorId}` || typeof value.swatchHex !== 'string' ||
        !SHOP_HEX_COLOR_PATTERN.test(value.swatchHex)) return null;
    item.colorId = value.colorId;
    item.swatchHex = value.swatchHex;
    if (typeof value.swatchGradient === 'string' && SHOP_GRADIENT_PATTERN.test(value.swatchGradient)) {
      item.swatchGradient = value.swatchGradient;
    }
  } else if (category === 'HAT') {
    const hat = SHOP_HAT_CATALOG.find(candidate => candidate.hatId === value.hatId);
    if (!hat || value.id !== `hat_${hat.hatId}`) return null;
    item.hatId = hat.hatId;
  } else if (category === 'TAUNT') {
    const audioPath = safeAssetPath(value.assetPath);
    if (value.id !== `taunt_${numericId}` || !audioPath ||
        typeof value.cooldown !== 'number' || !Number.isFinite(value.cooldown) || value.cooldown < 0 || value.cooldown > 120) return null;
    item.assetPath = audioPath;
    item.cooldown = value.cooldown;
  } else {
    const emoteIndex = DEFAULT_HUNTER_EMOTES.findIndex(candidate => value.id === `emote_${candidate.id}`);
    const emote = DEFAULT_HUNTER_EMOTES[emoteIndex];
    if (!emote || numericId !== emoteIndex + 1) return null;
    item.assetPath = emote.assetPath;
    item.previewFrame = emote.previewFrame;
  }

  return item;
}

function normalizeShopItems(value: unknown): ShopItem[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).map(normalizeShopItem).filter((item): item is ShopItem => item !== null);
}

function ensureShopPreviewImages(): {
  hunterImg: HTMLImageElement;
  duckImg: HTMLImageElement;
} {
  if (!shopHunterPreviewImg) {
    shopHunterPreviewImg = new Image();
    shopHunterPreviewImg.src = '/assets/characters/Hunter/IdleHuntRight.png';
    shopHunterPreviewImg.addEventListener('load', () => hydrateShopCardCanvases());
  }
  if (!shopDuckPreviewImg) {
    shopDuckPreviewImg = new Image();
    shopDuckPreviewImg.src = '/assets/characters/Duck/frontStatic.png';
    shopDuckPreviewImg.addEventListener('load', () => hydrateShopCardCanvases());
  }
  return { hunterImg: shopHunterPreviewImg, duckImg: shopDuckPreviewImg };
}

function buildGuestPreviewCatalog(): ShopItem[] {
  const colorItems: ShopItem[] = fetchPaletteCatalogCache.filter(c => c.isActive && c.unlockSource === 'shop').map((c) => ({
    id: `color_${c.colorId}`,
    numericId: c.numericId,
    category: 'COLOR',
    name: c.name,
    description: c.description,
    price: c.price,
    icon: 'palette',
    colorId: c.colorId,
    swatchHex: c.swatchHex,
    swatchGradient: c.swatchGradient,
    isOwned: false,
    isDefault: false,
    role: 'Hunter & Prop'
  }));

  const hatItems: ShopItem[] = SHOP_HAT_CATALOG.map((h) => ({
    id: `hat_${h.hatId}`,
    numericId: h.numericId,
    category: 'HAT',
    name: h.name,
    description: h.description,
    price: h.price,
    icon: 'hat',
    hatId: h.hatId,
    isOwned: false,
    isDefault: false,
    role: 'Hunter & Prop'
  }));

  const tauntItems: ShopItem[] = [
    {
      id: 'taunt_1',
      numericId: 1,
      category: 'TAUNT',
      name: 'Cot-cot',
      description: 'Sifflement sonore pour narguer les chasseurs en pleine manche. Cooldown : 4s.',
      price: 0,
      icon: 'bird',
      assetPath: '/assets/audio/chicken.ogg',
      isOwned: true,
      isDefault: true,
      cooldown: 4
    },
    {
      id: 'taunt_3',
      numericId: 3,
      category: 'TAUNT',
      name: 'Sifflement',
      description: 'Sifflement discret pour narguer les chasseurs en pleine manche. Cooldown : 5s.',
      price: 100,
      icon: 'music',
      assetPath: '/assets/audio/whistle.ogg',
      isOwned: false,
      isDefault: false,
      cooldown: 5
    },
    {
      id: 'taunt_4',
      numericId: 4,
      category: 'TAUNT',
      name: 'Klaxon de clown',
      description: 'Un double coup de klaxon impossible à ignorer. Cooldown : 5s.',
      price: 120,
      icon: 'megaphone',
      assetPath: '/assets/audio/horn.wav',
      isOwned: false,
      isDefault: false,
      cooldown: 5
    },
    {
      id: 'taunt_5',
      numericId: 5,
      category: 'TAUNT',
      name: 'Ressort Boing',
      description: 'Rebond cartoon élastique pour agacer les poursuivants. Cooldown : 4.5s.',
      price: 140,
      icon: 'music',
      assetPath: '/assets/audio/boing.wav',
      isOwned: false,
      isDefault: false,
      cooldown: 4.5
    },
    {
      id: 'taunt_2',
      numericId: 2,
      category: 'TAUNT',
      name: 'Rire machiavélique',
      description: 'Rire provocateur pour déstabiliser les chasseurs. Cooldown : 8s.',
      price: 150,
      icon: 'flame',
      assetPath: '/assets/audio/evil_laugh.ogg',
      isOwned: false,
      isDefault: false,
      cooldown: 8
    },
    {
      id: 'taunt_6',
      numericId: 6,
      category: 'TAUNT',
      name: 'Coin-coin moqueur',
      description: 'Double cri de canard provocateur. Cooldown : 4s.',
      price: 180,
      icon: 'bird',
      assetPath: '/assets/audio/duck_quack.wav',
      isOwned: false,
      isDefault: false,
      cooldown: 4
    }
  ];

  const emoteItems: ShopItem[] = DEFAULT_HUNTER_EMOTES.map((e, idx) => ({
    id: `emote_${e.id}`,
    numericId: idx + 1,
    category: 'EMOTE',
    name: `Émote : ${e.name}`,
    description: 'Animation expressive cosmétique pour célébrer ou provoquer pendant la traque.',
    price: 0,
    icon: 'sparkles',
    assetPath: e.assetPath,
    isOwned: true,
    isDefault: true,
    previewFrame: e.previewFrame
  }));

  return [...colorItems, ...hatItems, ...tauntItems, ...emoteItems];
}

function showToast(message: string, durationMs = 3200): void {
  state.notificationMessage = message;
  const toast = document.getElementById('shop-toast');
  if (toast) {
    toast.textContent = message;
    toast.classList.add('show');
  }

  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    state.notificationMessage = null;
    if (toast) toast.classList.remove('show');
  }, durationMs);
}

function playPreviewAudio(itemId: string, audioPath?: string): void {
  try {
    if (currentAudioInstance) {
      currentAudioInstance.pause();
      currentAudioInstance.currentTime = 0;
    }

    if (state.currentlyPlayingId === itemId) {
      state.currentlyPlayingId = null;
      currentAudioInstance = null;
      renderShopCatalog();
      return;
    }

    if (!audioPath) {
      showToast('Aucun aperçu sonore disponible.');
      return;
    }

    state.currentlyPlayingId = itemId;
    const audio = new Audio(audioPath);
    audio.volume = 0.35; // Volume réduit et confortable
    currentAudioInstance = audio;

    audio.onended = () => {
      state.currentlyPlayingId = null;
      currentAudioInstance = null;
      renderShopCatalog();
    };

    audio.onerror = () => {
      state.currentlyPlayingId = null;
      currentAudioInstance = null;
      renderShopCatalog();
    };

    audio.play().catch((err) => {
      console.warn('Lecture aperçu bloquée :', err);
      state.currentlyPlayingId = null;
      currentAudioInstance = null;
      renderShopCatalog();
    });

    renderShopCatalog();
  } catch (err) {
    console.warn('Erreur audio boutique :', err);
    state.currentlyPlayingId = null;
    currentAudioInstance = null;
    renderShopCatalog();
  }
}

function updateBalanceDisplay(): void {
  const balanceEl = document.getElementById('shop-balance-amount');
  if (balanceEl) {
    balanceEl.textContent = String(state.balance);
  }
}

function getShopCategoryLabel(category: ShopItemCategory): string {
  if (category === 'COLOR') return 'COULEUR';
  if (category === 'HAT') return 'CHAPEAU';
  if (category === 'TAUNT') return 'RÉPLIQUE';
  if (category === 'EMOTE') return 'ÉMOTE';
  return 'COSMÉTIQUE';
}

function hydrateShopCardCanvases(): void {
  const { hunterImg, duckImg } = ensureShopPreviewImages();

  state.items.filter(item => item.category === 'COLOR').forEach(item => {
    const swatch = document.querySelector<HTMLElement>(`[data-shop-swatch-id="${item.colorId}"]`);
    if (!swatch) return;
    const gradient = item.swatchGradient;
    const isSafeGradient = Boolean(gradient && /^linear-gradient\(\s*(?:360|3[0-5]\d|[12]\d\d|\d?\d)deg\s*,\s*(?:#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*,\s*){1,4}#[0-9a-f]{6}\s+(?:100|[1-9]?\d)%\s*\)$/i.test(gradient));
    swatch.style.background = isSafeGradient ? gradient! : (/^#[0-9a-f]{6}$/i.test(item.swatchHex || '') ? item.swatchHex! : '#dc2626');
  });

  document.querySelectorAll<HTMLCanvasElement>('[data-shop-color-role]').forEach((canvas) => {
    const role = canvas.dataset.shopColorRole === 'duck' ? 'duck' : 'hunter';
    const colorId = (canvas.dataset.shopColorId || 'base') as CharacterColorId;
    const img = role === 'duck' ? duckImg : hunterImg;
    if (!img.complete || img.naturalWidth === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const source = getRecoloredSpriteSource(img, role, colorId);
    const frameSize = role === 'duck' ? 32 : 64;
    const scale = role === 'duck' ? 1.85 : 1.05;
    const drawSize = Math.round(frameSize * scale);
    const dx = Math.round((canvas.width - drawSize) / 2);
    const dy = Math.round((canvas.height - drawSize) / 2 + (role === 'duck' ? 2 : 0));
    ctx.drawImage(source, 0, 0, frameSize, frameSize, dx, dy, drawSize, drawSize);
    drawPaletteFinishOverlay(ctx, source, 0, 0, frameSize, frameSize, dx, dy, drawSize, drawSize, colorId, performance.now());
  });

  document.querySelectorAll<HTMLCanvasElement>('[data-shop-hat]').forEach((canvas) => {
    const hatId = canvas.dataset.shopHat as Exclude<CharacterHatId, 'none'> | undefined;
    if (!hatId || hatId === ('none' as string)) return;
    const hatCanvas = getEquipmentHatCanvas(hatId, 'hunter', false);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const scale = Math.min(
      Math.floor(canvas.width / hatCanvas.width),
      Math.floor(canvas.height / hatCanvas.height),
      4
    );
    const dw = hatCanvas.width * scale;
    const dh = hatCanvas.height * scale;
    ctx.drawImage(
      hatCanvas,
      Math.round((canvas.width - dw) / 2),
      Math.round((canvas.height - dh) / 2),
      dw,
      dh
    );
  });
}

// -------------------------------------------------------------------------
// RENDU VISUEL DE LA CARTE (MÉTHODE 2 COULEURS/CHAPEAU, ÉMOTES & SVG TAUNTS)
// -------------------------------------------------------------------------
function renderCardVisualHtml(item: ShopItem): string {
  if (item.category === 'COLOR' && item.colorId) {
    return `
      <div class="fn-shop-color-visual" aria-hidden="true">
        <div class="fn-shop-color-swatch-glow" data-shop-swatch-id="${escapeHtml(item.colorId)}"></div>
        <div class="fn-shop-color-duo">
          <canvas class="fn-shop-mini-canvas" width="66" height="66" data-shop-color-role="hunter" data-shop-color-id="${escapeHtml(item.colorId)}"></canvas>
          <canvas class="fn-shop-mini-canvas" width="62" height="62" data-shop-color-role="duck" data-shop-color-id="${escapeHtml(item.colorId)}"></canvas>
        </div>
      </div>
    `;
  }

  if (item.category === 'HAT' && item.hatId) {
    return `
      <div class="fn-shop-hat-visual" aria-hidden="true">
        <canvas class="fn-shop-hat-canvas" width="112" height="68" data-shop-hat="${escapeHtml(item.hatId)}"></canvas>
      </div>
    `;
  }

  if (item.category === 'EMOTE') {
    const cleanId = item.id.replace('emote_', '');
    const def = DEFAULT_HUNTER_EMOTES.find((e) => e.id === cleanId);
    if (def) {
      const cols = def.cols ?? 3;
      const rows = def.rows ?? 3;
      const frameIdx = Math.min(def.previewFrame ?? 0, Math.max(0, def.frameCount - 1));
      const col = frameIdx % cols;
      const row = Math.floor(frameIdx / cols);
      const posX = cols > 1 ? (col / (cols - 1)) * 100 : 0;
      const posY = rows > 1 ? (row / (rows - 1)) * 100 : 0;
      return `
        <div class="fn-emote-portrait fn-shop-emote-large" aria-hidden="true">
          <div class="fn-emote-sheet-crop" style="background-image: url('${escapeHtml(def.assetPath)}'); background-size: ${cols * 100}% ${rows * 100}%; background-position: ${posX}% ${posY}%;"></div>
        </div>
      `;
    }
  }

  return `<div class="fn-shop-svg-circle">${renderItemSvgIcon(item.icon, 44, 'fn-shop-hero-svg')}</div>`;
}

function updateInspectRoleToggleUi(visible: boolean): void {
  const switchWrap = document.getElementById('shop-inspect-role-switch');
  if (!switchWrap) return;
  switchWrap.style.display = visible ? 'inline-flex' : 'none';
  switchWrap.querySelectorAll<HTMLButtonElement>('[data-inspect-role]').forEach((btn) => {
    const mode = btn.dataset.inspectRole === 'duck' ? 'duck' : 'hunter';
    const isActive = mode === state.inspectRoleMode;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });
}

function syncShopInspectPodium(item: ShopItem): void {
  if (!shopPodiumInstance) return;

  const modal = document.getElementById('shop-inspect-overlay');
  const applyInspectTheme = (isHunter: boolean): void => {
    shopPodiumInstance?.setGlowTheme(isHunter ? 'red' : 'blue');
    modal?.classList.toggle('is-hunter-theme', isHunter);
    modal?.classList.toggle('is-prop-theme', !isHunter);
  };

  if (item.category === 'COLOR') {
    const isHunter = state.inspectRoleMode === 'hunter';
    shopPodiumInstance.setClass(1);
    shopPodiumInstance.setCharacterMode(state.inspectRoleMode);
    shopPodiumInstance.setEmote(null);
    shopPodiumInstance.setHat('none');
    shopPodiumInstance.setColor(item.colorId || 'base');
    updateInspectRoleToggleUi(true);
    applyInspectTheme(isHunter);
  } else if (item.category === 'HAT') {
    const isHunter = state.inspectRoleMode === 'hunter';
    shopPodiumInstance.setClass(1);
    shopPodiumInstance.setCharacterMode(state.inspectRoleMode);
    shopPodiumInstance.setEmote(null);
    shopPodiumInstance.setColor('base');
    shopPodiumInstance.setHat(item.hatId || 'none');
    updateInspectRoleToggleUi(true);
    applyInspectTheme(isHunter);
  } else if (item.category === 'EMOTE') {
    state.inspectRoleMode = 'hunter';
    shopPodiumInstance.setClass(1);
    shopPodiumInstance.setCharacterMode('hunter');
    shopPodiumInstance.setColor('base');
    shopPodiumInstance.setHat('none');
    shopPodiumInstance.setEmote(item.id.replace('emote_', ''));
    updateInspectRoleToggleUi(false);
    applyInspectTheme(true);
  } else if (item.category === 'TAUNT') {
    state.inspectRoleMode = 'duck';
    shopPodiumInstance.setClass(1);
    shopPodiumInstance.setCharacterMode('duck');
    shopPodiumInstance.setColor('base');
    shopPodiumInstance.setHat('none');
    shopPodiumInstance.setEmote(null);
    updateInspectRoleToggleUi(false);
    applyInspectTheme(false);
  }
}

// -------------------------------------------------------------------------
// INSPECTION D'UN ARTICLE (STYLE FORTNITE AVEC PODIUM GRAND FORMAT)
// -------------------------------------------------------------------------
function openItemInspection(item: ShopItem): void {
  state.inspectedItem = item;
  if (item.category === 'COLOR' || item.category === 'HAT') {
    state.inspectRoleMode = state.inspectRoleMode || 'hunter';
  }
  const modal = document.getElementById('shop-inspect-overlay');
  if (!modal) return;

  const isLoggedIn = Boolean(getSession());
  const canAfford = state.balance >= item.price;
  const isPurchasing = state.purchasingItemId === item.id;

  const inspectTitle = document.getElementById('inspect-item-title');
  const inspectCategory = document.getElementById('inspect-item-category');
  const inspectDesc = document.getElementById('inspect-item-desc');
  const inspectSpecsBox = document.getElementById('inspect-item-specs');
  const inspectActionSlot = document.getElementById('inspect-action-slot');

  if (inspectTitle) {
    inspectTitle.textContent = item.name.toUpperCase();
  }
  if (inspectCategory) {
    const categorySubText =
      item.category === 'COLOR'
        ? ''
        : item.category === 'HAT'
          ? 'ÉQUIPEMENT PIXEL-ART'
          : item.category === 'TAUNT'
            ? 'RÉPLIQUE PROVOCATRICE'
            : 'ÉMOTE ANIMÉE';
    inspectCategory.textContent = categorySubText;
    inspectCategory.style.display = categorySubText ? '' : 'none';
  }
  if (inspectDesc) {
    inspectDesc.textContent = item.description || '';
  }

  if (inspectSpecsBox) {
    if (item.category === 'TAUNT') {
      inspectSpecsBox.innerHTML = `
        <div class="fn-inspect-spec-row">
          <span>Temps de recharge :</span>
          <strong>${escapeHtml(item.cooldown ?? 5)} secondes</strong>
        </div>
      `;
      inspectSpecsBox.style.display = 'flex';
    } else {
      inspectSpecsBox.style.display = 'none';
    }
  }

  if (inspectActionSlot) {
    if (item.isOwned) {
      inspectActionSlot.innerHTML = `
        <div class="inspect-owned-badge">
          ${iconCheck(16)} <span>DÉJÀ POSSÉDÉ DANS LE CASIER</span>
        </div>
        <button type="button" class="fn-inspect-btn btn-owned-view-locker" id="btn-inspect-goto-locker">
          GÉRER DANS MON CASIER →
        </button>
      `;
    } else if (!isLoggedIn) {
      inspectActionSlot.innerHTML = `
        <button type="button" class="fn-inspect-btn btn-cannot-afford" disabled>
          ${iconLock(15)} <span>Connectez-vous pour acheter (${escapeHtml(item.price)} pièces)</span>
        </button>
      `;
    } else if (isPurchasing) {
      inspectActionSlot.innerHTML = `
        <button type="button" class="fn-inspect-btn btn-buying" disabled>Achat en cours...</button>
      `;
    } else if (!canAfford) {
      inspectActionSlot.innerHTML = `
        <button type="button" class="fn-inspect-btn btn-cannot-afford" disabled>
          Pièces insuffisantes (${escapeHtml(item.price)} pièces)
        </button>
      `;
    } else {
      inspectActionSlot.innerHTML = `
        <button type="button" class="fn-inspect-btn btn-buy-primary" id="btn-inspect-buy"
                data-buy-category="${escapeHtml(item.category)}"
                data-buy-id="${escapeHtml(item.numericId)}"
                data-item-name="${escapeHtml(item.name)}">
          <span>ACHETER POUR ${escapeHtml(item.price)}</span> ${COIN_ICON_HTML}
        </button>
      `;
    }
  }

  if (shopPodiumInstance) {
    syncShopInspectPodium(item);
    if (item.category === 'TAUNT' && item.assetPath) {
      playPreviewAudio(item.id, item.assetPath);
    }
    shopPodiumInstance.start();
  }

  modal.classList.remove('hidden');
  modal.classList.add('active');
}

function closeItemInspection(): void {
  const modal = document.getElementById('shop-inspect-overlay');
  if (modal) {
    modal.classList.remove('active');
    modal.classList.add('hidden');
  }
  state.inspectedItem = null;
  if (currentAudioInstance) {
    currentAudioInstance.pause();
    currentAudioInstance = null;
  }
}

// -------------------------------------------------------------------------
// RENDU DE LA GRILLE DES CASES DE LA BOUTIQUE (STYLE FORTNITE TILES)
// -------------------------------------------------------------------------
function renderShopCatalog(): void {
  const container = document.getElementById('shop-catalog-tiles');
  if (!container) return;

  const filteredItems =
    state.selectedFilter === 'all'
      ? state.items
      : state.items.filter((item) => item.category === state.selectedFilter);

  if (filteredItems.length === 0) {
    container.innerHTML = `
      <div class="shop-empty-catalog">
        <div class="empty-svg-wrap">${iconShoppingBag(36)}</div>
        <p>Aucun article disponible dans cette section.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filteredItems
    .map((item) => {
      const isPlaying = state.currentlyPlayingId === item.id;
      const canAfford = state.balance >= item.price;

      let priceHtml = '';
      if (item.isOwned) {
        priceHtml = `<span class="fn-tile-price-tag owned">${iconCheck(13)} <span>POSSÉDÉ</span></span>`;
      } else if (item.price === 0) {
        priceHtml = `<span class="fn-tile-price-tag free">GRATUIT</span>`;
      } else {
        priceHtml = `
          <span class="fn-tile-price-tag ${canAfford ? 'can-afford' : 'locked'}">
            ${COIN_ICON_HTML} <span>${escapeHtml(item.price)}</span>
          </span>
        `;
      }

      const isPureVisual = item.category === 'EMOTE';
      const categoryLabel = getShopCategoryLabel(item.category);

      return `
        <div class="fn-shop-card ${item.isOwned ? 'is-owned' : ''} ${isPureVisual ? 'fn-shop-pure-card' : ''}"
             data-shop-id="${escapeHtml(item.id)}"
             data-shop-cat="${escapeHtml(item.category)}"
             data-shop-num="${escapeHtml(item.numericId)}"
             data-preview-path="${escapeHtml(item.assetPath || '')}"
             title="${escapeHtml(item.name)} — Clic gauche : inspecter${item.category === 'TAUNT' ? ' • Clic droit : écouter' : ''}">
          
          <div class="fn-shop-card-badge-row fn-shop-badge-right">
            ${priceHtml}
          </div>

          <div class="fn-shop-card-visual">
            ${renderCardVisualHtml(item)}
          </div>

          ${
            !isPureVisual
              ? `
                <div class="fn-shop-card-info">
                  <h4 class="fn-shop-card-title">${escapeHtml(item.name)}</h4>
                  <span class="fn-shop-card-category">${categoryLabel}</span>
                </div>
              `
              : ''
          }

          <div class="fn-shop-card-overlay-cta">
            <button type="button" class="btn-inspect-trigger">
              ${iconEye(15)} <span>INSPECTER</span>
            </button>
            ${
              item.category === 'TAUNT'
                ? `
                  <button type="button" class="btn-quick-listen ${isPlaying ? 'playing' : ''}"
                          data-preview-id="${escapeHtml(item.id)}"
                          data-preview-path="${escapeHtml(item.assetPath || '')}"
                          title="Écouter l'audio">
                    ${isPlaying ? iconAudioLines(15) : iconPlay(14)}
                  </button>
                `
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  hydrateShopCardCanvases();
}

// -------------------------------------------------------------------------
// ACTIONS D'ACHAT
// -------------------------------------------------------------------------
async function handleBuyItem(category: ShopItemCategory, numericId: number, itemName: string): Promise<void> {
  const itemKey = `${category.toLowerCase()}_${numericId}`;
  state.purchasingItemId = itemKey;
  renderShopCatalog();

  try {
    const result = await buyShopItem(category, numericId);
    if (result.success) {
      state.balance = result.newBalance;
      updateBalanceDisplay();

      const localItem = state.items.find(
        (i) => i.category === category && i.numericId === numericId
      );
      if (localItem) {
        localItem.isOwned = true;
      }

      showToast(`Achat réussi ! « ${itemName} » a été ajouté à votre Casier.`);
      if (state.inspectedItem && state.inspectedItem.numericId === numericId) {
        openItemInspection(localItem || state.inspectedItem);
      }
    } else {
      showToast(result.message || "Impossible d'effectuer l'achat.");
    }
  } catch (err: any) {
    console.error('[Boutique] Erreur achat :', err);
    showToast(err.message || "Erreur lors de l'achat.");
  } finally {
    state.purchasingItemId = null;
    renderShopCatalog();
  }
}

// -------------------------------------------------------------------------
// RENDU HTML DE LA BOUTIQUE (SANS ÉMOJIS)
// -------------------------------------------------------------------------
export function renderShop(): string {
  return `
    <!-- Vue Boutique d'Objets Style Fortnite -->
    <div id="view-shop" class="view modal-view shop-modal fn-shop-view hidden">
      <header class="local-top-bar">
        <div class="local-top-inner">
          <div class="local-top-left">
            <button type="button" class="local-back-btn" id="btn-back-main-from-shop-top">
              ← RETOUR
            </button>
          </div>

          <h1 class="local-brand-title">
            <span class="purple-text">BOUTIQUE</span>
          </h1>

          <div class="local-top-right">
            <div class="profile-balance-widget" id="shop-coins-display" title="Votre solde actuel de pièces d'or">
              ${COIN_ICON_HTML}
              <div class="balance-text-group">
                <span class="balance-amount" id="shop-balance-amount">0</span>
                <span class="balance-label">pièces</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- Toast de confirmation d'achat -->
      <div class="shop-toast" id="shop-toast" role="status" aria-live="polite"></div>

      <div class="fn-shop-container">
        <!-- Filtres par catégorie -->
        <div class="fn-shop-filters-bar">
          <button type="button" class="fn-shop-filter-btn active" data-shop-filter="all">
            ${iconShoppingBag(15)} <span>TOUT LE CATALOGUE</span>
          </button>
          <button type="button" class="fn-shop-filter-btn" data-shop-filter="COLOR">
            ${iconPalette(15)} <span>COULEURS</span>
          </button>
          <button type="button" class="fn-shop-filter-btn" data-shop-filter="HAT">
            ${iconHat(15)} <span>CHAPEAUX</span>
          </button>
          <button type="button" class="fn-shop-filter-btn" data-shop-filter="TAUNT">
            ${iconVolume2(15)} <span>TAUNTS</span>
          </button>
          <button type="button" class="fn-shop-filter-btn" data-shop-filter="EMOTE">
            ${iconSparkles(15)} <span>ÉMOTES & DANSES</span>
          </button>
        </div>

        <!-- Grille des cases Fortnite (Items visibles même non possédés) -->
        <div class="fn-shop-grid" id="shop-catalog-tiles">
          <!-- Rempli dynamiquement -->
        </div>
      </div>

      <!-- FENÊTRE D'INSPECTION STYLE FORTNITE (PODIUM & APERÇU EN DIRECT) -->
      <div class="fn-inspect-overlay hidden" id="shop-inspect-overlay">
        <div class="fn-inspect-backdrop" id="btn-close-inspect-backdrop"></div>
        <div class="fn-inspect-modal">
          <button type="button" class="fn-inspect-close-btn" id="btn-close-inspect" title="Fermer l'inspection">
            ${iconX(18)}
          </button>

          <div class="fn-inspect-body">
            <!-- Colonne Gauche : Le Podium Canvas animé -->
            <div class="fn-inspect-podium-wrap">
              <div class="fn-inspect-role-switch" id="shop-inspect-role-switch" style="display: none;" role="group" aria-label="Aperçu Hunter ou Canard">
                <button type="button" class="fn-inspect-role-btn theme-hunter is-active" data-inspect-role="hunter">Hunter</button>
                <button type="button" class="fn-inspect-role-btn theme-duck" data-inspect-role="duck">Canard</button>
              </div>
              <canvas id="shop-podium-canvas" class="fn-inspect-canvas" width="340" height="420"></canvas>
            </div>

            <!-- Colonne Droite : Fiche Technique & Achat -->
            <div class="fn-inspect-details-col">
              <div class="fn-inspect-header">
                <span class="fn-inspect-category-sub" id="inspect-item-category">TENUE DE CHASSEUR</span>
                <h2 class="fn-inspect-title" id="inspect-item-title">TENUE</h2>
              </div>

              <p class="fn-inspect-description" id="inspect-item-desc">
                Apparence cosmétique pour votre Chasseur.
              </p>

              <div class="fn-inspect-specs" id="inspect-item-specs">
                <!-- Spécifications injectées dynamiquement -->
              </div>

              <div class="fn-inspect-action-box" id="inspect-action-slot">
                <!-- Bouton d'achat injecté dynamiquement -->
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  `;
}

// -------------------------------------------------------------------------
// INITIALISATION ET ÉVÉNEMENTS DE LA BOUTIQUE
// -------------------------------------------------------------------------
export async function loadShopData(): Promise<void> {
  const session = getSession();
  try {
    fetchPaletteCatalogCache = await fetchPaletteCatalog();
    setPaletteCatalog(fetchPaletteCatalogCache);
  } catch (error) {
    console.warn('[Boutique] Catalogue palettes indisponible', error);
  }
  if (!session) {
    state.balance = 0;
    state.items = buildGuestPreviewCatalog();
    updateBalanceDisplay();
    renderShopCatalog();
    return;
  }

  state.isLoading = true;
  try {
    const data = await fetchShopCatalog();
    if (data.success) {
      state.balance = data.balance;
      state.items = normalizeShopItems(data.items);
      updateBalanceDisplay();
      renderShopCatalog();
    }
  } catch (err: any) {
    console.error('[Boutique] Erreur chargement catalogue :', err);
    showToast(err.message || 'Impossible de charger la boutique.');
  } finally {
    state.isLoading = false;
  }
}

export function initShop(): void {
  const viewMain = document.getElementById('view-main');
  const viewShop = document.getElementById('view-shop');
  const viewLocker = document.getElementById('view-locker');
  const btnBackTop = document.getElementById('btn-back-main-from-shop-top');

  const canvas = document.getElementById('shop-podium-canvas') as HTMLCanvasElement | null;
  if (canvas) {
    shopPodiumInstance = new CharacterPodium({
      canvas,
      initialClassId: 1,
      initialFacing: 1,
      glowColor: 'purple'
    });
  }

  if (btnBackTop) {
    btnBackTop.addEventListener('click', () => {
      closeItemInspection();
      switchView(viewShop, viewMain);
    });
  }

  const btnCloseInspect = document.getElementById('btn-close-inspect');
  if (btnCloseInspect) {
    btnCloseInspect.addEventListener('click', () => closeItemInspection());
  }
  const btnCloseBackdrop = document.getElementById('btn-close-inspect-backdrop');
  if (btnCloseBackdrop) {
    btnCloseBackdrop.addEventListener('click', () => closeItemInspection());
  }

  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && state.inspectedItem) {
      closeItemInspection();
    }
  });

  const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-shop-filter]');
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const category = btn.getAttribute('data-shop-filter') || 'all';
      state.selectedFilter = category;
      filterButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderShopCatalog();
    });
  });

  if (viewShop) {
    // Clic droit sur un taunt en boutique pour écouter l'audio rapidement
    viewShop.addEventListener('contextmenu', (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const card = target?.closest<HTMLElement>('.fn-shop-card[data-shop-cat="TAUNT"]');
      if (card) {
        event.preventDefault();
        event.stopPropagation();
        const itemId = card.getAttribute('data-shop-id') || '';
        const previewPath = card.getAttribute('data-preview-path') || '';
        playPreviewAudio(itemId, previewPath);
      }
    });

    viewShop.addEventListener('click', (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      if (target.id === 'btn-inspect-goto-locker') {
        closeItemInspection();
        if (viewLocker) switchView(viewShop, viewLocker);
        return;
      }

      const inspectBuyBtn = target.closest<HTMLElement>('#btn-inspect-buy');
      if (inspectBuyBtn) {
        event.stopPropagation();
        const category = inspectBuyBtn.getAttribute('data-buy-category') as ShopItemCategory;
        const numericId = Number(inspectBuyBtn.getAttribute('data-buy-id'));
        const itemName = inspectBuyBtn.getAttribute('data-item-name') || 'Article';
        if (category && !Number.isNaN(numericId)) {
          void handleBuyItem(category, numericId, itemName);
        }
        return;
      }

      const inspectRoleBtn = target.closest<HTMLElement>('[data-inspect-role]');
      if (inspectRoleBtn && state.inspectedItem) {
        event.stopPropagation();
        state.inspectRoleMode = inspectRoleBtn.getAttribute('data-inspect-role') === 'duck' ? 'duck' : 'hunter';
        syncShopInspectPodium(state.inspectedItem);
        return;
      }

      const quickListenBtn = target.closest<HTMLElement>('.btn-quick-listen');
      if (quickListenBtn) {
        event.stopPropagation();
        const previewId = quickListenBtn.getAttribute('data-preview-id') || '';
        const previewPath = quickListenBtn.getAttribute('data-preview-path') || '';
        playPreviewAudio(previewId, previewPath);
        return;
      }

      const card = target.closest<HTMLElement>('.fn-shop-card');
      if (card && !target.closest('.btn-quick-listen')) {
        event.stopPropagation();
        const shopId = card.getAttribute('data-shop-id');
        const item = state.items.find((i) => i.id === shopId);
        if (item) {
          openItemInspection(item);
        }
        return;
      }
    });
  }

  onAuthChange(() => {
    void loadShopData();
  });

  if (viewShop) {
    const observer = new MutationObserver(() => {
      if (viewShop.classList.contains('active') && !viewShop.classList.contains('hidden')) {
        void loadShopData();
      } else {
        closeItemInspection();
      }
    });
    observer.observe(viewShop, { attributes: true, attributeFilter: ['class'] });
  }

  void loadShopData();
}
