import { switchView } from './viewManager';
import {
  fetchLockerOverview,
  updateTauntSlots,
  selectActiveClass
} from '../services/lockerService';
import { getSession, onAuthChange } from '../services/authService';
import type {
  EquippedTauntSlot,
  ShopItem
} from '@prop-hunt/shared';

// Icônes & éléments constants
const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="🪙" />';

interface LockerState {
  balance: number;
  activeTab: 'taunts' | 'classes' | 'emotes';
  equippedSlots: (EquippedTauntSlot | null)[]; // Toujours 5 slots
  ownedTaunts: ShopItem[];
  ownedClasses: ShopItem[];
  activeClassId: number;
  ownedEmotes: ShopItem[];
  selectedSlotIndex: number | null; // Cible sélectionnée pour équiper par clic
  currentlyPlayingTauntId: string | null;
  notificationMessage: string | null;
  isLoading: boolean;
}

const state: LockerState = {
  balance: 0,
  activeTab: 'taunts',
  equippedSlots: [null, null, null, null, null],
  ownedTaunts: [],
  ownedClasses: [],
  activeClassId: 1,
  ownedEmotes: [],
  selectedSlotIndex: null,
  currentlyPlayingTauntId: null,
  notificationMessage: null,
  isLoading: false
};

let currentAudioInstance: HTMLAudioElement | null = null;
let toastTimeout: number | null = null;
let draggedTauntId: number | null = null;
let draggedFromSlotIndex: number | null = null;

