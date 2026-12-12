import { API_ORIGIN, getToken } from '../services/authService';
import { escapeHtml } from '../utils/html';
import { adminIcon } from './icons';

interface Column { name: string; type: string; nullable: boolean; primary: boolean; required: boolean; generated: boolean; defaultValue: string | null }
interface TableData { columns: Column[]; rows: Record<string, unknown>[]; versions: string[]; page: number; hasMore: boolean; searchedColumns: string[]; total: number; editable: boolean }
interface DeletionPreview { username: string; dependents: { table: string; count: number }[]; matchesPreserved: boolean }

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
  let current: TableData | null = null;
  let selectedIndex: number | null = null;
  root.innerHTML = `<p class="monitor-caption">TiDB · 25 lignes par page · modifications réservées à l’administration</p>
    <div class="data-toolbar"><label>Table <select class="data-table-select"></select></label>
    <label>Rechercher <input class="data-search" type="search" maxlength="100" placeholder="Valeur dans les champs recherchables"></label>
    <button type="button" class="data-create data-button-create" hidden>${adminIcon('add')}Ajouter une ligne</button></div>
    <p class="data-status" role="status">Chargement des tables…</p>
    <div class="data-columns"></div><div class="data-scroll"><table class="data-grid"></table></div>
    <div class="data-pages"><button type="button" class="data-prev">← Précédent</button><span class="data-page"></span><button type="button" class="data-next">Suivant →</button></div>
    <section class="data-editor" aria-label="Actions sur la ligne"></section>`;
  const select = root.querySelector<HTMLSelectElement>('.data-table-select')!;
  const input = root.querySelector<HTMLInputElement>('.data-search')!;
  const status = root.querySelector<HTMLElement>('.data-status')!;
  const columnsView = root.querySelector<HTMLElement>('.data-columns')!;
  const grid = root.querySelector<HTMLTableElement>('.data-grid')!;
  const prev = root.querySelector<HTMLButtonElement>('.data-prev')!;
  const next = root.querySelector<HTMLButtonElement>('.data-next')!;
  const pageView = root.querySelector<HTMLElement>('.data-page')!;
  const create = root.querySelector<HTMLButtonElement>('.data-create')!;
  const editor = root.querySelector<HTMLElement>('.data-editor')!;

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

  async function mutate(method: 'POST' | 'PATCH' | 'DELETE', body: unknown): Promise<void> {
    const token = getToken();
    if (!token) { onUnauthorized(); return; }
    const response = await fetch(`${API_ORIGIN}/api/admin/data/tables/${encodeURIComponent(table)}/rows`, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), cache: 'no-store',
    });
    if (response.status === 401 || response.status === 403) { onUnauthorized(); return; }
    if (!response.ok) {
      const error = await response.json().catch(() => ({})) as { message?: string };
      throw new Error(error.message || `Erreur ${response.status}`);
    }
    editor.innerHTML = '';
    selectedIndex = null;
    await loadRows();
    status.textContent = 'Enregistrement effectué.';
  }

  async function userDeletionPreview(key: Record<string, unknown>, version: string): Promise<DeletionPreview> {
    const token = getToken();
    if (!token) { onUnauthorized(); throw new Error('Session expirée.'); }
    const response = await fetch(`${API_ORIGIN}/api/admin/data/tables/users/rows/deletion-preview`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, version }), cache: 'no-store',
    });
    if (response.status === 401 || response.status === 403) { onUnauthorized(); throw new Error('Accès refusé.'); }
    if (!response.ok) {
      const error = await response.json().catch(() => ({})) as { message?: string };
      throw new Error(error.message || `Erreur ${response.status}`);
    }
    return response.json() as Promise<DeletionPreview>;
  }

  function keyOf(row: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries((current?.columns ?? []).filter(column => column.primary).map(column => [column.name, row[column.name]]));
  }

  function versionOfSelected(): string | undefined { return selectedIndex == null ? undefined : current?.versions[selectedIndex]; }

  function showEditor(mode: 'create' | 'edit', row?: Record<string, unknown>): void {
    if (!current?.editable) return;
    const fields = current.columns.filter(column => !column.generated && !column.primary &&
      !['created_by', 'modified_by', 'creation_date', 'modification_date'].includes(column.name));
    editor.innerHTML = `<h3>${mode === 'create' ? 'Ajouter une ligne' : 'Modifier la ligne'}</h3>
      <form class="data-form">${fields.map(column => {
        const type = column.type.toLowerCase();
        const choices = type.startsWith('enum(') ? [...column.type.matchAll(/'((?:[^']|'')*)'/g)].map(match => match[1]!.replaceAll("''", "'")) : [];
        const value = mode === 'edit' ? row?.[column.name] : undefined;
        const required = column.required ? ' required' : '';
        const label = `${escapeHtml(column.name)}${column.required ? ' *' : ''} <small>${escapeHtml(column.type)}</small>`;
        const control = choices.length ? `<select name="${escapeHtml(column.name)}"${required}><option value="">— Choisir —</option>${choices.map(choice => `<option value="${escapeHtml(choice)}"${String(value ?? '') === choice ? ' selected' : ''}>${escapeHtml(choice)}</option>`).join('')}</select>`
          : /^tinyint\(1\)/.test(type) ? `<select name="${escapeHtml(column.name)}"><option value="0"${!value ? ' selected' : ''}>Non</option><option value="1"${value ? ' selected' : ''}>Oui</option></select>`
          : /^(?:text|json)/.test(type) ? `<textarea name="${escapeHtml(column.name)}"${required}>${escapeHtml(value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : value)}</textarea>`
          : `<input name="${escapeHtml(column.name)}" type="${/^(?:int|tinyint|smallint|bigint|decimal|float|double)/.test(type) ? 'number' : /^date$/.test(type) ? 'date' : /^(?:datetime|timestamp)/.test(type) ? 'datetime-local' : 'text'}"${/^(?:int|tinyint|smallint|bigint)/.test(type) ? ' step="1"' : /^(?:decimal|float|double)/.test(type) ? ' step="any"' : ''}${/^varchar\((\d+)\)/.test(type) ? ` maxlength="${/^varchar\((\d+)\)/.exec(type)![1]}"` : ''} value="${escapeHtml(value == null ? '' : /^(?:datetime|timestamp)/.test(type) ? String(value).replace(' ', 'T').slice(0, 16) : value)}"${required}>`;
        return `<label>${label}${control}</label>`;
      }).join('')}<p>* Champ obligatoire. Laisser un champ facultatif vide utilise sa valeur par défaut lors de la création.</p>
      <div class="data-actions"><button type="submit" class="${mode === 'create' ? 'data-button-create' : 'data-button-edit'}">${adminIcon(mode === 'create' ? 'add' : 'edit')}Enregistrer</button><button type="button" class="data-cancel">Annuler</button></div></form><p class="data-form-status" role="status"></p>`;
    editor.querySelector<HTMLButtonElement>('.data-cancel')!.onclick = () => { editor.innerHTML = ''; };
    editor.querySelector<HTMLFormElement>('form')!.onsubmit = event => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const values = Object.fromEntries(new FormData(form).entries());
      const payload: Record<string, unknown> = {};
      for (const column of fields) {
        const raw = String(values[column.name] ?? '');
        if (raw !== '') payload[column.name] = raw;
        else if (mode === 'edit' && column.nullable) payload[column.name] = null;
      }
      const message = editor.querySelector<HTMLElement>('.data-form-status')!;
      message.textContent = 'Enregistrement…';
      void mutate(mode === 'create' ? 'POST' : 'PATCH', mode === 'create' ? { fields: payload } : { key: keyOf(row!), fields: payload, version: versionOfSelected() })
        .catch(error => { message.textContent = error instanceof Error ? error.message : 'Erreur.'; });
    };
    editor.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function showSelection(): void {
    const row = selectedIndex == null ? undefined : current?.rows[selectedIndex];
    if (!row) { editor.innerHTML = ''; return; }
    editor.innerHTML = `<h3>Ligne sélectionnée</h3><p>${escapeHtml(JSON.stringify(keyOf(row)))}</p>
      ${current?.editable ? `<div class="data-actions"><button type="button" class="data-edit data-button-edit">${adminIcon('edit')}Modifier</button><button type="button" class="data-delete data-button-delete">${adminIcon('delete')}Supprimer…</button></div>` : '<p>Cette table est en lecture seule.</p>'}
      <p class="data-form-status" role="status"></p>`;
    editor.querySelector<HTMLButtonElement>('.data-edit')?.addEventListener('click', () => showEditor('edit', row));
    editor.querySelector<HTMLButtonElement>('.data-delete')?.addEventListener('click', () => {
      const key = keyOf(row);
      const version = versionOfSelected();
      if (table !== 'users') {
        if (!window.confirm(`Supprimer cette ligne de ${table} ? Cette action est définitive et sera refusée si des données y sont liées.`)) return;
        void mutate('DELETE', { key, version }).catch(error => {
          const message = editor.querySelector<HTMLElement>('.data-form-status');
          if (message) message.textContent = error instanceof Error ? error.message : 'Erreur.';
        });
        return;
      }
      const index = selectedIndex;
      const message = editor.querySelector<HTMLElement>('.data-form-status')!;
      message.textContent = 'Vérification des données liées…';
      void userDeletionPreview(key, version ?? '').then(preview => {
        if (stopped || table !== 'users' || selectedIndex !== index) return;
        const affected = preview.dependents.filter(item => item.count > 0);
        editor.innerHTML = `<h3>Supprimer ${escapeHtml(preview.username)} ?</h3>
          <p>Cette suppression est définitive. Les données personnelles liées seront supprimées par TiDB.</p>
          <ul class="data-deletion-list">${affected.map(item => `<li><span>${escapeHtml(item.table)}</span><strong>${item.count.toLocaleString('fr-FR')}</strong></li>`).join('') || '<li>Aucune ligne liée.</li>'}</ul>
          <p>Les parties et leurs résultats globaux sont conservés. Les participations et statistiques personnelles de ce compte disparaissent.</p>
          <div class="data-actions"><button type="button" class="data-confirm-delete data-button-delete">${adminIcon('delete')}Confirmer la suppression</button><button type="button" class="data-cancel">Annuler</button></div>
          <p class="data-form-status" role="status"></p>`;
        editor.querySelector<HTMLButtonElement>('.data-cancel')!.onclick = () => showSelection();
        editor.querySelector<HTMLButtonElement>('.data-confirm-delete')!.onclick = () => {
          const button = editor.querySelector<HTMLButtonElement>('.data-confirm-delete')!;
          button.disabled = true;
          editor.querySelector<HTMLElement>('.data-form-status')!.textContent = 'Suppression…';
          void mutate('DELETE', { key, version }).catch(error => {
            button.disabled = false;
            const result = editor.querySelector<HTMLElement>('.data-form-status');
            if (result) result.textContent = error instanceof Error ? error.message : 'Erreur.';
          });
        };
      }).catch(error => { if (!stopped && selectedIndex === index) message.textContent = error instanceof Error ? error.message : 'Erreur.'; });
    });
  }

  async function loadRows(): Promise<void> {
    if (!table || stopped) return;
    status.textContent = `Chargement de ${table}…`;
    const params = new URLSearchParams({ page: String(page), search, sort, direction });
    try {
      const data = await get<TableData>(`tables/${encodeURIComponent(table)}?${params}`);
      if (stopped) return;
      current = data;
      selectedIndex = null;
      editor.innerHTML = '';
      create.hidden = !data.editable || table === 'users';
      columnsView.innerHTML = `<strong>Champs (${data.columns.length})</strong><div>${data.columns.map(column =>
        `<span class="data-column">${escapeHtml(column.name)} <small>${escapeHtml(column.type)}${column.primary ? ' · clé primaire' : ''}${column.nullable ? ' · facultatif' : ''}</small></span>`).join('')}</div>`;
      grid.innerHTML = `<thead><tr>${data.columns.map(column => `<th scope="col"><button type="button" data-sort="${escapeHtml(column.name)}" aria-label="Trier par ${escapeHtml(column.name)}">${escapeHtml(column.name)}${sort === column.name ? (direction === 'asc' ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead>
        <tbody>${data.rows.map((row, index) => `<tr><td class="data-row-select"><button type="button" data-row="${index}" aria-label="Sélectionner la ligne ${index + 1}">Choisir</button></td>${data.columns.map(column => `<td title="${escapeHtml(display(row[column.name]))}">${escapeHtml(display(row[column.name]))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${Math.max(1, data.columns.length + 1)}">Aucun enregistrement.</td></tr>`}</tbody>`;
      grid.querySelector('thead tr')?.insertAdjacentHTML('afterbegin', '<th scope="col">Ligne</th>');
      grid.querySelectorAll<HTMLButtonElement>('[data-row]').forEach(button => button.onclick = () => {
        selectedIndex = Number(button.dataset.row); showSelection();
      });
      grid.querySelectorAll<HTMLButtonElement>('[data-sort]').forEach(button => button.onclick = () => {
        const selected = button.dataset.sort!;
        direction = sort === selected && direction === 'asc' ? 'desc' : 'asc';
        sort = selected; page = 1; void loadRows();
      });
      pageView.textContent = `Page ${page}`;
      prev.disabled = page <= 1;
      next.disabled = !data.hasMore;
      status.textContent = `${data.total.toLocaleString('fr-FR')} enregistrement(s) ${search ? 'correspondant à la recherche' : 'au total'} · ${data.rows.length} affiché(s)${search ? ` · recherche dans ${data.searchedColumns.length} champ(s)` : ''}. ${data.editable ? 'Édition disponible.' : 'Lecture seule.'} Colonnes sensibles masquées.`;
    } catch (error) {
      if (stopped || (error instanceof Error && error.name === 'AbortError')) return;
      status.textContent = 'Lecture impossible. Vérifiez la connexion TiDB puis réessayez.';
    }
  }

  select.onchange = () => { table = select.value; page = 1; search = ''; sort = ''; direction = 'desc'; input.value = ''; void loadRows(); };
  input.oninput = () => { clearTimeout(debounce); debounce = setTimeout(() => { search = input.value; page = 1; void loadRows(); }, 350); };
  prev.onclick = () => { if (page > 1) { page--; void loadRows(); } };
  next.onclick = () => { page++; void loadRows(); };
  create.onclick = () => showEditor('create');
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
