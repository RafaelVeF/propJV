import { Router, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../db.js';
import { requireAuth, AuthRequest } from '../middlewares/requireAuth.js';
import {
  LockerOverviewResponse,
  EquippedTauntSlot,
  ShopItem,
  LockerActionResponse,
  DEFAULT_HUNTER_EMOTES,
  isValidCharacterColorId,
  normalizeCharacterColorId,
  isValidCharacterHatId,
  normalizeCharacterHatId,
  parseUserSettingsJson,
  resolveUnlockedColors,
  resolveUnlockedHats,
  type CharacterColorId,
  type CharacterHatId
} from '@prop-hunt/shared';

const router: Router = Router();

function getTauntIcon(name: string): string {
  if (name.includes('chicken') || name.includes('quack')) return 'bird';
  if (name.includes('laugh')) return 'flame';
  if (name.includes('whistle') || name.includes('boing')) return 'music';
  return 'megaphone';
}

function getClassIcon(name: string): string {
  if (name.includes('juggernaut') || name.includes('colosse')) return 'shield';
  return 'crosshair';
}

interface UserBalanceRow extends RowDataPacket {
  currency_balance: number;
  settings?: unknown;
  admin_flag?: number | boolean;
}

interface OwnedTauntRow extends RowDataPacket {
  taunt_id: number;
  internal_name: string;
  price: number;
  cooldown: number;
  asset_path: string;
  display_name: string | null;
  wheel_slot: number | null;
}

interface OwnedClassRow extends RowDataPacket {
  seeker_class_id: number;
  internal_name: string;
  price: number;
  health: number;
  asset_path: string;
  display_name: string | null;
  description: string | null;
}

interface UserTauntCheckRow extends RowDataPacket {
  taunt_id: number;
}

interface UserClassCheckRow extends RowDataPacket {
  seeker_class_id: number;
}

/**
 * GET /api/locker (ou /locker)
 * Retourne l'inventaire complet du joueur (taunts possédés, configuration de la roue à 6 slots, classes)
 */
router.get('/', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    // 1. Solde et réglages du joueur (dont la tenue active)
    const [balanceRows] = await pool.query<UserBalanceRow[]>(
      `SELECT currency_balance, settings, admin_flag FROM users WHERE user_id = ? LIMIT 1`,
      [userId]
    );
    const balance = Number(balanceRows[0]?.currency_balance ?? 0);
    const isAdmin = Boolean(
      Number(balanceRows[0]?.admin_flag) === 1 || balanceRows[0]?.admin_flag === true
    );
    const parsedSettings = parseUserSettingsJson(balanceRows[0]?.settings);
    const unlockedColors = resolveUnlockedColors(parsedSettings, isAdmin);
    const unlockedHats = resolveUnlockedHats(parsedSettings, isAdmin);
    const savedClassId = Number(parsedSettings.activeSeekerClassId);

    // 2. Taunts possédés par le joueur et leurs slots d'équipement (wheel_slot 1..6)
    // Les administrateurs et les taunts par défaut sont débloqués automatiquement
    const [tauntRows] = await pool.query<OwnedTauntRow[]>(
      `SELECT 
        t.taunt_id, 
        t.internal_name, 
        t.price, 
        t.cooldown, 
        t.asset_path,
        COALESCE(tt.display_name, t.internal_name) AS display_name,
        ut.wheel_slot
       FROM taunts t
       LEFT JOIN taunts_translations tt 
         ON t.taunt_id = tt.taunt_id AND tt.language_id = 2
       LEFT JOIN users_taunts ut 
         ON t.taunt_id = ut.taunt_id AND ut.user_id = ?
       WHERE ut.user_taunt_id IS NOT NULL OR t.is_default = 1 OR ? = 1
       ORDER BY t.taunt_id ASC`,
      [userId, isAdmin ? 1 : 0]
    );

    // Si le joueur possède le taunt par défaut mais n'a pas encore de ligne users_taunts, on l'insère silencieusement
    for (const t of tauntRows) {
      if (t.wheel_slot === null && t.internal_name === 'taunt_chicken') {
        await pool.query(
          `INSERT IGNORE INTO users_taunts (user_id, taunt_id, wheel_slot, created_by) VALUES (?, ?, 1, ?)`,
          [userId, t.taunt_id, userId]
        );
        t.wheel_slot = 1;
      }
    }

    // Construction des 6 slots de la roue
    const equippedSlots: (EquippedTauntSlot | null)[] = [null, null, null, null, null, null];
    tauntRows.forEach((t) => {
      if (t.wheel_slot && t.wheel_slot >= 1 && t.wheel_slot <= 6) {
        equippedSlots[t.wheel_slot - 1] = {
          slot: t.wheel_slot,
          tauntId: t.taunt_id,
          internalName: t.internal_name,
          displayName: t.display_name || t.internal_name,
          audioPath: t.asset_path,
          icon: getTauntIcon(t.internal_name),
          cooldown: Number(t.cooldown)
        };
      }
    });

    const ownedTauntItems: ShopItem[] = tauntRows.map((t) => ({
      id: `taunt_${t.taunt_id}`,
      numericId: t.taunt_id,
      category: 'TAUNT',
      name: t.display_name || t.internal_name,
      description: `Cooldown : ${t.cooldown}s`,
      price: Number(t.price),
      icon: getTauntIcon(t.internal_name),
      assetPath: t.asset_path,
      isOwned: true,
      cooldown: Number(t.cooldown)
    }));

    // 3. Classes Seeker possédées
    const [classRows] = await pool.query<OwnedClassRow[]>(
      `SELECT 
        sc.seeker_class_id, 
        sc.internal_name, 
        sc.price, 
        sc.health, 
        sc.asset_path,
        COALESCE(sct.display_name, sc.internal_name) AS display_name,
        sct.description
       FROM seeker_classes sc
       LEFT JOIN seeker_classes_translations sct 
         ON sc.seeker_class_id = sct.seeker_class_id AND sct.language_id = 2
       LEFT JOIN users_seeker_classes usc 
         ON sc.seeker_class_id = usc.seeker_class_id AND usc.user_id = ?
       WHERE usc.user_seeker_class_id IS NOT NULL OR sc.is_default = 1 OR ? = 1
       ORDER BY sc.seeker_class_id ASC`,
      [userId, isAdmin ? 1 : 0]
    );

    const ownedClasses: ShopItem[] = classRows.map((c) => ({
      id: `class_${c.seeker_class_id}`,
      numericId: c.seeker_class_id,
      category: 'SEEKER_CLASS',
      name: c.display_name || c.internal_name,
      description: 'Apparence cosmétique de Chasseur — purement esthétique, aucun bonus en jeu.',
      price: Number(c.price),
      icon: getClassIcon(c.internal_name),
      assetPath: c.asset_path,
      isOwned: true,
      role: 'Cosmétique (aucun bonus)'
    }));

    // 4. Emotes
    const ownedEmotes: ShopItem[] = DEFAULT_HUNTER_EMOTES.map((e, idx) => ({
      id: `emote_${e.id}`,
      numericId: idx + 1,
      category: 'EMOTE',
      name: e.name,
      description: 'Animation expressive cosmétique du Chasseur',
      price: 0,
      icon: 'sparkles',
      assetPath: e.assetPath,
      isOwned: true,
      previewFrame: e.previewFrame
    }));

    const resolvedActiveClassId =
      Number.isInteger(savedClassId) && ownedClasses.some((c) => c.numericId === savedClassId)
        ? savedClassId
        : (ownedClasses[0]?.numericId ?? 1);

    const validEmoteIds = new Set(DEFAULT_HUNTER_EMOTES.map((e) => e.id));
    const defaultEmoteSlots: (string | null)[] = Array.from({ length: 6 }, (_, i) =>
      DEFAULT_HUNTER_EMOTES[i]?.id ?? null
    );
    let equippedEmoteSlots: (string | null)[] = defaultEmoteSlots;
    if (Array.isArray(parsedSettings.equippedEmoteSlots) && parsedSettings.equippedEmoteSlots.length === 6) {
      const seenEmotes = new Set<string>();
      equippedEmoteSlots = parsedSettings.equippedEmoteSlots.map((raw) => {
        if (typeof raw === 'string' && validEmoteIds.has(raw) && !seenEmotes.has(raw)) {
          seenEmotes.add(raw);
          return raw;
        }
        return null;
      });
    }

    const rawHunterColor = normalizeCharacterColorId(parsedSettings.hunterColor);
    const rawPropColor = normalizeCharacterColorId(parsedSettings.propColor);
    const rawDroneColor = normalizeCharacterColorId(parsedSettings.droneColor);
    const rawHunterHat = normalizeCharacterHatId(parsedSettings.hunterHat);
    const rawPropHat = normalizeCharacterHatId(parsedSettings.propHat);

    const hunterColor = unlockedColors.includes(rawHunterColor) ? rawHunterColor : 'base';
    const propColor = unlockedColors.includes(rawPropColor) ? rawPropColor : 'base';
    const droneColor = unlockedColors.includes(rawDroneColor) ? rawDroneColor : 'base';
    const hunterHat = unlockedHats.includes(rawHunterHat) ? rawHunterHat : 'none';
    const propHat = unlockedHats.includes(rawPropHat) ? rawPropHat : 'none';

    const response: LockerOverviewResponse = {
      success: true,
      balance,
      equippedTauntSlots: equippedSlots,
      equippedEmoteSlots,
      ownedTaunts: ownedTauntItems,
      ownedClasses,
      activeClassId: resolvedActiveClassId,
      hunterColor,
      propColor,
      droneColor,
      hunterHat,
      propHat,
      unlockedColors,
      unlockedHats,
      ownedEmotes
    };

    res.json(response);
  } catch (err) {
    console.error('[Locker API] Erreur lors de la récupération du casier :', err);
    res.status(500).json({ success: false, message: 'Erreur lors du chargement du casier.' });
  }
});

