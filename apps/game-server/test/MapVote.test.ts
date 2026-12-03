import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  buildMapVoteOptions,
  countMapVotes,
  resolveMapVote,
  RANDOM_VOTE_OPTION_ID,
  mapVoteOptionId
} from '@prop-hunt/shared';

const maps = [
  { id: 'map_a', name: 'Carte entière', subMaps: ['Bureaux', 'Salle de TP', 'Carte Entière'] },
  { id: 'map_b', name: 'Entrepôt', subMaps: [] }
];

describe('Vote de carte', () => {
  it('1. Options : « Aléatoire » en premier, puis chaque sous-carte, puis les cartes sans sous-carte', () => {
    const options = buildMapVoteOptions(maps);
    assert.deepStrictEqual(options.map(o => o.id), [
      RANDOM_VOTE_OPTION_ID, 'map_a#Bureaux', 'map_a#Salle de TP', 'map_a#Carte Entière', 'map_b'
    ]);
    assert.strictEqual(options[0].mapId, null);
    assert.strictEqual(options[4].subMap, null, 'carte sans sous-carte : carte entière');
    assert.strictEqual(mapVoteOptionId('map_a', 'Bureaux'), 'map_a#Bureaux');
  });

  it('2. La carte la plus votée gagne', () => {
    const options = buildMapVoteOptions(maps);
    const votes = new Map([['p1', 'map_a#Bureaux'], ['p2', 'map_a#Bureaux'], ['p3', 'map_b']]);
    assert.deepStrictEqual(countMapVotes(votes), { 'map_a#Bureaux': 2, map_b: 1 });
    const { winner, chosen } = resolveMapVote(options, votes, () => 0.99);
    assert.strictEqual(winner.id, 'map_a#Bureaux');
    assert.strictEqual(chosen.id, 'map_a#Bureaux');
  });

  it('3. Égalité : tirage au sort entre les ex aequo uniquement', () => {
    const options = buildMapVoteOptions(maps);
    const votes = { p1: 'map_a#Bureaux', p2: 'map_b', p3: 'map_a#Salle de TP', p4: 'map_a#Salle de TP', p5: 'map_b' };
    const seen = new Set<string>();
    for (const r of [0, 0.49, 0.51, 0.99]) seen.add(resolveMapVote(options, votes, () => r).chosen.id);
    assert.deepStrictEqual([...seen].sort(), ['map_a#Salle de TP', 'map_b']);
  });

  it('4. « Aléatoire » gagnant ou aucun vote : une vraie carte est tirée au sort', () => {
    const options = buildMapVoteOptions(maps);
    const randomWin = resolveMapVote(options, { p1: RANDOM_VOTE_OPTION_ID }, () => 0);
    assert.strictEqual(randomWin.winner.id, RANDOM_VOTE_OPTION_ID);
    assert.strictEqual(randomWin.chosen.id, 'map_a#Bureaux');
    const noVote = resolveMapVote(options, new Map(), () => 0.99);
    assert.strictEqual(noVote.winner.id, RANDOM_VOTE_OPTION_ID);
    assert.strictEqual(noVote.chosen.id, 'map_b');
    for (let i = 0; i < 50; i++) assert.notStrictEqual(resolveMapVote(options, {}, () => (i % 10) / 10).chosen.mapId, null);
  });

  it('5. Un vote pour une option inconnue est ignoré', () => {
    const options = buildMapVoteOptions(maps);
    const { chosen } = resolveMapVote(options, { p1: 'carte_supprimee', p2: 'map_b' }, () => 0.5);
    assert.strictEqual(chosen.id, 'map_b');
  });
});
