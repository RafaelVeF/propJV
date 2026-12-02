import type { TourCoordinates } from './tourTypes.js';

export type FlagValue = boolean | string | number;
export type FlagMap = Record<string, FlagValue>;

export type FreeplayEntityKind = 'npc' | 'object';
export type EntityFacing = 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';

export interface AmbientBubbleConfig {
    /** Chaînes affichées en boucle ("" = silence pendant ce créneau, pratique pour faire alterner 2 PNJ) */
    lines: string[];
    /** Durée d'affichage par créneau en secondes (défaut : 3.5s) */
    intervalSec?: number;
    /** Décalage initial en secondes */
    offsetSec?: number;
}

export interface ConditionalDialogueRule {
    if: FlagMap;
    dialogueId: string;
}

export interface FreeplayEntityDefinition {
    id: string;
    name: string;
    kind: FreeplayEntityKind;
    position: TourCoordinates;
    facing?: EntityFacing;
    interactionRadius?: number;
    /** Chemin d'image statique (pour les objets dans /assets/interactibles/...) */
    sprite?: string | null;
    spriteSize?: { width: number; height: number };
    /** Bulles de dialogue cycliques au-dessus de la tête */
    ambientBubbles?: AmbientBubbleConfig;
    /** Cache l'entité (et désactive l'interaction) dès que ces flags sont vrais (ex: objet ramassé) */
    hideIfFlags?: FlagMap;
    onInteractSetFlags?: FlagMap;
    conditionalDialogues?: ConditionalDialogueRule[];
    defaultDialogue: string;
}

export interface DialogueChoice {
    label: string;
    next: string | null;
    if?: FlagMap;
    setFlags?: FlagMap;
}

export interface DialogueNode {
    speaker: string;
    text: string;
    imageUrl?: string | null;
    next?: string | null;
    setFlags?: FlagMap;
    choices?: DialogueChoice[];
}

export interface DialogueTree {
    start: string;
    nodes: Record<string, DialogueNode>;
}

export interface FreeplayDataset {
    introDialogueId?: string | null;
    entities: FreeplayEntityDefinition[];
    dialogues: Record<string, DialogueTree>;
}