/**
 * PUT /api/locker/taunts/slots
 * Sauvegarde la configuration de la roue des taunts (6 emplacements)
 */
router.put('/taunts/slots', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  const connection = await pool.getConnection();
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    const { slots } = req.body || {};
    if (!Array.isArray(slots) || slots.length !== 6) {
      res.status(400).json({ success: false, message: 'Le tableau des slots doit contenir exactement 6 éléments.' });
      return;
    }

    // Filtrer les tauntId non null et vérifier l'unicité
    const nonNullTauntIds = slots.filter((id) => id !== null && id !== undefined).map(Number);
    const uniqueIds = new Set(nonNullTauntIds);
    if (uniqueIds.size !== nonNullTauntIds.length) {
      res.status(400).json({ success: false, message: 'Un même taunt ne peut pas être équipé sur plusieurs slots simultanément.' });
      return;
    }

    // Vérifier que le joueur possède tous les taunts qu'il tente d'équiper (ou est admin)
    if (nonNullTauntIds.length > 0) {
      const [ownedRows] = await connection.query<UserTauntCheckRow[]>(
        `SELECT t.taunt_id 
         FROM taunts t
         LEFT JOIN users_taunts ut ON t.taunt_id = ut.taunt_id AND ut.user_id = ?
         LEFT JOIN users u ON u.user_id = ?
         WHERE t.taunt_id IN (?) AND (ut.user_taunt_id IS NOT NULL OR t.is_default = 1 OR u.admin_flag = 1)`,
        [userId, userId, nonNullTauntIds]
      );
      if (ownedRows.length !== nonNullTauntIds.length) {
        res.status(403).json({ success: false, message: 'Tentative d’équiper un taunt non possédé.' });
        return;
      }
    }

    await connection.beginTransaction();

    // 1. Réinitialisation des slots actuels du joueur
    await connection.query(
      `UPDATE users_taunts SET wheel_slot = NULL WHERE user_id = ?`,
      [userId]
    );

    // 2. Affectation des nouveaux slots
    for (let i = 0; i < 6; i++) {
      const tauntId = slots[i];
      if (tauntId !== null && tauntId !== undefined) {
        const slotNum = i + 1;
        // On s'assure que la ligne existe dans users_taunts
        await connection.query(
          `INSERT INTO users_taunts (user_id, taunt_id, wheel_slot, created_by)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE wheel_slot = ?`,
          [userId, tauntId, slotNum, userId, slotNum]
        );
      }
    }

    await connection.commit();

    // Relire la roue mise à jour pour la renvoyer directement au client
    const [updatedRows] = await connection.query<OwnedTauntRow[]>(
      `SELECT 
        t.taunt_id, 
        t.internal_name, 
        t.cooldown, 
        t.asset_path,
        COALESCE(tt.display_name, t.internal_name) AS display_name,
        ut.wheel_slot
       FROM users_taunts ut
       INNER JOIN taunts t ON t.taunt_id = ut.taunt_id
       LEFT JOIN taunts_translations tt ON t.taunt_id = tt.taunt_id AND tt.language_id = 2
       WHERE ut.user_id = ? AND ut.wheel_slot BETWEEN 1 AND 6`,
      [userId]
    );

    const equippedSlots: (EquippedTauntSlot | null)[] = [null, null, null, null, null, null];
    updatedRows.forEach((t) => {
      if (t.wheel_slot && t.wheel_slot >= 1 && t.wheel_slot <= 6) {
        equippedSlots[t.wheel_slot - 1] = {
          slot: t.wheel_slot,
          tauntId: t.taunt_id,
          internalName: t.internal_name,
          displayName: t.display_name || t.internal_name,
          audioPath: t.asset_path,
          icon: getTauntIcon(t.internal_name),
          cooldown: Number(t.cooldown)
        };
      }
    });

    const response: LockerActionResponse = {
      success: true,
      message: 'Roue des taunts sauvegardée avec succès !',
      equippedTauntSlots: equippedSlots
    };
    res.json(response);
  } catch (err) {
    await connection.rollback();
    console.error('[Locker API] Erreur lors de la mise à jour des slots :', err);
    res.status(500).json({ success: false, message: 'Erreur lors de la sauvegarde des slots.' });
  } finally {
    connection.release();
  }
});

