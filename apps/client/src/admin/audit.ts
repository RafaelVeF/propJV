import { API_ORIGIN, getToken } from '../services/authService';
import { escapeHtml } from '../utils/html';

interface AuditEntry {
  audit_id: number;
  actor_user_id: number;
  actor_username: string;
  action: 'INSERT' | 'UPDATE' | 'DELETE';
  table_name: string;
  row_key: unknown;
  before_row: unknown;
  after_row: unknown;
  occurred_at: string;
}
interface AuditResponse { entries: AuditEntry[]; total: number; page: number }

function formatted(raw: unknown): string {
  if (raw === null) return '—';
  try { return JSON.stringify(typeof raw === 'string' ? JSON.parse(raw) : raw, null, 2); }
  catch { return String(raw); }
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return null;
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) as unknown : raw;
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
}

function shortValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 100 ? `${text.slice(0, 97)}…` : text;
}

function renderChanges(entry: AuditEntry): string {
  const before = asRecord(entry.before_row);
  const after = asRecord(entry.after_row);
  const source = entry.action === 'INSERT' ? after : before;
  const target = entry.action === 'DELETE' ? before : after;
  if (!source && !target) return '<p class="audit-change-empty">Aucun détail de champ fourni.</p>';
  const keys = [...new Set([...Object.keys(source ?? {}), ...Object.keys(target ?? {})])];
  const changes = keys.filter(key => JSON.stringify(source?.[key]) !== JSON.stringify(target?.[key]));
  if (!changes.length) return '<p class="audit-change-empty">Aucun champ modifié détecté.</p>';
  return `<p class="audit-change-count">${changes.length} champ${changes.length > 1 ? 's' : ''} ${entry.action === 'INSERT' ? 'ajouté' : entry.action === 'DELETE' ? 'supprimé' : 'modifié'}${changes.length > 1 ? 's' : ''}</p>
    <ul class="audit-change-list">${changes.slice(0, 6).map(key => `<li><code>${escapeHtml(key)}</code><span>${source && key in source ? escapeHtml(shortValue(source[key])) : '—'}</span><b aria-hidden="true">→</b><span>${target && key in target ? escapeHtml(shortValue(target[key])) : '—'}</span></li>`).join('')}</ul>
    ${changes.length > 6 ? `<p class="audit-change-empty">+ ${changes.length - 6} autre(s) champ(s), visibles dans le détail complet.</p>` : ''}`;
}

export function mountAudit(root: HTMLElement, onUnauthorized: () => void): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let page = 1;
  root.innerHTML = `<p class="monitor-caption">Historique des ajouts, modifications et suppressions faits depuis l’onglet Données.</p>
    <div class="data-toolbar"><label>Table <select class="audit-table"><option value="">Toutes</option></select></label>
    <label>Action <select class="audit-action"><option value="">Toutes</option><option value="INSERT">Ajout</option><option value="UPDATE">Modification</option><option value="DELETE">Suppression</option></select></label></div>
    <p class="audit-status" role="status">Chargement…</p><div class="audit-list"></div>
    <div class="data-pages"><button class="audit-prev" type="button">← Précédent</button><span class="audit-page"></span><button class="audit-next" type="button">Suivant →</button></div>`;
  const tableFilter = root.querySelector<HTMLSelectElement>('.audit-table')!;
  const actionFilter = root.querySelector<HTMLSelectElement>('.audit-action')!;
  const status = root.querySelector<HTMLElement>('.audit-status')!;
  const list = root.querySelector<HTMLElement>('.audit-list')!;
  const prev = root.querySelector<HTMLButtonElement>('.audit-prev')!;
  const next = root.querySelector<HTMLButtonElement>('.audit-next')!;
  const pageView = root.querySelector<HTMLElement>('.audit-page')!;

  async function load(): Promise<void> {
    controller?.abort();
    controller = new AbortController();
    const token = getToken();
    if (!token) { onUnauthorized(); return; }
    status.textContent = 'Chargement de l’historique…';
    try {
      const params = new URLSearchParams({ page: String(page), table: tableFilter.value, action: actionFilter.value });
      const response = await fetch(`${API_ORIGIN}/api/admin/audit?${params}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal,
      });
      if (stopped) return;
      if (response.status === 401 || response.status === 403) { onUnauthorized(); return; }
      if (!response.ok) throw new Error('unavailable');
      const data = await response.json() as AuditResponse;
      if (stopped) return;
      status.textContent = `${data.total.toLocaleString('fr-FR')} action(s) enregistrée(s). Horaires affichés dans votre fuseau local.`;
      list.innerHTML = data.entries.map(entry => {
        const label = { INSERT: 'Ajout', UPDATE: 'Modification', DELETE: 'Suppression' }[entry.action];
        return `<article class="audit-entry"><header><strong class="audit-action-${entry.action.toLowerCase()}">${label} · ${escapeHtml(entry.table_name)}</strong>
          <span>${escapeHtml(entry.actor_username)} (#${escapeHtml(entry.actor_user_id)}) · ${escapeHtml(new Date(entry.occurred_at).toLocaleString('fr-FR'))}</span></header>
          <p>Identifiant : <code>${escapeHtml(formatted(entry.row_key))}</code></p>
          <section class="audit-change-summary" aria-label="Résumé des changements">${renderChanges(entry)}</section>
          <details><summary>Voir les valeurs avant / après</summary><div class="audit-snapshots">
            <section><h4>Avant</h4><pre>${escapeHtml(formatted(entry.before_row))}</pre></section>
            <section><h4>Après</h4><pre>${escapeHtml(formatted(entry.after_row))}</pre></section>
          </div></details></article>`;
      }).join('') || '<p>Aucune action enregistrée pour ces filtres.</p>';
      pageView.textContent = `Page ${page}`;
      prev.disabled = page <= 1;
      next.disabled = page * 25 >= data.total;
    } catch (error) {
      if (stopped || (error instanceof Error && error.name === 'AbortError')) return;
      status.textContent = 'Historique indisponible. Vérifiez que la migration 002_admin_audit.sql a été appliquée.';
    }
  }

  tableFilter.onchange = actionFilter.onchange = () => { page = 1; void load(); };
  prev.onclick = () => { if (page > 1) { page--; void load(); } };
  next.onclick = () => { page++; void load(); };
  void fetch(`${API_ORIGIN}/api/admin/audit/tables`, {
    headers: { Authorization: `Bearer ${getToken() ?? ''}` }, cache: 'no-store',
  }).then(response => response.json()).then((data: { tables?: string[] }) => {
    if (stopped) return;
    tableFilter.insertAdjacentHTML('beforeend', (data.tables ?? [])
      .map(table => `<option value="${escapeHtml(table)}">${escapeHtml(table)}</option>`).join(''));
  }).catch(() => undefined);
  void load();
  return () => { stopped = true; controller?.abort(); };
}
