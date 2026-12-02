import { API_ORIGIN, getToken } from './authService';

/**
 * Fabrique un helper `fetch` authentifié avec gestion uniforme des erreurs HTTP et du JSON.
 */
export function createAuthFetch(
  unauthenticatedMessage: string,
  createError: (message: string, status: number) => Error
) {
  return async function authFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const token = getToken();
    if (!token) {
      throw createError(unauthenticatedMessage, 401);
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
      throw createError(errorMsg, response.status);
    }

    return data as T;
  };
}