/**
 * PUT /api/locker/emotes/slots
 * Sauvegarde la configuration de la roue des émotes (6 emplacements)
 */
router.put('/emotes/slots', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    const { slots } = req.body || {};
    if (!Array.isArray(slots) || slots.length !== 6) {
      res.status(400).json({
        success: false,
        message: 'Le format des emplacements doit être un tableau de 6 éléments.'
      });
      return;
    }

    const validEmoteIds = new Set(DEFAULT_HUNTER_EMOTES.map((e) => e.id));
    const seen = new Set<string>();
    const validatedSlots: (string | null)[] = [];

    for (const raw of slots) {
      if (raw === null || raw === undefined || raw === '') {
        validatedSlots.push(null);
        continue;
      }
      if (typeof raw !== 'string' || !validEmoteIds.has(raw)) {
        res.status(400).json({
          success: false,
          message: `Émote invalide : ${String(raw)}.`
        });
        return;
      }
      if (seen.has(raw)) {
        res.status(400).json({
          success: false,
          message: 'Une même émote ne peut pas être équipée sur plusieurs slots simultanément.'
        });
        return;
      }
      seen.add(raw);
      validatedSlots.push(raw);
    }

    await pool.query(
      `UPDATE users SET settings = JSON_SET(COALESCE(settings, '{}'), '$.equippedEmoteSlots', CAST(? AS JSON)) WHERE user_id = ?`,
      [JSON.stringify(validatedSlots), userId]
    );

    res.json({
      success: true,
      message: 'Roue des émotes mise à jour avec succès.',
      equippedEmoteSlots: validatedSlots
    });
  } catch (err) {
    console.error('[Locker API] Erreur mise à jour slots émotes :', err);
    res.status(500).json({ success: false, message: 'Erreur lors de la sauvegarde des émotes.' });
  }
});

