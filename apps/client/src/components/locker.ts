import { switchView } from './viewManager';
import {
  fetchLockerOverview,
  updateTauntSlots,
  selectActiveClass
} from '../services/lockerService';
import { getSession, onAuthChange } from '../services/authService';
import {
  DEFAULT_HUNTER_EMOTES,
  type EquippedTauntSlot,
  type ShopItem
} from '@prop-hunt/shared';
import { CharacterPodium } from './characterPodium';
import {
  iconShirt,
  iconVolume2,
  iconAudioLines,
  iconPlay,
  iconRotateCw,
  iconMusic,
  iconSparkles,
  iconUser,
  iconCheck,
  iconPlus,
  iconX,
  iconClock,
  iconShoppingBag,
  renderItemSvgIcon
} from './icons';

const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="Pièce" />';

interface LockerState {
  balance: number;
  activeTab: 'classes' | 'taunts' | 'emotes';
  equippedSlots: (EquippedTauntSlot | null)[]; // 5 slots
  ownedTaunts: ShopItem[];
  ownedClasses: ShopItem[];
  activeClassId: number;
  ownedEmotes: ShopItem[];
  selectedSlotIndex: number | null; // Slot cible pour clic gauche
  currentlyPlayingTauntId: string | null;
  activeEmoteName: string | null;
  notificationMessage: string | null;
  isLoading: boolean;
}

