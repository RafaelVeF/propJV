import { switchView } from './viewManager';
import { networkManager } from '../network/networkManager';
import { showLocalRoomNotice } from './localGame';
import {
  MessageType,
  normalizeCharacterColorId,
  normalizeCharacterHatId,
  type LobbyPlayerInfo,
  type LobbyStatePayload,
  type StartCountdownPayload,
  type RoundStartPayload,
  type KickedPayload,
  type MapVoteOption,
  type MapVoteResultPayload,
  type MapVoteStartPayload,
  type MapVoteUpdatePayload,
  type ChatMessagePayload,
  type RoomSettingsPayload,
  type RoomSettingsUpdatedPayload,
  type RoomVisibility
} from '@prop-hunt/shared';
import { drawHatOnHunterFrame } from '../game/render/hatOverlay';
import { drawPaletteFinishOverlay, getRecoloredSpriteSource } from '../game/render/paletteSwap';
import { getMapPreview } from '../game/map/mapPreview';
import { preloadMap } from '../game/map/mapLoader';
import { LobbyChatManager } from '../game/ui/LobbyChatManager';

/** Styles de l'écran de vote (grille de cartes carrée façon HUD PropJV) */
const MAP_VOTE_STYLE = `
<style>
  .map-vote-overlay {
    position: absolute;
    inset: 0;
    z-index: 50;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1.5rem;
    padding: clamp(1.25rem, 3vh, 2.25rem) clamp(1.25rem, 4vw, 3rem);
    background: rgba(13, 13, 16, 0.94);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    overflow-y: auto;
  }
  .map-vote-header {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    text-align: center;
  }
  .map-vote-header .view-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(2.1rem, 4vh, 3rem);
    letter-spacing: 2.5px;
    line-height: 1;
  }
  .map-vote-status {
    font-family: var(--font-main);
    font-size: 0.85rem;
    font-weight: 600;
    letter-spacing: 1.5px;
    text-transform: uppercase;
    color: var(--color-text-muted);
    min-height: 1.4em;
    text-align: center;
  }
  .map-vote-status .time {
    font-family: var(--font-display);
    font-size: 1.25rem;
    letter-spacing: 1.5px;
    color: #fbbf24;
    vertical-align: baseline;
  }
  .map-vote-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 1rem;
    width: min(1120px, 100%);
  }
  .map-vote-card {
    position: relative;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 0;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.02);
    cursor: pointer;
    transition:
      transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
      border-color 200ms cubic-bezier(0.22, 1, 0.36, 1),
      background 200ms cubic-bezier(0.22, 1, 0.36, 1),
      box-shadow 200ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .map-vote-card:hover {
    transform: translateY(-3px);
    border-color: var(--color-cyan);
    background: rgba(56, 189, 248, 0.06);
  }
  .map-vote-card.mine {
    border-color: var(--color-cyan);
    box-shadow: inset 0 0 0 1px var(--color-cyan), 0 0 20px rgba(56, 189, 248, 0.22);
  }
  .map-vote-card.closed {
    cursor: default;
  }
  .map-vote-card.closed:hover {
    transform: none;
    background: rgba(255, 255, 255, 0.02);
  }
  .map-vote-card.revealed:not(.chosen) {
    opacity: 0.36;
    transition: opacity 0.4s;
  }
  /* Carré lumineux du tirage : il passe de carte en carte puis s'arrête sur la carte choisie */
  .map-vote-card.spin {
    border-color: #fbbf24;
    box-shadow: inset 0 0 0 2px #fbbf24, 0 0 24px rgba(251, 191, 36, 0.65);
  }
  .map-vote-card.chosen {
    border-color: #fbbf24;
    opacity: 1;
    animation: map-vote-glow 1.1s ease-in-out infinite;
  }
  @keyframes map-vote-glow {
    0%, 100% { box-shadow: inset 0 0 0 2px #fbbf24, 0 0 18px rgba(251, 191, 36, 0.55); }
    50% { box-shadow: inset 0 0 0 3px #fde68a, 0 0 32px rgba(251, 191, 36, 0.9); }
  }
  .map-vote-thumb {
    aspect-ratio: 16 / 9;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #0d0d10;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    color: var(--color-purple);
    font-family: var(--font-display);
    font-size: 3.6rem;
    letter-spacing: 2px;
  }
  .map-vote-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    image-rendering: auto;
    display: block;
  }
  .map-vote-thumb.loading::after {
    content: '…';
    color: var(--color-text-muted);
    font-size: 2rem;
  }
  .map-vote-label {
    padding: 0.7rem 0.9rem;
    color: var(--color-text);
    font-family: var(--font-display);
    font-size: 1.35rem;
    letter-spacing: 1.4px;
    line-height: 1.1;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .map-vote-label small {
    font-family: var(--font-main);
    font-size: 0.74rem;
    font-weight: 600;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: var(--color-text-muted);
  }
  .map-vote-count {
    position: absolute;
    top: 8px;
    right: 8px;
    min-width: 28px;
    padding: 2px 8px;
    border-radius: 0;
    background: rgba(19, 19, 22, 0.92);
    border: 1px solid var(--color-cyan);
    color: var(--color-cyan);
    font-family: var(--font-display);
    font-size: 1.15rem;
    letter-spacing: 1px;
    text-align: center;
  }
  .map-vote-count.zero {
    opacity: 0;
  }
  .map-vote-mine {
    position: absolute;
    top: 8px;
    left: 8px;
    padding: 2px 8px;
    border-radius: 0;
    background: var(--color-cyan);
    color: var(--color-bg);
    font-family: var(--font-display);
    font-size: 0.95rem;
    letter-spacing: 1.2px;
    text-transform: uppercase;
  }
</style>`;