/**
 * PUT /api/locker/classes/active
 * Sélectionne la classe active du chasseur
 */
router.put('/classes/active', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    const { classId } = req.body || {};
    const numericClassId = Number(classId);
    if (!numericClassId || Number.isNaN(numericClassId) || numericClassId <= 0) {
      res.status(400).json({ success: false, message: 'ID de classe invalide.' });
      return;
    }

    // Vérifier que le joueur possède la classe (ou est administrateur)
    const [classRows] = await pool.query<UserClassCheckRow[]>(
      `SELECT sc.seeker_class_id 
       FROM seeker_classes sc
       LEFT JOIN users_seeker_classes usc ON sc.seeker_class_id = usc.seeker_class_id AND usc.user_id = ?
       LEFT JOIN users u ON u.user_id = ?
       WHERE sc.seeker_class_id = ? AND (usc.user_seeker_class_id IS NOT NULL OR sc.is_default = 1 OR u.admin_flag = 1) LIMIT 1`,
      [userId, userId, numericClassId]
    );

    if (!classRows[0]) {
      res.status(403).json({ success: false, message: 'Vous ne possédez pas cette classe de chasseur.' });
      return;
    }

    // Persister la tenue active dans users.settings
    await pool.query(
      `UPDATE users SET settings = JSON_SET(COALESCE(settings, '{}'), '$.activeSeekerClassId', ?) WHERE user_id = ?`,
      [numericClassId, userId]
    );

    res.json({
      success: true,
      message: 'Classe de chasseur équipée !',
      activeClassId: numericClassId
    });
  } catch (err) {
    console.error('[Locker API] Erreur lors du choix de classe :', err);
    res.status(500).json({ success: false, message: 'Erreur lors du choix de classe.' });
  }
});

