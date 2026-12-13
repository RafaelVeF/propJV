import { normalizePaletteAppearance, type AdminPaletteDefinition, type CharacterPaletteDefinition } from '@prop-hunt/shared';
import { drawPaletteFinishOverlay, getRecoloredSpriteSource, setPaletteCatalog } from '../game/render/paletteSwap';
import { API_ORIGIN, getToken } from '../services/authService';
import { escapeHtml } from '../utils/html';
import { adminIcon } from './icons';

const hunterPreview = new Image();
hunterPreview.src = '/assets/characters/Hunter/IdleHuntRight.png';
const propPreview = new Image();
propPreview.src = '/assets/characters/Duck/frontStatic.png';

function toRuntimePalette(item: AdminPaletteDefinition): CharacterPaletteDefinition {
  const unlockSource = item.unlockSource === 'ACHIEVEMENT' ? 'achievement' : 'shop';
  return {
    numericId: item.id, colorId: item.colorId, name: item.displayNameFr, description: item.descriptionFr,
    price: item.price, swatchHex: item.swatchHex, ...(item.swatchGradient ? { swatchGradient: item.swatchGradient } : {}),
    mode: item.mode, primaryHex: item.primaryHex, ...(item.mode === 'GRADIENT' ? { secondaryHex: item.secondaryHex } : {}),
    eyeHex: item.eyeHex, appearance: normalizePaletteAppearance(item.appearance, item.colorId, unlockSource, item.primaryHex),
    unlockSource, isActive: item.isActive,
    ...(item.achievementHint ? { achievementHint: item.achievementHint } : {}),
  };
}

