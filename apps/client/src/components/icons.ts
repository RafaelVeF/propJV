/**
 * Bibliothèque d'icônes vectorielles SVG multi-tons pour le Casier et la Boutique.
 * Zéro émoji pour un rendu net, expressif et homogène à toutes les tailles.
 */

let svgGradCounter = 0;

function nextGradId(prefix: string): string {
  svgGradCounter = (svgGradCounter + 1) % 100000;
  return `${prefix}-${svgGradCounter}`;
}

function svgWrap(
  inner: string,
  className = 'fn-svg-icon',
  size = 18,
  defaultStroke = 'currentColor'
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${defaultStroke}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true">${inner}</svg>`;
}

export const iconPalette = (size = 18, cls = 'fn-svg-icon') => {
  const gId = nextGradId('pal');
  return svgWrap(
    `<defs>
      <linearGradient id="${gId}" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#38bdf8"/>
        <stop offset="55%" stop-color="#6366f1"/>
        <stop offset="100%" stop-color="#d946ef"/>
      </linearGradient>
    </defs>
    <path d="M12 2a10 10 0 0 0-1 19.95 1.8 1.8 0 0 0 1.95-1.78c0-.46-.18-.9-.5-1.23a1.8 1.8 0 0 1 1.3-3.04H16a6 6 0 0 0 6-6C22 5.45 17.5 2 12 2Z" fill="url(#${gId})" fill-opacity="0.26" stroke="#c4b5fd" stroke-width="1.8"/>
    <circle cx="7.5" cy="11.5" r="1.7" fill="#ef4444" stroke="none"/>
    <circle cx="10.5" cy="7.5" r="1.7" fill="#facc15" stroke="none"/>
    <circle cx="15" cy="7.8" r="1.7" fill="#38bdf8" stroke="none"/>
    <circle cx="17.2" cy="12" r="1.7" fill="#d946ef" stroke="none"/>`,
    cls,
    size,
    'none'
  );
};

export const iconHat = (size = 18, cls = 'fn-svg-icon') => {
  const gId = nextGradId('hat');
  return svgWrap(
    `<defs>
      <linearGradient id="${gId}" x1="5" y1="4" x2="19" y2="19" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#d97706"/>
        <stop offset="100%" stop-color="#92400e"/>
      </linearGradient>
    </defs>
    <path d="M6 15c.5-4.5 1.8-9 3.6-9 .95 0 1.5.9 2.4.9s1.45-.9 2.4-.9c1.8 0 3.1 4.5 3.6 9Z" fill="url(#${gId})" stroke="#fbbf24" stroke-width="1.6"/>
    <path d="M6.4 13.8h11.2" stroke="#f59e0b" stroke-width="2.1"/>
    <path d="M2.5 15.2c3.2 2.4 15.8 2.4 19 0 .6-.45 1.1.35.75.95-1.5 2.45-5.6 3.55-10.25 3.55s-8.75-1.1-10.25-3.55c-.35-.6.15-1.4.75-.95Z" fill="#b45309" stroke="#fde68a" stroke-width="1.5"/>`,
    cls,
    size,
    'none'
  );
};

export const iconShirt = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z" fill="rgba(56, 189, 248, 0.22)" stroke="#7dd3fc"/>`,
    cls,
    size
  );

export const iconShield = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" fill="rgba(250, 204, 21, 0.2)" stroke="#fbbf24"/>`,
    cls,
    size
  );

export const iconCrosshair = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<circle cx="12" cy="12" r="9.5" fill="rgba(248, 113, 113, 0.14)" stroke="#f87171"/><circle cx="12" cy="12" r="2.2" fill="#fca5a5" stroke="none"/><line x1="22" x2="17" y1="12" y2="12" stroke="#fca5a5"/><line x1="7" x2="2" y1="12" y2="12" stroke="#fca5a5"/><line x1="12" x2="12" y1="7" y2="2" stroke="#fca5a5"/><line x1="12" x2="12" y1="22" y2="17" stroke="#fca5a5"/>`,
    cls,
    size
  );

export const iconVolume2 = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="rgba(56, 189, 248, 0.28)" stroke="#7dd3fc"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07" stroke="#38bdf8"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14" stroke="#facc15"/>`,
    cls,
    size
  );

export const iconAudioLines = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M2 10v4" stroke="#38bdf8"/><path d="M6 6v12" stroke="#7dd3fc"/><path d="M10 3v18" stroke="#facc15"/><path d="M14 7v10" stroke="#38bdf8"/><path d="M18 5v14" stroke="#c084fc"/><path d="M22 10v4" stroke="#38bdf8"/>`,
    cls,
    size
  );

export const iconPlay = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(`<polygon points="6 3 20 12 6 21 6 3" fill="currentColor"/>`, cls, size);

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

