import { switchView } from './viewManager';
import {
  fetchLockerOverview,
  updateTauntSlots,
  selectActiveClass
} from '../services/lockerService';
import { getSession, onAuthChange } from '../services/authService';
import type { EquippedTauntSlot, ShopItem } from '@prop-hunt/shared';
import { CharacterPodium } from './characterPodium';

const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="🪙" />';

interface LockerState {
  balance: number;
  activeTab: 'all' | 'classes' | 'taunts' | 'emotes';
  equippedSlots: (EquippedTauntSlot | null)[]; // 5 slots
  ownedTaunts: ShopItem[];
  ownedClasses: ShopItem[];
  activeClassId: number;
  ownedEmotes: ShopItem[];
  selectedSlotIndex: number | null; // Slot cible pour clic
  currentlyPlayingTauntId: string | null;
  notificationMessage: string | null;
  isLoading: boolean;
  selectedPreviewItem: ShopItem | null;
}

const state: LockerState = {
  balance: 0,
  activeTab: 'all',
  equippedSlots: [null, null, null, null, null],
  ownedTaunts: [],
  ownedClasses: [],
  activeClassId: 1,
  ownedEmotes: [],
  selectedSlotIndex: null,
  currentlyPlayingTauntId: null,
  notificationMessage: null,
  isLoading: false,
  selectedPreviewItem: null
};

let podiumInstance: CharacterPodium | null = null;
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

function playTauntAudio(idStr: string, audioPath?: string, tauntName?: string): void {
  try {
    if (currentAudioInstance) {
      currentAudioInstance.pause();
      currentAudioInstance.currentTime = 0;
    }

    if (state.currentlyPlayingTauntId === idStr) {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsCollection();
      return;
    }

    if (!audioPath) {
      showToast('Aucun fichier audio disponible pour ce taunt.');
      return;
    }

    state.currentlyPlayingTauntId = idStr;
    const audio = new Audio(audioPath);
    currentAudioInstance = audio;

    // Déclencher la bulle de dialogue sur le podium du personnage
    if (podiumInstance && tauntName) {
      podiumInstance.triggerTauntSpeech(`📢 ${tauntName} !`);
    }

    audio.onended = () => {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsCollection();
    };

    audio.onerror = () => {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsCollection();
    };

    audio.play().catch((err) => {
      console.warn('Lecture audio bloquée :', err);
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      renderTauntsCollection();
    });

    renderTauntsCollection();
  } catch (err) {
    console.warn('Erreur lecture audio :', err);
    state.currentlyPlayingTauntId = null;
    currentAudioInstance = null;
    renderTauntsCollection();
  }
}

