import type { AdminPaletteDefinition, CharacterPaletteDefinition } from '@prop-hunt/shared';
import { getRecoloredSpriteSource, setPaletteCatalog } from '../game/render/paletteSwap';
import { API_ORIGIN, getToken } from '../services/authService';
import { escapeHtml } from '../utils/html';
import { adminIcon } from './icons';

const hunterPreview = new Image();
hunterPreview.src = '/assets/characters/Hunter/IdleHuntRight.png';
const propPreview = new Image();
propPreview.src = '/assets/characters/Duck/frontStatic.png';

function toRuntimePalette(item: AdminPaletteDefinition): CharacterPaletteDefinition {
  return {
    numericId: item.id, colorId: item.colorId, name: item.displayNameFr, description: item.descriptionFr,
    price: item.price, swatchHex: item.swatchHex, ...(item.swatchGradient ? { swatchGradient: item.swatchGradient } : {}),
    mode: item.mode, primaryHex: item.primaryHex, ...(item.mode === 'GRADIENT' ? { secondaryHex: item.secondaryHex } : {}),
    eyeHex: item.eyeHex, unlockSource: item.unlockSource === 'ACHIEVEMENT' ? 'achievement' : 'shop', isActive: item.isActive,
    ...(item.achievementHint ? { achievementHint: item.achievementHint } : {}),
  };
}

