import type {
  ResolvedTourPoint,
  TourMarkerOverride,
  TourMetadata,
  TourProgressSnapshot
} from './tourTypes.js';
import { renderDialogueBoxTemplate } from './DialogueBox.js';
import { renderQuestJournalTemplate } from './questJournal.js';

/** Couleur du toast : découverte (vert), quête (bleu), succès (or) */
export type TourToastTone = 'discovery' | 'quest' | 'achievement';

export interface TourHudCallbacks {
  onExitTour: () => void;
  onClosePointModal: () => void;
  onOpenFullMap: () => void;
  onCloseFullMap: () => void;
  onFullMapLegendHover?: (pointId: string | null) => void;
}

const DISCOVERY_TOAST_DURATION_MS = 2500;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderGuidedTourTemplate(meta: TourMetadata): string {
  const programCardsHtml = meta.programHighlights
    .map(
      (item) => `
        <div class="tour-program-item">
          <strong>${escapeHtml(item.label)}</strong>
          <span>${escapeHtml(item.detail)}</span>
        </div>
      `
    )
    .join('');

  const links: string[] = [];
  if (meta.departmentUrl?.trim()) {
    const label =
      meta.departmentLinkLabel?.trim() || "Site du département Informatique — IUT d'Amiens";
    links.push(`
      <a href="${escapeHtml(meta.departmentUrl.trim())}" target="_blank" rel="noopener noreferrer" class="tour-ext-link">
        <span>${escapeHtml(label)}</span>
        <span aria-hidden="true">↗</span>
      </a>
    `);
  }

  const linksSectionHtml =
    links.length > 0 ? `<div class="tour-links-row">${links.join('')}</div>` : '';

  return `
    <div id="view-tour" class="view tour-view hidden" aria-label="Visite guidée du département Informatique">
      <canvas id="tour-canvas" class="tour-canvas"></canvas>

      <!-- Barre ATH compacte haut-gauche : Quitter explicite + progression -->
      <div id="tour-hud-badge" class="tour-compact-badge">
        <button type="button" id="btn-tour-exit" class="tour-btn-quit" title="Retour au menu principal (Échap)">
          <span aria-hidden="true">←</span>
          <span>Quitter</span>
        </button>

        <div class="tour-compact-divider" aria-hidden="true"></div>

        <div class="tour-compact-progress">
          <div class="tour-compact-row">
            <span id="tour-progress-counter" class="tour-compact-count">0 / 7 lieux</span>
            <button type="button" id="btn-tour-open-summary" class="tour-compact-bilan" hidden>
              Bilan
            </button>
          </div>
          <div class="tour-compact-track" aria-hidden="true">
            <div id="tour-progress-bar-fill" class="tour-compact-fill"></div>
          </div>
        </div>
      </div>

      ${renderQuestJournalTemplate()}

      <!-- Minimap permanente compacte (haut-droite, clic = ouvrir le grand plan en lecture seule) -->
      <button
        type="button"
        id="tour-minimap-frame"
        class="tour-minimap-widget"
        title="Ouvrir le plan du département"
        aria-label="Plan du département"
      >
        <canvas id="tour-minimap-canvas" width="152" height="152" class="tour-minimap-canvas"></canvas>
        <span class="tour-minimap-tag">M</span>
      </button>

      <!-- Consigne d'accueil légère (disparaît dès le premier déplacement) -->
      <div id="tour-welcome-hint" class="tour-welcome-hint" role="status">
        ${escapeHtml(meta.welcomeHint)}
      </div>

      <!-- Toast de découverte discret (auto-masqué après 2,5 s) -->
      <div id="tour-discovery-toast" class="tour-discovery-toast" hidden role="status" aria-live="polite"></div>

      <!-- Modale d'information d'un lieu (design PropJV avec accent par catégorie) -->
      <div id="tour-poi-overlay" class="tour-modal-backdrop" hidden role="dialog" aria-modal="true" aria-labelledby="tour-poi-title">
        <article id="tour-poi-card" class="tour-poi-card" data-accent="pedagogie">
          <div class="tour-poi-accent-bar" aria-hidden="true"></div>

          <header class="tour-poi-header">
            <div class="tour-poi-header-meta">
              <span id="tour-poi-category" class="tour-poi-category">Catégorie</span>
              <span id="tour-poi-room-tag" class="tour-poi-room-tag" hidden></span>
              <span id="tour-poi-status" class="tour-poi-status">Découvert</span>
            </div>
            <button type="button" id="btn-tour-poi-close-x" class="tour-modal-close-x" aria-label="Fermer la fiche">
              ×
            </button>
          </header>

          <h2 id="tour-poi-title" class="tour-poi-title">Titre du lieu</h2>

          <figure id="tour-poi-media" class="tour-poi-media" hidden>
            <img id="tour-poi-img" alt="" loading="lazy" />
          </figure>

          <div id="tour-poi-desc" class="tour-poi-desc"></div>

          <p id="tour-poi-hours" class="tour-poi-hours" hidden></p>

          <ul id="tour-poi-highlights" class="tour-poi-highlights" hidden></ul>

          <footer class="tour-poi-footer">
            <span class="tour-poi-esc-hint"><kbd>Échap</kbd> Fermer</span>
            <button type="button" id="btn-tour-poi-close" class="tour-btn-primary">
              Fermer
            </button>
          </footer>
        </article>
      </div>

      <!-- Écran de fin de visite (récapitulatif factuel BUT Informatique) -->
      <div id="tour-summary-overlay" class="tour-modal-backdrop" hidden role="dialog" aria-modal="true" aria-labelledby="tour-summary-title">
        <article class="tour-summary-card">
          <div class="tour-poi-accent-bar is-complete" aria-hidden="true"></div>
          <span class="tour-summary-badge">VISITE COMPLÈTE</span>
          <h2 id="tour-summary-title" class="tour-summary-title">${escapeHtml(meta.completionTitle)}</h2>
          <p class="tour-summary-text">${escapeHtml(meta.completionSummary)}</p>

          <div class="tour-program-grid">
            ${programCardsHtml}
          </div>

          ${linksSectionHtml}

          <div class="tour-summary-actions">
            <button type="button" id="btn-tour-summary-continue" class="tour-btn-primary">
              Continuer l'exploration
            </button>
            <button type="button" id="btn-tour-summary-exit" class="tour-btn-ghost">
              Retour au menu
            </button>
          </div>
        </article>
      </div>

      <!-- Plan d'orientation en lecture seule (touche M, clic minimap ou badge [M] Plan) -->
      <div id="tour-fullmap-overlay" class="tour-modal-backdrop" hidden role="dialog" aria-modal="true" aria-label="Plan du département">
        <div class="tour-fullmap-card">
          <div class="tour-fullmap-header">
            <div class="tour-fullmap-legend">
              <span class="tour-fullmap-title">PLAN DU DÉPARTEMENT INFORMATIQUE</span>
              <span class="tour-legend-item"><i class="dot-you"></i> Vous</span>
              <span class="tour-legend-item"><i class="dot-todo"></i> À découvrir</span>
              <span class="tour-legend-item"><i class="dot-optional"></i> Sanitaires</span>
              <span class="tour-legend-item"><i class="dot-photo"></i> Points photo</span>
              <span class="tour-legend-item"><i class="dot-quest"></i> Quêtes</span>
              <span class="tour-legend-item"><i class="dot-museum"></i> Musée</span>
              <span class="tour-legend-item"><i class="dot-done"></i> Visité</span>
            </div>
            <button type="button" id="btn-tour-fullmap-close" class="tour-btn-secondary">
              Fermer
            </button>
          </div>
          <div class="tour-fullmap-body">
            <div class="tour-fullmap-stage">
              <canvas id="tour-fullmap-canvas" width="880" height="664" class="tour-fullmap-canvas"></canvas>
              <div id="tour-fullmap-tooltip" class="tour-fullmap-tooltip" hidden></div>
            </div>
            <aside class="tour-fullmap-sidebar" aria-label="Légende du plan">
              <div class="tour-fullmap-sidebar-head">LÉGENDE DU PLAN</div>
              <div id="tour-fullmap-legend-list" class="tour-fullmap-legend-list"></div>
            </aside>
          </div>
        </div>
      </div>

      <!-- Lightbox plein écran (photos des POI + points photo) -->
      <div id="tour-lightbox-overlay" class="tour-lightbox-backdrop" hidden role="dialog" aria-modal="true" aria-labelledby="tour-lightbox-title">
        <div class="tour-lightbox-frame">
          <button type="button" id="btn-tour-lightbox-close" class="tour-lightbox-close" aria-label="Fermer la photo">
            ×
          </button>
          <img id="tour-lightbox-img" class="tour-lightbox-img" alt="" loading="lazy" />
          <div class="tour-lightbox-meta">
            <strong id="tour-lightbox-title" class="tour-lightbox-title"></strong>
            <p id="tour-lightbox-caption" class="tour-lightbox-caption" hidden></p>
          </div>
        </div>
      </div>

      ${renderDialogueBoxTemplate()}

      <!-- Badge Debug coordonnées (dev uniquement : F9 ou ?debugTour=1) -->
      <div id="tour-debug-badge" class="tour-debug-badge" hidden></div>
    </div>
  `;
}

