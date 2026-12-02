import {
  type CharacterColorId,
  type CharacterHatId,
  type LockerActionResponse,
  type LockerOverviewResponse
} from '@prop-hunt/shared';
import { API_ORIGIN, getToken } from './authService';

const GUEST_COLORS_STORAGE_KEY = 'propjv:guest:colors';
const GUEST_TAUNTS_STORAGE_KEY = 'propjv:guest:taunts';

export function loadGuestTauntSlots(): (number | null)[] {
  const defaultSlots: (number | null)[] = [1, 2, 3, null, null, null];
  try {
    const raw = window.localStorage?.getItem(GUEST_TAUNTS_STORAGE_KEY);
    if (!raw) return defaultSlots;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || (parsed.length !== 5 && parsed.length !== 6)) {
      return defaultSlots;
    }
    return Array.from({ length: 6 }, (_, i) => {
      const id = parsed[i];
      return typeof id === 'number' && Number.isFinite(id) ? id : null;
    });
  } catch {
    return defaultSlots;
  }
}

export function saveGuestTauntSlots(slots: (number | null)[]): void {
  try {
    const normalized = Array.from({ length: 6 }, (_, i) => slots[i] ?? null);
    window.localStorage?.setItem(GUEST_TAUNTS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Stockage local indisponible
  }
}

export interface GuestCharacterCustomization {
  hunterColor: CharacterColorId;
  propColor: CharacterColorId;
  droneColor: CharacterColorId;
  hunterHat: CharacterHatId;
  propHat: CharacterHatId;
}

const DEFAULT_GUEST_CUSTOMIZATION: GuestCharacterCustomization = {
  hunterColor: 'base',
  propColor: 'base',
  droneColor: 'base',
  hunterHat: 'none',
  propHat: 'none'
};

/**
 * Les invités ont uniquement accès aux couleurs de base ('base') et aucun équipement ('none').
 */
export function loadGuestCharacterColors(): GuestCharacterCustomization {
  return { ...DEFAULT_GUEST_CUSTOMIZATION };
}

export function saveGuestCharacterColors(
  _hunterColor: CharacterColorId,
  _propColor: CharacterColorId,
  _hunterHat: CharacterHatId = 'none',
  _propHat: CharacterHatId = 'none',
  _droneColor: CharacterColorId = 'base'
): void {
  // Les invités ne peuvent pas équiper de couleurs ou chapeaux payants : nettoyage du cache local.
  try {
    window.localStorage?.removeItem(GUEST_COLORS_STORAGE_KEY);
  } catch {
    // Stockage local indisponible
  }
}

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
 * Récupère l'inventaire du casier : taunts possédés, 6 slots équipés, classes possédées, etc.
 */
export async function fetchLockerOverview(): Promise<LockerOverviewResponse> {
  return authFetch<LockerOverviewResponse>('/api/locker', { method: 'GET' });
}

/**
 * Met à jour la configuration des 6 slots de taunts pour la roue en jeu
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

/**
 * Définit la couleur du Hunter et/ou du Prop (Canard)
 */
export async function updateCharacterColors(colors: {
  hunterColor?: CharacterColorId;
  propColor?: CharacterColorId;
  droneColor?: CharacterColorId;
}): Promise<LockerActionResponse> {
  return authFetch<LockerActionResponse>('/api/locker/colors', {
    method: 'PUT',
    body: JSON.stringify(colors)
  });
}

/**
 * Définit le chapeau / équipement du Hunter et/ou du Prop (Canard)
 */
export async function updateCharacterEquipment(equipment: {
  hunterHat?: CharacterHatId;
  propHat?: CharacterHatId;
}): Promise<LockerActionResponse> {
  return authFetch<LockerActionResponse>('/api/locker/equipment', {
    method: 'PUT',
    body: JSON.stringify(equipment)
  });
}
