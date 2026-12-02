import { Router, Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { pool } from '../db.js';
import { requireAuth, AuthRequest } from '../middlewares/requireAuth.js';
import {
  ShopCatalogResponse,
  ShopItem,
  ShopPurchaseResponse,
  DEFAULT_HUNTER_EMOTES,
  HunterEmoteDefinition,
  SHOP_COLOR_CATALOG,
  SHOP_HAT_CATALOG,
  parseUserSettingsJson,
  resolveUnlockedColors,
  resolveUnlockedHats
} from '@prop-hunt/shared';

const router: Router = Router();

// Identifiants d'icônes vectorielles (aucun émoji)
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

interface TauntRow extends RowDataPacket {
  taunt_id: number;
  internal_name: string;
  price: number;
  is_default: number;
  cooldown: number;
  asset_path: string;
  display_name: string | null;
  is_owned: number;
}

interface ClassRow extends RowDataPacket {
  seeker_class_id: number;
  internal_name: string;
  price: number;
  is_default: number;
  health: number;
  asset_path: string;
  display_name: string | null;
  description: string | null;
  is_owned: number;
}

interface UserBalanceRow extends RowDataPacket {
  currency_balance: number;
  admin_flag?: number | boolean;
  settings?: unknown;
}

interface OwnedItemCheckRow extends RowDataPacket {
  id: number;
}

interface ItemPriceRow extends RowDataPacket {
  price: number;
  internal_name: string;
}

/**
 * GET /api/shop (ou /shop)
 * Retourne le catalogue complet des articles achetables avec la monnaie du jeu
 */
router.get('/', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    // 1. Solde, statut admin et déblocages du joueur
    const [balanceRows] = await pool.query<UserBalanceRow[]>(
      `SELECT currency_balance, admin_flag, settings FROM users WHERE user_id = ? LIMIT 1`,
      [userId]
    );
    const balance = Number(balanceRows[0]?.currency_balance ?? 0);
    const isAdmin = Boolean(
      Number(balanceRows[0]?.admin_flag) === 1 || balanceRows[0]?.admin_flag === true
    );
    const parsedSettings = parseUserSettingsJson(balanceRows[0]?.settings);
    const unlockedColors = new Set(resolveUnlockedColors(parsedSettings, isAdmin));
    const unlockedHats = new Set(resolveUnlockedHats(parsedSettings, isAdmin));

    // 2. Couleurs Méthode 2 (Hunter, Drone & Prop)
    const colorItems: ShopItem[] = SHOP_COLOR_CATALOG.map((c) => ({
      id: `color_${c.colorId}`,
      numericId: c.numericId,
      category: 'COLOR',
      name: c.name,
      description: c.description,
      price: c.price,
      icon: 'palette',
      colorId: c.colorId,
      swatchHex: c.swatchHex,
      swatchGradient: c.swatchGradient,
      isOwned: unlockedColors.has(c.colorId),
      isDefault: false,
      role: 'Hunter & Prop'
    }));

    // 3. Chapeaux / Équipements Méthode 2 (Hunter & Canard)
    const hatItems: ShopItem[] = SHOP_HAT_CATALOG.map((h) => ({
      id: `hat_${h.hatId}`,
      numericId: h.numericId,
      category: 'HAT',
      name: h.name,
      description: h.description,
      price: h.price,
      icon: 'hat',
      hatId: h.hatId,
      isOwned: unlockedHats.has(h.hatId),
      isDefault: false,
      role: 'Hunter & Prop'
    }));

    // 4. Catalogue des Taunts avec statut d'acquisition
    const [tauntRows] = await pool.query<TauntRow[]>(
      `SELECT 
        t.taunt_id, 
        t.internal_name, 
        t.price, 
        t.is_default, 
        t.cooldown, 
        t.asset_path,
        COALESCE(tt.display_name, t.internal_name) AS display_name,
        CASE WHEN ut.user_taunt_id IS NOT NULL OR t.is_default = 1 THEN 1 ELSE 0 END AS is_owned
       FROM taunts t
       LEFT JOIN taunts_translations tt 
         ON t.taunt_id = tt.taunt_id AND tt.language_id = 2
       LEFT JOIN users_taunts ut 
         ON t.taunt_id = ut.taunt_id AND ut.user_id = ?
       ORDER BY t.price ASC, t.taunt_id ASC`,
      [userId]
    );

    const tauntItems: ShopItem[] = tauntRows.map((t) => ({
      id: `taunt_${t.taunt_id}`,
      numericId: t.taunt_id,
      category: 'TAUNT',
      name: t.display_name || t.internal_name,
      description: `Sifflement sonore pour narguer les chasseurs en pleine manche. Cooldown : ${t.cooldown}s.`,
      price: Number(t.price),
      icon: getTauntIcon(t.internal_name),
      assetPath: t.asset_path,
      isOwned: isAdmin || Boolean(t.is_owned),
      isDefault: Boolean(t.is_default),
      cooldown: Number(t.cooldown)
    }));

    // 5. Emotes Chasseurs
    const emoteItems: ShopItem[] = DEFAULT_HUNTER_EMOTES.map((e: HunterEmoteDefinition, idx: number) => ({
      id: `emote_${e.id}`,
      numericId: idx + 1,
      category: 'EMOTE',
      name: `Émote : ${e.name}`,
      description: `Animation expressive cosmétique pour célébrer ou provoquer pendant la traque.`,
      price: idx === 0 ? 0 : 75 + idx * 25,
      icon: 'sparkles',
      assetPath: e.assetPath,
      isOwned: true,
      isDefault: true,
      previewFrame: e.previewFrame
    }));

    const allItems: ShopItem[] = [...colorItems, ...hatItems, ...tauntItems, ...emoteItems];

    const response: ShopCatalogResponse = {
      success: true,
      balance,
      items: allItems,
      categories: [
        { id: 'all', label: 'Tout le Catalogue', count: allItems.length },
        { id: 'COLOR', label: 'Couleurs', count: colorItems.length },
        { id: 'HAT', label: 'Chapeaux', count: hatItems.length },
        { id: 'TAUNT', label: 'Répliques & Taunts', count: tauntItems.length },
        { id: 'EMOTE', label: 'Émotes Expressives', count: emoteItems.length }
      ]
    };

    res.json(response);
  } catch (err) {
    console.error('[Shop API] Erreur lors du chargement du catalogue :', err);
    res.status(500).json({ success: false, message: 'Erreur lors du chargement de la boutique.' });
  }
});

