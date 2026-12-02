import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DialogueManager, talkedFlag } from '../../client/src/game/tour/DialogueManager.js';
import { QuestTracker, createMemoryAchievementStore } from '../../client/src/game/tour/QuestTracker.js';
import type { FlagMap, FreeplayDataset } from '../../client/src/game/tour/freeplayTypes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FREEPLAY_JSON = path.resolve(__dirname, '../../client/src/data/freeplayContent.json');
const MAP_TMJ = path.resolve(__dirname, '../../client/public/assets/maps/map_01_32p.tmj');

function loadDataset(): FreeplayDataset {
    return JSON.parse(fs.readFileSync(FREEPLAY_JSON, 'utf8')) as FreeplayDataset;
}

function newTracker(dataset: FreeplayDataset, stored: string[] = []) {
    const store = createMemoryAchievementStore(stored);
    const tracker = new QuestTracker(dataset.quests ?? [], dataset.achievements ?? [], dataset.collection, store);
    return { tracker, store };
}

/** Tous les flags qu'un dialogue, un choix ou une interaction peut mettre à vrai */
function settableFlags(dataset: FreeplayDataset): Set<string> {
    const flags = new Set<string>();
    for (const e of dataset.entities) {
        flags.add(talkedFlag(e.id));
        for (const k of Object.keys(e.onInteractSetFlags ?? {})) flags.add(k);
    }
    for (const tree of Object.values(dataset.dialogues)) {
        for (const node of Object.values(tree.nodes)) {
            for (const k of Object.keys(node.setFlags ?? {})) flags.add(k);
            for (const c of node.choices ?? []) for (const k of Object.keys(c.setFlags ?? {})) flags.add(k);
        }
    }
    return flags;
}

