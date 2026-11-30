import type {
  ShopCatalogResponse,
  ShopItemCategory,
  ShopPurchaseResponse
} from '@prop-hunt/shared';
import { API_ORIGIN, getToken } from './authService';

export class ShopServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ShopServiceError';
    this.status = status;
  }
}

async function authFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new ShopServiceError('Vous devez être connecté pour accéder à la boutique.', 401);
  }

  const url = `${API_ORIGIN}${endpoint}`;
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg = data?.message || `Erreur serveur (${response.status})`;
    throw new ShopServiceError(errorMsg, response.status);
  }

  return data as T;
}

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
