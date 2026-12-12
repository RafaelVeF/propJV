import type { AdminInstance, InstancesResponse } from '@prop-hunt/shared';
import { API_ORIGIN, getToken } from '../services/authService';
import { escapeHtml } from '../utils/html';

const healthLabels = { online: 'En ligne', stale: 'Signal retardé', offline: 'Hors ligne' };
const number = (value: number | null | undefined, unit = '') => value == null ? '—' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${unit}`;

export function mountSupervision(root: HTMLElement, onUnauthorized: () => void): () => void {
  let stopped = false;
  let selected: string | null = null;
  let instances: AdminInstance[] = [];
  let timer: ReturnType<typeof setTimeout>;
  let controller: AbortController | null = null;
  root.innerHTML = `<p class="monitor-caption">Instances de jeu · actualisation toutes les 8 secondes</p>
    <p class="monitor-status" role="status">Chargement des instances…</p>
    <div class="monitor-summary"></div><div class="monitor-layout"><div class="instance-list" aria-label="Instances de jeu"></div><section class="instance-detail" aria-label="Détails de l’instance"></section></div>`;
  const status = root.querySelector<HTMLElement>('.monitor-status')!;
  const list = root.querySelector<HTMLElement>('.instance-list')!;
  const detail = root.querySelector<HTMLElement>('.instance-detail')!;

  function renderDetail(): void {
    const item = instances.find(instance => instance.id === selected);
    if (!item) { detail.innerHTML = '<p>Sélectionnez une instance pour consulter ses mesures.</p>'; return; }
    const m = item.metrics;
    const cell = (label: string, value: string) => `<div class="metric"><dt>${label}</dt><dd>${value}</dd></div>`;
    const history = item.history.filter(sample => sample.metrics.rttMeanMs !== null);
    const max = Math.max(50, ...history.map(sample => sample.metrics.rttMeanMs!));
    const first = item.history[0] ? Date.parse(item.history[0].at) : 0;
    const last = item.history.at(-1) ? Date.parse(item.history.at(-1)!.at) : first;
    // Break the line across missing samples or heartbeat gaps.
    let path = ''; let previous = 0;
    for (const sample of item.history) {
      const t = Date.parse(sample.at);
      if (sample.metrics.rttMeanMs === null) { previous = 0; continue; }
      const x = 35 + (t - first) / Math.max(1, last - first) * 610;
      const y = 130 - sample.metrics.rttMeanMs / max * 105;
      path += `${!previous || t - previous > 20000 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)} `;
      previous = t;
    }
    detail.innerHTML = `<header><p class="monitor-caption">INSTANCE / ${escapeHtml(item.id)}</p><h3>${escapeHtml(item.name)}</h3>
      <span class="health ${item.health}">${healthLabels[item.health]}</span></header>
      ${item.health !== 'online' ? '<p class="monitor-warning">Dernières valeurs reçues : elles ne représentent plus l’état actuel.</p>' : ''}
      <dl class="metric-grid">${cell('Connexions WebSocket', number(item.connections))}${cell('Joueurs dans les salons', m ? number(m.rooms.reduce((sum, room) => sum + room.players, 0)) : '—')}${cell('Salons signalés (max. 200)', m ? number(m.rooms.length) : '—')}
      ${cell('RTT moyen', number(m?.rttMeanMs, ' ms'))}${cell('Connexions mesurées', number(m?.rttSamples))}
      ${cell('Trafic entrant', m ? number(m.rxBytesPerSec / 1024, ' Kio/s') : '—')}${cell('Trafic sortant', m ? number(m.txBytesPerSec / 1024, ' Kio/s') : '—')}
      ${cell('Tick moyen / max (budget 50 ms)', m ? `${number(m.tickMeanMs)} / ${number(m.tickMaxMs)} ms` : '—')}${cell('CPU processus', number(m?.cpuPercent, ' %'))}
      ${cell('Mémoire RSS', m ? number(m.memoryBytes / 1048576, ' Mio') : '—')}${cell('Temps de fonctionnement', m ? number(m.uptimeSec / 60, ' min') : '—')}</dl>
      <section class="monitor-chart"><h4>Latence des connexions</h4><p>RTT WebSocket moyen · jusqu’à 75 mesures (~10 min)</p>
      ${history.length > 1 ? `<svg viewBox="0 0 680 160" role="img" aria-label="Historique du RTT moyen, maximum de l’échelle ${max.toFixed(0)} millisecondes"><text x="0" y="18">${max.toFixed(0)} ms</text><path class="chart-axis" d="M35 25V130H645"/><path class="chart-line" d="${path}"/><text x="35" y="153">${new Date(first).toLocaleTimeString('fr-FR')}</text><text x="570" y="153">${new Date(last).toLocaleTimeString('fr-FR')}</text></svg>` : '<p class="monitor-placeholder">En attente de deux mesures de latence. Une connexion au jeu est nécessaire.</p>'}</section>
      <h4>Salons de cette instance</h4><div class="room-list">${m?.rooms.length ? m.rooms.map(room => `<article><strong>${escapeHtml(room.name || room.id)}</strong><span>${escapeHtml(room.map)} · ${escapeHtml(room.phase)} · ${room.players}/${room.capacity} joueurs</span></article>`).join('') : '<p>Aucun salon signalé.</p>'}</div>
      <p class="monitor-caption">Dernier signal : ${item.lastSeen ? new Date(item.lastSeen).toLocaleString('fr-FR') : 'inconnu'}. ${m ? '' : 'Cette instance ne transmet pas encore de métriques.'}</p>
      <p class="monitor-caption">Trafic = données applicatives WebSocket, hors en-têtes et trafic système. CPU : 100 % équivaut à un cœur. Le RTT mesure le transport, pas le temps de rendu du joueur. Santé : signal récent, retardé après 24 s, hors ligne après 120 s.</p>`;
  }

  function render(): void {
    const online = instances.filter(item => item.health === 'online');
    root.querySelector('.monitor-summary')!.textContent = `${online.length} instance(s) en ligne · ${online.reduce((sum, item) => sum + item.connections, 0)} connexion(s) · ${online.reduce((sum, item) => sum + (item.metrics?.rooms.length ?? 0), 0)} salon(s) signalé(s)`;
    if (!instances.some(item => item.id === selected)) selected = instances[0]?.id ?? null;
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : null;
    list.innerHTML = instances.length ? instances.map(item => `<button type="button" class="instance-card" data-id="${escapeHtml(item.id)}" aria-pressed="${item.id === selected}">
      <strong>${escapeHtml(item.name)}</strong><span class="health ${item.health}">${healthLabels[item.health]}</span>
      <span>${item.connections} connexion(s) · ${item.metrics?.rooms.length ?? '—'} salon(s)</span><span>${item.metrics ? item.metrics.rooms.reduce((sum, room) => sum + room.players, 0) : '—'} joueur(s) dans les salons</span><small>${escapeHtml(item.status)}</small></button>`).join('') : '<p class="monitor-placeholder">Aucune instance enregistrée. Démarrez un serveur de jeu pour recevoir son premier signal.</p>';
    list.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
      if (button.dataset.id === focused) button.focus();
      button.onclick = () => { selected = button.dataset.id!; render(); };
    });
    renderDetail();
  }

  async function refresh(): Promise<void> {
    if (stopped) return;
    if (!document.hidden) {
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 7000);
      try {
        const token = getToken();
        if (!token) { onUnauthorized(); return; }
        const response = await fetch(`${API_ORIGIN}/api/admin/instances`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal });
        if (stopped) return;
        if (response.status === 401 || response.status === 403) { onUnauthorized(); return; }
        if (!response.ok) throw new Error('Unavailable');
        const data = await response.json() as InstancesResponse;
        if (stopped) return;
        instances = data.instances;
        status.textContent = `Mis à jour à ${new Date(data.generatedAt).toLocaleTimeString('fr-FR')}${data.truncated ? ' · affichage limité aux 100 dernières instances' : ''}`;
        render();
      } catch {
        if (!stopped) {
          status.textContent = 'Supervision indisponible. Les dernières valeurs sont périmées ; nouvelle tentative automatique.';
          instances = instances.map(item => ({ ...item, health: 'stale' }));
          render();
        }
      } finally { clearTimeout(timeout); }
    }
    if (!stopped) timer = setTimeout(() => void refresh(), 8000);
  }
  void refresh();
  return () => { stopped = true; clearTimeout(timer); controller?.abort(); };
}
