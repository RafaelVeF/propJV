import { mountColorSkins } from './colorSkins';

/** L'ancien Hunter-only manager est remplacé par le catalogue de palettes partagé. */
export function mountSkins(root: HTMLElement, onUnauthorized: () => void): () => void {
  return mountColorSkins(root, onUnauthorized);
}