function showToast(message: string, durationMs = 2800): void {
  state.notificationMessage = message;
  const toast = document.getElementById('locker-toast');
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

function playTauntAudio(idStr: string, audioPath?: string): void {
  try {
    if (currentAudioInstance) {
      currentAudioInstance.pause();
      currentAudioInstance.currentTime = 0;
    }

    if (state.currentlyPlayingTauntId === idStr) {
      // Si déjà en cours de lecture, stopper
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsTab();
      return;
    }

    if (!audioPath) {
      showToast('Aucun fichier audio disponible pour ce taunt.');
      return;
    }

    state.currentlyPlayingTauntId = idStr;
    const audio = new Audio(audioPath);
    currentAudioInstance = audio;

    audio.onended = () => {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsTab();
    };

    audio.onerror = () => {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsTab();
    };

    audio.play().catch((err) => {
      console.warn('Lecture audio bloquée :', err);
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsTab();
    });

    renderTauntsTab();
  } catch (err) {
    console.warn('Erreur lecture taunt :', err);
    state.currentlyPlayingTauntId = null;
    currentAudioInstance = null;
    renderTauntsTab();
  }
}

// -------------------------------------------------------------------------
// RENDU DU HUD DES 5 SLOTS
// -------------------------------------------------------------------------
function renderWheelSlotsHtml(): string {
  return state.equippedSlots
    .map((slotData, index) => {
      const slotNum = index + 1;
      const isSelected = state.selectedSlotIndex === index;

      if (slotData) {
        return `
          <div class="locker-wheel-capsule slot-filled is-draggable ${isSelected ? 'is-target' : ''}"
               data-slot-index="${index}"
               data-taunt-id="${slotData.tauntId}"
               draggable="true"
               title="Slot #${slotNum} : ${slotData.displayName} (Glissez pour réorganiser ou cliquez pour sélectionner)">
            <div class="capsule-header">
              <span class="capsule-num">#${slotNum}</span>
              <button class="capsule-clear-btn" data-clear-slot="${index}" title="Retirer ce taunt du slot #${slotNum}">✕</button>
            </div>
            <div class="capsule-body">
              <span class="capsule-icon">${slotData.icon}</span>
              <span class="capsule-name">${slotData.displayName}</span>
            </div>
            <div class="capsule-footer">
              <span class="capsule-cd">⏱ ${slotData.cooldown}s</span>
            </div>
          </div>
        `;
      }

      return `
        <div class="locker-wheel-capsule slot-empty ${isSelected ? 'is-target' : ''}"
             data-slot-index="${index}"
             title="Slot #${slotNum} : Emplacement vide (Cliquez pour désigner ou glissez un taunt ici)">
          <div class="capsule-header">
            <span class="capsule-num">#${slotNum}</span>
          </div>
          <div class="capsule-body">
            <span class="capsule-icon empty-icon">➕</span>
            <span class="capsule-name empty-name">Vide</span>
          </div>
          <div class="capsule-footer">
            <span class="capsule-slot-hint">Disponible</span>
          </div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// RENDU DE LA COLLECTION DES TAUNTS POSSÉDÉS
// -------------------------------------------------------------------------
function renderOwnedTauntsHtml(): string {
  if (state.ownedTaunts.length === 0) {
    return `
      <div class="locker-empty-state">
        <span class="empty-icon">📢</span>
        <p>Vous ne possédez aucun taunt pour le moment.</p>
        <button type="button" class="btn-goto-shop" id="btn-goto-shop-from-taunts">Visiter la Boutique</button>
      </div>
    `;
  }

  return state.ownedTaunts
    .map((taunt) => {
      const isPlaying = state.currentlyPlayingTauntId === taunt.id;
      // Vérifier si le taunt est équipé dans un slot
      const equippedSlotIndex = state.equippedSlots.findIndex(
        (s) => s !== null && s.tauntId === taunt.numericId
      );
      const isEquipped = equippedSlotIndex !== -1;

      let actionBtnHtml = '';
      if (isEquipped) {
        actionBtnHtml = `
          <button type="button" class="locker-action-btn btn-unequip-taunt" data-unequip-taunt-id="${taunt.numericId}">
            Retirer (Slot #${equippedSlotIndex + 1})
          </button>
        `;
      } else {
        const targetText =
          state.selectedSlotIndex !== null
            ? `Équiper sur Slot #${state.selectedSlotIndex + 1}`
            : 'Équiper';
        actionBtnHtml = `
          <button type="button" class="locker-action-btn btn-equip-taunt ${state.selectedSlotIndex !== null ? 'is-targeted' : ''}"
                  data-equip-taunt-id="${taunt.numericId}">
            ${targetText}
          </button>
        `;
      }

      return `
        <div class="locker-item-tile ${isEquipped ? 'item-equipped' : ''}"
             data-taunt-id="${taunt.numericId}"
             draggable="true"
             title="Glissez vers un slot de la roue ou cliquez sur Équiper">
          <div class="item-tile-top">
            ${
              isEquipped
                ? `<span class="item-badge equipped-badge">✓ SLOT #${equippedSlotIndex + 1}</span>`
                : `<span class="item-badge owned-badge">DISPONIBLE</span>`
            }
            <div class="item-tile-actions">
              <span class="drag-handle-hint" title="Glisser vers un slot">⠿</span>
              <button type="button" class="item-audio-btn ${isPlaying ? 'playing' : ''}"
                      data-audio-taunt-id="${taunt.id}"
                      data-audio-path="${taunt.assetPath || ''}"
                      title="Écouter l'extrait sonore">
                ${isPlaying ? '🔊' : '▶'}
              </button>
            </div>
          </div>

          <div class="item-tile-center">
            <span class="item-hero-icon">${taunt.icon}</span>
            <h4 class="item-title">${taunt.name}</h4>
            <span class="item-desc">${taunt.description || 'Taunt provocateur'}</span>
          </div>

          <div class="item-tile-bottom">
            <div class="item-meta">
              <span class="meta-cd">⏱ Rechargement : ${taunt.cooldown ?? 5}s</span>
            </div>
            ${actionBtnHtml}
          </div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// RENDU DES CLASSES DE CHASSEURS
// -------------------------------------------------------------------------
function renderOwnedClassesHtml(): string {
  if (state.ownedClasses.length === 0) {
    return `
      <div class="locker-empty-state">
        <span class="empty-icon">🎯</span>
        <p>Aucune classe de chasseur débloquée.</p>
        <button type="button" class="btn-goto-shop" id="btn-goto-shop-from-classes">Visiter la Boutique</button>
      </div>
    `;
  }

  return state.ownedClasses
    .map((cls) => {
      const isActive = cls.numericId === state.activeClassId;
      const hp = cls.health || 100;
      const speed = cls.speed || 'Standard';

      return `
        <div class="locker-class-card ${isActive ? 'card-active-class' : ''}" data-class-id="${cls.numericId}">
          <div class="class-card-header">
            ${
              isActive
                ? `<span class="class-badge active-badge">★ CLASSE ACTIVE</span>`
                : `<span class="class-badge owned-badge">DÉBLOQUÉE</span>`
            }
            <span class="class-hp-tag">${hp} PV</span>
          </div>

          <div class="class-card-visual">
            <div class="class-avatar-circle">
              <span class="class-avatar-icon">${cls.icon}</span>
            </div>
            <h3 class="class-name">${cls.name}</h3>
            <span class="class-role">${cls.role || 'Traqueur tactique'}</span>
          </div>

          <div class="class-specs-panel">
            <div class="spec-row">
              <span class="spec-name">Points de vie</span>
              <div class="spec-bar-wrapper">
                <div class="spec-bar-fill" style="width: ${Math.min(100, (hp / 160) * 100)}%;"></div>
              </div>
              <strong class="spec-val">${hp} PV</strong>
            </div>
            <div class="spec-row">
              <span class="spec-name">Mobilité</span>
              <strong class="spec-val">${speed}</strong>
            </div>
          </div>

          <p class="class-description">${cls.description || 'Classe spécialisée pour débusquer les Props.'}</p>

          <div class="class-card-footer">
            ${
              isActive
                ? `<button type="button" class="locker-action-btn btn-class-current" disabled>✓ ÉQUIPÉE</button>`
                : `<button type="button" class="locker-action-btn btn-equip-class" data-select-class-id="${cls.numericId}">
                    ÉQUIPER CETTE CLASSE
                   </button>`
            }
          </div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// RENDU DES ÉMOTES
// -------------------------------------------------------------------------
function renderOwnedEmotesHtml(): string {
  if (state.ownedEmotes.length === 0) {
    return `
      <div class="locker-empty-state">
        <span class="empty-icon">💃</span>
        <p>Aucune émote expressive disponible.</p>
      </div>
    `;
  }

  return state.ownedEmotes
    .map((emote) => {
      return `
        <div class="locker-emote-card" data-emote-id="${emote.id}">
          <div class="emote-card-header">
            <span class="item-badge owned-badge">ÉMOTE JOUEUR</span>
          </div>
          <div class="emote-visual">
            <span class="emote-big-icon">${emote.icon}</span>
            <h4 class="emote-name">${emote.name}</h4>
          </div>
          <p class="emote-desc">${emote.description || 'Danse ou provocation de victoire.'}</p>
          <div class="emote-footer">
            <span class="emote-active-tag">✓ Toujours active en jeu</span>
          </div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// ACTUALISATION DES VUES D'ONGLETS
// -------------------------------------------------------------------------
function renderTauntsTab(): void {
  const capsulesContainer = document.getElementById('locker-wheel-capsules');
  if (capsulesContainer) {
    capsulesContainer.innerHTML = renderWheelSlotsHtml();
  }

  const showcaseContainer = document.getElementById('locker-taunts-showcase');
  if (showcaseContainer) {
    showcaseContainer.innerHTML = renderOwnedTauntsHtml();
  }

  const helperText = document.getElementById('locker-wheel-helper');
  if (helperText) {
    if (state.selectedSlotIndex !== null) {
      helperText.innerHTML = `<strong class="gold-highlight">Slot #${state.selectedSlotIndex + 1} ciblé</strong> — Cliquez sur « Équiper » d'un taunt ou glissez-le directement.`;
    } else {
      helperText.textContent = "Glissez vos répliques sur un slot de la roue, ou cliquez sur un slot pour le cibler.";
    }
  }

  const badgeEquipped = document.getElementById('badge-locker-taunts');
  if (badgeEquipped) {
    const count = state.equippedSlots.filter((s) => s !== null).length;
    badgeEquipped.textContent = `${count}/5 équipés`;
  }
}

function renderClassesTab(): void {
  const container = document.getElementById('locker-classes-container');
  if (container) {
    container.innerHTML = renderOwnedClassesHtml();
  }

  const badgeClasses = document.getElementById('badge-locker-classes');
  if (badgeClasses) {
    badgeClasses.textContent = `${state.ownedClasses.length} débloquée(s)`;
  }
}

function renderEmotesTab(): void {
  const container = document.getElementById('locker-emotes-container');
  if (container) {
    container.innerHTML = renderOwnedEmotesHtml();
  }
}

function updateBalanceDisplay(): void {
  const balanceDisplay = document.getElementById('locker-balance-amount');
  if (balanceDisplay) {
    balanceDisplay.textContent = String(state.balance);
  }
}

// -------------------------------------------------------------------------
// ACTIONS SUR LES SLOTS (SAVE, CLEAR, EQUIP)
// -------------------------------------------------------------------------
async function saveTauntSlotsToServer(slots: (number | null)[]): Promise<void> {
  try {
    const res = await updateTauntSlots(slots);
    if (res.success && res.equippedTauntSlots) {
      state.equippedSlots = res.equippedTauntSlots;
      state.selectedSlotIndex = null;
      renderTauntsTab();
      showToast('Configuration de la roue sauvegardée !');
    }
  } catch (err: any) {
    console.error('[Casier] Erreur sauvegarde slots :', err);
    showToast(err.message || 'Erreur lors de la sauvegarde de la roue.');
  }
}

async function handleEquipTaunt(numericTauntId: number, targetSlotIndex?: number): Promise<void> {
  const currentSlotIds: (number | null)[] = state.equippedSlots.map((s) => (s ? s.tauntId : null));

  // Si le taunt est déjà présent dans un autre slot, le retirer de son ancien slot
  const existingIndex = currentSlotIds.indexOf(numericTauntId);
  if (existingIndex !== -1) {
    currentSlotIds[existingIndex] = null;
  }

  let slotIndexToUse: number;
  if (targetSlotIndex !== undefined && targetSlotIndex >= 0 && targetSlotIndex < 5) {
    slotIndexToUse = targetSlotIndex;
  } else if (state.selectedSlotIndex !== null) {
    slotIndexToUse = state.selectedSlotIndex;
  } else {
    // Premier emplacement vide disponible
    const firstEmpty = currentSlotIds.indexOf(null);
    if (firstEmpty !== -1) {
      slotIndexToUse = firstEmpty;
    } else {
      // Si tous les slots sont pleins, remplacer le slot 1 par défaut
      slotIndexToUse = 0;
    }
  }

  currentSlotIds[slotIndexToUse] = numericTauntId;
  await saveTauntSlotsToServer(currentSlotIds);
}

async function handleClearSlot(slotIndex: number): Promise<void> {
  const currentSlotIds: (number | null)[] = state.equippedSlots.map((s) => (s ? s.tauntId : null));
  currentSlotIds[slotIndex] = null;
  await saveTauntSlotsToServer(currentSlotIds);
}

async function handleSelectClass(classId: number): Promise<void> {
  try {
    const res = await selectActiveClass(classId);
    if (res.success) {
      state.activeClassId = classId;
      renderClassesTab();
      showToast('Classe de chasseur équipée avec succès !');
    }
  } catch (err: any) {
    console.error('[Casier] Erreur sélection classe :', err);
    showToast(err.message || 'Erreur lors de l’équipement de la classe.');
  }
}

// -------------------------------------------------------------------------
// RENDU HTML DU CASIER
// -------------------------------------------------------------------------
export function renderLocker(): string {
  return `
    <!-- Vue Casier & Équipement -->
    <div id="view-locker" class="view modal-view locker-modal hidden">
      <header class="local-top-bar">
        <div class="local-top-inner">
          <div class="local-top-left">
            <button type="button" class="local-back-btn" id="btn-back-main-from-locker-top">
              ← RETOUR
            </button>
          </div>

          <h1 class="local-brand-title">
            <span class="purple-text">CASIER</span>
            <span class="stats-header-sep">&amp;</span>
            <span class="blue-text">ÉQUIPEMENT</span>
          </h1>

          <div class="local-top-right">
            <div class="profile-balance-widget" id="locker-coins-display" title="Votre solde de pièces d'or">
              ${COIN_ICON_HTML}
              <div class="balance-text-group">
                <span class="balance-amount" id="locker-balance-amount">0</span>
                <span class="balance-label">pièces</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- Toast contextuel pour retours d'actions -->
      <div class="locker-toast" id="locker-toast" role="status" aria-live="polite"></div>

      <div class="locker-scroll-container">
        <!-- Barre d'onglets du Casier -->
        <div class="inventory-tabs-bar locker-tabs-bar">
          <button type="button" class="inventory-tab-btn active" data-locker-tab="taunts">
            <span>🔊 ROUE DES TAUNTS (5 SLOTS)</span>
            <span class="tab-badge" id="badge-locker-taunts">0/5 équipés</span>
          </button>
          <button type="button" class="inventory-tab-btn" data-locker-tab="classes">
            <span>🎯 CLASSES CHASSEURS</span>
            <span class="tab-badge" id="badge-locker-classes">0 débloquée(s)</span>
          </button>
          <button type="button" class="inventory-tab-btn" data-locker-tab="emotes">
            <span>💃 ÉMOTES JOUEUR</span>
            <span class="tab-badge">1 active</span>
          </button>
        </div>

        <!-- 1. Onglet Roue des Taunts -->
        <div class="locker-tab-content active" id="locker-content-taunts">
          <div class="taunt-hud-section locker-hud-box">
            <div class="hud-header">
              <div class="hud-title-wrap">
                <span class="hud-title">ROUE DES PROVOCATIONS EN JEU</span>
                <span class="hud-helper-text" id="locker-wheel-helper">
                  Glissez vos répliques sur un slot de la roue, ou cliquez sur un slot pour le cibler.
                </span>
              </div>
              <button type="button" class="btn-cancel-slot-target" id="btn-cancel-locker-slot-target" style="display: none;">
                Annuler sélection
              </button>
            </div>

            <div class="wheel-capsules-grid" id="locker-wheel-capsules">
              ${renderWheelSlotsHtml()}
            </div>
          </div>

          <div class="taunts-showcase-section">
            <div class="showcase-section-header">
              <div class="heading-group">
                <h3 class="section-heading">RÉPLIQUES POSSÉDÉES</h3>
                <span class="section-subtext">Glissez une réplique vers la roue ou cliquez sur « Équiper »</span>
              </div>
              <button type="button" class="btn-open-shop-pill" id="btn-open-shop-from-taunts">
                + Obtenir d'autres taunts en Boutique
              </button>
            </div>

            <div class="taunts-showcase-grid" id="locker-taunts-showcase">
              <!-- Rempli dynamiquement -->
            </div>
          </div>
        </div>

        <!-- 2. Onglet Classes Chasseurs -->
        <div class="locker-tab-content hidden" id="locker-content-classes">
          <div class="classes-showcase-section">
            <div class="showcase-section-header">
              <div class="heading-group">
                <h3 class="section-heading">ARMURERIE DES CLASSES DE TRAQUEURS</h3>
                <span class="section-subtext">Sélectionnez la classe que vous incarnerez lors de vos parties Chasseur</span>
              </div>
              <button type="button" class="btn-open-shop-pill" id="btn-open-shop-from-classes">
                + Débloquer de nouvelles classes
              </button>
            </div>

            <div class="classes-showcase-grid" id="locker-classes-container">
              <!-- Rempli dynamiquement -->
            </div>
          </div>
        </div>

        <!-- 3. Onglet Émotes -->
        <div class="locker-tab-content hidden" id="locker-content-emotes">
          <div class="emotes-showcase-section">
            <div class="showcase-section-header">
              <div class="heading-group">
                <h3 class="section-heading">ÉMOTES EXPRESSIVES</h3>
                <span class="section-subtext">Ces animations s'activent automatiquement pour fêter une victoire ou narguer les adversaires</span>
              </div>
            </div>

            <div class="emotes-showcase-grid" id="locker-emotes-container">
              <!-- Rempli dynamiquement -->
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// -------------------------------------------------------------------------
// INITIALISATION ET ÉVÉNEMENTS DU CASIER
// -------------------------------------------------------------------------
export async function loadLockerData(): Promise<void> {
  const session = getSession();
  if (!session) {
    state.balance = 0;
    state.equippedSlots = [null, null, null, null, null];
    state.ownedTaunts = [];
    state.ownedClasses = [];
    state.ownedEmotes = [];
    updateBalanceDisplay();
    renderTauntsTab();
    renderClassesTab();
    renderEmotesTab();
    return;
  }

  state.isLoading = true;
  try {
    const data = await fetchLockerOverview();
    if (data.success) {
      state.balance = data.balance;
      state.equippedSlots = data.equippedTauntSlots;
      state.ownedTaunts = data.ownedTaunts;
      state.ownedClasses = data.ownedClasses;
      state.activeClassId = data.activeClassId;
      state.ownedEmotes = data.ownedEmotes;

      updateBalanceDisplay();
      renderTauntsTab();
      renderClassesTab();
      renderEmotesTab();
    }
  } catch (err: any) {
    console.error('[Casier] Erreur chargement overview :', err);
    showToast(err.message || 'Impossible de charger le casier.');
  } finally {
    state.isLoading = false;
  }
}

export function initLocker(): void {
  const viewMain = document.getElementById('view-main');
  const viewLocker = document.getElementById('view-locker');
  const viewShop = document.getElementById('view-shop');
  const btnBackTop = document.getElementById('btn-back-main-from-locker-top');

  // Navigation retour au menu
  if (btnBackTop) {
    btnBackTop.addEventListener('click', () => {
      if (currentAudioInstance) {
        currentAudioInstance.pause();
        currentAudioInstance = null;
      }
      switchView(viewLocker, viewMain);
    });
  }

  // Passerelles directes vers la Boutique
  const bindShopRedirect = (id: string) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', () => {
        if (currentAudioInstance) {
          currentAudioInstance.pause();
          currentAudioInstance = null;
        }
        if (viewShop) {
          switchView(viewLocker, viewShop);
        }
      });
    }
  };

  bindShopRedirect('btn-open-shop-from-taunts');
  bindShopRedirect('btn-open-shop-from-classes');

  // Gestion des onglets du Casier
  const tabButtons = document.querySelectorAll<HTMLButtonElement>('[data-locker-tab]');
  tabButtons.forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const targetTab = tabBtn.getAttribute('data-locker-tab') as 'taunts' | 'classes' | 'emotes';
      if (!targetTab) return;

      state.activeTab = targetTab;
      tabButtons.forEach((b) => b.classList.remove('active'));
      tabBtn.classList.add('active');

      const allTabs = document.querySelectorAll('.locker-tab-content');
      allTabs.forEach((tabContent) => {
        tabContent.classList.add('hidden');
        tabContent.classList.remove('active');
      });

      const activeContent = document.getElementById(`locker-content-${targetTab}`);
      if (activeContent) {
        activeContent.classList.remove('hidden');
        activeContent.classList.add('active');
      }
    });
  });

  // Annuler la sélection de slot
  const btnCancelTarget = document.getElementById('btn-cancel-locker-slot-target');
  if (btnCancelTarget) {
    btnCancelTarget.addEventListener('click', () => {
      state.selectedSlotIndex = null;
      btnCancelTarget.style.display = 'none';
      renderTauntsTab();
    });
  }

  // Délégation globale sur la vue Casier
  if (viewLocker) {
    viewLocker.addEventListener('click', (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      // 1. Bouton passerelle vers la boutique
      if (target.id === 'btn-goto-shop-from-taunts' || target.id === 'btn-goto-shop-from-classes') {
        if (viewShop) switchView(viewLocker, viewShop);
        return;
      }

      // 2. Vider un slot (croix ✕)
      const clearBtn = target.closest<HTMLElement>('[data-clear-slot]');
      if (clearBtn) {
        event.stopPropagation();
        const slotIdx = Number(clearBtn.getAttribute('data-clear-slot'));
        if (!Number.isNaN(slotIdx)) {
          void handleClearSlot(slotIdx);
        }
        return;
      }

      // 3. Écouter un audio
      const audioBtn = target.closest<HTMLElement>('[data-audio-taunt-id]');
      if (audioBtn) {
        event.stopPropagation();
        const tauntIdStr = audioBtn.getAttribute('data-audio-taunt-id') || '';
        const audioPath = audioBtn.getAttribute('data-audio-path') || '';
        playTauntAudio(tauntIdStr, audioPath);
        return;
      }

      // 4. Retirer un taunt
      const unequipBtn = target.closest<HTMLElement>('[data-unequip-taunt-id]');
      if (unequipBtn) {
        event.stopPropagation();
        const tauntId = Number(unequipBtn.getAttribute('data-unequip-taunt-id'));
        const slotIdx = state.equippedSlots.findIndex((s) => s !== null && s.tauntId === tauntId);
        if (slotIdx !== -1) {
          void handleClearSlot(slotIdx);
        }
        return;
      }

      // 5. Équiper un taunt
      const equipBtn = target.closest<HTMLElement>('[data-equip-taunt-id]');
      if (equipBtn) {
        event.stopPropagation();
        const tauntId = Number(equipBtn.getAttribute('data-equip-taunt-id'));
        if (!Number.isNaN(tauntId)) {
          void handleEquipTaunt(tauntId);
        }
        return;
      }

      // 6. Clic sur une capsule pour la désigner comme cible
      const capsule = target.closest<HTMLElement>('.locker-wheel-capsule');
      if (capsule) {
        const slotIdx = Number(capsule.getAttribute('data-slot-index'));
        if (!Number.isNaN(slotIdx)) {
          if (state.selectedSlotIndex === slotIdx) {
            state.selectedSlotIndex = null;
          } else {
            state.selectedSlotIndex = slotIdx;
          }
          if (btnCancelTarget) {
            btnCancelTarget.style.display = state.selectedSlotIndex !== null ? 'inline-block' : 'none';
          }
          renderTauntsTab();
        }
        return;
      }

      // 7. Équiper une classe de chasseur
      const selectClassBtn = target.closest<HTMLElement>('[data-select-class-id]');
      if (selectClassBtn) {
        event.stopPropagation();
        const classId = Number(selectClassBtn.getAttribute('data-select-class-id'));
        if (!Number.isNaN(classId)) {
          void handleSelectClass(classId);
        }
        return;
      }
    });

    // -----------------------------------------------------------------------
    // DRAG AND DROP POUR LA ROUE DES TAUNTS
    // -----------------------------------------------------------------------
    viewLocker.addEventListener('dragstart', (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const capsule = target.closest<HTMLElement>('.locker-wheel-capsule.slot-filled');
      if (capsule) {
        const slotIdx = Number(capsule.getAttribute('data-slot-index'));
        const tauntId = Number(capsule.getAttribute('data-taunt-id'));
        draggedFromSlotIndex = slotIdx;
        draggedTauntId = tauntId;
        if (event.dataTransfer) {
          event.dataTransfer.setData('text/plain', String(tauntId));
          event.dataTransfer.effectAllowed = 'move';
        }
        capsule.classList.add('is-dragging');
        return;
      }

      const tile = target.closest<HTMLElement>('.locker-item-tile');
      if (tile) {
        const tauntId = Number(tile.getAttribute('data-taunt-id'));
        draggedFromSlotIndex = null;
        draggedTauntId = tauntId;
        if (event.dataTransfer) {
          event.dataTransfer.setData('text/plain', String(tauntId));
          event.dataTransfer.effectAllowed = 'copyMove';
        }
        tile.classList.add('is-dragging');
      }
    });

    viewLocker.addEventListener('dragend', () => {
      draggedTauntId = null;
      draggedFromSlotIndex = null;
      document.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
      document.querySelectorAll('.drag-over-target').forEach((el) => el.classList.remove('drag-over-target'));
    });

    viewLocker.addEventListener('dragover', (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      const capsule = target?.closest<HTMLElement>('.locker-wheel-capsule');
      if (capsule) {
        event.preventDefault();
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = 'move';
        }
        capsule.classList.add('drag-over-target');
      }
    });

    viewLocker.addEventListener('dragleave', (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      const capsule = target?.closest<HTMLElement>('.locker-wheel-capsule');
      if (capsule) {
        capsule.classList.remove('drag-over-target');
      }
    });

    viewLocker.addEventListener('drop', (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      const capsule = target?.closest<HTMLElement>('.locker-wheel-capsule');
      if (!capsule) return;

      event.preventDefault();
      capsule.classList.remove('drag-over-target');

      const targetSlotIndex = Number(capsule.getAttribute('data-slot-index'));
      if (Number.isNaN(targetSlotIndex) || draggedTauntId === null) return;

      const currentSlotIds: (number | null)[] = state.equippedSlots.map((s) => (s ? s.tauntId : null));

      if (draggedFromSlotIndex !== null) {
        // Swap ou déplacement entre slots
        const temp = currentSlotIds[targetSlotIndex];
        currentSlotIds[targetSlotIndex] = draggedTauntId;
        currentSlotIds[draggedFromSlotIndex] = temp;
      } else {
        // Glissé depuis la vitrine
        // Si déjà dans un autre slot, le retirer de l'ancien
        const oldIndex = currentSlotIds.indexOf(draggedTauntId);
        if (oldIndex !== -1) {
          currentSlotIds[oldIndex] = null;
        }
        currentSlotIds[targetSlotIndex] = draggedTauntId;
      }

      void saveTauntSlotsToServer(currentSlotIds);
    });
  }

  // Rechargement sur authentification
  onAuthChange(() => {
    void loadLockerData();
  });

  // Rechargement quand la vue s'ouvre
  if (viewLocker) {
    const observer = new MutationObserver(() => {
      if (viewLocker.classList.contains('active') && !viewLocker.classList.contains('hidden')) {
        void loadLockerData();
      }
    });
    observer.observe(viewLocker, { attributes: true, attributeFilter: ['class'] });
  }

  void loadLockerData();
}
