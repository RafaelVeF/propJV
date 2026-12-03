import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAchievementProgress,
  ACHIEVEMENTS_METADATA,
  PlayerStatsContext
} from '../src/services/achievementsLogic.js';

describe('Achievements Logic Tests', () => {
  it('should initialize and contain metadata for all 16 achievements', () => {
    const requiredKeys = [
      'ach_first_win',
      'ach_win_5',
      'ach_win_10',
      'ach_win_25',
      'ach_kill_1',
      'ach_cleaner',
      'ach_terminator',
      'ach_survive_time',
      'ach_rich',
      'ach_taunt_spam',
      'ach_chameleon',
      'ach_props_smasher',
      'ach_streak_3',
      'ach_make_friend',
      'ach_damage_dealer',
      'ach_veteran'
    ];

    for (const key of requiredKeys) {
      assert.ok(ACHIEVEMENTS_METADATA[key], `Metadata missing for ${key}`);
      assert.ok(ACHIEVEMENTS_METADATA[key].category, `Category missing for ${key}`);
      assert.ok(ACHIEVEMENTS_METADATA[key].icon, `Icon missing for ${key}`);
    }
  });

  it('should calculate first victory based on hider + seeker wins', () => {
    const ctx: Partial<PlayerStatsContext> = { hiderWins: 0, seekerWins: 0 };
    const res0 = computeAchievementProgress('ach_first_win', 1, ctx);
    assert.equal(res0.current, 0);
    assert.equal(res0.isUnlocked, false);
    assert.equal(res0.percent, 0);

    const ctx1: Partial<PlayerStatsContext> = { hiderWins: 1, seekerWins: 0 };
    const res1 = computeAchievementProgress('ach_first_win', 1, ctx1);
    assert.equal(res1.current, 1);
    assert.equal(res1.isUnlocked, true);
    assert.equal(res1.percent, 100);

    // Should cap at targetValue
    const ctxOver: Partial<PlayerStatsContext> = { hiderWins: 4, seekerWins: 3 };
    const resOver = computeAchievementProgress('ach_first_win', 1, ctxOver);
    assert.equal(resOver.current, 1);
    assert.equal(resOver.isUnlocked, true);
    assert.equal(resOver.percent, 100);
  });

  it('should calculate eliminations progression correctly for seeker achievements', () => {
    const ctx: Partial<PlayerStatsContext> = { totalEliminations: 12 };

    const kill1 = computeAchievementProgress('ach_kill_1', 1, ctx);
    assert.equal(kill1.current, 1);
    assert.equal(kill1.isUnlocked, true);

    const cleaner = computeAchievementProgress('ach_cleaner', 5, ctx);
    assert.equal(cleaner.current, 5);
    assert.equal(cleaner.isUnlocked, true);

    const terminator = computeAchievementProgress('ach_terminator', 20, ctx);
    assert.equal(terminator.current, 12);
    assert.equal(terminator.isUnlocked, false);
    assert.equal(terminator.percent, 60);
  });

  it('should calculate win streak considering both best and current streaks', () => {
    const ctx1: Partial<PlayerStatsContext> = { winStreakCurrent: 1, winStreakBest: 2 };
    const res1 = computeAchievementProgress('ach_streak_3', 3, ctx1);
    assert.equal(res1.current, 2);
    assert.equal(res1.isUnlocked, false);
    assert.equal(res1.percent, 66);

    const ctx2: Partial<PlayerStatsContext> = { winStreakCurrent: 3, winStreakBest: 1 };
    const res2 = computeAchievementProgress('ach_streak_3', 3, ctx2);
    assert.equal(res2.current, 3);
    assert.equal(res2.isUnlocked, true);
    assert.equal(res2.percent, 100);
  });

  it('should calculate friends count achievement correctly', () => {
    const ctx0: Partial<PlayerStatsContext> = { friendsCount: 0 };
    const res0 = computeAchievementProgress('ach_make_friend', 1, ctx0);
    assert.equal(res0.current, 0);
    assert.equal(res0.isUnlocked, false);

    const ctx1: Partial<PlayerStatsContext> = { friendsCount: 4 };
    const res1 = computeAchievementProgress('ach_make_friend', 1, ctx1);
    assert.equal(res1.current, 1);
    assert.equal(res1.isUnlocked, true);
  });

  it('should calculate coins in bank achievement correctly', () => {
    const ctxLow: Partial<PlayerStatsContext> = { currencyBalance: 450 };
    const resLow = computeAchievementProgress('ach_rich', 1000, ctxLow);
    assert.equal(resLow.current, 450);
    assert.equal(resLow.isUnlocked, false);
    assert.equal(resLow.percent, 45);

    const ctxHigh: Partial<PlayerStatsContext> = { currencyBalance: 1500 };
    const resHigh = computeAchievementProgress('ach_rich', 1000, ctxHigh);
    assert.equal(resHigh.current, 1000);
    assert.equal(resHigh.isUnlocked, true);
    assert.equal(resHigh.percent, 100);
  });

  it('should gracefully handle empty or undefined stats context', () => {
    const res = computeAchievementProgress('ach_taunt_spam', 10, {});
    assert.equal(res.current, 0);
    assert.equal(res.isUnlocked, false);
    assert.equal(res.percent, 0);
  });
});

