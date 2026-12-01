import { switchView } from './viewManager';
import { networkManager } from '../network/networkManager';
import { showLocalRoomNotice } from './localGame';
import {
  MessageType,
  getHunterSkinFolder,
  type LobbyPlayerInfo,
  type LobbyStatePayload,
  type StartCountdownPayload,
  type RoundStartPayload,
  type KickedPayload,
  type MapVoteOption,
  type MapVoteResultPayload,
  type MapVoteStartPayload,
  type MapVoteUpdatePayload
} from '@prop-hunt/shared';
import { getMapPreview } from '../game/map/mapPreview';
import { preloadMap } from '../game/map/mapLoader';

/** Styles de l'écran de vote (grille de cartes façon sélection de carte) */
const MAP_VOTE_STYLE = `
<style>
  .map-vote-overlay { position: absolute; inset: 0; z-index: 50; display: flex; flex-direction: column; align-items: center;
    gap: 14px; padding: 28px 24px; background: rgba(2, 6, 23, 0.92); overflow-y: auto; }
  .map-vote-header { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .map-vote-status { color: #e2e8f0; font-weight: bold; font-size: 1.05rem; min-height: 1.4em; text-align: center; }
  .map-vote-status .time { color: #facc15; }
  .map-vote-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; width: min(1100px, 100%); }
  .map-vote-card { position: relative; border: 2px solid #1e293b; border-radius: 10px; overflow: hidden; background: #0f172a;
    cursor: pointer; transition: transform 0.12s, border-color 0.12s, box-shadow 0.12s; }
  .map-vote-card:hover { transform: translateY(-2px); border-color: #38bdf8; }
  .map-vote-card.mine { border-color: #38bdf8; box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.35); }
  .map-vote-card.closed { cursor: default; }
  .map-vote-card.closed:hover { transform: none; }
  .map-vote-card.revealed:not(.chosen) { opacity: 0.4; transition: opacity 0.4s; }
  /* Carré lumineux du tirage : il passe de carte en carte puis s'arrête sur la carte choisie */
  .map-vote-card.spin { border-color: #facc15; box-shadow: 0 0 0 3px #facc15, 0 0 26px rgba(250, 204, 21, 0.85); }
  .map-vote-card.chosen { border-color: #facc15; opacity: 1; animation: map-vote-glow 1.1s ease-in-out infinite; }
  @keyframes map-vote-glow {
    0%, 100% { box-shadow: 0 0 0 3px #facc15, 0 0 18px rgba(250, 204, 21, 0.6); }
    50% { box-shadow: 0 0 0 4px #fde68a, 0 0 34px rgba(250, 204, 21, 0.95); }
  }
  .map-vote-thumb { aspect-ratio: 16 / 9; width: 100%; display: flex; align-items: center; justify-content: center;
    background: #111827; color: #ef4444; font-size: 4rem; font-weight: 900; }
  .map-vote-thumb img { width: 100%; height: 100%; object-fit: cover; image-rendering: auto; display: block; }
  .map-vote-thumb.loading::after { content: '…'; color: #64748b; font-size: 2rem; }
  .map-vote-label { padding: 8px 10px; color: #e2e8f0; font-weight: bold; display: flex; flex-direction: column; gap: 2px; }
  .map-vote-label small { color: #94a3b8; font-weight: normal; }
  .map-vote-count { position: absolute; top: 8px; right: 8px; min-width: 28px; padding: 2px 8px; border-radius: 999px;
    background: rgba(15, 23, 42, 0.9); border: 1px solid #38bdf8; color: #e2e8f0; font-weight: bold; text-align: center; }
  .map-vote-count.zero { opacity: 0; }
  .map-vote-mine { position: absolute; top: 8px; left: 8px; padding: 2px 8px; border-radius: 999px; background: #38bdf8;
    color: #0f172a; font-weight: bold; font-size: 0.8rem; }
</style>`;

