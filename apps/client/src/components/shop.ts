import { switchView } from './viewManager';
import { fetchShopCatalog, buyShopItem } from '../services/shopService';
import { getSession, onAuthChange } from '../services/authService';
import {
  DEFAULT_HUNTER_EMOTES,
  type ShopItem,
  type ShopItemCategory
} from '@prop-hunt/shared';
import { CharacterPodium } from './characterPodium';
import {
  iconShirt,
  iconVolume2,
  iconAudioLines,
  iconPlay,
  iconSparkles,
  iconEye,
  iconCheck,
  iconX,
  iconShoppingBag,
  renderItemSvgIcon
} from './icons';

const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="Pièce" />';

interface ShopState {
  balance: number;
  selectedFilter: string; // 'all' | 'SEEKER_CLASS' | 'TAUNT' | 'EMOTE'
  items: ShopItem[];
  currentlyPlayingId: string | null;
  notificationMessage: string | null;
  isLoading: boolean;
  purchasingItemId: string | null;
  inspectedItem: ShopItem | null;
}

const state: ShopState = {
  balance: 0,
  selectedFilter: 'all',
  items: [],
  currentlyPlayingId: null,
  notificationMessage: null,
  isLoading: false,
  purchasingItemId: null,
  inspectedItem: null
};

let shopPodiumInstance: CharacterPodium | null = null;
let currentAudioInstance: HTMLAudioElement | null = null;
let toastTimeout: number | null = null;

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

function getItemRarity(item: ShopItem): { label: string; classKey: string } {
  if (item.category === 'SEEKER_CLASS') {
    return item.numericId === 2
      ? { label: 'LÉGENDAIRE', classKey: 'rarity-legendary' }
      : { label: 'RARE', classKey: 'rarity-rare' };
  }
  if (item.category === 'EMOTE') {
    return { label: 'ÉPIQUE', classKey: 'rarity-epic' };
  }
  return item.price >= 150
    ? { label: 'RARE', classKey: 'rarity-rare' }
    : { label: 'ATYPIQUE', classKey: 'rarity-uncommon' };
}

function playPreviewAudio(itemId: string, audioPath?: string, tauntName?: string): void {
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
    currentAudioInstance = audio;

    if (shopPodiumInstance && tauntName) {
      shopPodiumInstance.triggerTauntSpeech(`${tauntName} !`);
    }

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

// -------------------------------------------------------------------------
// RENDU VISUEL DE LA CARTE (SPRITE RÉEL POUR TENUE / ÉMOTE, SVG POUR TAUNT)
// -------------------------------------------------------------------------
function renderCardVisualHtml(item: ShopItem): string {
  if (item.category === 'SEEKER_CLASS') {
    const isColosse = item.numericId === 2;
    return `
      <div class="fn-sprite-portrait fn-shop-sprite-large ${isColosse ? 'skin-colosse-glow' : 'skin-recrue-glow'}" aria-hidden="true">
        <div class="fn-sprite-sheet-crop"></div>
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
          <div class="fn-emote-sheet-crop" style="background-image: url('${def.assetPath}'); background-size: ${cols * 100}% ${rows * 100}%; background-position: ${posX}% ${posY}%;"></div>
        </div>
      `;
    }
  }

  return `<div class="fn-shop-svg-circle">${renderItemSvgIcon(item.icon, 42, 'fn-shop-hero-svg')}</div>`;
}

