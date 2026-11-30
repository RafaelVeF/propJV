import { switchView } from './viewManager';
import {
  fetchShopCatalog,
  buyShopItem
} from '../services/shopService';
import { getSession, onAuthChange } from '../services/authService';
import type {
  ShopItem,
  ShopItemCategory
} from '@prop-hunt/shared';

const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="🪙" />';

interface ShopState {
  balance: number;
  selectedCategory: string; // 'all' | 'TAUNT' | 'SEEKER_CLASS' | 'EMOTE'
  items: ShopItem[];
  currentlyPlayingId: string | null;
  notificationMessage: string | null;
  isLoading: boolean;
  purchasingItemId: string | null;
}

const state: ShopState = {
  balance: 0,
  selectedCategory: 'all',
  items: [],
  currentlyPlayingId: null,
  notificationMessage: null,
  isLoading: false,
  purchasingItemId: null
};

let currentAudioInstance: HTMLAudioElement | null = null;
let toastTimeout: number | null = null;

function showToast(message: string, durationMs = 3000): void {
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
      renderShopGrid();
      return;
    }

    if (!audioPath) {
      showToast('Aucun aperçu sonore disponible.');
      return;
    }

    state.currentlyPlayingId = itemId;
    const audio = new Audio(audioPath);
    currentAudioInstance = audio;

    audio.onended = () => {
      state.currentlyPlayingId = null;
      currentAudioInstance = null;
      renderShopGrid();
    };

    audio.onerror = () => {
      state.currentlyPlayingId = null;
      currentAudioInstance = null;
      renderShopGrid();
    };

    audio.play().catch((err) => {
      console.warn('Lecture aperçu bloquée :', err);
      state.currentlyPlayingId = null;
      currentAudioInstance = null;
      renderShopGrid();
    });

    renderShopGrid();
  } catch (err) {
    console.warn('Erreur audio boutique :', err);
    state.currentlyPlayingId = null;
    currentAudioInstance = null;
    renderShopGrid();
  }
}

function updateBalanceDisplay(): void {
  const balanceEl = document.getElementById('shop-balance-amount');
  if (balanceEl) {
    balanceEl.textContent = String(state.balance);
  }
}