// -------------------------------------------------------------------------
// RENDU DU HUD DES 5 SLOTS STYLE FORTNITE LOCKER
// -------------------------------------------------------------------------
function renderWheelSlotsHtml(): string {
  return state.equippedSlots
    .map((slotData, index) => {
      const slotNum = index + 1;
      const isSelected = state.selectedSlotIndex === index;

      if (slotData) {
        return `
          <div class="fn-slot-tile slot-filled is-draggable ${isSelected ? 'is-target' : ''}"
               data-slot-index="${index}"
               data-taunt-id="${slotData.tauntId}"
               draggable="true"
               title="Slot #${slotNum} : ${slotData.displayName} (Glissez pour réorganiser ou cliquez)">
            <div class="fn-slot-badge">#${slotNum}</div>
            <button type="button" class="fn-slot-clear-btn" data-clear-slot="${index}" title="Retirer du slot #${slotNum}">✕</button>
            <div class="fn-slot-icon">${slotData.icon}</div>
            <div class="fn-slot-name">${slotData.displayName}</div>
            <div class="fn-slot-meta">⏱ ${slotData.cooldown}s</div>
          </div>
        `;
      }

      return `
        <div class="fn-slot-tile slot-empty ${isSelected ? 'is-target' : ''}"
             data-slot-index="${index}"
             title="Slot #${slotNum} : Emplacement libre (Cliquez pour désigner ou glissez une réplique)">
          <div class="fn-slot-badge">#${slotNum}</div>
          <div class="fn-slot-icon empty-icon">➕</div>
          <div class="fn-slot-name empty-label">Libre</div>
          <div class="fn-slot-meta empty-sub">Cliquer pour lier</div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// RENDU DES CLASSES DE CHASSEURS
// -------------------------------------------------------------------------
function renderClassesCollection(): void {
  const container = document.getElementById('locker-classes-grid');
  if (!container) return;

  if (state.ownedClasses.length === 0) {
    container.innerHTML = `
      <div class="locker-empty-state">
        <span class="empty-icon">🎯</span>
        <p>Aucune classe de chasseur débloquée.</p>
        <button type="button" class="btn-goto-shop" id="btn-goto-shop-from-classes">Visiter la Boutique</button>
      </div>
    `;
    return;
  }

  container.innerHTML = state.ownedClasses
    .map((cls) => {
      const isActive = cls.numericId === state.activeClassId;
      const hp = cls.health || 100;
      const speed = cls.speed || 'Standard';
      const rarityLabel = cls.numericId === 2 ? 'LÉGENDAIRE' : 'RARE';
      const rarityClass = cls.numericId === 2 ? 'rarity-legendary' : 'rarity-rare';

      return `
        <div class="fn-card-tile ${rarityClass} ${isActive ? 'is-equipped' : ''}"
             data-class-id="${cls.numericId}"
             data-class-name="${cls.name}">
          <div class="fn-card-top">
            <span class="fn-rarity-tag">${rarityLabel}</span>
            <span class="fn-card-hp">${hp} PV</span>
          </div>

          <div class="fn-card-center">
            <div class="fn-hero-avatar-wrap">
              <span class="fn-avatar-icon">${cls.icon}</span>
            </div>
            <h4 class="fn-card-title">${cls.name}</h4>
            <span class="fn-card-subtitle">${cls.role || 'Chasseur de Props'}</span>
          </div>

          <div class="fn-card-specs">
            <div class="fn-spec-row">
              <span>Mobilité :</span>
              <strong>${speed}</strong>
            </div>
          </div>

          <div class="fn-card-bottom">
            ${
              isActive
                ? `<button type="button" class="fn-btn-action btn-active" disabled>✓ ÉQUIPÉE</button>`
                : `<button type="button" class="fn-btn-action btn-equip-class" data-select-class-id="${cls.numericId}">
                    ÉQUIPER
                   </button>`
            }
          </div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// RENDU DE LA COLLECTION DES TAUNTS
// -------------------------------------------------------------------------
function renderTauntsCollection(): void {
  const container = document.getElementById('locker-taunts-grid');
  if (!container) return;

  if (state.ownedTaunts.length === 0) {
    container.innerHTML = `
      <div class="locker-empty-state">
        <span class="empty-icon">📢</span>
        <p>Vous ne possédez aucun taunt pour le moment.</p>
        <button type="button" class="btn-goto-shop" id="btn-goto-shop-from-taunts">Visiter la Boutique</button>
      </div>
    `;
    return;
  }

  container.innerHTML = state.ownedTaunts
    .map((taunt) => {
      const isPlaying = state.currentlyPlayingTauntId === taunt.id;
      const equippedSlotIndex = state.equippedSlots.findIndex(
        (s) => s !== null && s.tauntId === taunt.numericId
      );
      const isEquipped = equippedSlotIndex !== -1;

      let actionBtnHtml = '';
      if (isEquipped) {
        actionBtnHtml = `
          <button type="button" class="fn-btn-action btn-unequip-taunt" data-unequip-taunt-id="${taunt.numericId}">
            Retirer (Slot #${equippedSlotIndex + 1})
          </button>
        `;
      } else {
        const targetText =
          state.selectedSlotIndex !== null
            ? `Placer sur #${state.selectedSlotIndex + 1}`
            : 'Équiper';
        actionBtnHtml = `
          <button type="button" class="fn-btn-action btn-equip-taunt ${state.selectedSlotIndex !== null ? 'is-targeted' : ''}"
                  data-equip-taunt-id="${taunt.numericId}">
            ${targetText}
          </button>
        `;
      }

      return `
        <div class="fn-card-tile rarity-uncommon ${isEquipped ? 'is-equipped' : ''}"
             data-taunt-id="${taunt.numericId}"
             data-taunt-name="${taunt.name}"
             draggable="true"
             title="Glissez vers un slot de la roue ou cliquez pour écouter/équiper">
          <div class="fn-card-top">
            <span class="fn-rarity-tag">${isEquipped ? `SLOT #${equippedSlotIndex + 1}` : 'TAUNT'}</span>
            <button type="button" class="fn-audio-pill ${isPlaying ? 'playing' : ''}"
                    data-audio-taunt-id="${taunt.id}"
                    data-audio-path="${taunt.assetPath || ''}"
                    data-taunt-name="${taunt.name}"
                    title="Écouter le son">
              ${isPlaying ? '🔊' : '▶'}
            </button>
          </div>

          <div class="fn-card-center">
            <span class="fn-hero-icon">${taunt.icon}</span>
            <h4 class="fn-card-title">${taunt.name}</h4>
            <span class="fn-card-subtitle">Recharge : ${taunt.cooldown ?? 5}s</span>
          </div>

          <div class="fn-card-bottom">
            ${actionBtnHtml}
          </div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// RENDU DES ÉMOTES
// -------------------------------------------------------------------------
function renderEmotesCollection(): void {
  const container = document.getElementById('locker-emotes-grid');
  if (!container) return;

  if (state.ownedEmotes.length === 0) {
    container.innerHTML = `
      <div class="locker-empty-state">
        <span class="empty-icon">💃</span>
        <p>Aucune émote expressive disponible.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = state.ownedEmotes
    .map((emote) => {
      return `
        <div class="fn-card-tile rarity-epic" data-emote-key="${emote.id.replace('emote_', '')}">
          <div class="fn-card-top">
            <span class="fn-rarity-tag">ÉMOTE</span>
            <span class="fn-card-tag-sub">DANSE</span>
          </div>

          <div class="fn-card-center">
            <span class="fn-hero-icon">${emote.icon}</span>
            <h4 class="fn-card-title">${emote.name}</h4>
            <span class="fn-card-subtitle">Animation en jeu</span>
          </div>

          <div class="fn-card-bottom">
            <button type="button" class="fn-btn-action btn-preview-emote" data-emote-key="${emote.id.replace('emote_', '')}">
              ▶ DANSER SUR LE PODIUM
            </button>
          </div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// ACTUALISATION GLOBALE
// -------------------------------------------------------------------------
function updateWheelUI(): void {
  const container = document.getElementById('locker-fn-wheel-grid');
  if (container) {
    container.innerHTML = renderWheelSlotsHtml();
  }

  const helperText = document.getElementById('locker-wheel-helper');
  if (helperText) {
    if (state.selectedSlotIndex !== null) {
      helperText.innerHTML = `<strong class="gold-highlight">Slot #${state.selectedSlotIndex + 1} sélectionné</strong> — Cliquez sur « Équiper » d'une réplique ou glissez-la directement.`;
    } else {
      helperText.textContent = 'Glissez une réplique sur un emplacement ou cliquez sur un slot pour le sélectionner.';
    }
  }

  const cancelBtn = document.getElementById('btn-cancel-locker-slot-target');
  if (cancelBtn) {
    cancelBtn.style.display = state.selectedSlotIndex !== null ? 'inline-block' : 'none';
  }
}

function updateHeroPodiumInfo(): void {
  const currentClass = state.ownedClasses.find((c) => c.numericId === state.activeClassId);
  const skinNameEl = document.getElementById('podium-skin-name');
  const skinRoleEl = document.getElementById('podium-skin-role');
  const skinRarityEl = document.getElementById('podium-skin-rarity');

  if (skinNameEl) {
    skinNameEl.textContent = currentClass ? currentClass.name.toUpperCase() : 'RECRUE SPÉCIALE';
  }
  if (skinRoleEl) {
    skinRoleEl.textContent = currentClass ? `${currentClass.health || 100} PV • ${currentClass.role || 'Chasseur standard'}` : '100 PV • Chasseur Agile';
  }
  if (skinRarityEl) {
    const isLegendary = state.activeClassId === 2;
    skinRarityEl.textContent = isLegendary ? 'TENUE LÉGENDAIRE' : 'TENUE RARE';
    skinRarityEl.className = `podium-skin-rarity ${isLegendary ? 'rarity-legendary' : 'rarity-rare'}`;
  }

  if (podiumInstance) {
    podiumInstance.setClass(state.activeClassId);
  }
}

function updateBalanceDisplay(): void {
  const balanceDisplay = document.getElementById('locker-balance-amount');
  if (balanceDisplay) {
    balanceDisplay.textContent = String(state.balance);
  }
}

// -------------------------------------------------------------------------
// ACTIONS SUR LES SLOTS
// -------------------------------------------------------------------------
async function saveTauntSlotsToServer(slots: (number | null)[]): Promise<void> {
  try {
    const res = await updateTauntSlots(slots);
    if (res.success && res.equippedTauntSlots) {
      state.equippedSlots = res.equippedTauntSlots;
      state.selectedSlotIndex = null;
      updateWheelUI();
      renderTauntsCollection();
      showToast('Roue des taunts sauvegardée !');
    }
  } catch (err: any) {
    console.error('[Casier] Erreur sauvegarde slots :', err);
    showToast(err.message || 'Erreur lors de la sauvegarde de la roue.');
  }
}

async function handleEquipTaunt(numericTauntId: number, targetSlotIndex?: number): Promise<void> {
  const currentSlotIds: (number | null)[] = state.equippedSlots.map((s) => (s ? s.tauntId : null));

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
    const firstEmpty = currentSlotIds.indexOf(null);
    slotIndexToUse = firstEmpty !== -1 ? firstEmpty : 0;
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
      updateHeroPodiumInfo();
      renderClassesCollection();
      showToast('Classe de chasseur équipée avec succès !');
    }
  } catch (err: any) {
    console.error('[Casier] Erreur sélection classe :', err);
    showToast(err.message || 'Erreur équipement classe.');
  }
}

// -------------------------------------------------------------------------
// RENDU HTML DU CASIER STYLE FORTNITE
// -------------------------------------------------------------------------
export function renderLocker(): string {
  return `
    <!-- Vue Casier Style Fortnite (Podium Showcase 3D/2D à gauche + Grille de Loadout à droite) -->
    <div id="view-locker" class="view modal-view locker-modal fn-locker-view hidden">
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
            <div class="profile-balance-widget" id="locker-coins-display" title="Votre solde actuel de pièces">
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

      <!-- Corps Asymétrique Style Fortnite : Podium à Gauche + Loadout à Droite -->
      <div class="fn-locker-body">
        
        <!-- ========================================================
             ZONE GAUCHE : LE PODIUM FORTNITE DU CHASSEUR
             ======================================================== -->
        <aside class="fn-podium-showcase" aria-label="Aperçu du Chasseur">
          <div class="fn-podium-frame">
            <div class="podium-header-badge">
              <span class="podium-skin-rarity rarity-rare" id="podium-skin-rarity">TENUE RARE</span>
            </div>

            <!-- Canvas du Podium avec Piédestal et Animations en Direct -->
            <canvas id="locker-podium-canvas" class="fn-podium-canvas" width="340" height="420"></canvas>

            <!-- Description du Skin sous le Piédestal -->
            <div class="fn-podium-info-box">
              <h2 class="podium-skin-name" id="podium-skin-name">RECRUE SPÉCIALE</h2>
              <p class="podium-skin-role" id="podium-skin-role">100 PV • Chasseur Agile</p>
            </div>

            <!-- Contrôles interactifs du Podium (Tourner le skin, danser) -->
            <div class="fn-podium-controls">
              <button type="button" class="fn-podium-btn" id="btn-podium-flip" title="Changer d'orientation">
                🔄 PIVOTER
              </button>
              <button type="button" class="fn-podium-btn" id="btn-podium-dance" title="Déclencher la danse du Chasseur">
                💃 DANSER
              </button>
              <button type="button" class="fn-podium-btn" id="btn-podium-reset" title="Revenir en posture standard">
                🧍 POSTURE IDLE
              </button>
            </div>
          </div>
        </aside>

        <!-- ========================================================
             ZONE DROITE : LOADOUT & CASES FORTNITE
             ======================================================== -->
        <main class="fn-loadout-panel">
          <!-- Filtres de catégorie de Loadout -->
          <div class="fn-category-tabs">
            <button type="button" class="fn-cat-btn active" data-locker-section="all">
              TOUT LE CASIER
            </button>
            <button type="button" class="fn-cat-btn" data-locker-section="classes">
              🎯 TENUES & CLASSES
            </button>
            <button type="button" class="fn-cat-btn" data-locker-section="taunts">
              🔊 ROUE DES TAUNTS
            </button>
            <button type="button" class="fn-cat-btn" data-locker-section="emotes">
              💃 ÉMOTES & DANSES
            </button>
          </div>

          <div class="fn-loadout-scroll">
            
            <!-- SECTION 1 : LES 5 SLOTS DE LA ROUE (FORTNITE STYLE) -->
            <section class="fn-section-block" id="sec-locker-wheel">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">ROUE DES PROVOCATIONS EN JEU</h3>
                  <span class="fn-section-sub" id="locker-wheel-helper">
                    Glissez vos répliques sur un emplacement ou cliquez sur un slot pour le sélectionner.
                  </span>
                </div>
                <button type="button" class="btn-cancel-slot-target" id="btn-cancel-locker-slot-target" style="display: none;">
                  Annuler sélection
                </button>
              </div>

              <div class="fn-wheel-grid" id="locker-fn-wheel-grid">
                ${renderWheelSlotsHtml()}
              </div>
            </section>

            <!-- SECTION 2 : ARMURERIE DES CLASSES DE CHASSEUR -->
            <section class="fn-section-block" id="sec-locker-classes">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">TENUES DE CHASSEUR DÉBLOQUÉES</h3>
                  <span class="fn-section-sub">Cliquez sur une classe pour la prévisualiser sur le podium et l'équiper.</span>
                </div>
                <button type="button" class="btn-open-shop-pill" id="btn-open-shop-from-classes">
                  + Boutique : Débloquer d'autres tenues
                </button>
              </div>

              <div class="fn-cards-grid" id="locker-classes-grid">
                <!-- Rempli dynamiquement -->
              </div>
            </section>

            <!-- SECTION 3 : COLLECTION DES TAUNTS -->
            <section class="fn-section-block" id="sec-locker-taunts">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">RÉPLIQUES & PROVOCATIONS POSSÉDÉES</h3>
                  <span class="fn-section-sub">Glissez-déposez vers la roue ci-dessus ou cliquez sur « Équiper ».</span>
                </div>
                <button type="button" class="btn-open-shop-pill" id="btn-open-shop-from-taunts">
                  + Boutique : Obtenir des taunts
                </button>
              </div>

              <div class="fn-cards-grid" id="locker-taunts-grid">
                <!-- Rempli dynamiquement -->
              </div>
            </section>

            <!-- SECTION 4 : ÉMOTES EXPRESSIVES -->
            <section class="fn-section-block" id="sec-locker-emotes">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">ÉMOTES EXPRESSIVES</h3>
                  <span class="fn-section-sub">Cliquez sur une émote pour la jouer instantanément sur le podium !</span>
                </div>
              </div>

              <div class="fn-cards-grid" id="locker-emotes-grid">
                <!-- Rempli dynamiquement -->
              </div>
            </section>

          </div>
        </main>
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
    updateWheelUI();
    renderClassesCollection();
    renderTauntsCollection();
    renderEmotesCollection();
    updateHeroPodiumInfo();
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
      updateWheelUI();
      renderClassesCollection();
      renderTauntsCollection();
      renderEmotesCollection();
      updateHeroPodiumInfo();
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

  // Initialisation du Podium Canvas
  const canvas = document.getElementById('locker-podium-canvas') as HTMLCanvasElement | null;
  if (canvas) {
    podiumInstance = new CharacterPodium({
      canvas,
      initialClassId: state.activeClassId,
      initialFacing: 1,
      glowColor: state.activeClassId === 2 ? 'gold' : 'purple'
    });
    podiumInstance.start();
  }

  // Contrôles du Podium
  const btnFlip = document.getElementById('btn-podium-flip');
  if (btnFlip && podiumInstance) {
    btnFlip.addEventListener('click', () => podiumInstance?.toggleFacing());
  }

  const btnDance = document.getElementById('btn-podium-dance');
  if (btnDance && podiumInstance) {
    btnDance.addEventListener('click', () => podiumInstance?.setEmote('dance'));
  }

  const btnReset = document.getElementById('btn-podium-reset');
  if (btnReset && podiumInstance) {
    btnReset.addEventListener('click', () => podiumInstance?.setEmote(null));
  }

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

  // Passerelles vers la Boutique
  const bindShopRedirect = (id: string) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.addEventListener('click', () => {
        if (currentAudioInstance) {
          currentAudioInstance.pause();
          currentAudioInstance = null;
        }
        if (viewShop) switchView(viewLocker, viewShop);
      });
    }
  };
  bindShopRedirect('btn-open-shop-from-taunts');
  bindShopRedirect('btn-open-shop-from-classes');

  // Filtres d'affichage de sections
  const categoryBtns = document.querySelectorAll<HTMLButtonElement>('[data-locker-section]');
  categoryBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const secKey = btn.getAttribute('data-locker-section');
      categoryBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      const secWheel = document.getElementById('sec-locker-wheel');
      const secClasses = document.getElementById('sec-locker-classes');
      const secTaunts = document.getElementById('sec-locker-taunts');
      const secEmotes = document.getElementById('sec-locker-emotes');

      if (secKey === 'all') {
        if (secWheel) secWheel.style.display = 'block';
        if (secClasses) secClasses.style.display = 'block';
        if (secTaunts) secTaunts.style.display = 'block';
        if (secEmotes) secEmotes.style.display = 'block';
      } else if (secKey === 'classes') {
        if (secWheel) secWheel.style.display = 'none';
        if (secClasses) secClasses.style.display = 'block';
        if (secTaunts) secTaunts.style.display = 'none';
        if (secEmotes) secEmotes.style.display = 'none';
      } else if (secKey === 'taunts') {
        if (secWheel) secWheel.style.display = 'block';
        if (secClasses) secClasses.style.display = 'none';
        if (secTaunts) secTaunts.style.display = 'block';
        if (secEmotes) secEmotes.style.display = 'none';
      } else if (secKey === 'emotes') {
        if (secWheel) secWheel.style.display = 'none';
        if (secClasses) secClasses.style.display = 'none';
        if (secTaunts) secTaunts.style.display = 'none';
        if (secEmotes) secEmotes.style.display = 'block';
      }
    });
  });

  // Annuler sélection slot cible
  const btnCancelTarget = document.getElementById('btn-cancel-locker-slot-target');
  if (btnCancelTarget) {
    btnCancelTarget.addEventListener('click', () => {
      state.selectedSlotIndex = null;
      updateWheelUI();
      renderTauntsCollection();
    });
  }

  // Délégation de clics globale sur le Casier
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

      // 3. Audio Taunt
      const audioBtn = target.closest<HTMLElement>('[data-audio-taunt-id]');
      if (audioBtn) {
        event.stopPropagation();
        const tauntIdStr = audioBtn.getAttribute('data-audio-taunt-id') || '';
        const audioPath = audioBtn.getAttribute('data-audio-path') || '';
        const tauntName = audioBtn.getAttribute('data-taunt-name') || '';
        playTauntAudio(tauntIdStr, audioPath, tauntName);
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

      // 6. Clic sur une capsule de slot
      const capsule = target.closest<HTMLElement>('.fn-slot-tile');
      if (capsule) {
        const slotIdx = Number(capsule.getAttribute('data-slot-index'));
        if (!Number.isNaN(slotIdx)) {
          state.selectedSlotIndex = state.selectedSlotIndex === slotIdx ? null : slotIdx;
          updateWheelUI();
          renderTauntsCollection();
        }
        return;
      }

      // 7. Équiper une classe
      const selectClassBtn = target.closest<HTMLElement>('[data-select-class-id]');
      if (selectClassBtn) {
        event.stopPropagation();
        const classId = Number(selectClassBtn.getAttribute('data-select-class-id'));
        if (!Number.isNaN(classId)) {
          void handleSelectClass(classId);
        }
        return;
      }

      // 8. Clic sur une carte de classe pour la prévisualiser sur le podium
      const classCard = target.closest<HTMLElement>('.fn-card-tile[data-class-id]');
      if (classCard && !target.closest('button')) {
        const classId = Number(classCard.getAttribute('data-class-id'));
        if (!Number.isNaN(classId) && podiumInstance) {
          podiumInstance.setClass(classId);
          podiumInstance.triggerTauntSpeech(classId === 2 ? '🛡️ Mode Colosse' : '🎯 Mode Recrue');
        }
        return;
      }

      // 9. Clic sur une carte d'émote pour déclencher la danse sur le podium
      const emoteBtn = target.closest<HTMLElement>('[data-emote-key]');
      if (emoteBtn) {
        const emoteKey = emoteBtn.getAttribute('data-emote-key');
        if (emoteKey && podiumInstance) {
          podiumInstance.setEmote(emoteKey);
          podiumInstance.triggerTauntSpeech('💃 Danse active !');
        }
        return;
      }
    });

    // -----------------------------------------------------------------------
    // DRAG AND DROP DES SLOTS
    // -----------------------------------------------------------------------
    viewLocker.addEventListener('dragstart', (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const capsule = target.closest<HTMLElement>('.fn-slot-tile.slot-filled');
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

      const tile = target.closest<HTMLElement>('.fn-card-tile[data-taunt-id]');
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
      const capsule = target?.closest<HTMLElement>('.fn-slot-tile');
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
      const capsule = target?.closest<HTMLElement>('.fn-slot-tile');
      if (capsule) {
        capsule.classList.remove('drag-over-target');
      }
    });

    viewLocker.addEventListener('drop', (event: DragEvent) => {
      const target = event.target as HTMLElement | null;
      const capsule = target?.closest<HTMLElement>('.fn-slot-tile');
      if (!capsule) return;

      event.preventDefault();
      capsule.classList.remove('drag-over-target');

      const targetSlotIndex = Number(capsule.getAttribute('data-slot-index'));
      if (Number.isNaN(targetSlotIndex) || draggedTauntId === null) return;

      const currentSlotIds: (number | null)[] = state.equippedSlots.map((s) => (s ? s.tauntId : null));

      if (draggedFromSlotIndex !== null) {
        const temp = currentSlotIds[targetSlotIndex];
        currentSlotIds[targetSlotIndex] = draggedTauntId;
        currentSlotIds[draggedFromSlotIndex] = temp;
      } else {
        const oldIndex = currentSlotIds.indexOf(draggedTauntId);
        if (oldIndex !== -1) {
          currentSlotIds[oldIndex] = null;
        }
        currentSlotIds[targetSlotIndex] = draggedTauntId;
      }

      void saveTauntSlotsToServer(currentSlotIds);
    });
  }

  onAuthChange(() => {
    void loadLockerData();
  });

  if (viewLocker) {
    const observer = new MutationObserver(() => {
      if (viewLocker.classList.contains('active') && !viewLocker.classList.contains('hidden')) {
        void loadLockerData();
        if (podiumInstance) {
          podiumInstance.start();
        }
      } else {
        if (podiumInstance) {
          podiumInstance.stop();
        }
      }
    });
    observer.observe(viewLocker, { attributes: true, attributeFilter: ['class'] });
  }

  void loadLockerData();
}
