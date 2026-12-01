import type {
  LockerActionResponse,
  LockerOverviewResponse
} from '@prop-hunt/shared';
import { API_ORIGIN, getToken } from './authService';

export class LockerServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'LockerServiceError';
    this.status = status;
  }
}

async function authFetch<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new LockerServiceError('Vous devez être connecté pour accéder à votre casier.', 401);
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
    throw new LockerServiceError(errorMsg, response.status);
  }

  return data as T;
}

/**
 * Récupère l'inventaire du casier : taunts possédés, 5 slots équipés, classes possédées, etc.
 */
export async function fetchLockerOverview(): Promise<LockerOverviewResponse> {
  return authFetch<LockerOverviewResponse>('/api/locker', { method: 'GET' });
}

/**
 * Met à jour la configuration des 5 slots de taunts pour la roue en jeu
 */
export async function updateTauntSlots(slots: (number | null)[]): Promise<LockerActionResponse> {
  return authFetch<LockerActionResponse>('/api/locker/taunts/slots', {
    method: 'PUT',
    body: JSON.stringify({ slots })
  });
}

/**
 * Met à jour la configuration des 6 slots d'émotes pour la roue en jeu
 */
export async function updateEmoteSlots(slots: (string | null)[]): Promise<LockerActionResponse> {
  return authFetch<LockerActionResponse>('/api/locker/emotes/slots', {
    method: 'PUT',
    body: JSON.stringify({ slots })
  });
}

/**
 * Sélectionne la classe de chasseur active
 */
export async function selectActiveClass(classId: number): Promise<LockerActionResponse> {
  return authFetch<LockerActionResponse>('/api/locker/classes/active', {
    method: 'PUT',
    body: JSON.stringify({ classId })
  });
}
