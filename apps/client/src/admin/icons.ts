const paths = {
  supervision: '<path d="M3 7 12 3l9 4-9 4-9-4Zm0 0v10l9 4 9-4V7M12 11v10"/>',
  diagnostics: '<path d="M3 12h4l3-8 4 16 3-8h4"/><circle cx="12" cy="12" r="10"/>',
  audit: '<path d="M5 3h10l4 4v14H5zM15 3v5h4M8 12h7M8 16h4"/><circle cx="16" cy="16" r="3"/><path d="m18.2 18.2 2.3 2.3"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  skins: '<path d="M12 3 20 7v10l-8 4-8-4V7l8-4Zm-8 4 8 4 8-4M12 11v10"/>',
  add: '<path d="M12 4v16M4 12h16"/>',
  edit: '<path d="m4 20 4.5-1 11-11a2 2 0 0 0-3-3l-11 11L4 20Zm10-13 3 3"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3m-9 0 1 14h10l1-14M10 11v6m4-6v6"/>',
} as const;

export function adminIcon(name: keyof typeof paths): string {
  return `<svg class="admin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}
