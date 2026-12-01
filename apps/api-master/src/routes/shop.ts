import { Router, Response } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { pool } from '../db.js';
import { requireAuth, AuthRequest } from '../middlewares/requireAuth.js';
import {
  ShopCatalogResponse,
  ShopItem,
  ShopPurchaseResponse,
  DEFAULT_HUNTER_EMOTES,
  HunterEmoteDefinition
} from '@prop-hunt/shared';

const router: Router = Router();

// Identifiants d'icônes vectorielles (aucun émoji)
function getTauntIcon(name: string): string {
  if (name.includes('chicken')) return 'bird';
  if (name.includes('laugh')) return 'flame';
  if (name.includes('whistle')) return 'music';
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

    // 1. Solde et statut admin du joueur
    const [balanceRows] = await pool.query<UserBalanceRow[]>(
      `SELECT currency_balance, admin_flag FROM users WHERE user_id = ? LIMIT 1`,
      [userId]
    );
    const balance = Number(balanceRows[0]?.currency_balance ?? 0);
    const isAdmin = Boolean(
      Number(balanceRows[0]?.admin_flag) === 1 || balanceRows[0]?.admin_flag === true
    );

    // 2. Catalogue des Taunts avec statut d'acquisition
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
      isOwned: Boolean(t.is_owned),
      isDefault: Boolean(t.is_default),
      cooldown: Number(t.cooldown)
    }));

    // 3. Catalogue des Classes Seeker
    const [classRows] = await pool.query<ClassRow[]>(
      `SELECT 
        sc.seeker_class_id, 
        sc.internal_name, 
        sc.price, 
        sc.is_default, 
        sc.health, 
        sc.asset_path,
        COALESCE(sct.display_name, sc.internal_name) AS display_name,
        sct.description,
        CASE WHEN usc.user_seeker_class_id IS NOT NULL OR sc.is_default = 1 OR ? = 1 THEN 1 ELSE 0 END AS is_owned
       FROM seeker_classes sc
       LEFT JOIN seeker_classes_translations sct 
         ON sc.seeker_class_id = sct.seeker_class_id AND sct.language_id = 2
       LEFT JOIN users_seeker_classes usc 
         ON sc.seeker_class_id = usc.seeker_class_id AND usc.user_id = ?
       ORDER BY sc.price ASC, sc.seeker_class_id ASC`,
      [isAdmin ? 1 : 0, userId]
    );

    const classItems: ShopItem[] = classRows.map((c) => ({
      id: `class_${c.seeker_class_id}`,
      numericId: c.seeker_class_id,
      category: 'SEEKER_CLASS',
      name: c.display_name || c.internal_name,
      description: 'Apparence cosmétique de Chasseur — purement esthétique, aucun bonus en jeu.',
      price: Number(c.price),
      icon: getClassIcon(c.internal_name),
      assetPath: c.asset_path,
      isOwned: Boolean(c.is_owned),
      isDefault: Boolean(c.is_default),
      role: 'Cosmétique (aucun bonus)'
    }));

    // 4. Emotes Chasseurs
    const emoteItems: ShopItem[] = DEFAULT_HUNTER_EMOTES.map((e: HunterEmoteDefinition, idx: number) => ({
      id: `emote_${e.id}`,
      numericId: idx + 1,
      category: 'EMOTE',
      name: `Émote : ${e.name}`,
      description: `Animation expressive cosmétique pour narguer ou célébrer pendant la traque.`,
      price: idx === 0 ? 0 : 75 + idx * 25,
      icon: 'sparkles',
      assetPath: e.assetPath,
      isOwned: true, // Disponibles pour tous les joueurs en V1
      isDefault: true,
      previewFrame: e.previewFrame
    }));

    const allItems: ShopItem[] = [...tauntItems, ...classItems, ...emoteItems];

    const response: ShopCatalogResponse = {
      success: true,
      balance,
      items: allItems,
      categories: [
        { id: 'all', label: 'Tout le Catalogue', count: allItems.length },
        { id: 'TAUNT', label: 'Répliques & Taunts', count: tauntItems.length },
        { id: 'SEEKER_CLASS', label: 'Tenues Cosmétiques', count: classItems.length },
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

    if (category !== 'TAUNT' && category !== 'SEEKER_CLASS') {
      res.status(400).json({ success: false, message: 'Catégorie d’achat non prise en charge.' });
      return;
    }

    await connection.beginTransaction();

    // 1. Verrouillage et lecture du solde joueur
    const [userRows] = await connection.query<UserBalanceRow[]>(
      `SELECT currency_balance, admin_flag FROM users WHERE user_id = ? FOR UPDATE`,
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
  } catch (err) {
    await connection.rollback();
    console.error('[Shop API] Erreur lors de l’achat :', err);
    res.status(500).json({ success: false, message: 'Erreur lors de la validation de l’achat.' });
  } finally {
    connection.release();
  }
});

export default router;
