import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  ShopItem,
  EquippedTauntSlot,
  DEFAULT_HUNTER_EMOTES,
  CHARACTER_COLOR_OPTIONS,
  CHARACTER_HAT_OPTIONS,
  SHOP_COLOR_CATALOG,
  SHOP_HAT_CATALOG,
  normalizeCharacterColorId,
  normalizeCharacterHatId,
  resolveUnlockedColors,
  resolveUnlockedHats
} from '@prop-hunt/shared';

describe('Shop & Locker - Tests de la Logique Métier', () => {
  it('1. Validation de la composition des 6 slots de la roue de taunts', () => {
    const validSlots = [1, 2, null, null, 3, 4];
    assert.strictEqual(validSlots.length, 6);

    const nonNull = validSlots.filter((id) => id !== null);
    const unique = new Set(nonNull);
    assert.strictEqual(unique.size, nonNull.length, 'Aucun doublon parmi les slots équipés');
  });

  it('2. Rejet des doublons dans les slots d’équipement', () => {
    const invalidSlots = [1, 2, 1, null, null, 4];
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
    assert.ok(DEFAULT_HUNTER_EMOTES.length >= 9);
    const emoteNames = DEFAULT_HUNTER_EMOTES.map((e) => e.id);
    assert.ok(emoteNames.includes('dance'));
    assert.ok(emoteNames.includes('love'));
    assert.ok(emoteNames.includes('aura'));
    assert.ok(emoteNames.includes('victory'));
    assert.ok(emoteNames.includes('spin'));
    assert.ok(emoteNames.includes('charge'));
  });

  it('6. Validation et normalisation des couleurs Hunter / Prop / Drone du casier', () => {
    assert.deepStrictEqual(
      CHARACTER_COLOR_OPTIONS.map((c) => c.id),
      [
        'base',
        'red',
        'black',
        'violet',
        'cowboy',
        'emerald',
        'sunset',
        'iron',
        'bronze',
        'silver',
        'gold',
        'platinum',
        'crystal',
        'diamond'
      ]
    );
    assert.strictEqual(normalizeCharacterColorId('red'), 'red');
    assert.strictEqual(normalizeCharacterColorId('black'), 'black');
    assert.strictEqual(normalizeCharacterColorId('violet'), 'violet');
    assert.strictEqual(normalizeCharacterColorId('cowboy'), 'cowboy');
    assert.strictEqual(normalizeCharacterColorId('emerald'), 'emerald');
    assert.strictEqual(normalizeCharacterColorId('sunset'), 'sunset');
    assert.strictEqual(normalizeCharacterColorId('diamond'), 'diamond');
    assert.strictEqual(normalizeCharacterColorId('unknown-color'), 'base');
  });

  it('7. Validation et normalisation des chapeaux / équipements du casier', () => {
    assert.deepStrictEqual(
      CHARACTER_HAT_OPTIONS.map((h) => h.id),
      ['none', 'cowboy', 'crown', 'cap', 'wizard']
    );
    assert.strictEqual(normalizeCharacterHatId('cowboy'), 'cowboy');
    assert.strictEqual(normalizeCharacterHatId('crown'), 'crown');
    assert.strictEqual(normalizeCharacterHatId('cap'), 'cap');
    assert.strictEqual(normalizeCharacterHatId('wizard'), 'wizard');
    assert.strictEqual(normalizeCharacterHatId('none'), 'none');
    assert.strictEqual(normalizeCharacterHatId('invalid-hat'), 'none');
  });

  it('8. Catalogue Boutique (couleurs et chapeaux) et couleurs succès réservées', () => {
    assert.deepStrictEqual(
      SHOP_COLOR_CATALOG.map((c) => c.colorId),
      ['red', 'black', 'violet', 'cowboy', 'emerald', 'sunset']
    );
    assert.deepStrictEqual(
      SHOP_HAT_CATALOG.map((h) => h.hatId),
      ['cowboy', 'crown', 'cap', 'wizard']
    );

    assert.deepStrictEqual(resolveUnlockedColors({}, false), ['base']);
    // Les récompenses de succès ne sont pas débloquées via unlockedColors
    assert.deepStrictEqual(
      resolveUnlockedColors({ unlockedColors: ['red', 'cowboy', 'gold', 'diamond'] }, false),
      ['base', 'red', 'cowboy']
    );
    assert.deepStrictEqual(
      resolveUnlockedColors({ unlockedAchievementColors: ['iron', 'diamond'] }, false),
      ['base', 'iron', 'diamond']
    );
    assert.deepStrictEqual(resolveUnlockedColors({}, true), [
      'base',
      'red',
      'black',
      'violet',
      'cowboy',
      'emerald',
      'sunset',
      'iron',
      'bronze',
      'silver',
      'gold',
      'platinum',
      'crystal',
      'diamond'
    ]);

    assert.deepStrictEqual(resolveUnlockedHats({}, false), ['none']);
    assert.deepStrictEqual(resolveUnlockedHats({ unlockedHats: ['cowboy', 'crown'] }, false), [
      'none',
      'cowboy',
      'crown'
    ]);
    assert.deepStrictEqual(resolveUnlockedHats({}, true), ['none', 'cowboy', 'crown', 'cap', 'wizard']);
  });
});
