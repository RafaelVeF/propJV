import type { Response } from 'express';
import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { AuthRequest } from '../middlewares/requireAuth.js';
import {
  parseUserSettingsJson,
  resolveUnlockedColors,
  resolveUnlockedHats,
  type CharacterColorId,
  type CharacterHatId
} from '@prop-hunt/shared';

interface UserCosmeticRow extends RowDataPacket {
  currency_balance: number;
  admin_flag?: number | boolean;
  settings?: unknown;
}

export interface UserCosmeticState {
  balance: number;
  isAdmin: boolean;
  parsedSettings: Record<string, unknown>;
  unlockedColors: CharacterColorId[];
  unlockedHats: CharacterHatId[];
}

/** Extrait et valide l'ID utilisateur authentifié depuis la requête Express. */
export function getAuthenticatedUserId(req: AuthRequest, res: Response): number | null {
  const userId = Number((req.user as { userId?: unknown } | undefined)?.userId);
  if (!userId || Number.isNaN(userId)) {
    res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
    return null;
  }
  return userId;
}

/** Charge le solde, le statut admin et les cosmétiques débloqués d'un joueur. */
export async function loadUserCosmeticState(
  conn: Pool | PoolConnection,
  userId: number,
  lockForUpdate = false
): Promise<UserCosmeticState | null> {
  const suffix = lockForUpdate ? 'FOR UPDATE' : 'LIMIT 1';
  const [rows] = await conn.query<UserCosmeticRow[]>(
    `SELECT currency_balance, admin_flag, settings FROM users WHERE user_id = ? ${suffix}`,
    [userId]
  );
  if (!rows[0]) return null;

  const isAdmin = Boolean(Number(rows[0].admin_flag) === 1 || rows[0].admin_flag === true);
  const parsedSettings = parseUserSettingsJson(rows[0].settings);
  return {
    balance: Number(rows[0].currency_balance ?? 0),
    isAdmin,
    parsedSettings,
    unlockedColors: resolveUnlockedColors(parsedSettings, isAdmin),
    unlockedHats: resolveUnlockedHats(parsedSettings, isAdmin)
  };
}
