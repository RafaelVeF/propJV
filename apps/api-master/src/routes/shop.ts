import { Router, Response } from 'express';
import { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { pool } from '../db.js';
import { requireAuth, AuthRequest } from '../middlewares/requireAuth.js';
import { getAuthenticatedUserId, loadUserCosmeticState } from '../utils/cosmeticHelpers.js';
import {
  ShopCatalogResponse,
  ShopItem,
  ShopPurchaseResponse,
  DEFAULT_HUNTER_EMOTES,
  HunterEmoteDefinition,
  SHOP_HAT_CATALOG,
  getTauntIcon
} from '@prop-hunt/shared';
import type { CharacterColorId } from '@prop-hunt/shared';

const router: Router = Router();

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

interface ColorSkinRow extends RowDataPacket {
  color_skin_id: number;
  color_id: string;
  price: number;
  swatch_hex: string;
  swatch_gradient: string | null;
  display_name: string;
  description: string | null;
  is_owned: number;
}

interface OwnedItemCheckRow extends RowDataPacket {
  id: number;
}

interface ItemPriceRow extends RowDataPacket {
  price: number;
  internal_name: string;
}
interface PalettePurchaseRow extends RowDataPacket {
  price: number;
  color_id: string;
  display_name: string;
}

async function recordPurchaseTransaction(
  connection: PoolConnection,
  userId: number,
  price: number,
  txRef: string,
  itemId: number
): Promise<void> {
  if (price <= 0) return;
  await connection.query(
    `INSERT INTO currency_transactions (user_id, amount, transaction_reference, reference_id, created_by) VALUES (?, ?, ?, ?, ?)`,
    [userId, -price, txRef, itemId, userId]
  );
}

interface DbCatalogPurchaseConfig {
  userId: number;
  itemId: number;
  isAdmin: boolean;
  currentBalance: number;
  alreadyOwnedMsg: string;
  notFoundMsg: string;
  ownedCheckSql: string;
  priceLookupSql: string;
  grantOwnershipSql: string;
  txRef: string;
  formatSuccessMsg: (internalName: string) => string;
}

async function executeDbCatalogPurchase(
  connection: PoolConnection,
  res: Response,
  cfg: DbCatalogPurchaseConfig
): Promise<void> {
  if (cfg.isAdmin) {
    await connection.rollback();
    res.status(400).json({ success: false, message: cfg.alreadyOwnedMsg });
    return;
  }

  const [ownedRows] = await connection.query<OwnedItemCheckRow[]>(
    cfg.ownedCheckSql,
    [cfg.userId, cfg.itemId]
  );
  if (ownedRows.length > 0) {
    await connection.rollback();
    res.status(400).json({ success: false, message: cfg.alreadyOwnedMsg });
    return;
  }

  const [itemRows] = await connection.query<ItemPriceRow[]>(cfg.priceLookupSql, [cfg.itemId]);
  if (!itemRows[0]) {
    await connection.rollback();
    res.status(404).json({ success: false, message: cfg.notFoundMsg });
    return;
  }

  const price = Number(itemRows[0].price);
  if (cfg.currentBalance < price) {
    await connection.rollback();
    res.status(400).json({
      success: false,
      message: `Solde insuffisant : ${price} pièces requises (${cfg.currentBalance} en banque).`
    });
    return;
  }

  await connection.query(
    `UPDATE users SET currency_balance = currency_balance - ? WHERE user_id = ?`,
    [price, cfg.userId]
  );
  await connection.query(cfg.grantOwnershipSql, [cfg.userId, cfg.itemId, cfg.userId]);
  await recordPurchaseTransaction(connection, cfg.userId, price, cfg.txRef, cfg.itemId);
  await connection.commit();

  const response: ShopPurchaseResponse = {
    success: true,
    message: cfg.formatSuccessMsg(itemRows[0].internal_name),
    newBalance: cfg.currentBalance - price
  };
  res.json(response);
}

/**
 * GET /api/shop (ou /shop)
 * Retourne le catalogue complet des articles achetables avec la monnaie du jeu
 */
router.get('/', requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) return;

    const userState = await loadUserCosmeticState(pool, userId);
    if (!userState) {
      res.status(404).json({ success: false, message: 'Joueur introuvable.' });
      return;
    }

    const { balance, isAdmin } = userState;
    const unlockedColors = new Set(userState.unlockedColors);
    const unlockedHats = new Set(userState.unlockedHats);

    // 2. Palettes cosmétiques Hunter/Drone/Prop chargées depuis le catalogue administrable.
    const [colorRows] = await pool.query<ColorSkinRow[]>(
      `SELECT cs.color_skin_id, cs.color_id, cs.price, cs.swatch_hex, cs.swatch_gradient,
        COALESCE(cst.display_name, cs.color_id) AS display_name, cst.description,
        CASE WHEN ucs.user_color_skin_id IS NOT NULL THEN 1 ELSE 0 END AS is_owned
       FROM shop_color_skins cs
       LEFT JOIN shop_color_skins_translations cst ON cst.color_skin_id = cs.color_skin_id
       LEFT JOIN languages l ON l.language_id = cst.language_id AND l.language_code = 'fr'
       LEFT JOIN users_color_skins ucs ON ucs.color_skin_id = cs.color_skin_id AND ucs.user_id = ?
      WHERE cs.is_active = 1 AND cs.unlock_source = 'SHOP' AND (cst.language_id IS NULL OR l.language_id IS NOT NULL)
       ORDER BY cs.sort_order ASC, cs.color_skin_id ASC`, [userId]
    );
    const colorItems: ShopItem[] = colorRows.map((c) => ({
      id: `color_${c.color_id}`,
      numericId: Number(c.color_skin_id),
      category: 'COLOR',
      name: c.display_name,
      description: c.description || 'Coloris cosmétique pour votre Hunter, votre Drone et votre Prop.',
      price: Number(c.price),
      icon: 'palette',
      colorId: c.color_id as ShopItem['colorId'],
      swatchHex: c.swatch_hex,
      swatchGradient: c.swatch_gradient || undefined,
      isOwned: isAdmin || Boolean(c.is_owned) || unlockedColors.has(c.color_id as CharacterColorId),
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
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) return;

    const { category, numericId } = req.body || {};
    const itemId = Number(numericId);

    if (!category || !itemId || Number.isNaN(itemId) || itemId <= 0) {
      res.status(400).json({ success: false, message: 'Paramètres d’achat invalides.' });
      return;
    }

    if (category !== 'TAUNT' && category !== 'COLOR' && category !== 'HAT') {
      res.status(400).json({ success: false, message: 'Catégorie d’achat non prise en charge.' });
      return;
    }

    await connection.beginTransaction();

    // 1. Verrouillage et lecture du solde joueur
    const userState = await loadUserCosmeticState(connection, userId, true);
    if (!userState) {
      await connection.rollback();
      res.status(404).json({ success: false, message: 'Joueur introuvable.' });
      return;
    }

    const { balance: currentBalance, isAdmin } = userState;

    // 2. Exécution de l'achat selon la catégorie
    if (category === 'TAUNT') {
      await executeDbCatalogPurchase(connection, res, {
        userId,
        itemId,
        isAdmin,
        currentBalance,
        alreadyOwnedMsg: 'Vous possédez déjà ce taunt.',
        notFoundMsg: 'Taunt introuvable dans le catalogue.',
        ownedCheckSql: `SELECT user_taunt_id AS id FROM users_taunts WHERE user_id = ? AND taunt_id = ? LIMIT 1`,
        priceLookupSql: `SELECT price, internal_name FROM taunts WHERE taunt_id = ? LIMIT 1`,
        grantOwnershipSql: `INSERT INTO users_taunts (user_id, taunt_id, wheel_slot, created_by) VALUES (?, ?, NULL, ?)`,
        txRef: 'SHOP_PURCHASE_TAUNT',
        formatSuccessMsg: (name) => `Achat réussi ! « ${name} » a été ajouté à votre casier.`
      });
      return;
    }

    if (category === 'COLOR') {
      if (isAdmin) {
        await connection.rollback();
        res.status(400).json({ success: false, message: 'Les administrateurs possèdent déjà cette palette.' });
        return;
      }
      const [owned] = await connection.query<OwnedItemCheckRow[]>(
        'SELECT user_color_skin_id AS id FROM users_color_skins WHERE user_id = ? AND color_skin_id = ? LIMIT 1',
        [userId, itemId]
      );
      if (owned.length) {
        await connection.rollback();
        res.status(400).json({ success: false, message: 'Vous possédez déjà cette palette.' });
        return;
      }
      const [paletteRows] = await connection.query<PalettePurchaseRow[]>(
        `SELECT cs.price, cs.color_id, COALESCE(cst.display_name, cs.color_id) AS display_name
         FROM shop_color_skins cs
         LEFT JOIN shop_color_skins_translations cst ON cst.color_skin_id = cs.color_skin_id
         LEFT JOIN languages l ON l.language_id = cst.language_id AND l.language_code = 'fr'
         WHERE cs.color_skin_id = ? AND cs.is_active = 1 AND cs.unlock_source = 'SHOP'
           AND (cst.language_id IS NULL OR l.language_id IS NOT NULL) LIMIT 1`, [itemId]
      );
      if (!paletteRows[0]) {
        await connection.rollback();
        res.status(404).json({ success: false, message: 'Palette introuvable dans le catalogue.' });
        return;
      }
      const price = Number(paletteRows[0].price);
      if (currentBalance < price) {
        await connection.rollback();
        res.status(400).json({ success: false, message: `Solde insuffisant : ${price} pièces requises (${currentBalance} en banque).` });
        return;
      }
      await connection.query(
        `UPDATE users SET currency_balance = currency_balance - ?,
          settings = JSON_SET(COALESCE(settings, JSON_OBJECT()), '$.unlockedColors',
            JSON_ARRAY_APPEND(CASE WHEN JSON_TYPE(JSON_EXTRACT(settings, '$.unlockedColors')) = 'ARRAY'
              THEN JSON_EXTRACT(settings, '$.unlockedColors') ELSE JSON_ARRAY() END, '$', ?))
         WHERE user_id = ?`, [price, paletteRows[0].color_id, userId]
      );
      await connection.query(
        `INSERT INTO users_color_skins (user_id, color_skin_id, acquisition_source, created_by)
         VALUES (?, ?, 'SHOP', ?)`, [userId, itemId, userId]
      );
      await recordPurchaseTransaction(connection, userId, price, 'SHOP_PURCHASE_COLOR', itemId);
      await connection.commit();
      res.json({
        success: true,
        message: `Palette « ${paletteRows[0].display_name} » débloquée pour votre Hunter, Drone et Prop.`,
        newBalance: currentBalance - price
      } satisfies ShopPurchaseResponse);
      return;
    }

    if (category === 'HAT') {
      const catalogItem = SHOP_HAT_CATALOG.find((h) => h.numericId === itemId);

      if (!catalogItem) {
        await connection.rollback();
        res.status(404).json({ success: false, message: 'Article introuvable dans le catalogue.' });
        return;
      }

      const unlockedList = userState.unlockedHats;
      const itemKey = catalogItem.hatId;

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
      const jsonPath = '$.unlockedHats';
      const txRef = 'SHOP_PURCHASE_HAT';

      await connection.query(
        `UPDATE users
         SET currency_balance = currency_balance - ?,
             settings = JSON_SET(COALESCE(settings, '{}'), ?, CAST(? AS JSON))
         WHERE user_id = ?`,
        [catalogItem.price, jsonPath, JSON.stringify(nextList), userId]
      );

      await recordPurchaseTransaction(connection, userId, catalogItem.price, txRef, itemId);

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
