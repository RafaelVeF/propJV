import { flagsMatch, talkedFlag } from './DialogueManager.js';
import type {
    AchievementDefinition,
    CollectibleDefinition,
    CollectionDefinition,
    FlagMap,
    QuestDefinition,
    QuestStepDefinition
} from './freeplayTypes.js';

/**
 * Suivi de la visite libre : quêtes, objets de collection et succès.
 *
 * Tout est calculé à partir des flags du DialogueManager (aucun état caché) :
 * - une quête est suivie dès qu'on a parlé à son PNJ ("talked:<id>") ; les étapes déjà faites
 *   avant (objet ramassé plus tôt) apparaissent cochées ;
 * - une étape est faite quand ses conditions de flags sont vraies ;
 * - les succès débloqués sont gardés d'une visite à l'autre (localStorage).
 */

export interface QuestStepState {
    label: string;
    done: boolean;
    /** Pour les étapes "réunir N objets" */
    progress?: { have: number; total: number };
}

export interface QuestState {
    def: QuestDefinition;
    started: boolean;
    completed: boolean;
    steps: QuestStepState[];
}

export interface CollectibleState {
    item: CollectibleDefinition;
    found: boolean;
}

export interface AchievementState {
    def: AchievementDefinition;
    unlocked: boolean;
}

export type TrackerEvent =
    | { type: 'quest_started'; quest: QuestDefinition }
    | { type: 'quest_step'; quest: QuestDefinition; step: QuestStepState }
    | { type: 'quest_completed'; quest: QuestDefinition }
    | { type: 'collectible_found'; item: CollectibleDefinition; found: number; total: number }
    | { type: 'achievement'; achievement: AchievementDefinition };

export interface TrackerSnapshot {
    quests: QuestState[];
    collection: CollectibleState[];
    achievements: AchievementState[];
}

/** Stockage des succès (localStorage dans le navigateur, mémoire dans les tests) */
export interface AchievementStore {
    load(): string[];
    save(ids: string[]): void;
}

export const ACHIEVEMENT_STORAGE_KEY = 'propjv.visite.succes';

export function createLocalAchievementStore(key = ACHIEVEMENT_STORAGE_KEY): AchievementStore {
    return {
        load: () => {
            try {
                const raw = window.localStorage.getItem(key);
                const parsed: unknown = raw ? JSON.parse(raw) : [];
                return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
            } catch {
                return [];
            }
        },
        save: (ids) => {
            try {
                window.localStorage.setItem(key, JSON.stringify(ids));
            } catch {
                // Navigation privée ou stockage plein : les succès restent valables pour cette visite
            }
        }
    };
}

export function createMemoryAchievementStore(initial: string[] = []): AchievementStore {
    let ids = [...initial];
    return { load: () => [...ids], save: (next) => { ids = [...next]; } };
}

function givers(quest: QuestDefinition): string[] {
    return Array.isArray(quest.giver) ? quest.giver : [quest.giver];
}

function stepState(step: QuestStepDefinition, flags: Readonly<FlagMap>): QuestStepState {
    const conditionsOk = flagsMatch(flags, step.done);
    if (step.countFlags && step.countFlags.length > 0) {
        const have = step.countFlags.filter((f) => Boolean(flags[f])).length;
        const total = step.countFlags.length;
        return { label: step.label, done: conditionsOk && have === total, progress: { have, total } };
    }
    return { label: step.label, done: Boolean(step.done) && conditionsOk };
}

export class QuestTracker {
    private readonly unlocked: Set<string>;
    private previous: TrackerSnapshot | null = null;
    private tourComplete = false;

    constructor(
        private readonly quests: readonly QuestDefinition[],
        private readonly achievements: readonly AchievementDefinition[],
        private readonly collection: CollectionDefinition | undefined,
        private readonly store: AchievementStore
    ) {
        const known = new Set(achievements.map((a) => a.id));
        this.unlocked = new Set(store.load().filter((id) => known.has(id)));
    }

    public setTourComplete(complete: boolean): void {
        this.tourComplete = complete;
    }

    /** État actuel, sans comparer avec le précédent */
    public compute(flags: Readonly<FlagMap>): TrackerSnapshot {
        const quests = this.quests.map((def): QuestState => {
            const steps = def.steps.map((s) => stepState(s, flags));
            const talked = givers(def).some((id) => Boolean(flags[talkedFlag(id)]));
            const completed = steps.length > 0 && steps.every((s) => s.done);
            return { def, started: talked || completed, completed, steps };
        });

        const collection = (this.collection?.items ?? []).map((item) => ({
            item,
            found: Boolean(flags[item.flag])
        }));

        const completedIds = new Set(quests.filter((q) => q.completed).map((q) => q.def.id));
        for (const def of this.achievements) {
            if (this.unlocked.has(def.id)) continue;
            const c = def.condition;
            let ok = true;
            if (c.flags && !flagsMatch(flags, c.flags)) ok = false;
            if (c.tourComplete && !this.tourComplete) ok = false;
            if (c.questsCompleted) {
                const required = c.questsCompleted === 'all' ? this.quests.map((q) => q.id) : c.questsCompleted;
                if (!required.every((id) => completedIds.has(id))) ok = false;
            }
            if (c.anyFlags && !c.anyFlags.some((f) => Boolean(flags[f]))) ok = false;
            if (c.questsCompletedCount !== undefined && completedIds.size < c.questsCompletedCount) ok = false;
            const hasCondition = Boolean(
                c.flags || c.tourComplete || c.questsCompleted || c.anyFlags || c.questsCompletedCount !== undefined
            );
            if (ok && hasCondition) this.unlocked.add(def.id);
        }

        const achievements = this.achievements.map((def) => ({ def, unlocked: this.unlocked.has(def.id) }));
        return { quests, collection, achievements };
    }

    /**
     * Recalcule l'état et renvoie ce qui vient de changer (quête suivie, étape faite, quête terminée,
     * objet trouvé, succès débloqué), dans l'ordre où le joueur doit le lire.
     */
    public update(flags: Readonly<FlagMap>, options: { silent?: boolean } = {}): { snapshot: TrackerSnapshot; events: TrackerEvent[] } {
        // silent : progression rechargée ou remise à zéro, rien à annoncer (les succès sont quand même gardés)
        const before = options.silent ? null : this.previous;
        const unlockedBefore = new Set(this.unlocked);
        const snapshot = this.compute(flags);
        const events: TrackerEvent[] = [];

        if (before) {
            snapshot.quests.forEach((q, i) => {
                const old = before.quests[i];
                if (q.started && !old.started && !q.completed) events.push({ type: 'quest_started', quest: q.def });
                if (q.completed && !old.completed) {
                    events.push({ type: 'quest_completed', quest: q.def });
                    return;
                }
                if (!q.started) return;
                q.steps.forEach((s, j) => {
                    if (s.done && !old.steps[j].done && old.started) events.push({ type: 'quest_step', quest: q.def, step: s });
                });
            });

            const total = snapshot.collection.length;
            const foundCount = snapshot.collection.filter((c) => c.found).length;
            snapshot.collection.forEach((c, i) => {
                if (c.found && !before.collection[i].found) {
                    events.push({ type: 'collectible_found', item: c.item, found: foundCount, total });
                }
            });
        }

        for (const a of snapshot.achievements) {
            if (a.unlocked && !unlockedBefore.has(a.def.id) && !options.silent) events.push({ type: 'achievement', achievement: a.def });
        }
        if (this.unlocked.size !== unlockedBefore.size) this.store.save([...this.unlocked]);

        this.previous = snapshot;
        return { snapshot, events };
    }
}
