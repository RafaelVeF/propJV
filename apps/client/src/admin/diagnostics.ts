import type { AdminDiagnosticsResponse, AdminInstance, InstancesResponse } from '@prop-hunt/shared';
import { API_ORIGIN, getToken } from '../services/authService';
import { escapeHtml } from '../utils/html';

const healthLabels = { online: 'Opérationnel', degraded: 'Dégradé', offline: 'Indisponible' } as const;
const instanceHealthLabels = { online: 'En ligne', stale: 'Signal retardé', offline: 'Hors ligne' } as const;
const formatDuration = (seconds: number) => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days ? `${days} j` : '', hours ? `${hours} h` : '', `${minutes} min`].filter(Boolean).join(' ');
};
const formatNumber = (value: number | null | undefined, unit = '') => value == null
  ? '—' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${unit}`;

export function mountDiagnostics(root: HTMLElement, onUnauthorized: () => void): () => void {
  let stopped = false;
  let loading = false;
  let timer: ReturnType<typeof setTimeout>;
  let controller: AbortController | null = null;
  let diagnostics: AdminDiagnosticsResponse | null = null;
  let instances: AdminInstance[] = [];
  let instancesError = '';
  root.innerHTML = `<p class="diagnostic-caption">État des services et fraîcheur des signaux envoyés par les serveurs de jeu.</p>
    <div class="diagnostic-toolbar"><p class="diagnostic-status" role="status">Chargement des diagnostics…</p>
      <button type="button" class="diagnostic-refresh">Actualiser</button></div>
    <section class="diagnostic-services" aria-label="État des services"></section>
    <section class="diagnostic-instances"><header><h3>Instances de jeu</h3><p class="diagnostic-caption">Données du dernier heartbeat reçu.</p></header>
      <div class="diagnostic-instance-list"></div></section>`;
  const status = root.querySelector<HTMLElement>('.diagnostic-status')!;
  const serviceContainer = root.querySelector<HTMLElement>('.diagnostic-services')!;
  const instanceContainer = root.querySelector<HTMLElement>('.diagnostic-instance-list')!;
  const refreshButton = root.querySelector<HTMLButtonElement>('.diagnostic-refresh')!;

  function renderServices(): void {
    if (!diagnostics) {
      serviceContainer.innerHTML = '<p class="diagnostic-empty">Les diagnostics de service sont momentanément indisponibles.</p>';
      return;
    }
    const apiStatus = diagnostics.api.health;
    const services = [
      { name: 'API de jeu', health: apiStatus, latencyMs: null as number | null, message: 'Cette interface répond.', extra: `Uptime : ${formatDuration(diagnostics.api.uptimeSec)}` },
      ...diagnostics.dependencies.map(item => ({ ...item, extra: item.latencyMs === null ? '' : `${formatNumber(item.latencyMs, ' ms')} de latence` })),
    ];
    serviceContainer.innerHTML = services.map(service => `<article class="diagnostic-service">
      <div><h3>${escapeHtml(service.name)}</h3><span class="health ${service.health}">${healthLabels[service.health]}</span></div>
      <p>${escapeHtml(service.message)}</p><small>${escapeHtml(service.extra)}</small></article>`).join('');
  }

  function renderInstances(): void {
    if (instancesError) {
      instanceContainer.innerHTML = `<p class="diagnostic-empty">${escapeHtml(instancesError)}</p>`;
      return;
    }
    const online = instances.filter(instance => instance.health === 'online').length;
    const stale = instances.filter(instance => instance.health === 'stale').length;
    const offline = instances.length - online - stale;
    const summary = `<p class="diagnostic-summary">${instances.length} instance(s) · ${online} en ligne · ${stale} signal(s) retardé(s) · ${offline} hors ligne</p>`;
    const cards = instances.length ? instances.map(item => `<article class="diagnostic-instance">
      <header><h4>${escapeHtml(item.name)}</h4><span class="health ${item.health}">${instanceHealthLabels[item.health]}</span></header>
      <dl><div><dt>Connexions</dt><dd>${formatNumber(item.connections)}</dd></div>
        <div><dt>Salons</dt><dd>${formatNumber(item.metrics?.rooms.length)}</dd></div>
        <div><dt>Joueurs en salon</dt><dd>${formatNumber(item.metrics?.rooms.reduce((sum, room) => sum + room.players, 0))}</dd></div>
        <div><dt>CPU</dt><dd>${formatNumber(item.metrics?.cpuPercent, ' %')}</dd></div>
        <div><dt>Mémoire</dt><dd>${item.metrics ? formatNumber(item.metrics.memoryBytes / 1048576, ' Mio') : '—'}</dd></div>
        <div><dt>Trafic entrant</dt><dd>${item.metrics ? formatNumber(item.metrics.rxBytesPerSec / 1024, ' Kio/s') : '—'}</dd></div>
        <div><dt>Trafic sortant</dt><dd>${item.metrics ? formatNumber(item.metrics.txBytesPerSec / 1024, ' Kio/s') : '—'}</dd></div>
        <div><dt>RTT moyen joueurs</dt><dd>${formatNumber(item.metrics?.rttMeanMs, ' ms')}</dd></div>
        <div><dt>Dernier signal</dt><dd>${item.lastSeen ? escapeHtml(new Date(item.lastSeen).toLocaleTimeString('fr-FR')) : 'Aucun'}</dd></div></dl>
    </article>`).join('') : '<p class="diagnostic-empty">Aucune instance enregistrée.</p>';
    instanceContainer.innerHTML = summary + `<div class="diagnostic-instance-grid">${cards}</div>`;
  }

  async function refresh(): Promise<void> {
    if (stopped || loading) return;
    loading = true;
    refreshButton.disabled = true;
    if (!document.hidden) {
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 9000);
      try {
        const token = getToken();
        if (!token) { onUnauthorized(); return; }
        const headers = { Authorization: `Bearer ${token}` };
        const [diagnosticsResult, instancesResult] = await Promise.all([
          fetch(`${API_ORIGIN}/api/admin/diagnostics`, { headers, cache: 'no-store', signal: controller.signal }),
          fetch(`${API_ORIGIN}/api/admin/instances`, { headers, cache: 'no-store', signal: controller.signal }),
        ]);
        if (stopped) return;
        if ([diagnosticsResult, instancesResult].some(response => response.status === 401 || response.status === 403)) {
          onUnauthorized(); return;
        }
        if (diagnosticsResult.ok) diagnostics = await diagnosticsResult.json() as AdminDiagnosticsResponse;
        if (instancesResult.ok) {
          const data = await instancesResult.json() as InstancesResponse;
          instances = data.instances;
          instancesError = '';
        } else instancesError = 'La supervision des instances est indisponible.';
        renderServices();
        renderInstances();
        const at = diagnostics?.checkedAt;
        status.textContent = at ? `Dernière vérification : ${new Date(at).toLocaleTimeString('fr-FR')} · actualisation automatique toutes les 30 s.`
          : 'La vérification des services a échoué. Réessayez dans quelques instants.';
      } catch {
        if (!stopped) {
          status.textContent = 'Diagnostic indisponible. Vérifiez la connexion à l’API puis réessayez.';
          if (!diagnostics) renderServices();
          if (!instances.length) { instancesError = 'La supervision des instances est indisponible.'; renderInstances(); }
        }
      } finally { clearTimeout(timeout); }
    }
    loading = false;
    refreshButton.disabled = false;
    if (!stopped) timer = setTimeout(() => void refresh(), 30000);
  }

  refreshButton.addEventListener('click', () => { clearTimeout(timer); void refresh(); });
  void refresh();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