describe('Visite libre : quêtes, collection et succès (freeplayContent.json, QuestTracker)', () => {
    it('1. les données sont cohérentes : PNJ, dialogues et flags existent', () => {
        const dataset = loadDataset();
        const ids = new Set(dataset.entities.map((e) => e.id));
        const settable = settableFlags(dataset);

        for (const e of dataset.entities) {
            assert.ok(dataset.dialogues[e.defaultDialogue], `dialogue ${e.defaultDialogue} de ${e.id}`);
            for (const rule of e.conditionalDialogues ?? []) assert.ok(dataset.dialogues[rule.dialogueId], rule.dialogueId);
        }
        for (const q of dataset.quests ?? []) {
            for (const g of Array.isArray(q.giver) ? q.giver : [q.giver]) assert.ok(ids.has(g), `PNJ ${g} de la quête ${q.id}`);
            for (const s of q.steps) {
                for (const k of Object.keys(s.done ?? {})) assert.ok(settable.has(k), `flag ${k} (quête ${q.id}) jamais mis à vrai`);
                for (const k of s.countFlags ?? []) assert.ok(settable.has(k), `flag ${k} (quête ${q.id}) jamais mis à vrai`);
            }
        }
        for (const a of dataset.achievements ?? []) {
            for (const k of Object.keys(a.condition.flags ?? {})) assert.ok(settable.has(k), `flag ${k} (succès ${a.id})`);
            for (const k of a.condition.anyFlags ?? []) assert.ok(settable.has(k), `flag ${k} (succès ${a.id})`);
        }
        assert.ok(dataset.achievements?.some((a) => a.condition.tourComplete), 'succès « découvrir toutes les salles »');
        assert.ok(dataset.achievements?.some((a) => a.condition.flags?.bde_quiz_done === true), 'succès « futur membre du BDE »');
    });

    it('2. les 7 socles du musée sont dans sa salle (placard à balais), sur du sol libre, sans se chevaucher, avec leurs images', () => {
        const dataset = loadDataset();
        const items = dataset.collection?.items ?? [];
        assert.equal(items.length, 7);
        const map = JSON.parse(fs.readFileSync(MAP_TMJ, 'utf8'));
        const rooms = map.layers.find((l: { name: string }) => l.name === 'Salles');
        const roomName = dataset.collection?.roomName;
        const room = rooms.objects.find((o: { name: string }) => o.name === roomName);
        assert.ok(room, `salle ${roomName} dans le calque Salles`);
        const publicDir = path.resolve(__dirname, '../../client/public');
        const collision = map.layers.find((l: { name: string }) => l.name === 'Collision');
        const settable = settableFlags(dataset);
        for (const item of items) {
            const { x, y } = item.pedestal;
            assert.ok(x > room.x && x < room.x + room.width && y > room.y && y < room.y + room.height, `${item.name} dans ${roomName}`);
            for (const img of [item.icon, item.trophy]) {
                assert.ok(img && fs.existsSync(path.join(publicDir, img)), `image ${img} de ${item.name}`);
            }
            const tile = collision.data[Math.floor(y / 32) * collision.width + Math.floor(x / 32)];
            assert.equal(tile, 0, `${item.name} sur du sol libre`);
            assert.ok(settable.has(item.flag), `${item.flag} ramassable`);
        }
        for (let i = 0; i < items.length; i++) {
            for (let j = i + 1; j < items.length; j++) {
                const a = items[i].pedestal;
                const b = items[j].pedestal;
                assert.ok(Math.abs(a.x - b.x) >= 40 || Math.abs(a.y - b.y) >= 40, `${items[i].name} / ${items[j].name}`);
            }
        }
    });

    it('3. une quête est suivie après avoir parlé au PNJ, ses étapes se cochent et elle se termine', () => {
        const dataset = loadDataset();
        const { tracker } = newTracker(dataset);
        const flags: FlagMap = {};
        tracker.update(flags);

        // Papier ramassé avant de connaître Claire : la quête n'apparaît pas encore
        flags.has_papier = true;
        let res = tracker.update(flags);
        assert.equal(res.snapshot.quests.find((q) => q.def.id === 'q_photocopieuse')?.started, false);

        flags[talkedFlag('pnj_photocopieuse')] = true;
        res = tracker.update(flags);
        const printer = res.snapshot.quests.find((q) => q.def.id === 'q_photocopieuse')!;
        assert.equal(printer.started, true);
        assert.deepEqual(printer.steps.map((s) => s.done), [true, false, false]);
        assert.ok(res.events.some((e) => e.type === 'quest_started' && e.quest.id === 'q_photocopieuse'));

        flags.has_encre = true;
        res = tracker.update(flags);
        assert.ok(res.events.some((e) => e.type === 'quest_step'));

        flags.quest_printer_done = true;
        res = tracker.update(flags);
        assert.ok(res.events.some((e) => e.type === 'quest_completed' && e.quest.id === 'q_photocopieuse'));
        assert.ok(res.events.some((e) => e.type === 'achievement' && e.achievement.id === 'premiere_quete'));
    });

    it('4. la quête du musée reste cachée jusqu\'à la rencontre du conservateur ; chaque canard est compté', () => {
        const dataset = loadDataset();
        const { tracker } = newTracker(dataset);
        const flags: FlagMap = { duck_fer: true };
        tracker.update({});
        let res = tracker.update(flags);
        assert.equal(res.snapshot.quests.find((q) => q.def.id === 'q_musee')?.started, false);
        assert.ok(res.events.some((e) => e.type === 'collectible_found' && e.found === 1 && e.total === 7));

        flags[talkedFlag('pnj_conservateur')] = true;
        res = tracker.update(flags);
        const museum = res.snapshot.quests.find((q) => q.def.id === 'q_musee')!;
        assert.equal(museum.started, true);
        assert.deepEqual(museum.steps[0].progress, { have: 1, total: 7 });
    });

    it('5. succès : salles découvertes, quiz du BDE, mémorisés d\'une visite à l\'autre', () => {
        const dataset = loadDataset();
        const { tracker, store } = newTracker(dataset);
        tracker.update({});
        tracker.setTourComplete(true);
        let res = tracker.update({ bde_quiz_done: true });
        const unlocked = res.events.filter((e) => e.type === 'achievement').map((e) => e.type === 'achievement' && e.achievement.id);
        assert.ok(unlocked.includes('explorateur'));
        assert.ok(unlocked.includes('futur_bde'));
        assert.ok(store.load().includes('explorateur'));

        // Nouvelle visite : succès déjà acquis, pas de nouvelle annonce
        const next = new QuestTracker(dataset.quests ?? [], dataset.achievements ?? [], dataset.collection, store);
        res = next.update({});
        assert.equal(res.events.length, 0);
        assert.ok(res.snapshot.achievements.find((a) => a.def.id === 'futur_bde')?.unlocked);
    });

    it('6. le Jury donne la récompense des canards puis le diplôme (l\'un ne bloque plus l\'autre)', () => {
        const dataset = loadDataset();
        const jury = dataset.entities.find((e) => e.id === 'pnj_jury')!;
        const dm = new DialogueManager(dataset, { onStateChanged: () => undefined });
        dm.setFlags({
            duck_bronze: true, duck_fer: true, duck_argente: true, duck_dore: true,
            duck_platine: true, duck_cristal: true, duck_diamant: true,
            debug_solved: true, quest_printer_done: true, quest_lunettes_done: true
        });
        const talkThrough = () => {
            dm.interactWithEntity(jury);
            const first = dm.getActiveState()?.dialogueId;
            while (dm.isOpen()) dm.advance();
            return first;
        };
        assert.equal(talkThrough(), 'dlg_jury_ducks_master');
        assert.equal(dm.getFlags().jury_ducks, true);
        assert.equal(talkThrough(), 'dlg_jury_diploma');
        assert.equal(dm.getFlags().jury_diploma, true);
    });
});