export function mountColorSkins(root: HTMLElement, onUnauthorized: () => void): () => void {
  let stopped = false;
  let skins: AdminPaletteDefinition[] = [];
  let editing: AdminPaletteDefinition | null = null;
  const controller = new AbortController();
  root.innerHTML = `<p class="monitor-caption">Créez une palette partagée par Hunter, Prop et Drone. Les couleurs et tarifs sont enregistrés en base et le rendu est chargé par le jeu.</p>
    <div class="skin-toolbar"><p class="skin-color-status monitor-status" role="status">Chargement des palettes…</p><button class="skin-add" type="button">${adminIcon('add')} Nouvelle palette</button></div>
    <div class="skin-grid"></div><section class="skin-editor" hidden></section>`;
  const status = root.querySelector<HTMLElement>('.skin-color-status')!;
  const grid = root.querySelector<HTMLElement>('.skin-grid')!;
  const editor = root.querySelector<HTMLElement>('.skin-editor')!;

  async function request(path: string, init?: RequestInit): Promise<Response> {
    const token = getToken();
    if (!token) { onUnauthorized(); throw new Error('Session expirée.'); }
    const headers = new Headers(init?.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init?.body) headers.set('Content-Type', 'application/json');
    const response = await fetch(`${API_ORIGIN}/api/admin/palettes${path}`, { ...init, headers, cache: 'no-store', signal: controller.signal });
    if (response.status === 401 || response.status === 403) { onUnauthorized(); throw new Error('Accès administrateur révoqué.'); }
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { message?: string };
      throw new Error(body.message || `Erreur ${response.status}`);
    }
    return response;
  }

  function drawPreviews(): void {
    for (const skin of skins) for (const role of ['hunter', 'prop'] as const) {
      const canvas = grid.querySelector<HTMLCanvasElement>(`[data-color-preview="${skin.id}"][data-color-role="${role}"]`);
      const image = role === 'hunter' ? hunterPreview : propPreview;
      if (!canvas || !image.complete || !image.naturalWidth) continue;
      const context = canvas.getContext('2d');
      if (!context) continue;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingEnabled = false;
      const frame = role === 'hunter' ? 64 : 32;
      const source = getRecoloredSpriteSource(image, role === 'hunter' ? 'hunter' : 'duck', skin.colorId);
      const size = role === 'hunter' ? 58 : 48;
      context.drawImage(source, 0, 0, frame, frame, (canvas.width - size) / 2, (canvas.height - size) / 2, size, size);
    }
  }

  function render(): void {
    setPaletteCatalog(skins.map(toRuntimePalette));
    grid.innerHTML = skins.map(skin => `<article class="skin-card ${skin.isActive ? '' : 'is-archived'}">
      <div class="skin-preview skin-color-preview" data-skin-gradient="${skin.id}">
        <canvas width="66" height="66" data-color-preview="${skin.id}" data-color-role="hunter"></canvas>
        <canvas width="62" height="62" data-color-preview="${skin.id}" data-color-role="prop"></canvas>
      </div>
      <div><h3>${escapeHtml(skin.displayNameFr)}</h3><p class="skin-meta">${escapeHtml(skin.colorId)} · ${skin.price} pièces · ${skin.unlockSource === 'ACHIEVEMENT' ? 'Succès' : 'Boutique'}</p></div>
      <p class="skin-meta">${escapeHtml(skin.primaryHex)}${skin.mode === 'GRADIENT' ? ` → ${escapeHtml(skin.secondaryHex)}` : ' · Unie'} · ${skin.isActive ? 'Active' : 'Archivée'}</p>
      <p class="monitor-caption">${escapeHtml(skin.descriptionFr || 'Aucune description.')}</p>
      <div class="skin-actions"><button type="button" data-color-edit="${skin.id}">${adminIcon('edit')} Modifier</button>
        ${skin.isActive ? `<button type="button" class="data-button-delete" data-color-archive="${skin.id}">${adminIcon('delete')} Archiver</button>` : ''}</div>
    </article>`).join('');
    skins.forEach(skin => {
      const preview = grid.querySelector<HTMLElement>(`[data-skin-gradient="${skin.id}"]`);
      if (preview) preview.style.background = skin.swatchGradient || skin.swatchHex;
    });
    grid.querySelectorAll<HTMLButtonElement>('[data-color-edit]').forEach(button => button.addEventListener('click', () => {
      editing = skins.find(skin => skin.id === Number(button.dataset.colorEdit)) ?? null;
      showEditor();
    }));
    grid.querySelectorAll<HTMLButtonElement>('[data-color-archive]').forEach(button => button.addEventListener('click', () => void archive(Number(button.dataset.colorArchive))));
    drawPreviews();
  }

  function showEditor(): void {
    const skin = editing;
    editor.hidden = false;
    editor.innerHTML = `<h3>${skin ? `Modifier ${escapeHtml(skin.displayNameFr)}` : 'Nouvelle palette'}</h3>
      <form class="skin-edit-form"><div class="skin-form">
        <label>Identifiant technique<input name="colorId" required minlength="2" maxlength="64" pattern="[a-z][a-z0-9_]+" value="${escapeHtml(skin?.colorId ?? '')}" ${skin ? 'readonly' : ''} placeholder="ocean_neon"></label>
        <label>Prix en pièces<input name="price" type="number" required min="0" max="1000000" value="${skin?.price ?? 100}"></label>
        <label>Nom français<input name="displayNameFr" required maxlength="100" value="${escapeHtml(skin?.displayNameFr ?? '')}"></label>
        <label>Nom anglais<input name="displayNameEn" required maxlength="100" value="${escapeHtml(skin?.displayNameEn ?? '')}"></label>
        <label>Mode de coloration<select name="mode"><option value="SOLID" ${skin?.mode !== 'GRADIENT' ? 'selected' : ''}>Couleur unie</option><option value="GRADIENT" ${skin?.mode === 'GRADIENT' ? 'selected' : ''}>Dégradé</option></select></label>
        <label>Couleur principale<input name="primaryHex" type="color" value="${escapeHtml(skin?.primaryHex ?? '#38bdf8')}"></label>
        <label>Seconde couleur<input name="secondaryHex" type="color" value="${escapeHtml(skin?.secondaryHex || '#7c3aed')}"><span class="skin-meta">Utilisée en mode dégradé.</span></label>
        <label>Couleur de la visière / des yeux<input name="eyeHex" type="color" value="${escapeHtml(skin?.eyeHex ?? '#22d3ee')}"></label>
        <label>Déblocage<input value="${skin?.unlockSource === 'ACHIEVEMENT' ? 'Succès du jeu' : 'Boutique'}" readonly><input type="hidden" name="unlockSource" value="${skin?.unlockSource ?? 'SHOP'}"></label>
        <label>Prix affiché dans le nuancier<input name="swatchHex" type="color" value="${escapeHtml(skin?.swatchHex ?? '#38bdf8')}"></label>
        <label class="skin-wide">Dégradé décoratif de la carte<input name="swatchGradient" maxlength="512" value="${escapeHtml(skin?.swatchGradient ?? '')}" placeholder="linear-gradient(135deg, #38bdf8 0%, #7c3aed 100%)"></label>
        ${skin?.unlockSource === 'ACHIEVEMENT' ? `<label class="skin-wide">Condition du succès<input name="achievementHint" maxlength="255" value="${escapeHtml(skin.achievementHint)}" readonly></label>` : '<input type="hidden" name="achievementHint" value="">'}
        <label>Description française<textarea name="descriptionFr" maxlength="1000">${escapeHtml(skin?.descriptionFr ?? '')}</textarea></label>
        <label>Description anglaise<textarea name="descriptionEn" maxlength="1000">${escapeHtml(skin?.descriptionEn ?? '')}</textarea></label>
      </div><div class="skin-form-actions"><button type="submit" class="data-button-create">${adminIcon('edit')} Enregistrer</button><button type="button" class="skin-cancel">Annuler</button></div></form>`;
    editor.querySelector<HTMLButtonElement>('.skin-cancel')!.addEventListener('click', () => { editor.hidden = true; editing = null; });
    editor.querySelector<HTMLFormElement>('.skin-edit-form')!.addEventListener('submit', event => { event.preventDefault(); void save(event.currentTarget as HTMLFormElement); });
  }

  async function load(): Promise<void> {
    try {
      const response = await request('');
      const data = await response.json() as { palettes?: AdminPaletteDefinition[] };
      if (stopped) return;
      skins = Array.isArray(data.palettes) ? data.palettes : [];
      render();
      status.textContent = `${skins.filter(skin => skin.isActive).length} palettes actives · Hunter, Prop et Drone.`;
    } catch (error) { if (!stopped && (error as Error).name !== 'AbortError') status.textContent = (error as Error).message || 'Lecture impossible.'; }
  }

  async function save(form: HTMLFormElement): Promise<void> {
    const values = Object.fromEntries(new FormData(form).entries());
    const body = { ...values, price: Number(values.price) };
    status.textContent = 'Enregistrement…';
    try {
      await request(editing ? `/${editing.id}` : '', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) });
      editor.hidden = true; editing = null; status.textContent = 'Palette enregistrée et disponible dans le catalogue.'; await load();
    } catch (error) { status.textContent = (error as Error).message || 'Enregistrement impossible.'; }
  }
  async function archive(id: number): Promise<void> {
    const skin = skins.find(item => item.id === id);
    if (!skin || !window.confirm(`Archiver « ${skin.displayNameFr} » ? Les propriétaires la conserveront.`)) return;
    try { await request(`/${id}`, { method: 'DELETE' }); status.textContent = 'Palette archivée.'; await load(); }
    catch (error) { status.textContent = (error as Error).message || 'Archivage impossible.'; }
  }
  root.querySelector<HTMLButtonElement>('.skin-add')!.addEventListener('click', () => { editing = null; showEditor(); });
  hunterPreview.addEventListener('load', drawPreviews); propPreview.addEventListener('load', drawPreviews);
  void load();
  return () => { stopped = true; controller.abort(); hunterPreview.removeEventListener('load', drawPreviews); propPreview.removeEventListener('load', drawPreviews); };
}
