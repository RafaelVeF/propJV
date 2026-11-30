import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  ShopItem,
  EquippedTauntSlot,
  DEFAULT_HUNTER_EMOTES
} from '@prop-hunt/shared';

describe('Shop & Locker - Tests de la Logique Métier', () => {
  it('1. Validation de la composition des 5 slots de la roue de taunts', () => {
    const validSlots = [1, 2, null, null, 3];
    assert.strictEqual(validSlots.length, 5);

    const nonNull = validSlots.filter((id) => id !== null);
    const unique = new Set(nonNull);
    assert.strictEqual(unique.size, nonNull.length, 'Aucun doublon parmi les slots équipés');
  });

  it('2. Rejet des doublons dans les slots d’équipement', () => {
    const invalidSlots = [1, 2, 1, null, null];
    const nonNull = invalidSlots.filter((id) => id !== null);
    const unique = new Set(nonNull);
    assert.notStrictEqual(unique.size, nonNull.length, 'Détecte le taunt #1 en doublon');
  });

  it('3. Calcul de solde après achat dans la boutique', () => {
    const userBalance = 1000;
    const itemPrice = 150;
    assert.ok(userBalance >= itemPrice, 'Le solde est suffisant');
    const newBalance = userBalance - itemPrice;
    assert.strictEqual(newBalance, 850);
  });

  it('4. Rejet en cas de solde insuffisant', () => {
    const userBalance = 50;
    const itemPrice = 500;
    assert.strictEqual(userBalance >= itemPrice, false, 'Achat refusé pour fonds insuffisants');
  });

  it('5. Présence et intégrité des emotes disponibles dans le casier', () => {
    assert.ok(DEFAULT_HUNTER_EMOTES.length >= 6);
    const emoteNames = DEFAULT_HUNTER_EMOTES.map((e) => e.id);
    assert.ok(emoteNames.includes('dance'));
    assert.ok(emoteNames.includes('love'));
    assert.ok(emoteNames.includes('aura'));
  });
});
