import type {
  ShopCatalogResponse,
  ShopItemCategory,
  ShopPurchaseResponse
} from '@prop-hunt/shared';
import { createAuthFetch } from './authFetch';

export class ShopServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ShopServiceError';
    this.status = status;
  }
}

const authFetch = createAuthFetch(
  'Vous devez être connecté pour accéder à la boutique.',
  (message, status) => new ShopServiceError(message, status)
);

/**
 * Récupère le catalogue de la boutique avec les prix, soldes et statuts de possession
 */
export async function fetchShopCatalog(): Promise<ShopCatalogResponse> {
  return authFetch<ShopCatalogResponse>('/api/shop', { method: 'GET' });
}

/**
 * Achète un article dans la boutique
 */
export async function buyShopItem(
  category: ShopItemCategory,
  numericId: number
): Promise<ShopPurchaseResponse> {
  return authFetch<ShopPurchaseResponse>('/api/shop/buy', {
    method: 'POST',
    body: JSON.stringify({ category, numericId })
  });
}
