import { API_ORIGIN, getToken } from '../services/authService';
import { escapeHtml } from '../utils/html';

interface Column { name: string; type: string; nullable: boolean; primary: boolean }
interface TableData { columns: Column[]; rows: Record<string, unknown>[]; page: number; hasMore: boolean; searchedColumns: string[] }

function display(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function mountDataBrowser(root: HTMLElement, onUnauthorized: () => void): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let table = '';
  let tables: string[] = [];
  let page = 1;
  let search = '';
  let sort = '';
  let direction = 'desc';
  let debounce: ReturnType<typeof setTimeout> | undefined;
  root.innerHTML = `<p class="monitor-caption">TiDB · consultation uniquement · 25 lignes par page</p>
    <div class="data-toolbar"><label>Table <select class="data-table-select"></select></label>
    <label>Rechercher <input class="data-search" type="search" maxlength="100" placeholder="Valeur dans les champs recherchables"></label></div>
    <p class="data-status" role="status">Chargement des tables…</p>
    <div class="data-columns"></div><div class="data-scroll"><table class="data-grid"></table></div>
    <div class="data-pages"><button type="button" class="data-prev">← Précédent</button><span class="data-page"></span><button type="button" class="data-next">Suivant →</button></div>`;
  const select = root.querySelector<HTMLSelectElement>('.data-table-select')!;
  const input = root.querySelector<HTMLInputElement>('.data-search')!;
  const status = root.querySelector<HTMLElement>('.data-status')!;
  const columnsView = root.querySelector<HTMLElement>('.data-columns')!;
  const grid = root.querySelector<HTMLTableElement>('.data-grid')!;
  const prev = root.querySelector<HTMLButtonElement>('.data-prev')!;
  const next = root.querySelector<HTMLButtonElement>('.data-next')!;
  const pageView = root.querySelector<HTMLElement>('.data-page')!;

  async function get<T>(path: string): Promise<T> {
    controller?.abort();
    controller = new AbortController();
    const token = getToken();
    if (!token) { onUnauthorized(); throw new Error('unauthorized'); }
    const response = await fetch(`${API_ORIGIN}/api/admin/data/${path}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) { onUnauthorized(); throw new Error('unauthorized'); }
    if (!response.ok) throw new Error('unavailable');
    return response.json() as Promise<T>;
  }

  async function loadRows(): Promise<void> {
    if (!table || stopped) return;
    status.textContent = `Chargement de ${table}…`;
    const params = new URLSearchParams({ page: String(page), search, sort, direction });
    try {
      const data = await get<TableData>(`tables/${encodeURIComponent(table)}?${params}`);
      if (stopped) return;
      columnsView.innerHTML = `<strong>Champs (${data.columns.length})</strong><div>${data.columns.map(column =>
        `<span class="data-column">${escapeHtml(column.name)} <small>${escapeHtml(column.type)}${column.primary ? ' · clé primaire' : ''}${column.nullable ? ' · facultatif' : ''}</small></span>`).join('')}</div>`;
      grid.innerHTML = `<thead><tr>${data.columns.map(column => `<th scope="col"><button type="button" data-sort="${escapeHtml(column.name)}" aria-label="Trier par ${escapeHtml(column.name)}">${escapeHtml(column.name)}${sort === column.name ? (direction === 'asc' ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead>
        <tbody>${data.rows.map(row => `<tr>${data.columns.map(column => `<td title="${escapeHtml(display(row[column.name]))}">${escapeHtml(display(row[column.name]))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${Math.max(1, data.columns.length)}">Aucun enregistrement.</td></tr>`}</tbody>`;
      grid.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach(button => button.onclick = () => {
        const selected = button.dataset.sort!;
        direction = sort === selected && direction === 'asc' ? 'desc' : 'asc';
        sort = selected; page = 1; void loadRows();
      });
      pageView.textContent = `Page ${page}`;
      prev.disabled = page <= 1;
      next.disabled = !data.hasMore;
      status.textContent = `${data.rows.length} ligne(s) affichée(s)${search ? ` · recherche dans ${data.searchedColumns.length} champ(s)` : ''}. Colonnes sensibles masquées.`;
    } catch (error) {
      if (stopped || (error instanceof Error && error.name === 'AbortError')) return;
      status.textContent = 'Lecture impossible. Vérifiez la connexion TiDB puis réessayez.';
    }
  }

  select.onchange = () => { table = select.value; page = 1; search = ''; sort = ''; direction = 'desc'; input.value = ''; void loadRows(); };
  input.oninput = () => { clearTimeout(debounce); debounce = setTimeout(() => { search = input.value; page = 1; void loadRows(); }, 350); };
  prev.onclick = () => { if (page > 1) { page--; void loadRows(); } };
  next.onclick = () => { page++; void loadRows(); };
  void get<{ tables: string[] }>('tables').then(data => {
    if (stopped) return;
    tables = data.tables;
    select.innerHTML = tables.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    table = tables[0] ?? '';
    if (table) void loadRows();
    else status.textContent = 'Aucune table accessible.';
  }).catch(() => { if (!stopped) status.textContent = 'Impossible de charger les tables TiDB.'; });
  return () => { stopped = true; clearTimeout(debounce); controller?.abort(); };
}
