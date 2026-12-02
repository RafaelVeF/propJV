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

/** Étape d'une quête : terminée quand ses flags sont vrais (et, si donnés, tous les countFlags) */
export interface QuestStepDefinition {
    label: string;
    /** Conditions de flags (même règle que les dialogues) */
    done?: FlagMap;
    /** Objets à réunir : l'étape affiche (trouvés / total) et se termine quand tous sont vrais */
    countFlags?: string[];
}

export interface QuestDefinition {
    id: string;
    title: string;
    /** PNJ qui donne la quête : elle est suivie dès qu'on lui a parlé (un des PNJ si plusieurs) */
    giver: string | string[];
    /** Résumé affiché dans le journal */
    summary: string;
    /** Quête cachée : invisible dans le journal tant qu'elle n'a pas été découverte */
    hidden?: boolean;
    steps: QuestStepDefinition[];
}

export interface AchievementCondition {
    flags?: FlagMap;
    /** Toutes les étapes obligatoires de la visite découvertes (compteur « lieux ») */
    tourComplete?: boolean;
    /** Au moins un de ces flags vrai (ex. un choix fait, quel qu'il soit) */
    anyFlags?: string[];
    /** Quêtes terminées ('all' = toutes les quêtes du jeu) */
    questsCompleted?: string[] | 'all';
    /** Nombre minimum de quêtes terminées, peu importe lesquelles */
    questsCompletedCount?: number;
}

export interface AchievementDefinition {
    id: string;
    title: string;
    description: string;
    /** Succès secret : titre et description masqués tant qu'il n'est pas débloqué */
    secret?: boolean;
    condition: AchievementCondition;
}

export interface CollectibleDefinition {
    /** Flag mis à vrai quand l'objet est ramassé */
    flag: string;
    name: string;
    /** Matière de la statue (couleur) : fer, bronze, argent, or, platine, cristal, diamant */
    material: string;
    /** Icône du journal (32x32) */
    icon?: string;
    /** Statue sur son socle exposée au musée (32x64, pied en bas de l'image) */
    trophy?: string;
    /** Emplacement du socle par défaut (remplacé par le calque Tiled "Musee" s'il existe) */
    pedestal: TourCoordinates;
}

export interface CollectionDefinition {
    id: string;
    title: string;
    /** Nom de la salle d'exposition (affiché dans le journal) */
    roomLabel: string;
    /** Nom de la salle dans Tiled (calque Salles) */
    roomName?: string;
    /** Retirer le mobilier de cette salle pendant la visite (si les socles le chevauchent) */
    clearRoomDecor?: boolean;
    /** Icône du journal pour un objet pas encore trouvé */
    lockedIcon?: string;
    items: CollectibleDefinition[];
}

export interface FreeplayDataset {
    introDialogueId?: string | null;
    entities: FreeplayEntityDefinition[];
    dialogues: Record<string, DialogueTree>;
    quests?: QuestDefinition[];
    achievements?: AchievementDefinition[];
    collection?: CollectionDefinition;
}