type AllowedCustomizationKey = 'hunterColor' | 'propColor' | 'droneColor' | 'hunterHat' | 'propHat';

async function saveUserCustomizationFields(
  userId: number,
  updates: Array<[AllowedCustomizationKey, string]>
): Promise<void> {
  const jsonPairs = updates.map(([key]) => `'$.${key}', ?`).join(', ');
  const params: (string | number)[] = [...updates.map(([, value]) => value), userId];
  await pool.query(
    `UPDATE users SET settings = JSON_SET(COALESCE(settings, '{}'), ${jsonPairs}) WHERE user_id = ?`,
    params
  );
}

async function getUserUnlockContext(
  userId: number
): Promise<{ unlockedColors: CharacterColorId[]; unlockedHats: CharacterHatId[] }> {
  const [rows] = await pool.query<UserBalanceRow[]>(
    `SELECT settings, admin_flag FROM users WHERE user_id = ? LIMIT 1`,
    [userId]
  );
  const isAdmin = Boolean(Number(rows[0]?.admin_flag) === 1 || rows[0]?.admin_flag === true);
  const parsed = parseUserSettingsJson(rows[0]?.settings);
  return {
    unlockedColors: resolveUnlockedColors(parsed, isAdmin),
    unlockedHats: resolveUnlockedHats(parsed, isAdmin)
  };
}

/**
 * PUT /api/locker/colors
 * Sauvegarde les couleurs équipées du Hunter et/ou du Prop (Canard) dans users.settings
 */
