import './admin.css';
import { mountSupervision } from './supervision';
import { mountDataBrowser } from './dataBrowser';
import { mountAudit } from './audit';
import { mountSkins } from './skins';
import { mountDiagnostics } from './diagnostics';
import { API_ORIGIN, getToken, onAuthChange } from '../services/authService';
import { adminIcon } from './icons';

const sections = ['Supervision', 'Traçabilité', 'Données', 'Skins', 'Diagnostic'] as const;

export function initAdmin(): void {
  document.title = 'PropJV — Administration';
  const root = document.getElementById('ui-layer')!;
  root.classList.add('admin-root');
  let generation = 0;
  let selected = 0;
  let disposeSection: (() => void) | undefined;

  function mountSection(): void {
    disposeSection?.();
    const content = root.querySelector<HTMLElement>('.admin-section')!;
    if (selected === 0) disposeSection = mountSupervision(content, () => void checkAccess());
    else if (selected === 1) disposeSection = mountAudit(content, () => void checkAccess());
    else if (selected === 2) disposeSection = mountDataBrowser(content, () => void checkAccess());
    else if (selected === 3) disposeSection = mountSkins(content, () => void checkAccess());
    else if (selected === 4) disposeSection = mountDiagnostics(content, () => void checkAccess());
    else content.innerHTML = '<div class="admin-empty">Cette section sera disponible prochainement.</div>';
  }

  function showMessage(message: string, retry = false): void {
    disposeSection?.();
    root.innerHTML = `<main class="admin-message"><p class="admin-eyebrow">PROPJV / ADMINISTRATION</p>
      <h1>Accès administrateur</h1><p role="status"></p>
      ${retry ? '<button type="button">Réessayer</button>' : ''}<a href="/">Retour au jeu</a></main>`;
    root.querySelector('[role="status"]')!.textContent = message;
    root.querySelector('button')?.addEventListener('click', () => void checkAccess());
  }

  function showPanel(username: string): void {
    root.innerHTML = `<div class="admin-shell"><aside class="admin-sidebar">
      <div><p class="admin-eyebrow">PROPJV</p><h1>Administration</h1><p id="admin-user"></p></div>
      <nav aria-label="Sections administrateur">${sections.map((name, i) =>
        `<button type="button" data-section="${i}" aria-current="${i === selected ? 'page' : 'false'}">${adminIcon((['supervision', 'audit', 'database', 'skins', 'diagnostics'] as const)[i]!)}<span>${name}</span></button>`).join('')}</nav>
      <a class="admin-return" href="/">← Retour au jeu</a></aside>
      <main class="admin-content"><p class="admin-eyebrow">ESPACE ADMINISTRATEUR</p>
      <h2 tabindex="-1">${sections[selected]}</h2><div class="admin-section"></div></main></div>`;
    root.querySelector('#admin-user')!.textContent = username;
    root.querySelectorAll<HTMLButtonElement>('[data-section]').forEach(button => {
      button.addEventListener('click', () => {
        selected = Number(button.dataset.section);
        root.querySelectorAll('[data-section]').forEach(item => item.setAttribute('aria-current', item === button ? 'page' : 'false'));
        const heading = root.querySelector<HTMLHeadingElement>('h2')!;
        heading.textContent = sections[selected]!;
        heading.focus();
        mountSection();
      });
    });
    mountSection();
  }

  async function checkAccess(): Promise<void> {
    const request = ++generation;
    const panelIsMounted = root.querySelector('.admin-shell') !== null;
    if (!panelIsMounted) showMessage('Vérification de votre session…');
    const token = getToken();
    if (!token) {
      disposeSection?.();
      showMessage('Connectez-vous depuis le jeu avec un compte administrateur, puis revenez sur /admin.');
      return;
    }
    try {
      const response = await fetch(`${API_ORIGIN}/api/admin/session`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      if (request !== generation) return;
      if (response.status === 401) {
        disposeSection?.();
        showMessage('Votre session est invalide ou expirée. Reconnectez-vous depuis le jeu.');
        return;
      }
      if (response.status === 403) {
        disposeSection?.();
        showMessage('Accès refusé : ce compte ne dispose pas des droits administrateur.');
        return;
      }
      if (!response.ok) throw new Error('Unavailable');
      const data = await response.json();
      if (request !== generation) return;
      if (data?.success !== true || typeof data?.user?.username !== 'string') throw new Error('Invalid response');
      const currentUsername = root.querySelector<HTMLElement>('#admin-user')?.textContent;
      if (!panelIsMounted || currentUsername !== data.user.username) showPanel(data.user.username);
    } catch {
      // A transient network issue must not discard a form or unsaved edits.
      if (request === generation && !panelIsMounted) showMessage('La vérification est indisponible. Réessayez dans quelques instants.', true);
    }
  }

  onAuthChange((_session, reason) => {
    if (reason !== 'session-refreshed') void checkAccess();
  });
  window.addEventListener('storage', () => void checkAccess());
  window.addEventListener('pageshow', () => void checkAccess());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void checkAccess();
  });
  // Recheck revoked sessions/roles while the administration panel stays open.
  window.setInterval(() => { if (!document.hidden) void checkAccess(); }, 60000);
  void checkAccess();
}