// -------------------------------------------------------------------------
// RENDU DE LA GRILLE DES ARTICLES DE LA BOUTIQUE
// -------------------------------------------------------------------------
function renderShopGrid(): void {
  const container = document.getElementById('shop-catalog-grid');
  if (!container) return;

  const filteredItems =
    state.selectedCategory === 'all'
      ? state.items
      : state.items.filter((item) => item.category === state.selectedCategory);

  if (filteredItems.length === 0) {
    container.innerHTML = `
      <div class="shop-empty-catalog">
        <span class="empty-icon">🛍️</span>
        <p>Aucun article disponible dans cette catégorie pour le moment.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filteredItems
    .map((item) => {
      const isPlaying = state.currentlyPlayingId === item.id;
      const canAfford = state.balance >= item.price;
      const isPurchasing = state.purchasingItemId === item.id;

      let badgeHtml = '';
      if (item.isOwned) {
        badgeHtml = `<span class="shop-badge owned-badge">✓ POSSÉDÉ</span>`;
      } else if (item.price === 0) {
        badgeHtml = `<span class="shop-badge free-badge">GRATUIT</span>`;
      } else {
        badgeHtml = `
          <span class="shop-badge price-badge ${canAfford ? 'can-afford' : 'too-expensive'}">
            ${COIN_ICON_HTML} ${item.price}
          </span>
        `;
      }

      // Bouton d'action
      let actionBtnHtml = '';
      if (item.isOwned) {
        actionBtnHtml = `
          <button type="button" class="shop-btn-action btn-owned" data-goto-locker="true">
            GÉRER DANS LE CASIER →
          </button>
        `;
      } else if (isPurchasing) {
        actionBtnHtml = `
          <button type="button" class="shop-btn-action btn-buying" disabled>
            Achat en cours...
          </button>
        `;
      } else if (!canAfford) {
        actionBtnHtml = `
          <button type="button" class="shop-btn-action btn-cannot-afford" disabled title="Il vous manque ${item.price - state.balance} pièces">
            Pièces insuffisantes (${item.price} 🪙)
          </button>
        `;
      } else {
        actionBtnHtml = `
          <button type="button" class="shop-btn-action btn-buy-now" 
                  data-buy-category="${item.category}" 
                  data-buy-id="${item.numericId}" 
                  data-item-name="${item.name}">
            Acheter pour ${item.price} 🪙
          </button>
        `;
      }

      // Spécificités par catégorie (stats ou audio)
      let customDetailsHtml = '';
      if (item.category === 'TAUNT') {
        customDetailsHtml = `
          <div class="shop-item-preview-row">
            <span class="preview-label">Extrait audio :</span>
            <button type="button" class="shop-audio-preview-btn ${isPlaying ? 'playing' : ''}"
                    data-preview-id="${item.id}"
                    data-preview-path="${item.assetPath || ''}"
                    title="Écouter le taunt">
              ${isPlaying ? '🔊 En écoute' : '▶ Écouter'}
            </button>
          </div>
          <div class="shop-item-meta">
            <span>⏱ Rechargement : ${item.cooldown ?? 5}s</span>
          </div>
        `;
      } else if (item.category === 'SEEKER_CLASS') {
        const hp = item.health || 100;
        customDetailsHtml = `
          <div class="shop-item-specs">
            <div class="spec-chip">
              <span>Points de vie :</span>
              <strong>${hp} PV</strong>
            </div>
            <div class="spec-chip">
              <span>Mobilité :</span>
              <strong>${item.speed || 'Standard'}</strong>
            </div>
          </div>
        `;
      } else if (item.category === 'EMOTE') {
        customDetailsHtml = `
          <div class="shop-item-meta">
            <span>💃 Animation automatique en jeu</span>
          </div>
        `;
      }

      return `
        <div class="shop-item-card ${item.isOwned ? 'card-is-owned' : ''}" data-shop-id="${item.id}">
          <div class="shop-card-header">
            <span class="shop-category-tag">${getCategoryLabel(item.category)}</span>
            ${badgeHtml}
          </div>

          <div class="shop-card-visual">
            <div class="shop-icon-circle ${item.isOwned ? 'owned-glow' : ''}">
              <span class="shop-hero-icon">${item.icon}</span>
            </div>
            <h3 class="shop-item-title">${item.name}</h3>
            <p class="shop-item-description">${item.description}</p>
          </div>

          <div class="shop-card-details">
            ${customDetailsHtml}
          </div>

          <div class="shop-card-footer">
            ${actionBtnHtml}
          </div>
        </div>
      `;
    })
    .join('');
}

function getCategoryLabel(category: ShopItemCategory | string): string {
  switch (category) {
    case 'TAUNT':
      return 'Taunt';
    case 'SEEKER_CLASS':
      return 'Classe';
    case 'EMOTE':
      return 'Émote';
    default:
      return 'Article';
  }
}

// -------------------------------------------------------------------------
// ACTIONS D'ACHAT
// -------------------------------------------------------------------------
async function handleBuyItem(category: ShopItemCategory, numericId: number, itemName: string): Promise<void> {
  const itemKey = `${category.toLowerCase()}_${numericId}`;
  state.purchasingItemId = itemKey;
  renderShopGrid();

  try {
    const result = await buyShopItem(category, numericId);
    if (result.success) {
      state.balance = result.newBalance;
      updateBalanceDisplay();

      // Mettre à jour l'article dans la liste locale
      const localItem = state.items.find(
        (i) => i.category === category && i.numericId === numericId
      );
      if (localItem) {
        localItem.isOwned = true;
      }

      showToast(`🎉 Achat réussi ! « ${itemName} » a été ajouté à votre Casier.`);
    } else {
      showToast(result.message || "Impossible d'effectuer l'achat.");
    }
  } catch (err: any) {
    console.error('[Boutique] Erreur achat :', err);
    showToast(err.message || "Erreur lors de l'achat.");
  } finally {
    state.purchasingItemId = null;
    renderShopGrid();
  }
}

// -------------------------------------------------------------------------
// RENDU HTML DE LA BOUTIQUE
// -------------------------------------------------------------------------
export function renderShop(): string {
  return `
    <!-- Vue Boutique & Personnalisation -->
    <div id="view-shop" class="view modal-view shop-modal hidden">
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
            <span class="blue-text">OFFRES</span>
          </h1>

          <div class="local-top-right">
            <div class="profile-balance-widget" id="shop-coins-display" title="Votre solde actuel de pièces">
              ${COIN_ICON_HTML}
              <div class="balance-text-group">
                <span class="balance-amount" id="shop-balance-amount">0</span>
                <span class="balance-label">pièces</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- Toast de confirmation d'achat et notifications -->
      <div class="shop-toast" id="shop-toast" role="status" aria-live="polite"></div>

      <div class="shop-scroll-container">
        <!-- Bannière d'ambiance Boutique -->
        <div class="shop-promo-banner">
          <div class="promo-content">
            <span class="promo-badge">BOUTIQUE DU CHASSEUR & DU PROP</span>
            <h2 class="promo-title">Personnalisez votre Style & Vos Provocations</h2>
            <p class="promo-desc">
              Dépensez vos pièces d'or gagnées lors des victoires et des succès pour débloquer de nouveaux taunts, des classes blindées et des poses de victoire !
            </p>
          </div>
          <div class="promo-coins-cta">
            <div class="promo-coin-visual">
              ${COIN_ICON_HTML}
              <span class="promo-coins-hint">Gagnez des pièces en remportant des manches !</span>
            </div>
            <button type="button" class="btn-goto-locker-from-banner" id="btn-goto-locker-from-shop-banner">
              Ouvrir mon Casier →
            </button>
          </div>
        </div>

        <!-- Filtres par catégorie -->
        <div class="shop-category-filters" id="shop-category-filters">
          <button type="button" class="shop-filter-btn active" data-shop-filter="all">
            TOUT LE CATALOGUE
          </button>
          <button type="button" class="shop-filter-btn" data-shop-filter="TAUNT">
            📢 RÉPLIQUES & TAUNTS
          </button>
          <button type="button" class="shop-filter-btn" data-shop-filter="SEEKER_CLASS">
            🎯 CLASSES CHASSEURS
          </button>
          <button type="button" class="shop-filter-btn" data-shop-filter="EMOTE">
            💃 ÉMOTES
          </button>
        </div>

        <!-- Grille responsive du catalogue -->
        <div class="shop-catalog-grid" id="shop-catalog-grid">
          <!-- Rempli dynamiquement -->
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
    renderShopGrid();
    return;
  }

  state.isLoading = true;
  try {
    const data = await fetchShopCatalog();
    if (data.success) {
      state.balance = data.balance;
      state.items = data.items;
      updateBalanceDisplay();
      renderShopGrid();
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

  // Navigation retour au menu
  if (btnBackTop) {
    btnBackTop.addEventListener('click', () => {
      if (currentAudioInstance) {
        currentAudioInstance.pause();
        currentAudioInstance = null;
      }
      switchView(viewShop, viewMain);
    });
  }

  // Passerelle vers le Casier depuis la bannière
  const btnLockerBanner = document.getElementById('btn-goto-locker-from-shop-banner');
  if (btnLockerBanner) {
    btnLockerBanner.addEventListener('click', () => {
      if (currentAudioInstance) {
        currentAudioInstance.pause();
        currentAudioInstance = null;
      }
      if (viewLocker) switchView(viewShop, viewLocker);
    });
  }

  // Filtres de catégories
  const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-shop-filter]');
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const category = btn.getAttribute('data-shop-filter') || 'all';
      state.selectedCategory = category;
      filterButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderShopGrid();
    });
  });

  // Délégation de clics sur la vue Boutique
  if (viewShop) {
    viewShop.addEventListener('click', (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      // 1. Ouvrir le casier depuis un article possédé
      if (target.closest('[data-goto-locker]')) {
        if (currentAudioInstance) {
          currentAudioInstance.pause();
          currentAudioInstance = null;
        }
        if (viewLocker) switchView(viewShop, viewLocker);
        return;
      }

      // 2. Écouter un extrait sonore
      const previewBtn = target.closest<HTMLElement>('[data-preview-id]');
      if (previewBtn) {
        event.stopPropagation();
        const itemId = previewBtn.getAttribute('data-preview-id') || '';
        const previewPath = previewBtn.getAttribute('data-preview-path') || '';
        playPreviewAudio(itemId, previewPath);
        return;
      }

      // 3. Acheter un article
      const buyBtn = target.closest<HTMLElement>('[data-buy-id]');
      if (buyBtn) {
        event.stopPropagation();
        const category = buyBtn.getAttribute('data-buy-category') as ShopItemCategory;
        const numericId = Number(buyBtn.getAttribute('data-buy-id'));
        const itemName = buyBtn.getAttribute('data-item-name') || 'Article';

        if (category && !Number.isNaN(numericId)) {
          void handleBuyItem(category, numericId, itemName);
        }
        return;
      }
    });
  }

  // Rechargement sur authentification
  onAuthChange(() => {
    void loadShopData();
  });

  // Rechargement quand la vue s'ouvre
  if (viewShop) {
    const observer = new MutationObserver(() => {
      if (viewShop.classList.contains('active') && !viewShop.classList.contains('hidden')) {
        void loadShopData();
      }
    });
    observer.observe(viewShop, { attributes: true, attributeFilter: ['class'] });
  }

  void loadShopData();
}