describe('Visite libre : remise à zéro (bureau 7) et sauvegarde', () => {
    it('7. le PNJ du bureau 7 demande une confirmation avant de poser le flag de remise à zéro', () => {
        const dataset = loadDataset();
        const npc = dataset.entities.find((e) => e.id === 'pnj_reset')!;
        const map = JSON.parse(fs.readFileSync(MAP_TMJ, 'utf8'));
        const rooms = map.layers.find((l: { name: string }) => l.name === 'Salles');
        const room = rooms.objects.find((o: { name: string }) => o.name === 'Bureau7');
        assert.ok(npc.position.x > room.x && npc.position.x < room.x + room.width && npc.position.y > room.y && npc.position.y < room.y + room.height, 'PNJ dans le bureau 7');

        const dm = new DialogueManager(dataset, { onStateChanged: () => undefined });
        dm.interactWithEntity(npc);
        dm.selectChoice(1); // « Non merci »
        assert.equal(dm.getFlags().reset_requested, undefined);
        dm.interactWithEntity(npc);
        dm.selectChoice(0); // « Oui » → confirmation
        assert.equal(dm.getFlags().reset_requested, undefined);
        dm.selectChoice(0); // « Oui, tout remettre à zéro »
        assert.equal(dm.getFlags().reset_requested, true);
    });

    it('8. une progression rechargée ne relance pas les annonces, une remise à zéro vide le journal', () => {
        const dataset = loadDataset();
        const { tracker } = newTracker(dataset);
        tracker.update({});
        const saved: FlagMap = { [talkedFlag('pnj_photocopieuse')]: true, has_papier: true, duck_dore: true };
        let res = tracker.update(saved, { silent: true });
        assert.equal(res.events.length, 0);
        assert.equal(res.snapshot.quests.find((q) => q.def.id === 'q_photocopieuse')?.started, true);
        res = tracker.update({}, { silent: true });
        assert.equal(res.snapshot.quests.filter((q) => q.started).length, 0);
        assert.equal(res.snapshot.collection.filter((c) => c.found).length, 0);
    });
});

describe('Visite libre : apparence du visiteur', () => {
    it('9. le PNJ de la salle TP9 fait passer du robot au canard et inversement', () => {
        const dataset = loadDataset();
        const npc = dataset.entities.find((e) => e.id === 'pnj_metamorphe')!;
        const dm = new DialogueManager(dataset, { onStateChanged: () => undefined });
        dm.interactWithEntity(npc);
        assert.equal(dm.getActiveState()?.dialogueId, 'dlg_metamorphe_robot');
        dm.selectChoice(0);
        assert.equal(dm.getFlags().avatar, 'duck');
        while (dm.isOpen()) dm.advance();
        dm.interactWithEntity(npc);
        assert.equal(dm.getActiveState()?.dialogueId, 'dlg_metamorphe_canard');
        dm.selectChoice(0);
        assert.equal(dm.getFlags().avatar, 'robot');
    });
});