export function renderLobby(): string {
  return `
    <!-- Vue 3 : Lobby Hébergé / Local (Scène 2.5D) -->
    <div id="view-lobby" class="view modal-view lobby-stage-view hidden">
      <!-- Bandeau supérieur en 3 colonnes -->
      <div class="lobby-top-grid">
        <!-- Haut Gauche : Compteur + Actions -->
        <div class="lobby-top-left">
          <h3 id="lobby-players-count" class="lobby-count-title">JOUEURS (0/12)</h3>
          <button class="btn back" id="btn-back-main-from-online">QUITTER LE SALON</button>
          <button class="btn secondary" id="btn-toggle-ready">SE DÉCLARER PRÊT</button>
          <button class="btn primary" id="btn-open-players-list">LISTE DES JOUEURS</button>
        </div>

        <!-- Haut Centre : Titre + Clé + Compte à rebours -->
        <div class="lobby-top-center">
          <h2 class="view-title blue-text">SALON DE JEU</h2>
          <div class="room-key-box">
            <span>CLÉ : <span id="lobby-room-key" class="room-key">LOCAL-XXXX</span></span>
            <button id="btn-copy-key" class="copy-key-btn" title="Copier la clé">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
              <span id="copy-tooltip" class="copy-tooltip">Copié !</span>
            </button>
          </div>

          <div id="lobby-countdown-banner" style="display: none; padding: 8px 16px; background: rgba(56, 189, 248, 0.2); border: 1px solid #38bdf8; border-radius: 8px; color: #38bdf8; text-align: center; font-weight: bold;">
            ⏱️ LA PARTIE COMMENCE DANS <span id="lobby-countdown-sec">5</span>s...
          </div>
        </div>

        <!-- Haut Droite : Futur Chat Textuel -->
        <div class="lobby-chat-box">
          <div class="lobby-chat-title">CHAT TEXTUEL</div>
          <div class="lobby-chat-placeholder">Futur chat textuel du salon</div>
        </div>
      </div>

      <!-- Scène centrale : 4 joueurs max sur socles (dont joueur local au premier plan) -->
      <div id="lobby-stage" class="lobby-stage">
        <div style="color: #94a3b8; font-style: italic;">Connexion au salon...</div>
      </div>

      <!-- Modal : Liste complète des joueurs (1 à 12) -->
      <div id="lobby-players-modal" class="lobby-players-modal" style="display: none;">
        <div class="lobby-players-modal-card">
          <div class="lobby-players-modal-header">
            <h3 id="lobby-modal-title" class="view-title blue-text" style="font-size: 1.4rem; margin: 0;">LISTE DES JOUEURS</h3>
            <button id="btn-close-players-modal" class="btn back" style="width: auto; padding: 0.4rem 0.9rem; font-size: 0.85rem;">FERMER</button>
          </div>
          <div id="lobby-players-list" class="lobby-players-modal-list"></div>
        </div>
      </div>

      <!-- Vote de la carte : ouvert quand tous les joueurs sont prêts -->
      <div id="map-vote-overlay" class="map-vote-overlay" style="display: none;">
        <div class="map-vote-header">
          <h2 class="view-title blue-text">VOTE DE LA CARTE</h2>
          <div id="map-vote-status" class="map-vote-status"></div>
        </div>
        <div id="map-vote-grid" class="map-vote-grid"></div>
      </div>
      ${MAP_VOTE_STYLE}
    </div>
  `;
}

