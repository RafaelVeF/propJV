import type { CollectionDefinition } from './freeplayTypes.js';
import type { TrackerSnapshot } from './QuestTracker.js';

/**
 * Journal de visite : bouton permanent (haut-gauche, touche J) et fenêtre listant
 * les quêtes suivies, la collection de canards et les succès.
 */

function escapeHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const MATERIAL_COLORS: Record<string, string> = {
    fer: '#8a8f98',
    bronze: '#b0703c',
    argent: '#c9d1da',
    or: '#e7b52c',
    platine: '#d9dde3',
    cristal: '#93e1ff',
    diamant: '#e9f6ff'
};

const BOOK_ICON = `
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 7h6"/><path d="M9 11h6"/>
  </svg>`;

export function renderQuestJournalTemplate(): string {
    return `
      <button type="button" id="btn-tour-journal" class="tour-journal-btn" title="Journal de visite (J)" aria-label="Ouvrir le journal de visite">
        ${BOOK_ICON}
        <span class="tour-journal-btn-label">Journal</span>
        <span id="tour-journal-btn-count" class="tour-journal-btn-count" hidden>0</span>
        <kbd class="tour-journal-btn-key">J</kbd>
      </button>

      <div id="tour-journal-overlay" class="tour-modal-backdrop" hidden role="dialog" aria-modal="true" aria-labelledby="tour-journal-title">
        <article class="tour-journal-card">
          <div class="tour-poi-accent-bar" aria-hidden="true"></div>
          <header class="tour-journal-header">
            <h2 id="tour-journal-title" class="tour-journal-title">Journal de visite</h2>
            <button type="button" id="btn-tour-journal-close" class="tour-modal-close-x" aria-label="Fermer le journal">×</button>
          </header>
          <div class="tour-journal-body">
            <section class="tour-journal-section">
              <h3 class="tour-journal-section-title">Quêtes <span id="tour-journal-quests-count"></span></h3>
              <div id="tour-journal-quests" class="tour-journal-quests"></div>
            </section>
            <section class="tour-journal-section">
              <h3 class="tour-journal-section-title"><span id="tour-journal-collection-title">Collection</span> <span id="tour-journal-collection-count"></span></h3>
              <p id="tour-journal-collection-hint" class="tour-journal-hint"></p>
              <div id="tour-journal-collection" class="tour-journal-collection"></div>
            </section>
            <section class="tour-journal-section">
              <h3 class="tour-journal-section-title">Succès <span id="tour-journal-achievements-count"></span></h3>
              <div id="tour-journal-achievements" class="tour-journal-achievements"></div>
            </section>
          </div>
          <footer class="tour-poi-footer">
            <span class="tour-poi-esc-hint"><kbd>J</kbd> ou <kbd>Échap</kbd> Fermer</span>
          </footer>
        </article>
      </div>
    `;
}

export class QuestJournal {
    private open = false;
    private abortController: AbortController | null = null;
    private latest: TrackerSnapshot | null = null;

    constructor(
        private readonly collection: CollectionDefinition | undefined,
        private readonly onOpenChange: (open: boolean) => void
    ) { }

    public bind(): void {
        this.abortController?.abort();
        const ac = new AbortController();
        this.abortController = ac;
        const { signal } = ac;
        document.getElementById('btn-tour-journal')?.addEventListener('click', () => this.toggle(), { signal });
        document.getElementById('btn-tour-journal-close')?.addEventListener('click', () => this.setOpen(false), { signal });
        document.getElementById('tour-journal-overlay')?.addEventListener(
            'click',
            (e) => {
                if (e.target === e.currentTarget) this.setOpen(false);
            },
            { signal }
        );
    }

    public isOpen(): boolean {
        return this.open;
    }

    public toggle(): void {
        this.setOpen(!this.open);
    }

    public setOpen(open: boolean): void {
        if (this.open === open) return;
        this.open = open;
        const overlay = document.getElementById('tour-journal-overlay');
        if (overlay) {
            overlay.hidden = !open;
            overlay.classList.toggle('is-open', open);
        }
        document.getElementById('btn-tour-journal')?.classList.remove('has-news');
        if (open && this.latest) this.render(this.latest);
        this.onOpenChange(open);
    }

    /** Signale une nouveauté sur le bouton (petit halo) tant que le journal n'est pas ouvert */
    public flagNews(): void {
        if (!this.open) document.getElementById('btn-tour-journal')?.classList.add('has-news');
    }

    public sync(snapshot: TrackerSnapshot): void {
        this.latest = snapshot;
        const active = snapshot.quests.filter((q) => q.started && !q.completed).length;
        const countEl = document.getElementById('tour-journal-btn-count');
        if (countEl) {
            countEl.textContent = String(active);
            countEl.hidden = active === 0;
        }
        if (this.open) this.render(snapshot);
    }