describe('Succès de la visite libre (JPO)', () => {
  it('valide les identifiants envoyés par le client', async () => {
    const { parseVisitAchievementIds, isVisitAchievement, MAX_VISIT_IDS_PER_REPORT } = await import('../src/services/achievementsLogic.js');
    assert.deepEqual(parseVisitAchievementIds({ ids: ['futur_bde', 'futur_bde', 'explorateur'] }), ['visit_futur_bde', 'visit_explorateur']);
    assert.deepEqual(parseVisitAchievementIds({ ids: ['ach_rich"; DROP', 'A_MAJ', 42, ''] }), []);
    assert.deepEqual(parseVisitAchievementIds(null), []);
    assert.equal(parseVisitAchievementIds({ ids: Array.from({ length: 50 }, (_, i) => `s${i}`) }).length, MAX_VISIT_IDS_PER_REPORT);
    assert.equal(isVisitAchievement('visit_diplome'), true);
    assert.equal(isVisitAchievement('ach_rich'), false);
  });

  it('chaque succès de freeplayContent.json a sa catégorie Visite côté serveur', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const content = JSON.parse(fs.readFileSync(path.resolve(dir, '../../client/src/data/freeplayContent.json'), 'utf8'));
    const seed = fs.readFileSync(path.resolve(dir, '../../../database/sql/seed.sql'), 'utf8');
    for (const a of content.achievements as Array<{ id: string }>) {
      const name = `visit_${a.id}`;
      assert.equal(ACHIEVEMENTS_METADATA[name]?.category, 'visit', `métadonnées de ${name}`);
      assert.ok(seed.includes(`('${name}',`), `${name} dans seed.sql`);
    }
  });
});

describe('Progression de la visite libre (JPO)', () => {
  it('nettoie la progression envoyée par le client', async () => {
    const { sanitizeVisitProgress, parseStoredVisitProgress, MAX_VISITED_POINTS } = await import('../src/services/visitProgressLogic.js');
    const ok = sanitizeVisitProgress({
      flags: { has_papier: true, lang_choice: 'java', 'talked:pnj_jury': true, 'bad key!': true, objet: { a: 1 }, long: 'x'.repeat(100), nb: 3 },
      visited: ['secretariat', 'secretariat', 42, 'tp_rooms']
    });
    assert.deepEqual(ok, {
      version: 1,
      flags: { has_papier: true, lang_choice: 'java', 'talked:pnj_jury': true, nb: 3 },
      visited: ['secretariat', 'tp_rooms']
    });
    assert.equal(sanitizeVisitProgress(null), null);
    assert.equal(sanitizeVisitProgress({ flags: [], visited: [] }), null);
    assert.equal(sanitizeVisitProgress({ flags: {}, visited: Array.from({ length: 300 }, (_, i) => `p${i}`) })?.visited.length, MAX_VISITED_POINTS);
    assert.deepEqual(parseStoredVisitProgress('{"flags":{"a":true},"visited":[]}'), { version: 1, flags: { a: true }, visited: [] });
    assert.equal(parseStoredVisitProgress('pas du json'), null);
  });
});

describe('Visite libre : skins débloqués par les canards', () => {
  it('ajoute les skins des canards trouvés, sans doublon ni perte', async () => {
    const { mergeVisitColorUnlocks } = await import('../src/services/visitProgressLogic.js');
    const flags = { duck_dore: true, duck_diamant: true, duck_fer: false, has_papier: true };
    assert.deepEqual(mergeVisitColorUnlocks(null, flags), { list: ['gold', 'diamond'], added: ['gold', 'diamond'] });
    assert.deepEqual(
      mergeVisitColorUnlocks('{"unlockedAchievementColors":["gold","bronze"],"unlockedColors":["red"]}', flags),
      { list: ['gold', 'bronze', 'diamond'], added: ['diamond'] }
    );
    assert.deepEqual(mergeVisitColorUnlocks({ unlockedAchievementColors: ['gold', 'diamond'] }, flags).added, []);
    // Une couleur de boutique glissée dans la liste n'est pas conservée
    assert.deepEqual(mergeVisitColorUnlocks({ unlockedAchievementColors: ['red'] }, {}).list, []);
  });

  it('chaque canard de la collection débloque un skin de succès', async () => {
    const { VISIT_DUCK_COLOR_UNLOCKS, isAchievementColorId } = await import('@prop-hunt/shared');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const content = JSON.parse(fs.readFileSync(path.resolve(dir, '../../client/src/data/freeplayContent.json'), 'utf8'));
    for (const item of content.collection.items as Array<{ flag: string }>) {
      const color = VISIT_DUCK_COLOR_UNLOCKS[item.flag];
      assert.ok(color && isAchievementColorId(color), `skin pour ${item.flag}`);
    }
  });
});