export function initLobby(): void {
  const viewMain = document.getElementById('view-main');
  const viewLocal = document.getElementById('view-local');
  const viewLobby = document.getElementById('view-lobby');
  const viewGame = document.getElementById('view-game');
  const btnBackMainFromOnline = document.getElementById('btn-back-main-from-online');
  const btnCopyKey = document.getElementById('btn-copy-key');
  const lobbyRoomKey = document.getElementById('lobby-room-key');
  const copyTooltip = document.getElementById('copy-tooltip');
  const btnToggleReady = document.getElementById('btn-toggle-ready');
  const btnOpenPlayersList = document.getElementById('btn-open-players-list');
  const btnClosePlayersModal = document.getElementById('btn-close-players-modal');
  const playersModal = document.getElementById('lobby-players-modal');
  const lobbyPlayersList = document.getElementById('lobby-players-list');
  const lobbyPlayersCount = document.getElementById('lobby-players-count');
  const lobbyModalTitle = document.getElementById('lobby-modal-title');
  const lobbyStage = document.getElementById('lobby-stage');
  const countdownBanner = document.getElementById('lobby-countdown-banner');
  const countdownSec = document.getElementById('lobby-countdown-sec');

  let countdownInterval: ReturnType<typeof setInterval> | null = null;

  // --- VOTE DE LA CARTE ---
  const voteOverlay = document.getElementById('map-vote-overlay');
  const voteGrid = document.getElementById('map-vote-grid');
  const voteStatus = document.getElementById('map-vote-status');
  let voteOptions: MapVoteOption[] = [];
  let voteResult: MapVoteResultPayload | null = null;
  let voteEndsAt = 0;
  let voteTimer: ReturnType<typeof setInterval> | null = null;
  /** Tirage : animation en cours, puis carte chargée */
  let revealTimeouts: ReturnType<typeof setTimeout>[] = [];
  let revealDone = false;
  let mapReady = false;
  /** Heure prévue du lancement (fin de l'animation + affichage de la carte choisie) */
  let launchAt = 0;

  function escapeAttr(value: string): string {
    return escapeHtml(value);
  }

  function hideMapVote(): void {
    if (voteOverlay) voteOverlay.style.display = 'none';
    if (voteTimer) clearInterval(voteTimer);
    voteTimer = null;
    revealTimeouts.forEach(clearTimeout);
    revealTimeouts = [];
    voteOptions = [];
    voteResult = null;
  }

  /**
   * Animation de tirage : un carré lumineux passe de carte en carte en ralentissant (2 tours puis
   * jusqu'à la carte choisie), pendant revealMs. Ensuite la carte choisie reste entourée.
   */
  function playReveal(chosenOptionId: string, revealMs: number): void {
    const cards = Array.from(voteGrid?.querySelectorAll<HTMLElement>('.map-vote-card') ?? []);
    const target = cards.findIndex(c => c.dataset.optionId === chosenOptionId);
    revealTimeouts.forEach(clearTimeout);
    revealTimeouts = [];
    if (cards.length === 0 || target < 0) {
      finishReveal(cards, chosenOptionId);
      return;
    }
    const steps = cards.length * 2 + target;
    for (let k = 0; k <= steps; k++) {
      // Temps croissant au carré : rapide au début, de plus en plus lent jusqu'à l'arrêt
      const at = revealMs * (k / steps) ** 2;
      revealTimeouts.push(setTimeout(() => {
        cards.forEach((c, i) => c.classList.toggle('spin', i === k % cards.length));
        if (k === steps) finishReveal(cards, chosenOptionId);
      }, at));
    }
  }

  function finishReveal(cards: HTMLElement[], chosenOptionId: string): void {
    revealDone = true;
    cards.forEach(c => {
      c.classList.remove('spin');
      c.classList.add('revealed');
      c.classList.toggle('chosen', c.dataset.optionId === chosenOptionId);
    });
    renderVoteStatus();
  }

  function renderVoteStatus(): void {
    if (!voteStatus) return;
    if (voteResult) {
      if (!revealDone) {
        voteStatus.innerHTML = 'Tirage de la carte…';
        return;
      }
      const option = voteOptions.find(o => o.id === voteResult!.chosenOptionId);
      const viaRandom = voteResult.winnerOptionId !== voteResult.chosenOptionId ? ' (tirée au sort)' : '';
      const secondsLeft = Math.max(0, Math.ceil((launchAt - Date.now()) / 1000));
      const loading = !mapReady
        ? 'Chargement de la carte…'
        : secondsLeft > 0 ? `Lancement dans <span class="time">${secondsLeft} s</span>` : 'Lancement de la partie…';
      voteStatus.innerHTML = `Carte choisie : <span class="time">${escapeHtml(option?.label ?? voteResult.label)}</span>${viaRandom} · ${loading}`;
      return;
    }
    const remaining = Math.max(0, Math.ceil((voteEndsAt - Date.now()) / 1000));
    voteStatus.innerHTML = `Choisis une carte · fin du vote dans <span class="time">${remaining} s</span>`;
  }

  function renderVoteGrid(): void {
    if (!voteGrid) return;
    voteGrid.innerHTML = voteOptions.map(o => `
      <div class="map-vote-card" data-option-id="${escapeAttr(o.id)}">
        <div class="map-vote-thumb ${o.mapId ? 'loading' : ''}">${o.mapId ? '' : '?'}</div>
        <div class="map-vote-label">${escapeHtml(o.label)}${o.mapName && o.mapName !== o.label ? `<small>${escapeHtml(o.mapName)}</small>` : ''}</div>
        <span class="map-vote-count zero">0</span>
      </div>
    `).join('');
    // Aperçus : image fournie ou miniature générée depuis la carte (asynchrone)
    voteOptions.forEach(o => {
      if (!o.mapId) return;
      void getMapPreview(o).then(url => {
        const thumb = voteGrid.querySelector<HTMLElement>(`.map-vote-card[data-option-id="${CSS.escape(o.id)}"] .map-vote-thumb`);
        if (!thumb) return;
        thumb.classList.remove('loading');
        thumb.innerHTML = url ? `<img src="${url}" alt="">` : '';
      });
    });
  }

  function applyVoteUpdate(payload: MapVoteUpdatePayload): void {
    if (!voteGrid) return;
    const myVote = networkManager.localPlayerId ? payload.votes[networkManager.localPlayerId] : undefined;
    voteGrid.querySelectorAll<HTMLElement>('.map-vote-card').forEach(card => {
      const id = card.dataset.optionId ?? '';
      const count = payload.counts[id] ?? 0;
      const badge = card.querySelector<HTMLElement>('.map-vote-count');
      if (badge) {
        badge.textContent = String(count);
        badge.classList.toggle('zero', count === 0);
      }
      card.classList.toggle('mine', id === myVote);
      card.querySelector('.map-vote-mine')?.remove();
      if (id === myVote) card.insertAdjacentHTML('beforeend', '<span class="map-vote-mine">Ton vote</span>');
    });
  }

  voteGrid?.addEventListener('click', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.map-vote-card');
    if (!card || voteResult || !card.dataset.optionId) return;
    networkManager.send(MessageType.MAP_VOTE_CAST, { optionId: card.dataset.optionId });
  });

  networkManager.on<MapVoteStartPayload>(MessageType.MAP_VOTE_START, (payload) => {
    voteOptions = payload.options;
    voteResult = null;
    voteEndsAt = Date.now() + payload.durationSeconds * 1000;
    if (playersModal) playersModal.style.display = 'none';
    if (countdownBanner) countdownBanner.style.display = 'none';
    renderVoteGrid();
    renderVoteStatus();
    if (voteOverlay) voteOverlay.style.display = 'flex';
    if (voteTimer) clearInterval(voteTimer);
    voteTimer = setInterval(renderVoteStatus, 250);
  });

  networkManager.on<MapVoteUpdatePayload>(MessageType.MAP_VOTE_UPDATE, (payload) => {
    applyVoteUpdate(payload);
  });

  networkManager.on<MapVoteResultPayload>(MessageType.MAP_VOTE_RESULT, (payload) => {
    voteResult = payload;
    revealDone = false;
    mapReady = false;
    launchAt = Date.now() + payload.revealMs + (payload.showChosenMs ?? 0);
    // Rafraîchit le message (compte à rebours du lancement) jusqu'au début de la manche
    if (voteTimer) clearInterval(voteTimer);
    voteTimer = setInterval(renderVoteStatus, 250);
    voteGrid?.querySelectorAll<HTMLElement>('.map-vote-card').forEach(card => card.classList.add('closed'));
    renderVoteStatus();
    playReveal(payload.chosenOptionId, payload.revealMs);

    // Préchargement de la carte et de toutes ses images pendant l'animation : le serveur lance la
    // manche quand tout le monde a fini (on prévient même en cas d'erreur pour ne bloquer personne)
    const mapId = payload.mapId;
    void preloadMap(mapId)
      .catch(err => console.warn('[VOTE] Préchargement de la carte incomplet', err))
      .finally(() => {
        if (voteResult?.mapId !== mapId) return;
        mapReady = true;
        renderVoteStatus();
        networkManager.send(MessageType.MAP_LOADED, { mapId });
      });
  });
  let currentPlayers: LobbyPlayerInfo[] = [];
  let animFrame = 0;

  // Chargement des spritesheets IdleHuntLeft pour chaque skin (grille 3x3, 8 frames actives)
  const lobbySkinSprites = new Map<string, HTMLImageElement>();
  const hunterSprite = new Image();
  hunterSprite.src = '/assets/characters/Hunter/IdleHuntLeft.png';
  lobbySkinSprites.set('Hunter', hunterSprite);

  const blackHunterSprite = new Image();
  blackHunterSprite.src = '/assets/characters/Black_Hunter/IdleHuntLeft.png';
  lobbySkinSprites.set('Black_Hunter', blackHunterSprite);

  const cowboyHunterSprite = new Image();
  cowboyHunterSprite.src = '/assets/characters/Cowboy_Hunter/IdleHuntLeft.png';
  lobbySkinSprites.set('Cowboy_Hunter', cowboyHunterSprite);

  function drawLobbyAvatars(): void {
    const canvases = document.querySelectorAll<HTMLCanvasElement>('.lobby-avatar-canvas');
    canvases.forEach((canvas, idx) => {
      const skinId = Number(canvas.dataset.skinId) || 1;
      const folder = getHunterSkinFolder(skinId);
      const sprite = lobbySkinSprites.get(folder) ?? hunterSprite;
      if (!sprite.complete || sprite.naturalWidth === 0) return;

      const frameW = sprite.width / 3;
      const frameH = sprite.height / 3;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const frameIndex = (animFrame + idx * 2) % 8; // 8 frames valides (0..7)
      const col = frameIndex % 3;
      const row = Math.floor(frameIndex / 3);

      ctx.drawImage(
        sprite,
        col * frameW,
        row * frameH,
        frameW,
        frameH,
        0,
        0,
        canvas.width,
        canvas.height
      );
    });
  }

  // Animation à 6 frames par seconde (1000 / 6 ≈ 167ms)
  setInterval(() => {
    if (viewLobby && !viewLobby.classList.contains('hidden')) {
      animFrame = (animFrame + 1) % 8;
      drawLobbyAvatars();
    }
  }, 1000 / 6);

  if (btnBackMainFromOnline) {
    btnBackMainFromOnline.addEventListener('click', () => {
      if (playersModal) playersModal.style.display = 'none';
      hideMapVote();
      networkManager.send(MessageType.LEAVE_ROOM, {});
      switchView(viewLobby, viewLocal ?? viewMain);
    });
  }

  // Ouvrir / Fermer le modal "Liste des joueurs"
  if (btnOpenPlayersList && playersModal) {
    btnOpenPlayersList.addEventListener('click', () => {
      playersModal.style.display = 'flex';
    });
  }
  if (btnClosePlayersModal && playersModal) {
    btnClosePlayersModal.addEventListener('click', () => {
      playersModal.style.display = 'none';
    });
  }
  if (playersModal) {
    playersModal.addEventListener('click', (e) => {
      if (e.target === playersModal) {
        playersModal.style.display = 'none';
      }
    });
  }

  // Copier la clé du lobby
  if (btnCopyKey && lobbyRoomKey) {
    btnCopyKey.addEventListener('click', async () => {
      const key = lobbyRoomKey.textContent?.trim() || '';
      if (key) {
        try {
          await navigator.clipboard.writeText(key);
        } catch {
          const tempInput = document.createElement('input');
          tempInput.value = key;
          document.body.appendChild(tempInput);
          tempInput.select();
          document.execCommand('copy');
          document.body.removeChild(tempInput);
        }

        if (copyTooltip) {
          copyTooltip.classList.add('show');
          setTimeout(() => {
            copyTooltip.classList.remove('show');
          }, 1500);
        }
      }
    });
  }

  // Basculer l'état Prêt / Pas prêt via WebSocket
  if (btnToggleReady) {
    btnToggleReady.addEventListener('click', () => {
      networkManager.send(MessageType.PLAYER_TOGGLE_READY, {});
    });
  }

  // Action Kick autoritaire (déléguée sur la scène ET sur le modal liste des joueurs)
  function handleKickClick(target: HTMLElement): void {
    const kickBtn = target.closest('.kick-player-btn, .lobby-slot-kick-btn') as HTMLElement | null;
    if (!kickBtn) return;

    const targetPlayerId = kickBtn.dataset.playerId;
    const playerName = kickBtn.dataset.playerName || 'ce joueur';
    if (!targetPlayerId) return;

    if (confirm(`Voulez-vous vraiment expulser ${playerName} du salon ?`)) {
      networkManager.send(MessageType.KICK_PLAYER, { targetPlayerId });
    }
  }

  lobbyStage?.addEventListener('click', (e) => handleKickClick(e.target as HTMLElement));
  lobbyPlayersList?.addEventListener('click', (e) => handleKickClick(e.target as HTMLElement));

  // Rendu de la scène (4 joueurs max : moi au premier plan + 3 autres)
  function renderStage(players: LobbyPlayerInfo[]): void {
    if (!lobbyStage) return;

    const myId = networkManager.localPlayerId;
    const me = players.find(p => p.id === myId);
    const amIHost = me?.isHost ?? false;
    const others = players.filter(p => p.id !== myId);

    const visibleOthers = others.slice(0, 3);
    const extraCount = Math.max(0, others.length - 3);
    const otherPositions = ['pos-left', 'pos-far-right', 'pos-far-left'];

    const slotsHtml: string[] = [];

    if (me) {
      slotsHtml.push(buildStageSlotHtml(me, 'pos-center', true, false));
    }

    visibleOthers.forEach((other, idx) => {
      slotsHtml.push(buildStageSlotHtml(other, otherPositions[idx], false, amIHost));
    });

    const extraPillHtml = extraCount > 0
      ? `<div class="lobby-extra-players-pill">+ ${extraCount} autre(s) joueur(s) — voir "Liste des joueurs"</div>`
      : '';

    lobbyStage.innerHTML = slotsHtml.join('') + extraPillHtml;
    drawLobbyAvatars();
  }

  function buildStageSlotHtml(
    p: LobbyPlayerInfo,
    posClass: string,
    isMe: boolean,
    showKick: boolean
  ): string {
    const crownHtml = p.isHost ? '<span title="Hôte du salon">👑</span>' : '';
    const statusIcon = p.isReady
      ? '<span class="lobby-status-icon ready" title="Prêt">✔</span>'
      : '<span class="lobby-status-icon not-ready" title="En attente">✖</span>';
    const kickHtml = showKick
      ? `<button class="lobby-slot-kick-btn" data-player-id="${p.id}" data-player-name="${escapeHtml(p.name)}" title="Expulser ${escapeHtml(p.name)}">✕</button>`
      : '';

    return `
      <div class="lobby-slot ${posClass} ${isMe ? 'is-me' : ''}">
        <div class="lobby-slot-header">
          <div class="lobby-nameplate">${crownHtml}<span>${escapeHtml(p.name)}${isMe ? ' (Toi)' : ''}</span></div>
          ${statusIcon}
          ${kickHtml}
        </div>
        <canvas class="lobby-avatar-canvas" width="144" height="144" data-skin-id="${p.skinId ?? 1}"></canvas>
        <div class="lobby-pedestal"></div>
      </div>
    `;
  }

  // Rendu de la liste complète (1 à 12 joueurs) dans le modal
  function renderPlayersModalList(players: LobbyPlayerInfo[]): void {
    if (!lobbyPlayersList) return;

    const myId = networkManager.localPlayerId;
    const me = players.find(p => p.id === myId);
    const amIHost = me?.isHost ?? false;

    if (lobbyModalTitle) {
      lobbyModalTitle.textContent = `LISTE DES JOUEURS (${players.length}/12)`;
    }

    lobbyPlayersList.innerHTML = players.map(p => {
      const isMe = p.id === myId;
      const statusClass = p.isReady ? 'ready' : 'not-ready';
      const statusText = p.isReady ? 'PRÊT' : 'EN ATTENTE...';
      const crownTag = p.isHost ? '👑 ' : '';
      const meTag = isMe ? ' (Toi)' : '';

      const kickButtonHtml = (amIHost && !isMe)
        ? `<button class="kick-player-btn" data-player-id="${p.id}" data-player-name="${escapeHtml(p.name)}" title="Expulser ce joueur">
             <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
               <line x1="18" y1="6" x2="6" y2="18"></line>
               <line x1="6" y1="6" x2="18" y2="18"></line>
             </svg>
           </button>`
        : '';

      return `
        <div class="player-item ${statusClass}" data-player-id="${p.id}">
          <span class="player-name">${crownTag}${escapeHtml(p.name)}${meTag}</span>
          <div class="player-controls">
            <span class="player-status">${statusText}</span>
            ${kickButtonHtml}
          </div>
        </div>
      `;
    }).join('');
  }

  // Synchronisation de la liste des joueurs du salon via WebSocket
  networkManager.on<LobbyStatePayload>(MessageType.LOBBY_STATE, (payload) => {
    currentPlayers = payload.players;
    if (payload.roomKey && lobbyRoomKey) {
      lobbyRoomKey.textContent = payload.roomKey;
    }
    if (lobbyPlayersCount) {
      lobbyPlayersCount.textContent = `JOUEURS (${currentPlayers.length}/12)`;
    }

    renderStage(currentPlayers);
    renderPlayersModalList(currentPlayers);

    const me = currentPlayers.find(p => p.id === networkManager.localPlayerId);
    if (btnToggleReady && me) {
      if (me.isReady) {
        btnToggleReady.textContent = 'ANNULER PRÊT';
        btnToggleReady.classList.remove('secondary');
        btnToggleReady.classList.add('primary');
      } else {
        btnToggleReady.textContent = 'SE DÉCLARER PRÊT';
        btnToggleReady.classList.remove('primary');
        btnToggleReady.classList.add('secondary');
      }
    }

    // Un joueur n'est plus prêt : le vote est annulé
    if (!payload.canStart && voteOverlay && voteOverlay.style.display !== 'none') {
      hideMapVote();
    }

    if (!payload.canStart && countdownBanner && countdownBanner.style.display !== 'none') {
      countdownBanner.style.display = 'none';
      if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }
    }
  });

  // Notification si le joueur local est expulsé par l'hôte depuis le salon
  networkManager.on<KickedPayload>(MessageType.KICKED, (payload) => {
    if (!viewLobby?.classList.contains('active')) return;
    if (playersModal) playersModal.style.display = 'none';
    if (countdownBanner) countdownBanner.style.display = 'none';
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
    hideMapVote();
    showLocalRoomNotice(payload.reason || "Vous avez été expulsé du salon par l'hôte.");
    switchView(viewLobby, viewLocal ?? viewMain);
  });

  // Compte à rebours avant lancement de la manche
  networkManager.on<StartCountdownPayload>(MessageType.START_COUNTDOWN, (payload) => {
    if (!countdownBanner || !countdownSec) return;

    let remaining = payload.countdownSeconds;
    // Le vote de carte remplace l'affichage du compte à rebours
    const isVoting = Boolean(voteOverlay && voteOverlay.style.display !== 'none');
    countdownSec.textContent = remaining.toString();
    countdownBanner.style.display = isVoting ? 'none' : 'block';

    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        countdownSec.textContent = remaining.toString();
      } else if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }
    }, 1000);
  });

  // Lancement de la manche : basculer vers l'écran de jeu
  networkManager.on<RoundStartPayload>(MessageType.ROUND_START, () => {
    hideMapVote();
    if (playersModal) playersModal.style.display = 'none';
    if (countdownBanner) {
      countdownBanner.style.display = 'none';
      if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
      }
    }
    if (viewLobby && viewGame) {
      switchView(viewLobby, viewGame);
    }
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