router.put('/colors', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    const body = (req.body || {}) as {
      hunterColor?: unknown;
      propColor?: unknown;
      droneColor?: unknown;
    };
    const hasHunter = body.hunterColor !== undefined;
    const hasProp = body.propColor !== undefined;
    const hasDrone = body.droneColor !== undefined;

    if (!hasHunter && !hasProp && !hasDrone) {
      res.status(400).json({ success: false, message: 'Aucune couleur fournie.' });
      return;
    }
    if (hasHunter && !isValidCharacterColorId(body.hunterColor)) {
      res.status(400).json({ success: false, message: 'Couleur Hunter invalide.' });
      return;
    }
    if (hasProp && !isValidCharacterColorId(body.propColor)) {
      res.status(400).json({ success: false, message: 'Couleur Prop invalide.' });
      return;
    }
    if (hasDrone && !isValidCharacterColorId(body.droneColor)) {
      res.status(400).json({ success: false, message: 'Couleur Drone invalide.' });
      return;
    }

    const { unlockedColors } = await getUserUnlockContext(userId);
    if (
      (hasHunter && !unlockedColors.includes(body.hunterColor as CharacterColorId)) ||
      (hasProp && !unlockedColors.includes(body.propColor as CharacterColorId)) ||
      (hasDrone && !unlockedColors.includes(body.droneColor as CharacterColorId))
    ) {
      res.status(403).json({
        success: false,
        message: "Débloquez cette couleur dans la Boutique avant de l'équiper."
      });
      return;
    }

    const updates: Array<[AllowedCustomizationKey, string]> = [];
    const responsePayload: LockerActionResponse = {
      success: true,
      message: 'Couleur enregistrée !'
    };

    if (hasHunter) {
      const hunterColor = body.hunterColor as CharacterColorId;
      updates.push(['hunterColor', hunterColor]);
      responsePayload.hunterColor = hunterColor;
    }
    if (hasProp) {
      const propColor = body.propColor as CharacterColorId;
      updates.push(['propColor', propColor]);
      responsePayload.propColor = propColor;
    }
    if (hasDrone) {
      const droneColor = body.droneColor as CharacterColorId;
      updates.push(['droneColor', droneColor]);
      responsePayload.droneColor = droneColor;
    }

    await saveUserCustomizationFields(userId, updates);
    res.json(responsePayload);
  } catch (err) {
    console.error('[Locker API] Erreur lors de la sauvegarde des couleurs :', err);
    res.status(500).json({ success: false, message: 'Erreur lors de la sauvegarde des couleurs.' });
  }
});

/**
 * PUT /api/locker/equipment
 * Sauvegarde les chapeaux / équipements du Hunter et/ou du Prop (Canard) dans users.settings
 */
router.put('/equipment', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    const body = (req.body || {}) as { hunterHat?: unknown; propHat?: unknown };
    const hasHunter = body.hunterHat !== undefined;
    const hasProp = body.propHat !== undefined;

    if (!hasHunter && !hasProp) {
      res.status(400).json({ success: false, message: 'Aucun équipement fourni.' });
      return;
    }
    if (hasHunter && !isValidCharacterHatId(body.hunterHat)) {
      res.status(400).json({ success: false, message: 'Équipement Hunter invalide.' });
      return;
    }
    if (hasProp && !isValidCharacterHatId(body.propHat)) {
      res.status(400).json({ success: false, message: 'Équipement Prop invalide.' });
      return;
    }

    const { unlockedHats } = await getUserUnlockContext(userId);
    if (
      (hasHunter && !unlockedHats.includes(body.hunterHat as CharacterHatId)) ||
      (hasProp && !unlockedHats.includes(body.propHat as CharacterHatId))
    ) {
      res.status(403).json({
        success: false,
        message: "Débloquez cet équipement dans la Boutique avant de l'équiper."
      });
      return;
    }

    const updates: Array<[AllowedCustomizationKey, string]> = [];
    const responsePayload: LockerActionResponse = {
      success: true,
      message: 'Équipement enregistré !'
    };

    if (hasHunter) {
      const hunterHat = body.hunterHat as CharacterHatId;
      updates.push(['hunterHat', hunterHat]);
      responsePayload.hunterHat = hunterHat;
    }
    if (hasProp) {
      const propHat = body.propHat as CharacterHatId;
      updates.push(['propHat', propHat]);
      responsePayload.propHat = propHat;
    }

    await saveUserCustomizationFields(userId, updates);
    res.json(responsePayload);
  } catch (err) {
    console.error('[Locker API] Erreur lors de la sauvegarde équipement :', err);
    res.status(500).json({ success: false, message: "Erreur lors de la sauvegarde de l'équipement." });
  }
});

export default router;