export function renderLobby(): string {
  return `
    <!-- Vue 3 : Lobby Hébergé / Local (Architecture 100vh - DA carrée & HUD PropJV) -->
    <div id="view-lobby" class="view modal-view lobby-stage-view hidden">
      <!-- 1. Barre supérieure unifiée (identique au menu principal & écrans secondaires) -->
      <header class="lobby-toolbar">
        <div class="lobby-top-inner">
          <div class="lobby-top-left">
            <button class="local-back-btn lobby-exit-btn" id="btn-back-main-from-online" type="button">
              ← QUITTER
            </button>
          </div>

          <h1 class="local-brand-title">
            <span class="purple-text">SALON</span>
            <span class="stats-header-sep">·</span>
            <span class="blue-text">MULTIJOUEUR</span>
          </h1>

          <nav class="lobby-toolbar-actions" aria-label="Outils du salon">
            <button id="btn-open-players-list" class="mm-top-btn lobby-top-btn" type="button" aria-label="Afficher la liste des joueurs">
              <span>JOUEURS</span>
              <span class="mm-notif-badge lobby-count-badge" id="lobby-players-count">0 / 12</span>
            </button>
            <button id="btn-open-leaderboard" class="mm-top-btn lobby-top-btn" type="button">
              CLASSEMENT
            </button>
            <button id="btn-lobby-achievements" class="mm-top-btn lobby-top-btn" type="button">
              SUCCÈS
            </button>
          </nav>
        </div>
      </header>

      <!-- 2. Scène centrale 2.5D plein cadre avec scrim architectural & HUD -->
      <main class="lobby-scene" aria-label="Salon de jeu">
        <div class="lobby-scrim" aria-hidden="true"></div>

        <!-- Action HUD haut-gauche : bouton Paramétrer le salon -->
        <div class="lobby-hud-top-left">
          <button
            id="btn-lobby-room-settings"
            class="lobby-room-settings-btn"
            type="button"
            disabled
            aria-disabled="true"
            title="Paramétrer le salon (bientôt disponible)"
          >
            <svg class="lobby-room-settings-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
            </svg>
            <span class="lobby-room-settings-label">PARAMÉTRER LE SALON</span>
          </button>
        </div>

        <!-- Compte à rebours HUD haut-centre (style hud-timer-card) -->
        <div id="lobby-countdown-banner" class="lobby-countdown" style="display: none;">
          <div class="lobby-countdown-head">LANCEMENT IMMINENT</div>
          <div class="lobby-countdown-body">DÉBUT DANS <span id="lobby-countdown-sec">5</span>S</div>
        </div>

        <div class="lobby-stage" id="lobby-stage">
          <div class="lobby-loading">Connexion au salon...</div>
        </div>
      </main>

      <aside id="lobby-chat-panel" aria-label="Chat du salon"></aside>

      <!-- 3. Barre de commande inférieure -->
      <footer class="lobby-footer">
        <div class="lobby-footer-inner">
          <div class="lobby-room-info-group">
            <div class="lobby-room-name-card">
              <span class="lobby-room-key-label">NOM DU SALON</span>
              <strong id="lobby-room-name" class="lobby-room-name-display" title="Salon de PropJV">Salon de PropJV</strong>
            </div>

            <!-- Seul ce bloc contient le bouton qui copie le code -->
            <div class="lobby-room-key">
              <div class="lobby-room-key-meta">
                <span class="lobby-room-key-label">CODE DU SALON</span>
                <strong id="lobby-room-key">LOCAL-XXXX</strong>
              </div>
              <button id="btn-copy-key" class="copy-key-btn" type="button" title="Copier le code du salon" aria-label="Copier le code du salon">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter">
                  <rect x="9" y="9" width="13" height="13"></rect>
                  <path d="M5 15H4V4h11v1"></path>
                </svg>
                <span id="copy-tooltip" class="copy-tooltip">COPIÉ !</span>
              </button>
            </div>
          </div>

          <!-- Progression préparation de l'escouade -->
          <div class="lobby-readiness-strip">
            <div class="lobby-readiness-top">
              <span class="lobby-readiness-label">PRÉPARATION DE L'ÉQUIPE</span>
              <strong class="lobby-readiness-ratio" id="lobby-ready-count">0 / 1</strong>
            </div>
            <div class="lobby-readiness-track" aria-hidden="true">
              <div class="lobby-readiness-fill" id="lobby-readiness-fill" style="width: 0%;"></div>
            </div>
          </div>

          <!-- Bouton de préparation -->
          <button id="btn-toggle-ready" class="mm-cta-play lobby-ready-btn secondary" type="button" aria-pressed="false">
            <span class="mm-cta-bar" aria-hidden="true"></span>
            <span class="mm-cta-content">
              <span class="mm-cta-title lobby-ready-title">PRÊT</span>
              <span class="mm-cta-sub lobby-ready-sub" id="lobby-ready-sub">CONFIRMER MA POSITION</span>
            </span>
            <span class="mm-cta-arrow lobby-ready-arrow" id="lobby-ready-arrow" aria-hidden="true">→</span>
          </button>
        </div>
      </footer>

      <div id="lobby-room-settings-modal" class="lobby-room-settings-modal" hidden>
        <form id="lobby-room-settings-form" class="lobby-room-settings-card" role="dialog" aria-modal="true" aria-labelledby="lobby-room-settings-title">
          <div class="lobby-room-settings-heading">
            <h2 id="lobby-room-settings-title">CONFIGURATION DU SALON</h2>
            <p>Gère le nom, les places et l’accès à ton salon.</p>
          </div>
          <label class="lobby-room-settings-field">
            <span>Nom du salon</span>
            <input id="lobby-room-name-input" type="text" maxlength="32" required autocomplete="off" />
          </label>
          <label class="lobby-room-settings-field">
            <span>Nombre maximum de joueurs</span>
            <input id="lobby-room-max-players" type="number" min="2" max="12" step="1" required />
            <small>Entre 2 et 12 joueurs</small>
          </label>
          <label class="lobby-room-settings-field">
            <span>Accès au salon</span>
            <select id="lobby-room-visibility">
              <option value="PUBLIC">Public</option>
              <option value="PRIVATE">Privé</option>
            </select>
          </label>
          <p id="lobby-room-settings-error" class="lobby-room-settings-error" role="alert" aria-live="polite"></p>
          <div class="lobby-room-settings-actions">
            <button id="btn-cancel-room-settings" class="lobby-room-settings-cancel" type="button">ANNULER</button>
            <button id="btn-save-room-settings" class="lobby-room-settings-save" type="submit">ENREGISTRER</button>
          </div>
        </form>
      </div>

      <!-- Modal : Liste complète des joueurs (1 à 12) -->
      <div id="lobby-players-modal" class="lobby-players-modal" style="display: none;">
        <div class="lobby-players-modal-card">
          <div class="lobby-players-modal-header">
            <div class="lobby-players-modal-title-wrap">
              <span class="local-kicker">EFFECTIFS DU SALON</span>
              <h3 id="lobby-modal-title" class="view-title blue-text">LISTE DES JOUEURS</h3>
            </div>
            <button id="btn-close-players-modal" class="friends-flat-btn lobby-modal-close-btn" type="button">✕ FERMER</button>
          </div>
          <div id="lobby-players-list" class="lobby-players-modal-list"></div>
        </div>
      </div>

      <div id="lobby-leaderboard-modal" class="lobby-players-modal" style="display: none;">
        <div class="lobby-players-modal-card">
          <div class="lobby-players-modal-header">
            <div class="lobby-players-modal-title-wrap">
              <span class="local-kicker">SCORES CUMULÉS DE LA PARTIE</span>
              <h3 class="view-title blue-text">CLASSEMENT</h3>
            </div>
            <button id="btn-close-leaderboard" class="friends-flat-btn lobby-modal-close-btn" type="button">✕ FERMER</button>
          </div>
          <div id="lobby-leaderboard-list" class="lobby-players-modal-list lobby-leaderboard-list"></div>
        </div>
      </div>

      <!-- Vote de la carte : ouvert quand tous les joueurs sont prêts -->
      <div id="map-vote-overlay" class="map-vote-overlay" style="display: none;">
        <div class="map-vote-header">
          <span class="local-kicker">SÉLECTION TACTIQUE</span>
          <h2 class="view-title blue-text">VOTE DE LA CARTE</h2>
          <div id="map-vote-status" class="map-vote-status"></div>
        </div>
        <div id="map-vote-grid" class="map-vote-grid"></div>
      </div>
      ${MAP_VOTE_STYLE}
      <style>
        .lobby-room-settings-modal[hidden] { display: none; }
        .lobby-room-settings-btn[hidden] { display: none; }
        .lobby-room-settings-btn { cursor: pointer; }
        .lobby-room-settings-btn:hover:not(:disabled) {
          border-color: rgba(170, 91, 240, 0.55); color: #ffffff; opacity: 1;
        }
        .lobby-room-settings-btn:disabled { cursor: not-allowed; opacity: 0.55; }
        .lobby-room-settings-modal {
          position: absolute; inset: 0; z-index: 90; display: grid; place-items: center;
          padding: 1rem; background: rgba(5, 6, 12, 0.78); backdrop-filter: blur(9px);
          color-scheme: dark;
        }
        .lobby-room-settings-card {
          width: min(100%, 460px); max-height: calc(100vh - 2rem); overflow-y: auto;
          display: flex; flex-direction: column; gap: 1.1rem;
          padding: clamp(1.35rem, 3.5vw, 2rem);
          background: radial-gradient(ellipse at top left, rgba(56, 189, 248, 0.09), transparent 48%),
            linear-gradient(150deg, #1a1c27 0%, #11131b 76%);
          border: 1px solid rgba(148, 163, 184, 0.2); border-top: 3px solid var(--color-cyan);
          box-shadow: 0 24px 80px rgba(0, 0, 0, 0.7), 0 0 36px rgba(56, 189, 248, 0.08);
          color: #f8fafc;
        }
        .lobby-room-settings-heading h2 {
          margin: 0; font-family: var(--font-display); font-size: clamp(1.65rem, 4vw, 2rem);
          line-height: 1.15; letter-spacing: 1.4px; color: #58c8f3;
          text-shadow: 0 0 18px rgba(56, 189, 248, 0.16);
        }
        .lobby-room-settings-heading p { margin: 0.45rem 0 0; color: #9ca3af; font-size: 0.95rem; }
        .lobby-room-settings-field {
          display: flex; flex-direction: column; gap: 0.5rem; color: #e5e7eb;
          font-size: 1rem; font-weight: 700;
        }
        .lobby-room-settings-field input, .lobby-room-settings-field select {
          box-sizing: border-box; width: 100%; min-height: 48px; padding: 0.72rem 0.85rem;
          color: #f8fafc; background-color: #11141d;
          border: 1px solid rgba(148, 163, 184, 0.27); border-radius: 3px;
          font: inherit; font-size: 1rem; font-weight: 600; transition: border-color 160ms ease, box-shadow 160ms ease;
        }
        .lobby-room-settings-field input:focus, .lobby-room-settings-field select:focus {
          outline: none; border-color: var(--color-cyan); box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.13);
        }
        .lobby-room-settings-field select {
          appearance: none; padding-right: 2.7rem;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%2394A3B8' stroke-width='2' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
          background-repeat: no-repeat; background-position: right 0.9rem center;
        }
        .lobby-room-settings-field option { color: #f8fafc; background: #171a24; }
        #lobby-room-max-players { appearance: textfield; }
        #lobby-room-max-players::-webkit-inner-spin-button, #lobby-room-max-players::-webkit-outer-spin-button {
          appearance: none; margin: 0;
        }
        .lobby-room-settings-field small { color: #9ca3af; font-size: 0.88rem; font-weight: 500; }
        .lobby-room-settings-error { min-height: 1.2em; margin: 0; color: #fda4af; font-size: 0.92rem; }
        .lobby-room-settings-actions { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.15rem; }
        .lobby-room-settings-actions button {
          min-height: 46px; padding: 0.72rem 1.15rem; border-radius: 3px;
          font-family: var(--font-display); font-size: 1rem; letter-spacing: 1.1px; cursor: pointer;
          transition: background-color 160ms ease, border-color 160ms ease, transform 160ms ease;
        }
        .lobby-room-settings-cancel {
          color: #d1d5db; background: rgba(255,255,255,0.025); border: 1px solid rgba(148,163,184,0.32);
        }
        .lobby-room-settings-cancel:hover { background: rgba(255,255,255,0.08); border-color: rgba(148,163,184,0.55); }
        .lobby-room-settings-save {
          color: #06121a; background: var(--color-cyan); border: 1px solid var(--color-cyan);
          box-shadow: 0 5px 16px rgba(56,189,248,0.17);
        }
        .lobby-room-settings-save:hover:not(:disabled) {
          background: #7dd3fc; border-color: #7dd3fc; transform: translateY(-1px);
        }
        .lobby-room-settings-save:disabled { opacity: 0.55; cursor: wait; box-shadow: none; }
        .lobby-room-settings-card::-webkit-scrollbar { width: 8px; }
        .lobby-room-settings-card::-webkit-scrollbar-track { background: #10121a; }
        .lobby-room-settings-card::-webkit-scrollbar-thumb { background: #3c4656; border: 2px solid #10121a; }
        .lobby-slot-header { position: relative; justify-content: center; flex-wrap: nowrap; }
        .lobby-slot-player-info { display: flex; flex-direction: column; align-items: center; gap: 4px; }
        .lobby-slot-header .lobby-slot-kick-btn { position: absolute; top: 0; right: 0; }
        .lobby-room-info-group { display: flex; align-items: center; gap: 0.65rem; min-width: 0; }
        .lobby-room-name-card {
          display: flex; flex-direction: column; gap: 0.1rem; min-width: 0;
          max-width: min(24vw, 320px); padding: 0.38rem 0.8rem 0.38rem 0.95rem;
          background: rgba(255, 255, 255, 0.025); border: 1px solid rgba(255,255,255,0.12);
          border-left: 3px solid var(--color-purple);
        }
        .lobby-room-name-display {
          display: block; width: 100%; max-width: min(24vw, 320px); overflow: hidden;
          text-overflow: ellipsis; white-space: nowrap;
        }
        @media (max-width: 600px) {
          .lobby-room-info-group { gap: 0.35rem; }
          .lobby-room-name-card, .lobby-room-name-display { max-width: min(32vw, 180px); }
          .lobby-room-settings-card { max-height: 92vh; overflow-y: auto; }
        }
      </style>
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
  const lobbyRoomName = document.getElementById('lobby-room-name');
  const copyTooltip = document.getElementById('copy-tooltip');
  const btnToggleReady = document.getElementById('btn-toggle-ready');
  const btnOpenPlayersList = document.getElementById('btn-open-players-list');
  const btnClosePlayersModal = document.getElementById('btn-close-players-modal');
  const playersModal = document.getElementById('lobby-players-modal');
  const btnOpenLeaderboard = document.getElementById('btn-open-leaderboard');
  const btnCloseLeaderboard = document.getElementById('btn-close-leaderboard');
  const leaderboardModal = document.getElementById('lobby-leaderboard-modal');
  const leaderboardList = document.getElementById('lobby-leaderboard-list');
  const lobbyPlayersList = document.getElementById('lobby-players-list');
  const lobbyPlayersCount = document.getElementById('lobby-players-count');
  const lobbyModalTitle = document.getElementById('lobby-modal-title');
  const lobbyStage = document.getElementById('lobby-stage');
  const lobbyReadyCount = document.getElementById('lobby-ready-count');
  const lobbyAchievementsButton = document.getElementById('btn-lobby-achievements');
  const countdownBanner = document.getElementById('lobby-countdown-banner');
  const countdownSec = document.getElementById('lobby-countdown-sec');
  const roomSettingsButton = document.getElementById('btn-lobby-room-settings') as HTMLButtonElement | null;
  const roomSettingsModal = document.getElementById('lobby-room-settings-modal');
  const roomSettingsForm = document.getElementById('lobby-room-settings-form') as HTMLFormElement | null;
  const roomNameInput = document.getElementById('lobby-room-name-input') as HTMLInputElement | null;
  const roomMaxPlayersInput = document.getElementById('lobby-room-max-players') as HTMLInputElement | null;
  const roomVisibilitySelect = document.getElementById('lobby-room-visibility') as HTMLSelectElement | null;
  const roomSettingsError = document.getElementById('lobby-room-settings-error');
  const saveRoomSettingsButton = document.getElementById('btn-save-room-settings') as HTMLButtonElement | null;
  const cancelRoomSettingsButton = document.getElementById('btn-cancel-room-settings');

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
        <div class="map-vote-label">${escapeHtml(o.label)}${o.subtitle ? `<small>${escapeHtml(o.subtitle)}</small>` : ''}</div>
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
  let currentRoomKey = '';
  let currentRoomName = 'Salon de PropJV';
  let currentRoomMaxPlayers = 12;
  let currentRoomVisibility: RoomVisibility = 'PUBLIC';
  const lobbyChat = new LobbyChatManager({
    onSendMessage: (text) => networkManager.send(MessageType.CHAT_MESSAGE, { text }),
    getLocalPlayerId: () => networkManager.localPlayerId
  });
  if (viewLobby) {
    const chatPanel = viewLobby.querySelector<HTMLElement>('#lobby-chat-panel');
    if (chatPanel) lobbyChat.mount(chatPanel);
  }
  networkManager.on<ChatMessagePayload>(MessageType.CHAT_MESSAGE, (payload) => {
    if (!viewLobby?.classList.contains('active') || viewLobby.classList.contains('hidden')) return;
    lobbyChat.addMessage(payload);
  });
  lobbyAchievementsButton?.addEventListener('click', () => {
    const achievements = document.getElementById('view-achievements');
    if (!achievements) return;
    achievements.classList.add('lobby-achievements-overlay');
    achievements.classList.remove('hidden');
    requestAnimationFrame(() => achievements.classList.add('active'));
    document.getElementById('btn-achievements')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  roomSettingsButton?.addEventListener('click', () => {
    if (!roomSettingsModal || roomSettingsButton.hidden || roomSettingsButton.disabled) return;
    if (roomNameInput) roomNameInput.value = currentRoomName;
    if (roomMaxPlayersInput) {
      roomMaxPlayersInput.min = String(Math.max(2, currentPlayers.length));
      roomMaxPlayersInput.value = String(currentRoomMaxPlayers);
    }
    if (roomVisibilitySelect) roomVisibilitySelect.value = currentRoomVisibility;
    if (roomSettingsError) roomSettingsError.textContent = '';
    roomSettingsModal.hidden = false;
    roomNameInput?.focus();
  });
  cancelRoomSettingsButton?.addEventListener('click', () => {
    if (roomSettingsModal) roomSettingsModal.hidden = true;
  });
  roomSettingsModal?.addEventListener('click', (event) => {
    if (event.target === roomSettingsModal) roomSettingsModal.hidden = true;
  });
  roomSettingsForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!roomNameInput || !roomMaxPlayersInput || !roomVisibilitySelect || !saveRoomSettingsButton) return;
    if (!roomSettingsForm.reportValidity()) return;

    const payload: RoomSettingsPayload = {
      roomName: roomNameInput.value.trim(),
      maxPlayers: Number(roomMaxPlayersInput.value),
      visibility: roomVisibilitySelect.value as RoomVisibility
    };
    if (roomSettingsError) roomSettingsError.textContent = '';
    saveRoomSettingsButton.disabled = true;
    networkManager.send(MessageType.UPDATE_ROOM_SETTINGS, payload);
  });
  networkManager.on<RoomSettingsUpdatedPayload>(MessageType.ROOM_SETTINGS_UPDATED, (payload) => {
    if (saveRoomSettingsButton) saveRoomSettingsButton.disabled = false;
    if (payload.success) {
      if (roomSettingsModal) roomSettingsModal.hidden = true;
      return;
    }
    if (roomSettingsError) roomSettingsError.textContent = payload.message || 'Impossible de modifier les paramètres du salon.';
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && roomSettingsModal && !roomSettingsModal.hidden) {
      roomSettingsModal.hidden = true;
    }
  });
  let animFrame = 0;

  // Chargement des spritesheets IdleHuntLeft / IdleHuntRight (grille 3x3, 8 frames actives + 9e case vide)
  // et recolorisation dynamique via Méthode 2
  const hunterSpriteLeft = new Image();
  hunterSpriteLeft.src = '/assets/characters/Hunter/IdleHuntLeft.png';
  hunterSpriteLeft.onload = () => drawLobbyAvatars();
  const hunterSpriteRight = new Image();
  hunterSpriteRight.src = '/assets/characters/Hunter/IdleHuntRight.png';
  hunterSpriteRight.onload = () => drawLobbyAvatars();

  function drawLobbyAvatars(): void {
    const canvases = document.querySelectorAll<HTMLCanvasElement>('.lobby-avatar-canvas');
    canvases.forEach((canvas, idx) => {
      const facing = canvas.dataset.facing === 'right' ? 'right' : 'left';
      const sprite =
        facing === 'right' && hunterSpriteRight.complete && hunterSpriteRight.naturalWidth > 0
          ? hunterSpriteRight
          : hunterSpriteLeft;
      if (!sprite.complete || sprite.naturalWidth === 0) return;

      const hunterColor = normalizeCharacterColorId(canvas.dataset.hunterColor);
      const hunterHat = normalizeCharacterHatId(canvas.dataset.hunterHat);
      const source = getRecoloredSpriteSource(sprite, 'hunter', hunterColor);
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
        source,
        col * frameW,
        row * frameH,
        frameW,
        frameH,
        0,
        0,
        canvas.width,
        canvas.height
      );
      drawPaletteFinishOverlay(ctx, source, col * frameW, row * frameH, frameW, frameH, 0, 0, canvas.width, canvas.height, hunterColor, performance.now());
      drawHatOnHunterFrame(
        ctx,
        hunterHat,
        facing === 'right' ? 'idle_right' : 'idle_left',
        frameIndex,
        0,
        0,
        canvas.width,
        frameW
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
      lobbyChat.close();
      lobbyChat.clearMessages();
      currentRoomKey = '';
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
  if (btnOpenLeaderboard && leaderboardModal) {
    btnOpenLeaderboard.addEventListener('click', () => {
      leaderboardModal.style.display = 'flex';
    });
  }
  if (btnCloseLeaderboard && leaderboardModal) {
    btnCloseLeaderboard.addEventListener('click', () => {
      leaderboardModal.style.display = 'none';
    });
  }
  leaderboardModal?.addEventListener('click', (event) => {
    if (event.target === leaderboardModal) leaderboardModal.style.display = 'none';
  });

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

  lobbyStage?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('.lobby-extra-players-pill') && playersModal) {
      playersModal.style.display = 'flex';
      return;
    }
    handleKickClick(target);
  });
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
      ? `<button type="button" class="lobby-extra-players-pill">+ ${extraCount} AUTRE(S) · VOIR LA LISTE →</button>`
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
    const facing = posClass === 'pos-left' || posClass === 'pos-far-left' ? 'right' : 'left';
    const crownHtml = p.isHost ? '<span class="lobby-host-crown" title="Hôte du salon">👑</span>' : '';
    const statusIcon = p.isReady
      ? '<span class="lobby-status-icon ready" title="Prêt">PRÊT</span>'
      : '<span class="lobby-status-icon not-ready" title="En attente">ATTENTE</span>';
    const kickHtml = showKick
      ? `<button class="lobby-slot-kick-btn" data-player-id="${p.id}" data-player-name="${escapeHtml(p.name)}" title="Expulser ${escapeHtml(p.name)}">✕</button>`
      : '';

    return `
      <div class="lobby-slot ${posClass} ${isMe ? 'is-me' : ''} ${p.isReady ? 'is-ready' : 'not-ready'}">
        <div class="lobby-slot-header">
          <div class="lobby-slot-player-info">
            <div class="lobby-nameplate">${crownHtml}<span>${escapeHtml(p.name)}${isMe ? ' (Toi)' : ''}</span></div>
            ${statusIcon}
          </div>
          ${kickHtml}
        </div>
        <canvas class="lobby-avatar-canvas" width="256" height="256" data-facing="${facing}" data-hunter-color="${p.hunterColor ?? 'base'}" data-hunter-hat="${p.hunterHat ?? 'none'}"></canvas>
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
      lobbyModalTitle.textContent = `LISTE DES JOUEURS (${players.length}/${currentRoomMaxPlayers})`;
    }

    lobbyPlayersList.innerHTML = players.map(p => {
      const isMe = p.id === myId;
      const statusClass = p.isReady ? 'ready' : 'not-ready';
      const statusText = p.isReady ? 'PRÊT' : 'EN ATTENTE';
      const crownTag = p.isHost ? '👑 ' : '';
      const meTag = isMe ? ' (Toi)' : '';

      const kickButtonHtml = (amIHost && !isMe)
        ? `<button class="kick-player-btn" data-player-id="${p.id}" data-player-name="${escapeHtml(p.name)}" title="Expulser ce joueur">
             <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter">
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

  function renderLeaderboard(players: LobbyPlayerInfo[], hasPlayedRound: boolean): void {
    if (!leaderboardList) return;

    const sortedPlayers = [...players].sort(
      (a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name)
    );
    leaderboardList.innerHTML = sortedPlayers.map((player) => {
      const score = player.score ?? 0;
      const rank = hasPlayedRound
        ? sortedPlayers.findIndex(entry => (entry.score ?? 0) === score) + 1
        : null;
      const tied = hasPlayedRound && sortedPlayers.filter(entry => (entry.score ?? 0) === score).length > 1;
      const rankLabel = rank === null ? '#-' : `#${rank}${tied ? '(ex)' : ''}`;

      return `
        <div class="player-item lobby-leaderboard-item">
          <span class="lobby-leaderboard-rank">${rankLabel}</span>
          <span class="player-name">${escapeHtml(player.name)}</span>
          <strong class="lobby-leaderboard-score">${score} pts</strong>
        </div>
      `;
    }).join('');
  }

  // Synchronisation de la liste des joueurs du salon via WebSocket
  networkManager.on<LobbyStatePayload>(MessageType.LOBBY_STATE, (payload) => {
    currentPlayers = payload.players;
    currentRoomMaxPlayers = payload.maxPlayers ?? currentRoomMaxPlayers;
    currentRoomVisibility = payload.visibility ?? currentRoomVisibility;
    currentRoomName = payload.roomName || `Salon de ${currentPlayers.find(player => player.isHost)?.name ?? 'PropJV'}`;
    if (lobbyRoomName) {
      lobbyRoomName.textContent = currentRoomName;
      lobbyRoomName.title = currentRoomName;
    }
    if (payload.roomKey && lobbyRoomKey) {
      lobbyRoomKey.textContent = payload.roomKey;
    }
    if (payload.roomKey && payload.roomKey !== currentRoomKey) {
      currentRoomKey = payload.roomKey;
      lobbyChat.clearMessages();
    }
    if (lobbyPlayersCount) {
      lobbyPlayersCount.textContent = `${currentPlayers.length} / ${currentRoomMaxPlayers}`;
    }
    const readyCount = currentPlayers.filter(player => player.isReady).length;
    const totalCount = currentPlayers.length;
    if (lobbyReadyCount) {
      lobbyReadyCount.textContent = `${readyCount} / ${totalCount}`;
    }
    const readinessFill = document.getElementById('lobby-readiness-fill');
    if (readinessFill) {
      const pct = totalCount > 0 ? Math.round((readyCount / totalCount) * 100) : 0;
      readinessFill.style.width = `${pct}%`;
    }

    renderStage(currentPlayers);
    renderPlayersModalList(currentPlayers);
    renderLeaderboard(currentPlayers, (payload.roundNumber ?? 0) > 0);

    const me = currentPlayers.find(p => p.id === networkManager.localPlayerId);
    if (roomSettingsButton) {
      roomSettingsButton.hidden = !me?.isHost;
      roomSettingsButton.disabled = Boolean(payload.canStart);
      roomSettingsButton.title = payload.canStart
        ? 'Annule la préparation avant de modifier le salon'
        : 'Paramétrer le salon';
    }
    if (btnToggleReady && me) {
      const readyTitle = btnToggleReady.querySelector('.lobby-ready-title');
      const readySub = document.getElementById('lobby-ready-sub');
      const readyArrow = document.getElementById('lobby-ready-arrow');
      if (readyTitle) readyTitle.textContent = me.isReady ? 'ANNULER' : 'PRÊT';
      if (readySub) readySub.textContent = me.isReady ? 'STATUT CONFIRMÉ' : 'CLIQUEZ POUR CONFIRMER';
      if (readyArrow) readyArrow.textContent = me.isReady ? '✕' : '→';
      btnToggleReady.setAttribute('aria-pressed', String(me.isReady));
      if (me.isReady) {
        btnToggleReady.classList.remove('secondary');
        btnToggleReady.classList.add('primary');
      } else {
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
    lobbyChat.close();
    lobbyChat.clearMessages();
    currentRoomKey = '';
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
    countdownBanner.style.display = isVoting ? 'none' : 'flex';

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
    lobbyChat.close();
    lobbyChat.clearMessages();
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