export const iconMusic = (size = 18, cls = 'fn-svg-icon') => {
  const gId = nextGradId('mus');
  return svgWrap(
    `<defs>
      <linearGradient id="${gId}" x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#38bdf8"/>
        <stop offset="100%" stop-color="#818cf8"/>
      </linearGradient>
    </defs>
    <path d="M9 17.5V5.5l11-2.2v12" stroke="url(#${gId})" stroke-width="2.1"/>
    <path d="M9 9.5l11-2.2" stroke="#7dd3fc" stroke-width="1.6"/>
    <circle cx="6.2" cy="17.8" r="3" fill="#38bdf8" stroke="#bae6fd" stroke-width="1.5"/>
    <circle cx="17.2" cy="15.8" r="3" fill="#818cf8" stroke="#c7d2fe" stroke-width="1.5"/>`,
    cls,
    size,
    'none'
  );
};

export const iconSparkles = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M10.5 14.5 8.5 13 3 11.5l5.5-1.5 2-5.5 2 5.5 5.5 1.5-5.5 1.5-2 5.5Z" fill="#fde047" fill-opacity="0.32" stroke="#facc15" stroke-width="1.7"/>
    <path d="M19 3v4M21 5h-4" stroke="#c084fc" stroke-width="2"/>
    <path d="M5 17v3M6.5 18.5h-3" stroke="#38bdf8" stroke-width="2"/>`,
    cls,
    size,
    'none'
  );

export const iconEye = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3" fill="rgba(56, 189, 248, 0.35)"/>`,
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
    `<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" fill="rgba(168, 85, 247, 0.2)" stroke="#d8b4fe"/><path d="M3 6h18" stroke="#c084fc"/><path d="M16 10a4 4 0 0 1-8 0" stroke="#fde047"/>`,
    cls,
    size
  );

export const iconMegaphone = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="m11 20 6-4.2H20a2 2 0 0 0 2-2v-3.6a2 2 0 0 0-2-2h-3L11 4v16Z" fill="rgba(56, 189, 248, 0.25)" stroke="#7dd3fc"/><path d="M4 9.5a2 2 0 0 1 2-2h5v9H6a2 2 0 0 1-2-2v-5Z" fill="#38bdf8" fill-opacity="0.4" stroke="#38bdf8"/><path d="M19.5 6.5c1 .9 1.5 2 1.5 3.5" stroke="#facc15"/>`,
    cls,
    size
  );

export const iconBird = (size = 18, cls = 'fn-svg-icon') =>
  svgWrap(
    `<path d="M14.5 6.5c0-1.4-1.2-2.5-2.6-2.5-.9 0-1.6.4-2 1-.4-.5-1.1-.7-1.7-.4-.8.3-1.2 1.2-.9 2l.3.7C5.4 8.2 4 10.3 4 12.8 4 16.3 7.1 19 11 19h2c3.3 0 6-2.5 6-5.7 0-2.6-1.9-4.9-4.5-5.5Z" fill="#facc15" fill-opacity="0.88" stroke="#fde047" stroke-width="1.5"/>
    <path d="M19 11.2 22.5 12.3 19 13.8Z" fill="#fb923c" stroke="#fdba74" stroke-width="1.1"/>
    <circle cx="15.5" cy="10.2" r="1.2" fill="#0f172a" stroke="none"/>
    <path d="M10 19v2.5M14 19v2.5" stroke="#fb923c" stroke-width="1.8"/>`,
    cls,
    size,
    'none'
  );

export const iconFlame = (size = 18, cls = 'fn-svg-icon') => {
  const gId = nextGradId('flm');
  return svgWrap(
    `<defs>
      <linearGradient id="${gId}" x1="12" y1="3" x2="12" y2="21" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ef4444"/>
        <stop offset="65%" stop-color="#f97316"/>
        <stop offset="100%" stop-color="#fde047"/>
      </linearGradient>
    </defs>
    <path d="M12 2.5q2 4 4.8 6.8T19 15a7 7 0 1 1-14 0c0-2.4 1.1-4.3 2.5-5.8.2 1.5 1.2 2.4 2.5 2.4 0-3-1.2-5 2-9.1Z" fill="url(#${gId})" stroke="#fca5a5" stroke-width="1.4"/>
    <path d="M12 13.2c1.6 1.2 2.5 2.4 2.5 3.9a2.5 2.5 0 0 1-5 0c0-1.5.9-2.7 2.5-3.9Z" fill="#fef08a" stroke="none"/>`,
    cls,
    size,
    'none'
  );
};

export const iconLock = (size = 16, cls = 'fn-svg-icon') =>
  svgWrap(
    `<rect width="16" height="10" x="4" y="11" rx="2" ry="2" fill="rgba(251, 191, 36, 0.22)" stroke="#fbbf24"/><path d="M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11" stroke="#fde68a"/><circle cx="12" cy="16" r="1.2" fill="#fbbf24" stroke="none"/>`,
    cls,
    size
  );

/**
 * Retourne l'icône SVG vectorielle correspondant à un identifiant d'objet (sans émoji).
 */
export function renderItemSvgIcon(iconKey?: string, size = 32, cls = 'fn-hero-svg'): string {
  const key = (iconKey || '').toLowerCase();
  if (key === 'palette' || key.includes('color')) {
    return iconPalette(size, cls);
  }
  if (key === 'hat' || key.includes('cowboy')) {
    return iconHat(size, cls);
  }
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