// -------------------------------------------------------------------------
// INSPECTION D'UN ARTICLE (STYLE FORTNITE AVEC PODIUM GRAND FORMAT)
// -------------------------------------------------------------------------
function openItemInspection(item: ShopItem): void {
  state.inspectedItem = item;
  const modal = document.getElementById('shop-inspect-overlay');
  if (!modal) return;

  const rarity = getItemRarity(item);
  const canAfford = state.balance >= item.price;
  const isPurchasing = state.purchasingItemId === item.id;

  const inspectRarity = document.getElementById('inspect-item-rarity');
  const inspectTitle = document.getElementById('inspect-item-title');
  const inspectCategory = document.getElementById('inspect-item-category');
  const inspectDesc = document.getElementById('inspect-item-desc');
  const inspectSpecsBox = document.getElementById('inspect-item-specs');
  const inspectActionSlot = document.getElementById('inspect-action-slot');

  if (inspectRarity) {
    inspectRarity.textContent = rarity.label;
    inspectRarity.className = `fn-rarity-tag ${rarity.classKey}`;
  }
  if (inspectTitle) {
    inspectTitle.textContent = item.name.toUpperCase();
  }
  if (inspectCategory) {
    inspectCategory.textContent =
      item.category === 'SEEKER_CLASS'
        ? 'TENUE COSMÉTIQUE'
        : item.category === 'TAUNT'
          ? 'RÉPLIQUE PROVOCATRICE'
          : 'ÉMOTE ANIMÉE';
  }
  if (inspectDesc) {
    if (item.category === 'SEEKER_CLASS') {
      inspectDesc.textContent =
        "Apparence cosmétique pour votre Chasseur. Pure personnalisation visuelle — n'octroie aucun avantage ou bonus en partie.";
    } else {
      inspectDesc.textContent = item.description || 'Article cosmétique utilisable en partie.';
    }
  }

  if (inspectSpecsBox) {
    if (item.category === 'SEEKER_CLASS') {
      inspectSpecsBox.innerHTML = `
        <div class="fn-inspect-spec-row">
          <span>Type d'article :</span>
          <strong>Tenue de Chasseur</strong>
        </div>
        <div class="fn-inspect-spec-row">
          <span>Avantage gameplay :</span>
          <strong>Aucun (100 % Cosmétique)</strong>
        </div>
      `;
      inspectSpecsBox.style.display = 'flex';
    } else if (item.category === 'TAUNT') {
      inspectSpecsBox.innerHTML = `
        <div class="fn-inspect-spec-row">
          <span>Temps de recharge :</span>
          <strong>${item.cooldown ?? 5} secondes</strong>
        </div>
        <div class="fn-inspect-spec-row">
          <span>Portée audio :</span>
          <strong>Audible par les joueurs proches</strong>
        </div>
      `;
      inspectSpecsBox.style.display = 'flex';
    } else {
      inspectSpecsBox.innerHTML = `
        <div class="fn-inspect-spec-row">
          <span>Type d'article :</span>
          <strong>Animation expressive (Cosmétique)</strong>
        </div>
      `;
      inspectSpecsBox.style.display = 'flex';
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
    } else if (isPurchasing) {
      inspectActionSlot.innerHTML = `
        <button type="button" class="fn-inspect-btn btn-buying" disabled>Achat en cours...</button>
      `;
    } else if (!canAfford) {
      inspectActionSlot.innerHTML = `
        <button type="button" class="fn-inspect-btn btn-cannot-afford" disabled>
          Pièces insuffisantes (${item.price} pièces)
        </button>
      `;
    } else {
      inspectActionSlot.innerHTML = `
        <button type="button" class="fn-inspect-btn btn-buy-primary" id="btn-inspect-buy"
                data-buy-category="${item.category}"
                data-buy-id="${item.numericId}"
                data-item-name="${item.name}">
          <span>ACHETER POUR ${item.price}</span> ${COIN_ICON_HTML}
        </button>
      `;
    }
  }

  if (shopPodiumInstance) {
    if (item.category === 'SEEKER_CLASS') {
      shopPodiumInstance.setClass(item.numericId);
      shopPodiumInstance.setEmote(null);
      shopPodiumInstance.triggerTauntSpeech(item.name);
    } else if (item.category === 'EMOTE') {
      const emoteKey = item.id.replace('emote_', '');
      shopPodiumInstance.setEmote(emoteKey);
      shopPodiumInstance.triggerTauntSpeech('Aperçu animation');
    } else if (item.category === 'TAUNT') {
      shopPodiumInstance.setClass(1);
      shopPodiumInstance.setEmote(null);
      if (item.assetPath) {
        playPreviewAudio(item.id, item.assetPath, item.name);
      }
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
      const rarity = getItemRarity(item);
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
            ${COIN_ICON_HTML} <span>${item.price}</span>
          </span>
        `;
      }

      return `
        <div class="fn-shop-card ${rarity.classKey} ${item.isOwned ? 'is-owned' : ''}"
             data-shop-id="${item.id}"
             data-shop-cat="${item.category}"
             data-shop-num="${item.numericId}"
             data-preview-path="${item.assetPath || ''}"
             data-taunt-name="${item.name}"
             title="Clic gauche : inspecter en grand${item.category === 'TAUNT' ? ' • Clic droit : écouter' : ''}">
          
          <div class="fn-shop-card-badge-row">
            <span class="fn-rarity-pill">${rarity.label}</span>
            ${priceHtml}
          </div>

          <div class="fn-shop-card-visual">
            ${renderCardVisualHtml(item)}
          </div>

          <div class="fn-shop-card-info">
            <h4 class="fn-shop-card-title">${item.name}</h4>
            <span class="fn-shop-card-category">
              ${item.category === 'SEEKER_CLASS' ? 'TENUE COSMÉTIQUE' : item.category === 'TAUNT' ? 'RÉPLIQUE' : 'ÉMOTE'}
            </span>
          </div>

          <div class="fn-shop-card-overlay-cta">
            <button type="button" class="btn-inspect-trigger">
              ${iconEye(15)} <span>INSPECTER</span>
            </button>
            ${
              item.category === 'TAUNT'
                ? `
                  <button type="button" class="btn-quick-listen ${isPlaying ? 'playing' : ''}"
                          data-preview-id="${item.id}"
                          data-preview-path="${item.assetPath || ''}"
                          data-taunt-name="${item.name}"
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
            <span class="stats-header-sep">&amp;</span>
            <span class="blue-text">OFFRES DU JOUR</span>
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
        <!-- Bannière d'ambiance Boutique Fortnite -->
        <div class="fn-shop-featured-banner">
          <div class="featured-banner-glow" aria-hidden="true"></div>
          <div class="featured-banner-text">
            <span class="fn-promo-pill">COSMÉTIQUES UNIQUEMENT — AUCUN AVANTAGE EN JEU</span>
            <h2 class="featured-banner-title">OBJETS & TENUES EN VEDETTE</h2>
            <p class="featured-banner-desc">
              Toutes les tenues de Chasseur, répliques sonores et émotes sont visibles ci-dessous. Cliquez sur n'importe quelle case pour inspecter l'objet en direct sur le podium !
            </p>
          </div>
          <button type="button" class="btn-goto-locker-from-shop" id="btn-goto-locker-from-shop-banner">
            Ouvrir mon Casier →
          </button>
        </div>

        <!-- Filtres par catégorie -->
        <div class="fn-shop-filters-bar">
          <button type="button" class="fn-shop-filter-btn active" data-shop-filter="all">
            ${iconShoppingBag(15)} <span>TOUT LE CATALOGUE</span>
          </button>
          <button type="button" class="fn-shop-filter-btn" data-shop-filter="SEEKER_CLASS">
            ${iconShirt(15)} <span>TENUES COSMÉTIQUES</span>
          </button>
          <button type="button" class="fn-shop-filter-btn" data-shop-filter="TAUNT">
            ${iconVolume2(15)} <span>RÉPLIQUES DE COMBAT</span>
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
              <canvas id="shop-podium-canvas" class="fn-inspect-canvas" width="340" height="420"></canvas>
            </div>

            <!-- Colonne Droite : Fiche Technique & Achat -->
            <div class="fn-inspect-details-col">
              <div class="fn-inspect-header">
                <span class="fn-rarity-tag rarity-legendary" id="inspect-item-rarity">LÉGENDAIRE</span>
                <span class="fn-inspect-category-sub" id="inspect-item-category">TENUE COSMÉTIQUE</span>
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
  if (!session) {
    state.balance = 0;
    state.items = [];
    updateBalanceDisplay();
    renderShopCatalog();
    return;
  }

  state.isLoading = true;
  try {
    const data = await fetchShopCatalog();
    if (data.success) {
      state.balance = data.balance;
      state.items = data.items;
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

  const btnLockerBanner = document.getElementById('btn-goto-locker-from-shop-banner');
  if (btnLockerBanner) {
    btnLockerBanner.addEventListener('click', () => {
      closeItemInspection();
      if (viewLocker) switchView(viewShop, viewLocker);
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
        const tauntName = card.getAttribute('data-taunt-name') || '';
        playPreviewAudio(itemId, previewPath, tauntName);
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

      const quickListenBtn = target.closest<HTMLElement>('.btn-quick-listen');
      if (quickListenBtn) {
        event.stopPropagation();
        const previewId = quickListenBtn.getAttribute('data-preview-id') || '';
        const previewPath = quickListenBtn.getAttribute('data-preview-path') || '';
        const tauntName = quickListenBtn.getAttribute('data-taunt-name') || '';
        playPreviewAudio(previewId, previewPath, tauntName);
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
