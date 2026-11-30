/**
 * Bibliothèque d'icônes vectorielles SVG (style Lucide) pour le Casier et la Boutique.
 * Zéro émoji pour un rendu net, homogène et professionnel.
 */

function svgWrap(inner: string, className = 'fn-svg-icon', size = 18): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true">${inner}</svg>`;
}

export const iconShirt = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>`,
    cls,
    size
  );

export const iconShield = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>`,
    cls,
    size
  );

export const iconCrosshair = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<circle cx="12" cy="12" r="10"/><line x1="22" x2="18" y1="12" y2="12"/><line x1="6" x2="2" y1="12" y2="12"/><line x1="12" x2="12" y1="6" y2="2"/><line x1="12" x2="12" y1="22" y2="18"/>`,
    cls,
    size
  );

export const iconVolume2 = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`,
    cls,
    size
  );

export const iconAudioLines = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/>`,
    cls,
    size
  );

export const iconPlay = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(`<polygon points="6 3 20 12 6 21 6 3"/>`, cls, size);

export const iconRotateCw = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>`,
    cls,
    size
  );

export const iconUser = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>`,
    cls,
    size
  );

export const iconMusic = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>`,
    cls,
    size
  );

export const iconSparkles = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>`,
    cls,
    size
  );

export const iconEye = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>`,
    cls,
    size
  );

export const iconCheck = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(`<path d="M20 6 9 17l-5-5"/>`, cls, size);

export const iconPlus = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(`<path d="M5 12h14"/><path d="M12 5v14"/>`, cls, size);

export const iconX = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(`<path d="M18 6 6 18"/><path d="m6 6 12 12"/>`, cls, size);

export const iconClock = (size = 16, cls = 'fn-svg-icon') =>
  svgWrap(
    `<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>`,
    cls,
    size
  );

export const iconShoppingBag = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>`,
    cls,
    size
  );

export const iconMegaphone = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="m11 21.5 5.5-4.5H20a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-3.5L11 2.5v19Z"/><path d="M2 10v4"/><path d="M6 8v8"/>`,
    cls,
    size
  );

export const iconBird = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M16 7h.01"/><path d="M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20"/><path d="m20 7 2 .5-2 .5"/><path d="M10 18v3"/><path d="M14 17.75V21"/>`,
    cls,
    size
  );

export const iconFlame = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"/>`,
    cls,
    size
  );

export const iconLock = (size = 16, cls = 'fn-svg-icon') =>
  svgWrap(
    `<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`,
    cls,
    size
  );

/**
 * Retourne l'icône SVG vectorielle correspondant à un identifiant d'objet (sans émoji).
 */
export function renderItemSvgIcon(iconKey?: string, size = 32, cls = 'fn-hero-svg'): string {
  const key = (iconKey || '').toLowerCase();
  if (key === 'bird' || key.includes('chicken') || key === '🐔') {
    return iconBird(size, cls);
  }
  if (key === 'flame' || key.includes('laugh') || key === '😈') {
    return iconFlame(size, cls);
  }
  if (key === 'music' || key.includes('whistle') || key === '🎵') {
    return iconMusic(size, cls);
  }
  if (key === 'shield' || key.includes('juggernaut') || key.includes('colosse') || key === '🛡️') {
    return iconShield(size, cls);
  }
  if (key === 'crosshair' || key.includes('recruit') || key === '🎯') {
    return iconCrosshair(size, cls);
  }
  if (key === 'sparkles' || key.includes('emote') || key === '✨') {
    return iconSparkles(size, cls);
  }
  if (key === 'megaphone' || key === '📢') {
    return iconMegaphone(size, cls);
  }
  return iconMegaphone(size, cls);
}
