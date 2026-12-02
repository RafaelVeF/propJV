import { switchView } from './viewManager';
import { fetchCurrentUser, getSession, onAuthChange } from '../services/authService';

const COIN_ICON_HTML = '<img src="/assets/coin.svg" class="coin-icon" alt="🪙" />';

interface ProfileState {
  userId: number | null;
  username: string;
  coins: number;
  score: number;
  seekerWins: number;
  hiderWins: number;
  totalGames: number;
  adminFlag: boolean;
  notificationMessage: string | null;
}

const state: ProfileState = {
  userId: null,
  username: 'Invité',
  coins: 0,
  score: 0,
  seekerWins: 0,
  hiderWins: 0,
  totalGames: 0,
  adminFlag: false,
  notificationMessage: null,
};

let notificationTimeout: number | null = null;

export function showProfileToast(message: string): void {
  state.notificationMessage = message;
  const toast = document.getElementById('profile-toast-message');
  if (toast) {
    toast.textContent = message;
    toast.classList.add('show');
  }

  if (notificationTimeout) clearTimeout(notificationTimeout);
  notificationTimeout = window.setTimeout(() => {
    state.notificationMessage = null;
    if (toast) toast.classList.remove('show');
  }, 2600);
}

// ----------------------------------------------------
// RENDU PRINCIPAL DU DOSSIER DE PROFIL DU JOUEUR
// ----------------------------------------------------
export function renderProfile(): string {
  const totalWins = state.seekerWins + state.hiderWins;

  return `
    <!-- Vue Profil & Dossier Joueur -->
    <div id="view-profile" class="view modal-view profile-modal hidden">
      <header class="local-top-bar">
        <div class="local-top-inner">
          <div class="local-top-left">
            <button type="button" class="local-back-btn" id="btn-back-main-from-profile-top">
              ← RETOUR
            </button>
          </div>

          <h1 class="local-brand-title">
            <span class="purple-text">PROFIL</span>
            <span class="stats-header-sep">&amp;</span>
            <span class="blue-text">DOSSIER</span>
          </h1>

          <div class="local-top-right">
            <div class="profile-balance-widget" id="profile-coins-display" title="Votre solde de pièces d'or">
              ${COIN_ICON_HTML}
              <div class="balance-text-group">
                <span class="balance-amount">${state.coins}</span>
                <span class="balance-label">pièces</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- Toast contextuel pour retours d'actions -->
      <div class="profile-toast ${state.notificationMessage ? 'show' : ''}" id="profile-toast-message" role="status" aria-live="polite">
        ${state.notificationMessage || ''}
      </div>

      <div class="profile-scroll-container">
        <!-- 1. En-tête Dossier Joueur Pleine Largeur -->
        <div class="profile-header-card">
          <!-- Identité Joueur -->
          <div class="profile-player-identity">
            <div class="profile-avatar-glow">
              <span class="profile-avatar-emoji">🕵️</span>
              <span class="status-indicator-dot online" title="En ligne"></span>
            </div>
            <div class="profile-user-info">
              <div class="profile-username-tag">
                <span class="profile-username" id="profile-display-username">${state.username}</span>
                <span class="profile-badge-online" id="profile-session-status">Invité</span>
              </div>
              <span class="profile-rank-tag" id="profile-rank-tag">Joueur</span>
            </div>
          </div>

          <!-- Statistiques Principales en bandeau -->
          <div class="profile-stats-row">
            <div class="profile-stat-box">
              <span class="stat-box-label">SCORE GLOBAL</span>
              <span class="stat-box-value text-cyan" id="profile-score">${state.score}</span>
            </div>
            <div class="profile-stat-box">
              <span class="stat-box-label">VICTOIRES SEEKER</span>
              <span class="stat-box-value text-purple" id="profile-seeker-wins">${state.seekerWins} victoires</span>
            </div>
            <div class="profile-stat-box">
              <span class="stat-box-label">VICTOIRES HIDER</span>
              <span class="stat-box-value text-purple" id="profile-hider-wins">${state.hiderWins} victoires</span>
            </div>
            <div class="profile-stat-box">
              <span class="stat-box-label">TOTAL VICTOIRES</span>
              <span class="stat-box-value text-gold" id="profile-total-wins">${totalWins}</span>
            </div>
          </div>
        </div>

        <!-- 2. Passerelles d'accès rapides (Hub de Navigation) -->
        <div class="profile-hub-section">
          <h3 class="profile-section-title">ACCÈS RAPIDES & GESTION DU JOUEUR</h3>
          <div class="profile-hub-grid">
            <!-- Raccourci Casier -->
            <div class="profile-hub-card" id="card-nav-to-locker">
              <div class="hub-card-icon">🎒</div>
              <div class="hub-card-content">
                <h4 class="hub-card-title">MON CASIER</h4>
                <p class="hub-card-desc">Gérez votre roue de 5 taunts et choisissez votre classe de chasseur active.</p>
              </div>
              <button type="button" class="hub-card-cta" id="btn-hub-goto-locker">
                OUVRIR LE CASIER →
              </button>
            </div>

            <!-- Raccourci Boutique -->
            <div class="profile-hub-card" id="card-nav-to-shop">
              <div class="hub-card-icon">🛍️</div>
              <div class="hub-card-content">
                <h4 class="hub-card-title">LA BOUTIQUE</h4>
                <p class="hub-card-desc">Débloquez de nouvelles répliques provocatrices et armures de chasseur.</p>
              </div>
              <button type="button" class="hub-card-cta" id="btn-hub-goto-shop">
                VISITER LA BOUTIQUE →
              </button>
            </div>

            <!-- Raccourci Succès -->
            <div class="profile-hub-card" id="card-nav-to-achievements">
              <div class="hub-card-icon">🏆</div>
              <div class="hub-card-content">
                <h4 class="hub-card-title">SUCCÈS & DÉFIS</h4>
                <p class="hub-card-desc">Consultez vos 16 hauts faits et réclamez vos récompenses en pièces d'or.</p>
              </div>
              <button type="button" class="hub-card-cta" id="btn-hub-goto-achievements">
                VOIR LES SUCCÈS →
              </button>
            </div>

            <!-- Raccourci Amis -->
            <div class="profile-hub-card" id="card-nav-to-friends">
              <div class="hub-card-icon">👥</div>
              <div class="hub-card-content">
                <h4 class="hub-card-title">LISTE D'AMIS</h4>
                <p class="hub-card-desc">Retrouvez vos contacts, rejoignez des salons et envoyez des invitations.</p>
              </div>
              <button type="button" class="hub-card-cta" id="btn-hub-goto-friends">
                GÉRER MES AMIS →
              </button>
            </div>
          </div>
        </div>

        <!-- 3. Dossier détaillé : Informations de Compte & Historique -->
        <div class="profile-details-section">
          <div class="profile-details-card">
            <h4 class="details-card-title">INFORMATIONS DU COMPTE</h4>
            <div class="details-table">
              <div class="details-row">
                <span class="details-label">Identifiant Joueur :</span>
                <span class="details-val" id="profile-detail-userid">${state.userId ? `#${state.userId}` : 'Session Invité'}</span>
              </div>
              <div class="details-row">
                <span class="details-label">Statut du compte :</span>
                <span class="details-val" id="profile-detail-status">${state.userId ? 'Compte vérifié & actif' : 'Invité temporaire'}</span>
              </div>
              <div class="details-row">
                <span class="details-label">Rôle système :</span>
                <span class="details-val" id="profile-detail-role">${state.adminFlag ? 'Administrateur PropJV' : 'Membre'}</span>
              </div>
              <div class="details-row">
                <span class="details-label">Solde disponible :</span>
                <span class="details-val text-gold" id="profile-detail-balance">${state.coins} pièces</span>
              </div>
            </div>
          </div>

          <div class="profile-details-card">
            <h4 class="details-card-title">ÉVALUATION DES PERFORMANCES</h4>
            <div class="details-table">
              <div class="details-row">
                <span class="details-label">Score total cumulé :</span>
                <span class="details-val text-cyan" id="profile-detail-score">${state.score} pts</span>
              </div>
              <div class="details-row">
                <span class="details-label">Victoires Chasseur :</span>
                <span class="details-val text-purple" id="profile-detail-seeker">${state.seekerWins}</span>
              </div>
              <div class="details-row">
                <span class="details-label">Victoires Prop (Dissimulation) :</span>
                <span class="details-val text-purple" id="profile-detail-hider">${state.hiderWins}</span>
              </div>
              <div class="details-row">
                <span class="details-label">Ratio Victoires :</span>
                <span class="details-val" id="profile-detail-winratio">${totalWins > 0 ? `${totalWins} victoires enregistrées` : 'En attente de matchs'}</span>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  `;
}

// ----------------------------------------------------
// CONTRÔLEUR ET INTERACTIONS DU PROFIL
// ----------------------------------------------------
export function initProfile(): void {
  const viewMain = document.getElementById('view-main');
  const viewProfile = document.getElementById('view-profile');
  const viewLocker = document.getElementById('view-locker');
  const viewShop = document.getElementById('view-shop');
  const viewAchievements = document.getElementById('view-achievements');
  const viewFriends = document.getElementById('view-friends');
  const btnBackTop = document.getElementById('btn-back-main-from-profile-top');

  const syncPlayerProfile = () => {
    const user = getSession()?.user;
    state.userId = user?.userId ? Number(user.userId) : null;
    state.username = user?.username ?? 'Invité';
    state.coins = user?.currencyBalance ?? 0;
    state.score = user?.stats?.totalScore ?? 0;
    state.seekerWins = user?.stats?.seekerWins ?? 0;
    state.hiderWins = user?.stats?.hiderWins ?? 0;
    state.adminFlag = Boolean(user?.adminFlag);

    const setText = (id: string, value: string) => {
      const element = document.getElementById(id);
      if (element) element.textContent = value;
    };

    setText('profile-display-username', state.username);
    setText('profile-session-status', user ? 'Connecté' : 'Invité');
    setText('profile-score', String(state.score));
    setText('profile-seeker-wins', `${state.seekerWins} victoires`);
    setText('profile-hider-wins', `${state.hiderWins} victoires`);
    setText('profile-total-wins', String(state.seekerWins + state.hiderWins));
    setText('profile-rank-tag', user ? `Joueur • ${user.adminFlag ? 'Administrateur' : 'Membre'}` : 'Invité');

    setText('profile-detail-userid', state.userId ? `#${state.userId}` : 'Session Invité');
    setText('profile-detail-status', user ? 'Compte vérifié & actif' : 'Invité temporaire');
    setText('profile-detail-role', state.adminFlag ? 'Administrateur PropJV' : 'Membre');
    setText('profile-detail-balance', `${state.coins} pièces`);
    setText('profile-detail-score', `${state.score} pts`);
    setText('profile-detail-seeker', String(state.seekerWins));
    setText('profile-detail-hider', String(state.hiderWins));
    const totalWins = state.seekerWins + state.hiderWins;
    setText('profile-detail-winratio', totalWins > 0 ? `${totalWins} victoires enregistrées` : 'En attente de matchs');

    const balanceAmount = document.querySelector('#profile-coins-display .balance-amount');
    if (balanceAmount) balanceAmount.textContent = String(state.coins);
  };

  syncPlayerProfile();

  onAuthChange((_session, reason) => {
    syncPlayerProfile();
    if (reason === 'login') {
      void fetchCurrentUser().catch((error) =>
        console.warn('Actualisation du profil impossible :', error)
      );
    }
  });

  if (btnBackTop) {
    btnBackTop.addEventListener('click', () => switchView(viewProfile, viewMain));
  }

  // Clics de navigation rapide vers les sous-sections
  const bindNav = (elementId: string, targetView: HTMLElement | null) => {
    const el = document.getElementById(elementId);
    if (el && targetView) {
      el.addEventListener('click', () => switchView(viewProfile, targetView));
    }
  };

  bindNav('btn-hub-goto-locker', viewLocker);
  bindNav('card-nav-to-locker', viewLocker);
  bindNav('btn-hub-goto-shop', viewShop);
  bindNav('card-nav-to-shop', viewShop);
  bindNav('btn-hub-goto-achievements', viewAchievements);
  bindNav('card-nav-to-achievements', viewAchievements);
  bindNav('btn-hub-goto-friends', viewFriends);
  bindNav('card-nav-to-friends', viewFriends);

  // Rechargement des stats quand la vue s'ouvre
  if (viewProfile) {
    const observer = new MutationObserver(() => {
      if (viewProfile.classList.contains('active') && !viewProfile.classList.contains('hidden')) {
        syncPlayerProfile();
        void fetchCurrentUser().then(() => syncPlayerProfile()).catch(() => {});
      }
    });
    observer.observe(viewProfile, { attributes: true, attributeFilter: ['class'] });
  }
}
