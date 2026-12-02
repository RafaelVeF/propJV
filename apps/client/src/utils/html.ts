/**
 * Échappe un texte avant de l'insérer dans du HTML (innerHTML, template).
 * À utiliser pour TOUTE valeur venant d'un joueur ou du réseau : pseudo, message,
 * nom de salon, message d'erreur… Sans cela, un pseudo comme
 * `<img src=x onerror=...>` exécuterait du code chez les autres joueurs (XSS stockée).
 */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