    private render(snapshot: TrackerSnapshot): void {
        // --- Quêtes : en cours d'abord, puis terminées ; les quêtes non commencées n'apparaissent pas
        const visible = snapshot.quests.filter((q) => q.started);
        const ordered = [...visible.filter((q) => !q.completed), ...visible.filter((q) => q.completed)];
        const done = visible.filter((q) => q.completed).length;
        const questsEl = document.getElementById('tour-journal-quests');
        const questsCount = document.getElementById('tour-journal-quests-count');
        if (questsCount) questsCount.textContent = visible.length > 0 ? `${done} / ${visible.length}` : '';
        if (questsEl) {
            questsEl.innerHTML = ordered.length === 0
                ? '<p class="tour-journal-empty">Aucune quête pour l\'instant. Parle aux étudiants et au personnel : certains ont besoin d\'aide !</p>'
                : ordered.map((q) => {
                    const steps = q.steps.map((s) => {
                        const progress = s.progress ? ` <span class="tour-journal-step-progress">${s.progress.have} / ${s.progress.total}</span>` : '';
                        return `<li class="${s.done ? 'is-done' : ''}"><span class="tour-journal-check" aria-hidden="true">${s.done ? '✓' : ''}</span>${escapeHtml(s.label)}${progress}</li>`;
                    }).join('');
                    return `
                      <div class="tour-journal-quest ${q.completed ? 'is-complete' : ''} ${q.def.hidden ? 'is-secret' : ''}">
                        <div class="tour-journal-quest-head">
                          <strong>${escapeHtml(q.def.title)}</strong>
                          <span class="tour-journal-quest-tag">${q.completed ? 'Terminée' : q.def.hidden ? 'Quête cachée' : 'En cours'}</span>
                        </div>
                        <p class="tour-journal-quest-summary">${escapeHtml(q.def.summary)}</p>
                        <ul class="tour-journal-steps">${steps}</ul>
                      </div>`;
                }).join('');
        }

        // --- Collection : une case par canard, "?" tant qu'il n'est pas trouvé
        const found = snapshot.collection.filter((c) => c.found).length;
        const titleEl = document.getElementById('tour-journal-collection-title');
        if (titleEl && this.collection) titleEl.textContent = this.collection.title;
        const collCount = document.getElementById('tour-journal-collection-count');
        if (collCount) collCount.textContent = `${found} / ${snapshot.collection.length}`;
        const hintEl = document.getElementById('tour-journal-collection-hint');
        if (hintEl) {
            hintEl.textContent = this.collection
                ? `Chaque canard trouvé est exposé dans la salle « ${this.collection.roomLabel} ».`
                : '';
        }
        const collEl = document.getElementById('tour-journal-collection');
        if (collEl) {
            collEl.innerHTML = snapshot.collection.map((c) => {
                const color = MATERIAL_COLORS[c.item.material] ?? '#e7b52c';
                const locked = this.collection?.lockedIcon;
                if (c.found) {
                    const icon = c.item.icon
                        ? `<img class="tour-journal-duck-img" src="${escapeHtml(c.item.icon)}" alt="" />`
                        : `<span class="tour-journal-duck-icon" style="--duck:${color}"></span>`;
                    return `<div class="tour-journal-duck is-found" title="${escapeHtml(c.item.name)}">${icon}<small>${escapeHtml(c.item.name)}</small></div>`;
                }
                const unknown = locked
                    ? `<img class="tour-journal-duck-img" src="${escapeHtml(locked)}" alt="" />`
                    : '<span class="tour-journal-duck-unknown">?</span>';
                return `<div class="tour-journal-duck" title="Pas encore trouvé">${unknown}<small>???</small></div>`;
            }).join('');
        }

        // --- Succès : débloqués d'abord ; les succès secrets restent masqués
        const unlocked = snapshot.achievements.filter((a) => a.unlocked).length;
        const achCount = document.getElementById('tour-journal-achievements-count');
        if (achCount) achCount.textContent = `${unlocked} / ${snapshot.achievements.length}`;
        const achEl = document.getElementById('tour-journal-achievements');
        if (achEl) {
            const list = [...snapshot.achievements.filter((a) => a.unlocked), ...snapshot.achievements.filter((a) => !a.unlocked)];
            achEl.innerHTML = list.map((a) => {
                const hiddenInfo = !a.unlocked && a.def.secret;
                const title = hiddenInfo ? 'Succès secret' : a.def.title;
                const desc = hiddenInfo ? 'Continue d\'explorer pour le découvrir…' : a.def.description;
                return `
                  <div class="tour-journal-achievement ${a.unlocked ? 'is-unlocked' : ''}">
                    <span class="tour-journal-trophy" aria-hidden="true">${a.unlocked ? '★' : hiddenInfo ? '?' : '☆'}</span>
                    <span class="tour-journal-achievement-text"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(desc)}</small></span>
                  </div>`;
            }).join('');
        }
    }

    public destroy(): void {
        this.abortController?.abort();
        this.abortController = null;
        this.open = false;
        const overlay = document.getElementById('tour-journal-overlay');
        if (overlay) overlay.hidden = true;
    }
}