/**
 * POST /api/shop/buy
 * Effectue un achat transactionnel sécurisé avec débit du solde TiDB
 */
router.post('/buy', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  const connection = await pool.getConnection();
  try {
    const userId = Number((req.user as any)?.userId);
    if (!userId || Number.isNaN(userId)) {
      res.status(401).json({ success: false, message: 'Utilisateur non authentifié.' });
      return;
    }

    const { category, numericId } = req.body || {};
    const itemId = Number(numericId);

    if (!category || !itemId || Number.isNaN(itemId) || itemId <= 0) {
      res.status(400).json({ success: false, message: 'Paramètres d’achat invalides.' });
      return;
    }

    if (category !== 'TAUNT' && category !== 'SEEKER_CLASS' && category !== 'COLOR' && category !== 'HAT') {
      res.status(400).json({ success: false, message: 'Catégorie d’achat non prise en charge.' });
      return;
    }

    await connection.beginTransaction();

    // 1. Verrouillage et lecture du solde joueur
    const [userRows] = await connection.query<UserBalanceRow[]>(
      `SELECT currency_balance, admin_flag, settings FROM users WHERE user_id = ? FOR UPDATE`,
      [userId]
    );

    if (!userRows[0]) {
      await connection.rollback();
      res.status(404).json({ success: false, message: 'Joueur introuvable.' });
      return;
    }

    const currentBalance = Number(userRows[0].currency_balance);
    const isAdmin = Boolean(
      Number(userRows[0].admin_flag) === 1 || userRows[0].admin_flag === true
    );

    // 2. Vérification que l'article n'est pas déjà possédé
    if (category === 'TAUNT') {
      if (isAdmin) {
        await connection.rollback();
        res.status(400).json({ success: false, message: 'Vous possédez déjà ce taunt.' });
        return;
      }

      const [ownedRows] = await connection.query<OwnedItemCheckRow[]>(
        `SELECT user_taunt_id AS id FROM users_taunts WHERE user_id = ? AND taunt_id = ? LIMIT 1`,
        [userId, itemId]
      );
      if (ownedRows.length > 0) {
        await connection.rollback();
        res.status(400).json({ success: false, message: 'Vous possédez déjà ce taunt.' });
        return;
      }

      // Lecture du prix
      const [itemRows] = await connection.query<ItemPriceRow[]>(
        `SELECT price, internal_name FROM taunts WHERE taunt_id = ? LIMIT 1`,
        [itemId]
      );
      if (!itemRows[0]) {
        await connection.rollback();
        res.status(404).json({ success: false, message: 'Taunt introuvable dans le catalogue.' });
        return;
      }

      const price = Number(itemRows[0].price);
      if (currentBalance < price) {
        await connection.rollback();
        res.status(400).json({
          success: false,
          message: `Solde insuffisant : ${price} pièces requises (${currentBalance} en banque).`
        });
        return;
      }

      // Débit du solde
      await connection.query(
        `UPDATE users SET currency_balance = currency_balance - ? WHERE user_id = ?`,
        [price, userId]
      );

      // Attribution du taunt
      await connection.query(
        `INSERT INTO users_taunts (user_id, taunt_id, wheel_slot, created_by) VALUES (?, ?, NULL, ?)`,
        [userId, itemId, userId]
      );

      // Journalisation de la transaction
      if (price > 0) {
        await connection.query(
          `INSERT INTO currency_transactions (user_id, amount, transaction_reference, reference_id, created_by) VALUES (?, ?, 'SHOP_PURCHASE_TAUNT', ?, ?)`,
          [userId, -price, itemId, userId]
        );
      }

      await connection.commit();

      const newBalance = currentBalance - price;
      const response: ShopPurchaseResponse = {
        success: true,
        message: `Achat réussi ! « ${itemRows[0].internal_name} » a été ajouté à votre casier.`,
        newBalance
      };
      res.json(response);
      return;
    }

    if (category === 'SEEKER_CLASS') {
      if (isAdmin) {
        await connection.rollback();
        res.status(400).json({ success: false, message: 'Vous possédez déjà cette classe de chasseur.' });
        return;
      }

      const [ownedRows] = await connection.query<OwnedItemCheckRow[]>(
        `SELECT user_seeker_class_id AS id FROM users_seeker_classes WHERE user_id = ? AND seeker_class_id = ? LIMIT 1`,
        [userId, itemId]
      );
      if (ownedRows.length > 0) {
        await connection.rollback();
        res.status(400).json({ success: false, message: 'Vous possédez déjà cette classe de chasseur.' });
        return;
      }

      const [classRows] = await connection.query<ItemPriceRow[]>(
        `SELECT price, internal_name FROM seeker_classes WHERE seeker_class_id = ? LIMIT 1`,
        [itemId]
      );
      if (!classRows[0]) {
        await connection.rollback();
        res.status(404).json({ success: false, message: 'Classe de chasseur introuvable.' });
        return;
      }

      const price = Number(classRows[0].price);
      if (currentBalance < price) {
        await connection.rollback();
        res.status(400).json({
          success: false,
          message: `Solde insuffisant : ${price} pièces requises (${currentBalance} en banque).`
        });
        return;
      }

      // Débit du solde
      await connection.query(
        `UPDATE users SET currency_balance = currency_balance - ? WHERE user_id = ?`,
        [price, userId]
      );

      // Attribution de la classe
      await connection.query(
        `INSERT INTO users_seeker_classes (user_id, seeker_class_id, created_by) VALUES (?, ?, ?)`,
        [userId, itemId, userId]
      );

      // Journalisation
      if (price > 0) {
        await connection.query(
          `INSERT INTO currency_transactions (user_id, amount, transaction_reference, reference_id, created_by) VALUES (?, ?, 'SHOP_PURCHASE_SKIN', ?, ?)`,
          [userId, -price, itemId, userId]
        );
      }

      await connection.commit();

      const newBalance = currentBalance - price;
      const response: ShopPurchaseResponse = {
        success: true,
        message: `Classe « ${classRows[0].internal_name} » débloquée avec succès !`,
        newBalance
      };
      res.json(response);
      return;
    }

    if (category === 'COLOR' || category === 'HAT') {
      const parsedSettings = parseUserSettingsJson(userRows[0].settings);
      const isColor = category === 'COLOR';
      const catalogItem = isColor
        ? SHOP_COLOR_CATALOG.find((c) => c.numericId === itemId)
        : SHOP_HAT_CATALOG.find((h) => h.numericId === itemId);

      if (!catalogItem) {
        await connection.rollback();
        res.status(404).json({ success: false, message: 'Article introuvable dans le catalogue.' });
        return;
      }

      const unlockedList = isColor
        ? resolveUnlockedColors(parsedSettings, isAdmin)
        : resolveUnlockedHats(parsedSettings, isAdmin);
      const itemKey = isColor
        ? (catalogItem as (typeof SHOP_COLOR_CATALOG)[number]).colorId
        : (catalogItem as (typeof SHOP_HAT_CATALOG)[number]).hatId;

      if ((unlockedList as string[]).includes(itemKey)) {
        await connection.rollback();
        res.status(400).json({ success: false, message: `Vous possédez déjà « ${catalogItem.name} ».` });
        return;
      }

      if (currentBalance < catalogItem.price) {
        await connection.rollback();
        res.status(400).json({
          success: false,
          message: `Solde insuffisant : ${catalogItem.price} pièces requises (${currentBalance} en banque).`
        });
        return;
      }

      const nextList = Array.from(new Set([...unlockedList, itemKey]));
      const jsonPath = isColor ? '$.unlockedColors' : '$.unlockedHats';
      const txRef = isColor ? 'SHOP_PURCHASE_COLOR' : 'SHOP_PURCHASE_HAT';

      await connection.query(
        `UPDATE users
         SET currency_balance = currency_balance - ?,
             settings = JSON_SET(COALESCE(settings, '{}'), ?, CAST(? AS JSON))
         WHERE user_id = ?`,
        [catalogItem.price, jsonPath, JSON.stringify(nextList), userId]
      );

      if (catalogItem.price > 0) {
        await connection.query(
          `INSERT INTO currency_transactions (user_id, amount, transaction_reference, reference_id, created_by) VALUES (?, ?, ?, ?, ?)`,
          [userId, -catalogItem.price, txRef, itemId, userId]
        );
      }

      await connection.commit();
      const response: ShopPurchaseResponse = {
        success: true,
        message: `« ${catalogItem.name} » débloqué pour votre Hunter et votre Canard !`,
        newBalance: currentBalance - catalogItem.price
      };
      res.json(response);
      return;
    }
  } catch (err) {
    await connection.rollback();
    console.error('[Shop API] Erreur lors de l’achat :', err);
    res.status(500).json({ success: false, message: 'Erreur lors de la validation de l’achat.' });
  } finally {
    connection.release();
  }
});

export default router;