export function mountColorSkins(root: HTMLElement, onUnauthorized: () => void): () => void {
  let stopped = false;
  let skins: AdminPaletteDefinition[] = [];
  let editing: AdminPaletteDefinition | null = null;
  let previewTimer: number | null = null;
  const controller = new AbortController();
  root.innerHTML = `<p class="monitor-caption">Créez une palette partagée par Hunter, Prop et Drone. Les couleurs et tarifs sont enregistrés en base et le rendu est chargé par le jeu.</p>
    <div class="skin-toolbar"><p class="skin-color-status monitor-status" role="status">Chargement des palettes…</p><button class="skin-add" type="button">${adminIcon('add')} Nouvelle palette</button></div>
    <section class="skin-editor" hidden></section><div class="skin-grid"></div>`;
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
      const dx = (canvas.width - size) / 2;
      const dy = (canvas.height - size) / 2;
      context.drawImage(source, 0, 0, frame, frame, dx, dy, size, size);
      drawPaletteFinishOverlay(context, source, 0, 0, frame, frame, dx, dy, size, size, skin.colorId, performance.now());
    }
    const form = editor.querySelector<HTMLFormElement>('.skin-edit-form');
    if (form) drawEditorPreview(form);
  }

  function drawEditorPreview(form: HTMLFormElement, refreshCatalog = true): void {
    const values = new FormData(form);
    const colorId = String(values.get('colorId') || editing?.colorId || 'palette_preview') as CharacterPaletteDefinition['colorId'];
    const primaryHex = String(values.get('primaryHex') || '#38bdf8');
    const mode = String(values.get('mode')) === 'GRADIENT' ? 'GRADIENT' : 'SOLID';
    const unlockSource = editing?.unlockSource === 'ACHIEVEMENT' ? 'achievement' : 'shop';
    const appearance = normalizePaletteAppearance({
      gradientMidpoint: Number(values.get('appearance.gradientMidpoint')),
      finishStyle: values.get('appearance.finishStyle'),
      highlightHex: values.get('appearance.highlightHex'),
      sparkleHex: values.get('appearance.sparkleHex'),
      facetHex: values.get('appearance.facetHex'),
      finishIntensity: Number(values.get('appearance.finishIntensity')),
    }, colorId, unlockSource, primaryHex);
    const preview: CharacterPaletteDefinition = {
      numericId: -1, colorId, name: 'Aperçu', description: '', price: 0,
      swatchHex: primaryHex, mode, primaryHex,
      ...(mode === 'GRADIENT' ? { secondaryHex: String(values.get('secondaryHex') || '#7c3aed') } : {}),
      eyeHex: String(values.get('eyeHex') || '#22d3ee'), appearance, unlockSource, isActive: true,
    };
    if (refreshCatalog) setPaletteCatalog([...skins.map(toRuntimePalette).filter(item => item.colorId !== colorId), preview]);
    for (const role of ['hunter', 'prop'] as const) {
      const canvas = editor.querySelector<HTMLCanvasElement>(`[data-edit-preview="${role}"]`);
      const image = role === 'hunter' ? hunterPreview : propPreview;
      if (!canvas || !image.complete || !image.naturalWidth) continue;
      const context = canvas.getContext('2d');
      if (!context) continue;
      const frame = role === 'hunter' ? 64 : 32;
      const source = getRecoloredSpriteSource(image, role === 'hunter' ? 'hunter' : 'duck', colorId);
      const size = role === 'hunter' ? 54 : 46;
      const dx = (canvas.width - size) / 2;
      const dy = (canvas.height - size) / 2;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingEnabled = false;
      context.drawImage(source, 0, 0, frame, frame, dx, dy, size, size);
      drawPaletteFinishOverlay(context, source, 0, 0, frame, frame, dx, dy, size, size, colorId, performance.now());
    }
  }

  function render(): void {
    setPaletteCatalog(skins.map(toRuntimePalette));
    grid.innerHTML = skins.map(skin => `<article class="skin-card ${skin.isActive ? '' : 'is-archived'}">
      <div class="skin-preview skin-color-preview" data-skin-gradient="${skin.id}">
        <canvas width="66" height="66" data-color-preview="${skin.id}" data-color-role="hunter"></canvas>
        <canvas width="62" height="62" data-color-preview="${skin.id}" data-color-role="prop"></canvas>
        <span class="skin-preview-caption">Hunter · Prop</span>
      </div>
      <header class="skin-card-heading"><div><h3>${escapeHtml(skin.displayNameFr)}</h3><p class="skin-meta">${escapeHtml(skin.colorId)}</p></div>
        <span class="skin-source-badge ${skin.unlockSource === 'ACHIEVEMENT' ? 'is-quest' : 'is-shop'}">${skin.unlockSource === 'ACHIEVEMENT' ? 'Quête' : 'Boutique'}</span></header>
      <dl class="skin-card-facts"><div><dt>Prix</dt><dd>${skin.price.toLocaleString('fr-FR')} pièces</dd></div>
        <div><dt>Rendu</dt><dd>${skin.mode === 'GRADIENT' ? 'Dégradé' : 'Uni'} · ${skin.appearance?.finishStyle === 'CRYSTAL' ? 'Cristal' : skin.appearance?.finishStyle === 'METALLIC' ? 'Métallique' : 'Classique'}</dd></div>
        <div><dt>État</dt><dd><span class="skin-state ${skin.isActive ? 'is-active' : ''}">${skin.isActive ? 'Active' : 'Archivée'}</span></dd></div></dl>
      <p class="skin-meta">${escapeHtml(skin.primaryHex)}${skin.mode === 'GRADIENT' ? ` → ${escapeHtml(skin.secondaryHex)}` : ' · Couleur unie'}</p>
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
    if (previewTimer !== null) window.clearInterval(previewTimer);
    previewTimer = null;
    const skin = editing;
    editor.hidden = false;
    editor.innerHTML = `<header class="skin-editor-heading"><div><p class="skin-eyebrow">ÉDITEUR DE PALETTE</p><h3>${skin ? `Modifier ${escapeHtml(skin.displayNameFr)}` : 'Nouvelle palette'}</h3><p class="skin-meta">Les changements de couleur et de finition sont visibles dans l’aperçu avant enregistrement.</p></div><button type="button" class="skin-cancel skin-close" aria-label="Fermer l’éditeur">Fermer</button></header>
      <div class="skin-edit-preview" aria-label="Aperçu en jeu"><canvas width="96" height="84" data-edit-preview="hunter"></canvas><canvas width="96" height="84" data-edit-preview="prop"></canvas><span>Hunter · Prop</span></div>
      <form class="skin-edit-form"><div class="skin-form">
        <section class="skin-form-section"><h4>Identité et boutique</h4><div class="skin-form-fields">
        <label>Identifiant technique<input name="colorId" required minlength="2" maxlength="64" pattern="[a-z][a-z0-9_]+" value="${escapeHtml(skin?.colorId ?? '')}" ${skin ? 'readonly' : ''} placeholder="ocean_neon"></label>
        <label>Prix en pièces<input name="price" type="number" required min="0" max="1000000" value="${skin?.price ?? 100}"></label>
        <label>Nom français<input name="displayNameFr" required maxlength="100" value="${escapeHtml(skin?.displayNameFr ?? '')}"></label>
        <label>Nom anglais<input name="displayNameEn" required maxlength="100" value="${escapeHtml(skin?.displayNameEn ?? '')}"></label>
        <label>Déblocage<input value="${skin?.unlockSource === 'ACHIEVEMENT' ? 'Succès du jeu' : 'Boutique'}" readonly><input type="hidden" name="unlockSource" value="${skin?.unlockSource ?? 'SHOP'}"></label>
        ${skin?.unlockSource === 'ACHIEVEMENT' ? `<label class="skin-wide">Condition du succès<input name="achievementHint" maxlength="255" value="${escapeHtml(skin.achievementHint)}" readonly></label>` : '<input type="hidden" name="achievementHint" value="">'}
        </div></section>
        <section class="skin-form-section"><h4>Couleurs et dégradé</h4><div class="skin-form-fields">
        <label>Mode de coloration<select name="mode"><option value="SOLID" ${skin?.mode !== 'GRADIENT' ? 'selected' : ''}>Couleur unie</option><option value="GRADIENT" ${skin?.mode === 'GRADIENT' ? 'selected' : ''}>Dégradé</option></select></label>
        <label>Couleur principale<input name="primaryHex" type="color" value="${escapeHtml(skin?.primaryHex ?? '#38bdf8')}"></label>
        <label>Seconde couleur<input name="secondaryHex" type="color" value="${escapeHtml(skin?.secondaryHex || '#7c3aed')}"><span class="skin-meta">Utilisée en mode dégradé.</span></label>
        <label class="skin-wide">Point d’équilibre du dégradé : <output data-gradient-midpoint>${skin?.appearance?.gradientMidpoint ?? 50}%</output><input name="appearance.gradientMidpoint" type="range" min="5" max="95" value="${skin?.appearance?.gradientMidpoint ?? 50}"></label>
        <label>Couleur de la visière / des yeux<input name="eyeHex" type="color" value="${escapeHtml(skin?.eyeHex ?? '#22d3ee')}"></label>
        <label>Couleur du nuancier<input name="swatchHex" type="color" value="${escapeHtml(skin?.swatchHex ?? '#38bdf8')}"></label>
        <label class="skin-wide">Dégradé décoratif de la carte<input name="swatchGradient" maxlength="512" value="${escapeHtml(skin?.swatchGradient ?? '')}" placeholder="linear-gradient(135deg, #38bdf8 0%, #7c3aed 100%)"></label>
        </div></section>
        <section class="skin-form-section"><h4>Finition visuelle</h4><div class="skin-form-fields">
        <label>Finition du skin<select name="appearance.finishStyle"><option value="STANDARD" ${skin?.appearance?.finishStyle === 'STANDARD' ? 'selected' : ''}>Classique</option><option value="METALLIC" ${skin?.appearance?.finishStyle === 'METALLIC' || (!skin && editing?.unlockSource === 'ACHIEVEMENT') ? 'selected' : ''}>Métallique</option><option value="CRYSTAL" ${skin?.appearance?.finishStyle === 'CRYSTAL' ? 'selected' : ''}>Cristal</option></select></label>
        <label>Reflet principal<input name="appearance.highlightHex" type="color" value="${escapeHtml(skin?.appearance?.highlightHex ?? (skin?.colorId === 'gold' ? '#fff7b2' : '#f8fafc'))}"></label>
        <label>Scintillement<input name="appearance.sparkleHex" type="color" value="${escapeHtml(skin?.appearance?.sparkleHex ?? (skin?.colorId === 'crystal' ? '#67e8f9' : '#c4b5fd'))}"></label>
        <label>Facettes<input name="appearance.facetHex" type="color" value="${escapeHtml(skin?.appearance?.facetHex ?? (skin?.colorId === 'crystal' ? '#fde047' : '#fff3a6'))}"></label>
        <label class="skin-wide">Intensité des reflets : <output data-finish-intensity>${skin?.appearance?.finishIntensity ?? 40}%</output><input name="appearance.finishIntensity" type="range" min="0" max="100" value="${skin?.appearance?.finishIntensity ?? 40}"></label>
        </div></section>
        <section class="skin-form-section"><h4>Descriptions</h4><div class="skin-form-fields">
        <label>Description française<textarea name="descriptionFr" maxlength="1000">${escapeHtml(skin?.descriptionFr ?? '')}</textarea></label>
        <label>Description anglaise<textarea name="descriptionEn" maxlength="1000">${escapeHtml(skin?.descriptionEn ?? '')}</textarea></label>
        </div></section>
      </div><p class="skin-form-status" role="status" aria-live="polite"></p><div class="skin-form-actions"><button type="submit" class="data-button-create">${adminIcon('edit')} Enregistrer</button><button type="button" class="skin-cancel">Annuler</button></div></form>`;
    const form = editor.querySelector<HTMLFormElement>('.skin-edit-form')!;
    form.addEventListener('input', () => {
      const midpoint = form.elements.namedItem('appearance.gradientMidpoint') as HTMLInputElement;
      const intensity = form.elements.namedItem('appearance.finishIntensity') as HTMLInputElement;
      editor.querySelector<HTMLOutputElement>('[data-gradient-midpoint]')!.value = `${midpoint.value}%`;
      editor.querySelector<HTMLOutputElement>('[data-finish-intensity]')!.value = `${intensity.value}%`;
      drawEditorPreview(form);
    });
    form.addEventListener('change', () => drawEditorPreview(form));
    editor.querySelectorAll<HTMLButtonElement>('.skin-cancel').forEach(button => button.addEventListener('click', () => {
      if (previewTimer !== null) window.clearInterval(previewTimer);
      previewTimer = null;
      editor.hidden = true;
      editing = null;
      setPaletteCatalog(skins.map(toRuntimePalette));
      drawPreviews();
    }));
    form.addEventListener('submit', event => { event.preventDefault(); void save(form); });
    drawEditorPreview(form);
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    form.querySelector<HTMLInputElement>(skin ? '[name="displayNameFr"]' : '[name="colorId"]')?.focus({ preventScroll: true });
    previewTimer = window.setInterval(() => {
      if (!editor.hidden) drawEditorPreview(form, false);
    }, 100);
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
    if (!form.reportValidity()) return;
    const submitButton = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    const formStatus = form.querySelector<HTMLElement>('.skin-form-status')!;
    submitButton.disabled = true;
    formStatus.textContent = 'Enregistrement en cours…';
    const values = Object.fromEntries(new FormData(form).entries());
    const appearance = {
      gradientMidpoint: Number(values['appearance.gradientMidpoint']),
      finishStyle: values['appearance.finishStyle'],
      highlightHex: values['appearance.highlightHex'],
      sparkleHex: values['appearance.sparkleHex'],
      facetHex: values['appearance.facetHex'],
      finishIntensity: Number(values['appearance.finishIntensity']),
    };
    Object.keys(appearance).forEach(key => delete values[`appearance.${key}`]);
    const body = { ...values, price: Number(values.price), appearance };
    status.textContent = 'Enregistrement…';
    try {
      await request(editing ? `/${editing.id}` : '', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) });
      if (previewTimer !== null) window.clearInterval(previewTimer);
      previewTimer = null;
      editor.hidden = true; editing = null; status.textContent = 'Palette enregistrée et disponible dans le catalogue.'; await load();
    } catch (error) {
      formStatus.textContent = (error as Error).message || 'Enregistrement impossible.';
      submitButton.disabled = false;
    }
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
  return () => {
    stopped = true;
    controller.abort();
    if (previewTimer !== null) window.clearInterval(previewTimer);
    hunterPreview.removeEventListener('load', drawPreviews);
    propPreview.removeEventListener('load', drawPreviews);
  };
}