export class TourHud {
  private abortController: AbortController | null = null;
  private summaryOpen = false;
  private fullMapOpen = false;
  private lightboxOpen = false;
  private welcomeDismissed = false;
  private toastTimer: number | null = null;
  /** Messages en attente : plusieurs événements au même moment s'affichent l'un après l'autre */
  private toastQueue: Array<{ text: string; tone: TourToastTone }> = [];
  private toastBusy = false;
  private latestSnapshot: TourProgressSnapshot | null = null;
  private currentPoiImageUrl: string | null = null;
  private currentPoiTitle = '';

  constructor(private readonly callbacks: TourHudCallbacks) { }

  public bind(): void {
    this.destroy();
    const ac = new AbortController();
    this.abortController = ac;
    const { signal } = ac;

    this.welcomeDismissed = false;
    const welcomeEl = document.getElementById('tour-welcome-hint');
    if (welcomeEl) {
      welcomeEl.hidden = false;
      welcomeEl.classList.remove('is-fading');
    }

    document
      .getElementById('btn-tour-exit')
      ?.addEventListener('click', () => this.callbacks.onExitTour(), { signal });

    const toggleFullMap = () => {
      const nextOpen = !this.fullMapOpen;
      this.setFullMapOpen(nextOpen);
      if (nextOpen) this.callbacks.onOpenFullMap();
      else this.callbacks.onCloseFullMap();
    };

    document
      .getElementById('tour-minimap-frame')
      ?.addEventListener('click', toggleFullMap, { signal });

    const bindBackdropClose = (id: string, onClose: () => void) => {
      document.getElementById(id)?.addEventListener(
        'click',
        (e) => {
          if (e.target === e.currentTarget) onClose();
        },
        { signal }
      );
    };

    document.getElementById('btn-tour-poi-close')?.addEventListener(
      'click',
      () => this.callbacks.onClosePointModal(),
      { signal }
    );

    document.getElementById('btn-tour-poi-close-x')?.addEventListener(
      'click',
      () => this.callbacks.onClosePointModal(),
      { signal }
    );

    bindBackdropClose('tour-poi-overlay', () => this.callbacks.onClosePointModal());

    document.getElementById('btn-tour-open-summary')?.addEventListener(
      'click',
      () => this.setSummaryOpen(true),
      { signal }
    );

    document.getElementById('btn-tour-summary-continue')?.addEventListener(
      'click',
      () => this.setSummaryOpen(false),
      { signal }
    );

    document.getElementById('btn-tour-summary-exit')?.addEventListener(
      'click',
      () => {
        this.setSummaryOpen(false);
        this.callbacks.onExitTour();
      },
      { signal }
    );

    bindBackdropClose('tour-summary-overlay', () => this.setSummaryOpen(false));

    const closeFullMap = () => {
      this.setFullMapOpen(false);
      this.callbacks.onCloseFullMap();
    };
    document.getElementById('btn-tour-fullmap-close')?.addEventListener('click', closeFullMap, {
      signal
    });
    bindBackdropClose('tour-fullmap-overlay', closeFullMap);

    document.getElementById('tour-poi-img')?.addEventListener(
      'click',
      () => {
        if (this.currentPoiImageUrl) {
          this.openLightbox(this.currentPoiImageUrl, this.currentPoiTitle);
        }
      },
      { signal }
    );

    document.getElementById('btn-tour-lightbox-close')?.addEventListener(
      'click',
      () => this.closeLightbox(),
      { signal }
    );

    document.getElementById('tour-lightbox-img')?.addEventListener(
      'click',
      () => this.closeLightbox(),
      { signal }
    );

    bindBackdropClose('tour-lightbox-overlay', () => this.closeLightbox());

    const legendList = document.getElementById('tour-fullmap-legend-list');
    legendList?.addEventListener(
      'mouseover',
      (e) => {
        const item = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-poi-id]');
        this.callbacks.onFullMapLegendHover?.(item?.dataset.poiId ?? null);
      },
      { signal }
    );
    legendList?.addEventListener(
      'mouseleave',
      () => {
        this.callbacks.onFullMapLegendHover?.(null);
      },
      { signal }
    );
  }

  public isBlockingMovement(): boolean {
    return (
      Boolean(this.latestSnapshot?.activePoint) ||
      this.summaryOpen ||
      this.fullMapOpen ||
      this.lightboxOpen
    );
  }

  public isSummaryOpen(): boolean {
    return this.summaryOpen;
  }

  public isFullMapOpen(): boolean {
    return this.fullMapOpen;
  }

  public isLightboxOpen(): boolean {
    return this.lightboxOpen;
  }

  public openLightbox(imageUrl: string, title: string, caption?: string): void {
    const overlay = document.getElementById('tour-lightbox-overlay');
    const imgEl = document.getElementById('tour-lightbox-img') as HTMLImageElement | null;
    const titleEl = document.getElementById('tour-lightbox-title');
    const captionEl = document.getElementById('tour-lightbox-caption');
    if (!overlay || !imgEl) return;

    imgEl.alt = title;
    imgEl.src = imageUrl;
    if (titleEl) titleEl.textContent = title;
    if (captionEl) {
      const cleanCaption = caption?.trim() ?? '';
      captionEl.textContent = cleanCaption;
      captionEl.hidden = !cleanCaption;
    }

    this.lightboxOpen = true;
    overlay.hidden = false;
    overlay.classList.add('is-open');
  }

  public closeLightbox(): void {
    if (!this.lightboxOpen) return;
    this.lightboxOpen = false;
    const overlay = document.getElementById('tour-lightbox-overlay');
    if (overlay) {
      overlay.classList.remove('is-open');
      overlay.hidden = true;
    }
  }

  public dismissWelcomeHint(): void {
    if (this.welcomeDismissed) return;
    this.welcomeDismissed = true;
    const el = document.getElementById('tour-welcome-hint');
    if (!el) return;
    el.classList.add('is-fading');
    window.setTimeout(() => {
      if (this.welcomeDismissed) el.hidden = true;
    }, 320);
  }

  public showDiscoveryToast(point: ResolvedTourPoint, snapshot: TourProgressSnapshot): void {
    const message = point.optional
      ? `Lieu découvert : ${point.title}`
      : `Étape validée : ${point.title} (${snapshot.visitedRequiredCount}/${snapshot.totalRequiredCount})`;
    this.showToast(message, 'discovery');
  }

  /** Affiche un message en bas de l'écran ; s'il y en a déjà un, il attend son tour */
  public showToast(text: string, tone: TourToastTone = 'discovery'): void {
    this.toastQueue.push({ text, tone });
    if (!this.toastBusy) this.showNextToast();
  }

  private showNextToast(): void {
    const toast = document.getElementById('tour-discovery-toast');
    const next = this.toastQueue.shift();
    if (!toast || !next) {
      this.toastBusy = false;
      return;
    }
    this.toastBusy = true;
    toast.textContent = next.text;
    toast.dataset.tone = next.tone;
    toast.hidden = false;
    toast.classList.add('is-visible');

    this.toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible');
      this.toastTimer = window.setTimeout(() => {
        toast.hidden = true;
        this.toastTimer = null;
        this.showNextToast();
      }, 260);
    }, next.tone === 'achievement' ? DISCOVERY_TOAST_DURATION_MS + 1000 : DISCOVERY_TOAST_DURATION_MS);
  }

  public setSummaryOpen(open: boolean): void {
    this.summaryOpen = open;
    const overlay = document.getElementById('tour-summary-overlay');
    if (overlay) {
      overlay.hidden = !open;
      overlay.classList.toggle('is-open', open);
    }
  }

  public setFullMapOpen(open: boolean): void {
    this.fullMapOpen = open;
    const overlay = document.getElementById('tour-fullmap-overlay');
    if (overlay) {
      overlay.hidden = !open;
      overlay.classList.toggle('is-open', open);
    }
    if (!open) {
      this.hideFullMapTooltip();
      this.callbacks.onFullMapLegendHover?.(null);
    }
  }

  public showFullMapTooltip(
    title: string,
    subtitle: string,
    leftPx: number,
    topPx: number
  ): void {
    const tip = document.getElementById('tour-fullmap-tooltip');
    if (!tip) return;
    tip.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(subtitle)}</span>`;
    tip.style.left = `${Math.round(leftPx)}px`;
    tip.style.top = `${Math.round(topPx)}px`;
    tip.hidden = false;
  }

  public hideFullMapTooltip(): void {
    const tip = document.getElementById('tour-fullmap-tooltip');
    if (tip) tip.hidden = true;
  }

  public updateDebugBadge(visible: boolean, text = ''): void {
    const el = document.getElementById('tour-debug-badge');
    if (!el) return;
    el.hidden = !visible;
    if (visible) el.textContent = text;
  }

  public syncProgress(
    points: readonly ResolvedTourPoint[],
    snapshot: TourProgressSnapshot
  ): void {
    this.latestSnapshot = snapshot;

    const counterEl = document.getElementById('tour-progress-counter');
    const fillEl = document.getElementById('tour-progress-bar-fill');
    const summaryPill = document.getElementById('btn-tour-open-summary');

    if (counterEl) {
      counterEl.textContent = `${snapshot.visitedRequiredCount} / ${snapshot.totalRequiredCount} lieux`;
    }

    if (fillEl) {
      const pct =
        snapshot.totalRequiredCount > 0
          ? Math.min(100, Math.round((snapshot.visitedRequiredCount / snapshot.totalRequiredCount) * 100))
          : 0;
      fillEl.style.width = `${pct}%`;
      fillEl.classList.toggle('is-complete', snapshot.isCompleted);
    }

    if (summaryPill) {
      summaryPill.hidden = !snapshot.isCompleted;
    }

    this.renderFullMapLegendList(points, snapshot);
  }

  public showPointModal(
    point: ResolvedTourPoint,
    snapshot: TourProgressSnapshot,
    markerOverride?: TourMarkerOverride
  ): void {
    this.latestSnapshot = snapshot;
    const overlay = document.getElementById('tour-poi-overlay');
    const card = document.getElementById('tour-poi-card');
    const categoryEl = document.getElementById('tour-poi-category');
    const roomTagEl = document.getElementById('tour-poi-room-tag');
    const statusEl = document.getElementById('tour-poi-status');
    const titleEl = document.getElementById('tour-poi-title');
    const mediaEl = document.getElementById('tour-poi-media');
    const imgEl = document.getElementById('tour-poi-img') as HTMLImageElement | null;
    const descEl = document.getElementById('tour-poi-desc');
    const hoursEl = document.getElementById('tour-poi-hours');
    const highlightsEl = document.getElementById('tour-poi-highlights');

    const effectiveTitle = markerOverride?.title?.trim() || point.title;
    const effectiveDescription = markerOverride?.description?.trim() || point.description;
    const effectiveImageUrl =
      markerOverride?.imageUrl !== undefined ? markerOverride.imageUrl : point.imageUrl;

    this.currentPoiTitle = effectiveTitle;
    this.currentPoiImageUrl = effectiveImageUrl?.trim() || null;

    if (card) {
      card.dataset.accent = point.categoryAccent || 'pedagogie';
    }

    if (categoryEl) categoryEl.textContent = point.category;

    if (roomTagEl) {
      const normalizedRoom = markerOverride?.roomLabel?.trim();
      const showSpecificRoom =
        !markerOverride?.title &&
        Boolean(normalizedRoom) &&
        normalizedRoom!.toLowerCase() !== effectiveTitle.toLowerCase();
      roomTagEl.textContent = showSpecificRoom ? normalizedRoom! : '';
      roomTagEl.hidden = !showSpecificRoom;
    }

    if (statusEl) {
      statusEl.textContent = 'Découvert';
      statusEl.classList.toggle('is-optional', point.optional);
    }

    if (titleEl) titleEl.textContent = effectiveTitle;

    if (mediaEl && imgEl) {
      const cleanUrl = this.currentPoiImageUrl;
      if (cleanUrl) {
        imgEl.alt = effectiveTitle;
        imgEl.title = 'Cliquer pour agrandir';
        imgEl.onerror = () => {
          this.currentPoiImageUrl = null;
          mediaEl.hidden = true;
        };
        imgEl.src = cleanUrl;
        mediaEl.hidden = false;
      } else {
        imgEl.removeAttribute('src');
        mediaEl.hidden = true;
      }
    }

    if (descEl) {
      const lines = effectiveDescription
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      descEl.innerHTML = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    }

    if (hoursEl) {
      const cleanHours = point.hours?.trim();
      if (cleanHours) {
        hoursEl.textContent = `Horaires : ${cleanHours}`;
        hoursEl.hidden = false;
      } else {
        hoursEl.textContent = '';
        hoursEl.hidden = true;
      }
    }

    if (highlightsEl) {
      const items = Array.isArray(point.highlights)
        ? point.highlights.map((h) => h.trim()).filter(Boolean)
        : [];
      if (items.length > 0) {
        highlightsEl.innerHTML = items.map((h) => `<li>${escapeHtml(h)}</li>`).join('');
        highlightsEl.hidden = false;
      } else {
        highlightsEl.innerHTML = '';
        highlightsEl.hidden = true;
      }
    }

    if (overlay) {
      overlay.hidden = false;
      overlay.classList.add('is-open');
    }
  }

  public hidePointModal(): void {
    const overlay = document.getElementById('tour-poi-overlay');
    if (overlay) {
      overlay.classList.remove('is-open');
      overlay.hidden = true;
    }
  }

  private renderFullMapLegendList(
    points: readonly ResolvedTourPoint[],
    snapshot: TourProgressSnapshot
  ): void {
    const listEl = document.getElementById('tour-fullmap-legend-list');
    if (!listEl) return;

    let requiredIdx = 0;
    listEl.innerHTML = points
      .map((p) => {
        const visited = snapshot.visitedIds.has(p.id);
        if (!p.optional) requiredIdx += 1;

        const badge = visited ? '✓' : p.optional ? '★' : String(requiredIdx);
        const stateClass = visited ? 'is-visited' : p.optional ? 'is-optional' : '';
        const extraHint =
          p.id === 'tp_rooms' && p.extraMarkers.length > 0
            ? ` (TP 1 à TP ${p.extraMarkers.length + 1})`
            : p.extraMarkers.length > 0
              ? ` (${p.extraMarkers.length + 1} emplacements)`
              : '';

        const hasPhoto =
          Boolean(p.imageUrl?.trim()) ||
          p.extraMarkers.some((m) => Boolean(m.imageUrl?.trim()));
        const photoTag = hasPhoto ? '<span class="tour-legend-photo-tag">Photo</span>' : '';

        return `
          <div class="tour-legend-row ${stateClass}" data-poi-id="${escapeHtml(p.id)}">
            <span class="tour-legend-pin">${badge}</span>
            <span class="tour-legend-text">
              <strong>${escapeHtml(p.title)}</strong>
              <small>${escapeHtml(p.category)}${escapeHtml(extraHint)}</small>
            </span>
            ${photoTag}
          </div>
        `;
      })
      .join('');
  }

  public destroy(): void {
    this.abortController?.abort();
    this.abortController = null;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastQueue = [];
    this.toastBusy = false;
    const toast = document.getElementById('tour-discovery-toast');
    if (toast) {
      toast.classList.remove('is-visible');
      toast.hidden = true;
    }
    this.closeLightbox();
    this.currentPoiImageUrl = null;
    this.summaryOpen = false;
    this.fullMapOpen = false;
  }
}
