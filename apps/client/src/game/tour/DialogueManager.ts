import type {
    DialogueChoice,
    DialogueNode,
    FlagMap,
    FreeplayDataset,
    FreeplayEntityDefinition
} from './freeplayTypes.js';

export interface ActiveDialogueState {
    dialogueId: string;
    nodeId: string;
    node: DialogueNode;
    availableChoices: DialogueChoice[];
}

export interface DialogueManagerCallbacks {
    onStateChanged: (state: ActiveDialogueState | null) => void;
    onFlagsChanged?: (flags: Readonly<FlagMap>) => void;
}

/** Flag mis à vrai la première fois qu'on interagit avec une entité */
export function talkedFlag(entityId: string): string {
    return `talked:${entityId}`;
}

/** Même règle que les dialogues : un booléen attendu compare la "vérité" du flag, sinon égalité stricte */
export function flagsMatch(flags: Readonly<FlagMap>, conditions?: FlagMap): boolean {
    if (!conditions) return true;
    for (const [key, expected] of Object.entries(conditions)) {
        const actual = flags[key];
        if (typeof expected === 'boolean') {
            if (Boolean(actual) !== expected) return false;
        } else if (actual !== expected) {
            return false;
        }
    }
    return true;
}

export class DialogueManager {
    private readonly flags: FlagMap = {};
    private activeDialogueId: string | null = null;
    private activeNodeId: string | null = null;

    constructor(
        private readonly dataset: FreeplayDataset,
        private readonly callbacks: DialogueManagerCallbacks
    ) { }

    public isOpen(): boolean {
        return this.activeDialogueId !== null && this.activeNodeId !== null;
    }

    public getFlags(): Readonly<FlagMap> {
        return this.flags;
    }

    public setFlags(updates?: FlagMap): void {
        if (!updates) return;
        let changed = false;
        for (const [k, v] of Object.entries(updates)) {
            if (this.flags[k] !== v) {
                this.flags[k] = v;
                changed = true;
            }
        }
        if (changed) {
            this.callbacks.onFlagsChanged?.(this.flags);
        }
    }

    /** Remplace tous les flags (progression rechargée depuis le compte, ou remise à zéro) */
    public replaceFlags(next: FlagMap): void {
        for (const key of Object.keys(this.flags)) delete this.flags[key];
        Object.assign(this.flags, next);
        this.callbacks.onFlagsChanged?.(this.flags);
    }

    public matchesConditions(conditions?: FlagMap): boolean {
        return flagsMatch(this.flags, conditions);
    }

    public startIntroIfConfigured(): boolean {
        const introId = this.dataset.introDialogueId?.trim();
        if (!introId) return false;
        return this.startDialogue(introId);
    }

    public interactWithEntity(entity: FreeplayEntityDefinition): boolean {
        // "talked:<id>" : on a interagi au moins une fois avec cette entité (sert au suivi des quêtes)
        this.setFlags({ [talkedFlag(entity.id)]: true, ...entity.onInteractSetFlags });

        let chosenDialogueId = entity.defaultDialogue;
        if (entity.conditionalDialogues) {
            for (const rule of entity.conditionalDialogues) {
                if (this.matchesConditions(rule.if)) {
                    chosenDialogueId = rule.dialogueId;
                    break;
                }
            }
        }

        return this.startDialogue(chosenDialogueId);
    }

    public startDialogue(dialogueId: string): boolean {
        const tree = this.dataset.dialogues[dialogueId];
        if (!tree || !tree.nodes[tree.start]) {
            console.warn(`[DialogueManager] Dialogue introuvable : "${dialogueId}"`);
            return false;
        }

        this.activeDialogueId = dialogueId;
        this.goToNode(tree.start);
        return true;
    }

    public advance(): void {
        const state = this.getActiveState();
        if (!state) return;

        // Si le nœud propose des choix, il faut utiliser selectChoice()
        if (state.availableChoices.length > 0) return;

        const nextId = state.node.next ?? null;
        if (!nextId) {
            this.close();
            return;
        }
        this.goToNode(nextId);
    }

    public selectChoice(index: number): void {
        const state = this.getActiveState();
        if (!state) return;

        const choice = state.availableChoices[index];
        if (!choice) return;

        this.setFlags(choice.setFlags);

        if (!choice.next) {
            this.close();
            return;
        }
        this.goToNode(choice.next);
    }

    public close(): void {
        if (!this.isOpen()) return;
        this.activeDialogueId = null;
        this.activeNodeId = null;
        this.callbacks.onStateChanged(null);
    }

    public getActiveState(): ActiveDialogueState | null {
        if (!this.activeDialogueId || !this.activeNodeId) return null;
        const tree = this.dataset.dialogues[this.activeDialogueId];
        const node = tree?.nodes[this.activeNodeId];
        if (!node) return null;

        const availableChoices = (node.choices ?? []).filter((c) =>
            this.matchesConditions(c.if)
        );

        return {
            dialogueId: this.activeDialogueId,
            nodeId: this.activeNodeId,
            node,
            availableChoices
        };
    }

    private goToNode(nodeId: string): void {
        if (!this.activeDialogueId) return;
        const tree = this.dataset.dialogues[this.activeDialogueId];
        const node = tree?.nodes[nodeId];
        if (!node) {
            this.close();
            return;
        }
        this.activeNodeId = nodeId;
        this.setFlags(node.setFlags);
        this.callbacks.onStateChanged(this.getActiveState());
    }
}