const state: LockerState = {
  balance: 0,
  activeTab: 'classes',
  equippedSlots: [null, null, null, null, null],
  ownedTaunts: [],
  ownedClasses: [],
  activeClassId: 1,
  ownedEmotes: [],
  selectedSlotIndex: null,
  currentlyPlayingTauntId: null,
  activeEmoteName: null,
  notificationMessage: null,
  isLoading: false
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

function playTauntAudio(idStr: string, audioPath?: string): void {
  try {
    if (currentAudioInstance) {
      currentAudioInstance.pause();
      currentAudioInstance.currentTime = 0;
    }

    if (state.currentlyPlayingTauntId === idStr) {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      updateWheelUI();
      renderTauntsCollection();
      return;
    }

    if (!audioPath) {
      showToast('Aucun fichier audio disponible pour cette réplique.');
      return;
    }

    state.currentlyPlayingTauntId = idStr;
    const audio = new Audio(audioPath);
    audio.volume = 0.35; // Volume réduit et confortable pour les tests audio
    currentAudioInstance = audio;

    audio.onended = () => {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      updateWheelUI();
      renderTauntsCollection();
    };

    audio.onerror = () => {
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      updateWheelUI();
      renderTauntsCollection();
    };

    audio.play().catch((err) => {
      console.warn('Lecture audio bloquée :', err);
      state.currentlyPlayingTauntId = null;
      currentAudioInstance = null;
      updateWheelUI();
      renderTauntsCollection();
    });

    updateWheelUI();
    renderTauntsCollection();
  } catch (err) {
    console.warn('Erreur lecture audio :', err);
    state.currentlyPlayingTauntId = null;
    currentAudioInstance = null;
    updateWheelUI();
    renderTauntsCollection();
  }
}

// -------------------------------------------------------------------------
// RENDU SPRITE MINIATURE POUR SKINS & ÉMOTES
// -------------------------------------------------------------------------
function renderSkinSpritePortrait(classId: number): string {
  const isColosse = classId === 2;
  return `
    <div class="fn-pure-sprite-wrap ${isColosse ? 'skin-colosse-glow' : 'skin-recrue-glow'}" aria-hidden="true">
      <div class="fn-sprite-sheet-crop"></div>
    </div>
  `;
}

function renderEmoteSpritePreview(emoteIdStr: string): string {
  const cleanId = emoteIdStr.replace('emote_', '');
  const def = DEFAULT_HUNTER_EMOTES.find((e) => e.id === cleanId);
  if (!def) {
    return `<div class="fn-hero-svg-box">${iconSparkles(42)}</div>`;
  }
  const cols = def.cols ?? 3;
  const rows = def.rows ?? 3;
  const frameIdx = Math.min(def.previewFrame ?? 0, Math.max(0, def.frameCount - 1));
  const col = frameIdx % cols;
  const row = Math.floor(frameIdx / cols);
  const posX = cols > 1 ? (col / (cols - 1)) * 100 : 0;
  const posY = rows > 1 ? (row / (rows - 1)) * 100 : 0;

  return `
    <div class="fn-pure-emote-wrap" aria-hidden="true">
      <div class="fn-emote-sheet-crop" style="background-image: url('${def.assetPath}'); background-size: ${cols * 100}% ${rows * 100}%; background-position: ${posX}% ${posY}%;"></div>
    </div>
  `;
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
        const tauntKey = `taunt_${slotData.tauntId}`;
        const isPlaying = state.currentlyPlayingTauntId === tauntKey;
        return `
          <div class="fn-slot-tile slot-filled is-draggable ${isSelected ? 'is-target' : ''} ${isPlaying ? 'is-playing-audio' : ''}"
               data-slot-index="${index}"
               data-taunt-id="${slotData.tauntId}"
               data-audio-path="${slotData.audioPath || ''}"
               draggable="true"
               title="Slot #${slotNum} : ${slotData.displayName} (Clic droit pour écouter l'audio • Glisser pour déplacer)">
            <div class="fn-slot-badge">#${slotNum}</div>
            <button type="button" class="fn-slot-clear-btn" data-clear-slot="${index}" title="Retirer du slot #${slotNum}">
              ${iconX(12)}
            </button>
            <div class="fn-slot-icon">
              ${isPlaying ? iconAudioLines(26) : renderItemSvgIcon(slotData.icon, 26)}
            </div>
            <div class="fn-slot-name">${slotData.displayName}</div>
            <div class="fn-slot-meta">
              ${iconClock(11)}
              <span>${slotData.cooldown}s</span>
            </div>
          </div>
        `;
      }

      return `
        <div class="fn-slot-tile slot-empty ${isSelected ? 'is-target' : ''}"
             data-slot-index="${index}"
             title="Slot #${slotNum} : Emplacement libre (Clic gauche pour cibler ou glisser une réplique)">
          <div class="fn-slot-badge">#${slotNum}</div>
          <div class="fn-slot-icon empty-icon">${iconPlus(24)}</div>
          <div class="fn-slot-name empty-label">Libre</div>
          <div class="fn-slot-meta empty-sub">Emplacement vide</div>
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// RENDU DES TENUES (CARTE ÉPURÉE : UNIQUEMENT LE SKIN VISIBLE)
// -------------------------------------------------------------------------
function renderClassesCollection(): void {
  const container = document.getElementById('locker-classes-grid');
  if (!container) return;

  if (state.ownedClasses.length === 0) {
    container.innerHTML = `
      <div class="locker-empty-state">
        <div class="empty-svg-wrap">${iconShirt(36)}</div>
        <p>Aucune tenue débloquée pour le moment.</p>
        <button type="button" class="btn-goto-shop" id="btn-goto-shop-from-classes">Visiter la Boutique</button>
      </div>
    `;
    return;
  }

  container.innerHTML = state.ownedClasses
    .map((cls) => {
      const isActive = cls.numericId === state.activeClassId;
      const isColosse = cls.numericId === 2;
      const rarityClass = isColosse ? 'rarity-legendary' : 'rarity-rare';

      return `
        <div class="fn-card-tile fn-pure-card ${rarityClass} ${isActive ? 'is-equipped' : ''}"
             data-class-id="${cls.numericId}"
             data-class-name="${cls.name}"
             title="${cls.name}">
          ${
            isActive
              ? `<div class="fn-pure-equipped-badge" title="Tenue équipée">${iconCheck(13)}</div>`
              : ''
          }
          ${renderSkinSpritePortrait(cls.numericId)}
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
        <div class="empty-svg-wrap">${iconVolume2(36)}</div>
        <p>Vous ne possédez aucune réplique pour le moment.</p>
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
             data-taunt-key="${taunt.id}"
             data-audio-path="${taunt.assetPath || ''}"
             draggable="true"
             title="Clic droit ou icône pour écouter • Glisser vers un slot pour équiper">
          <div class="fn-card-top">
            <span class="fn-rarity-tag">${isEquipped ? `SLOT #${equippedSlotIndex + 1}` : 'RÉPLIQUE'}</span>
            <button type="button" class="fn-audio-pill ${isPlaying ? 'playing' : ''}"
                    data-audio-taunt-id="${taunt.id}"
                    data-audio-path="${taunt.assetPath || ''}"
                    title="Écouter l'audio">
              ${isPlaying ? iconAudioLines(15) : iconPlay(14)}
            </button>
          </div>

          <div class="fn-card-center">
            <div class="fn-hero-svg-box">${renderItemSvgIcon(taunt.icon, 34)}</div>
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
// RENDU DES ÉMOTES (CARTE ÉPURÉE : UNIQUEMENT L'ÉMOTE VISIBLE)
// -------------------------------------------------------------------------
function renderEmotesCollection(): void {
  const container = document.getElementById('locker-emotes-grid');
  if (!container) return;

  if (state.ownedEmotes.length === 0) {
    container.innerHTML = `
      <div class="locker-empty-state">
        <div class="empty-svg-wrap">${iconSparkles(36)}</div>
        <p>Aucune émote expressive disponible.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = state.ownedEmotes
    .map((emote) => {
      const emoteKey = emote.id.replace('emote_', '');
      const isSelected = state.activeEmoteName === emote.name;
      return `
        <div class="fn-card-tile fn-pure-card rarity-epic ${isSelected ? 'is-equipped' : ''}"
             data-emote-key="${emoteKey}"
             data-emote-name="${emote.name}"
             title="${emote.name}">
          ${renderEmoteSpritePreview(emote.id)}
        </div>
      `;
    })
    .join('');
}

// -------------------------------------------------------------------------
// GESTION DES ONGLETS & ACTUALISATION
// -------------------------------------------------------------------------
function updateActiveSectionVisibility(): void {
  const secClasses = document.getElementById('sec-locker-classes');
  const secWheel = document.getElementById('sec-locker-wheel');
  const secTaunts = document.getElementById('sec-locker-taunts');
  const secEmotes = document.getElementById('sec-locker-emotes');

  if (secClasses) secClasses.style.display = state.activeTab === 'classes' ? 'block' : 'none';
  if (secWheel) secWheel.style.display = state.activeTab === 'taunts' ? 'block' : 'none';
  if (secTaunts) secTaunts.style.display = state.activeTab === 'taunts' ? 'block' : 'none';
  if (secEmotes) secEmotes.style.display = state.activeTab === 'emotes' ? 'block' : 'none';
}

function updateWheelUI(): void {
  const container = document.getElementById('locker-fn-wheel-grid');
  if (container) {
    container.innerHTML = renderWheelSlotsHtml();
  }

  const helperText = document.getElementById('locker-wheel-helper');
  if (helperText) {
    if (state.selectedSlotIndex !== null) {
      helperText.innerHTML = `<strong class="gold-highlight">Slot #${state.selectedSlotIndex + 1} ciblé</strong> — Cliquez sur « Équiper » d'une réplique ou glissez-la. (Clic droit pour écouter)`;
    } else {
      helperText.textContent =
        "Clic droit sur un slot équipé pour écouter l'audio • Glissez-déposez pour réorganiser.";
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
  const emoteLabelEl = document.getElementById('podium-emote-label');
  const skinRarityEl = document.getElementById('podium-skin-rarity');

  if (skinNameEl) {
    skinNameEl.textContent = currentClass ? currentClass.name.toUpperCase() : 'RECRUE';
  }
  if (emoteLabelEl) {
    if (state.activeEmoteName) {
      emoteLabelEl.textContent = state.activeEmoteName;
      emoteLabelEl.style.display = 'block';
    } else {
      emoteLabelEl.textContent = '';
      emoteLabelEl.style.display = 'none';
    }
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
      state.activeEmoteName = null;
      if (podiumInstance) podiumInstance.setEmote(null);
      updateHeroPodiumInfo();
      renderClassesCollection();
      renderEmotesCollection();
      showToast('Tenue équipée !');
    }
  } catch (err: any) {
    console.error('[Casier] Erreur sélection tenue :', err);
    showToast(err.message || 'Erreur lors de l’équipement de la tenue.');
  }
}

// -------------------------------------------------------------------------
// RENDU HTML DU CASIER STYLE FORTNITE
// -------------------------------------------------------------------------
export function renderLocker(): string {
  return `
    <!-- Vue Casier Style Fortnite -->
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

      <!-- Toast contextuel -->
      <div class="locker-toast" id="locker-toast" role="status" aria-live="polite"></div>

      <!-- Corps Asymétrique : Podium à Gauche + 3 Onglets à Droite -->
      <div class="fn-locker-body">
        
        <!-- ZONE GAUCHE : PODIUM DU CHASSEUR -->
        <aside class="fn-podium-showcase" aria-label="Aperçu du Chasseur">
          <div class="fn-podium-frame">
            <div class="podium-header-badge">
              <span class="podium-skin-rarity rarity-rare" id="podium-skin-rarity">TENUE RARE</span>
            </div>

            <canvas id="locker-podium-canvas" class="fn-podium-canvas" width="340" height="420"></canvas>

            <div class="fn-podium-info-box">
              <h2 class="podium-skin-name" id="podium-skin-name">RECRUE</h2>
              <p class="podium-skin-role" id="podium-emote-label" style="display: none;"></p>
            </div>

            <div class="fn-podium-controls">
              <button type="button" class="fn-podium-btn" id="btn-podium-flip" title="Pivoter le personnage">
                ${iconRotateCw(15)} <span>PIVOTER</span>
              </button>
              <button type="button" class="fn-podium-btn" id="btn-podium-dance" title="Lancer la danse">
                ${iconMusic(15)} <span>DANSER</span>
              </button>
              <button type="button" class="fn-podium-btn" id="btn-podium-reset" title="Revenir en posture standard">
                ${iconUser(15)} <span>POSTURE</span>
              </button>
            </div>
          </div>
        </aside>

        <!-- ZONE DROITE : 3 ONGLETS CIBLÉS -->
        <main class="fn-loadout-panel">
          <div class="fn-category-tabs">
            <button type="button" class="fn-cat-btn active" data-locker-section="classes">
              ${iconShirt(16)} <span>TENUES & SKINS</span>
            </button>
            <button type="button" class="fn-cat-btn" data-locker-section="taunts">
              ${iconVolume2(16)} <span>ROUE DES TAUNTS</span>
            </button>
            <button type="button" class="fn-cat-btn" data-locker-section="emotes">
              ${iconSparkles(16)} <span>ÉMOTES & DANSES</span>
            </button>
          </div>

          <div class="fn-loadout-scroll">
            
            <!-- ONGLET 1 : TENUES -->
            <section class="fn-section-block" id="sec-locker-classes">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">TENUES DE CHASSEUR</h3>
                  <span class="fn-section-sub">Cliquez sur une tenue pour l'équiper immédiatement.</span>
                </div>
                <button type="button" class="btn-open-shop-pill" id="btn-open-shop-from-classes">
                  ${iconShoppingBag(14)} <span>Boutique</span>
                </button>
              </div>

              <div class="fn-cards-grid fn-pure-grid" id="locker-classes-grid">
                <!-- Rempli dynamiquement -->
              </div>
            </section>

            <!-- ONGLET 2 : ROUE DES TAUNTS (5 SLOTS + COLLECTION) -->
            <section class="fn-section-block" id="sec-locker-wheel" style="display: none;">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">ROUE DES PROVOCATIONS EN JEU (5 SLOTS)</h3>
                  <span class="fn-section-sub" id="locker-wheel-helper">
                    Clic droit sur un slot équipé pour écouter l'audio • Glissez-déposez pour réorganiser.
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

            <section class="fn-section-block" id="sec-locker-taunts" style="display: none;">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">RÉPLIQUES POSSÉDÉES</h3>
                  <span class="fn-section-sub">Glissez vers un slot ci-dessus, cliquez sur Équiper, ou faites un clic droit pour écouter.</span>
                </div>
                <button type="button" class="btn-open-shop-pill" id="btn-open-shop-from-taunts">
                  ${iconShoppingBag(14)} <span>Boutique</span>
                </button>
              </div>

              <div class="fn-cards-grid" id="locker-taunts-grid">
                <!-- Rempli dynamiquement -->
              </div>
            </section>

            <!-- ONGLET 3 : ÉMOTES EXPRESSIVES -->
            <section class="fn-section-block" id="sec-locker-emotes" style="display: none;">
              <div class="fn-section-header">
                <div class="header-titles">
                  <h3 class="fn-section-title">ÉMOTES EXPRESSIVES</h3>
                  <span class="fn-section-sub">Cliquez sur une émote pour la jouer sur le podium.</span>
                </div>
              </div>

              <div class="fn-cards-grid fn-pure-grid" id="locker-emotes-grid">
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
    btnDance.addEventListener('click', () => {
      podiumInstance?.setEmote('dance');
      state.activeEmoteName = 'Danse';
      updateHeroPodiumInfo();
      renderEmotesCollection();
    });
  }

  const btnReset = document.getElementById('btn-podium-reset');
  if (btnReset && podiumInstance) {
    btnReset.addEventListener('click', () => {
      podiumInstance?.setEmote(null);
      state.activeEmoteName = null;
      updateHeroPodiumInfo();
      renderEmotesCollection();
    });
  }

  // Retour menu principal
  if (btnBackTop) {
    btnBackTop.addEventListener('click', () => {
      if (currentAudioInstance) {
        currentAudioInstance.pause();
        currentAudioInstance = null;
      }
      switchView(viewLocker, viewMain);
    });
  }

  // Passerelles Boutique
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

  // Gestion des 3 onglets du Casier
  const categoryBtns = document.querySelectorAll<HTMLButtonElement>('[data-locker-section]');
  categoryBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const secKey = btn.getAttribute('data-locker-section') as 'classes' | 'taunts' | 'emotes';
      if (!secKey) return;
      state.activeTab = secKey;
      categoryBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateActiveSectionVisibility();
    });
  });

  updateActiveSectionVisibility();

  // Annuler sélection slot cible
  const btnCancelTarget = document.getElementById('btn-cancel-locker-slot-target');
  if (btnCancelTarget) {
    btnCancelTarget.addEventListener('click', () => {
      state.selectedSlotIndex = null;
      updateWheelUI();
      renderTauntsCollection();
    });
  }

  if (viewLocker) {
    // Clic droit sur la roue des taunts ou collection : écouter l'audio
    viewLocker.addEventListener('contextmenu', (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const wheelSlot = target.closest<HTMLElement>('.fn-slot-tile.slot-filled');
      if (wheelSlot) {
        event.preventDefault();
        event.stopPropagation();
        const tauntId = wheelSlot.getAttribute('data-taunt-id');
        const audioPath = wheelSlot.getAttribute('data-audio-path') || '';
        if (tauntId) {
          playTauntAudio(`taunt_${tauntId}`, audioPath);
        }
        return;
      }

      const tauntCard = target.closest<HTMLElement>('.fn-card-tile[data-taunt-id]');
      if (tauntCard) {
        event.preventDefault();
        event.stopPropagation();
        const tauntKey = tauntCard.getAttribute('data-taunt-key') || '';
        const audioPath = tauntCard.getAttribute('data-audio-path') || '';
        if (tauntKey) {
          playTauntAudio(tauntKey, audioPath);
        }
      }
    });

    // Clic gauche
    viewLocker.addEventListener('click', (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      if (target.id === 'btn-goto-shop-from-taunts' || target.id === 'btn-goto-shop-from-classes') {
        if (viewShop) switchView(viewLocker, viewShop);
        return;
      }

      const clearBtn = target.closest<HTMLElement>('[data-clear-slot]');
      if (clearBtn) {
        event.stopPropagation();
        const slotIdx = Number(clearBtn.getAttribute('data-clear-slot'));
        if (!Number.isNaN(slotIdx)) {
          void handleClearSlot(slotIdx);
        }
        return;
      }

      const audioBtn = target.closest<HTMLElement>('[data-audio-taunt-id]');
      if (audioBtn) {
        event.stopPropagation();
        const tauntIdStr = audioBtn.getAttribute('data-audio-taunt-id') || '';
        const audioPath = audioBtn.getAttribute('data-audio-path') || '';
        playTauntAudio(tauntIdStr, audioPath);
        return;
      }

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

      const equipBtn = target.closest<HTMLElement>('[data-equip-taunt-id]');
      if (equipBtn) {
        event.stopPropagation();
        const tauntId = Number(equipBtn.getAttribute('data-equip-taunt-id'));
        if (!Number.isNaN(tauntId)) {
          void handleEquipTaunt(tauntId);
        }
        return;
      }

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

      // Clic sur une carte de skin -> équipe directement la tenue et met à jour le podium
      const classCard = target.closest<HTMLElement>('.fn-card-tile[data-class-id]');
      if (classCard) {
        const classId = Number(classCard.getAttribute('data-class-id'));
        if (!Number.isNaN(classId)) {
          void handleSelectClass(classId);
        }
        return;
      }

      // Clic sur une carte d'émote -> joue l'émote et change le texte sous l'animation par le nom de l'émote
      const emoteCard = target.closest<HTMLElement>('[data-emote-key]');
      if (emoteCard) {
        const emoteKey = emoteCard.getAttribute('data-emote-key');
        const emoteName = emoteCard.getAttribute('data-emote-name') || emoteKey || '';
        if (emoteKey && podiumInstance) {
          podiumInstance.setEmote(emoteKey);
          state.activeEmoteName = emoteName;
          updateHeroPodiumInfo();
          renderEmotesCollection();
        }
        return;
      }
    });

    // Drag and Drop des slots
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
