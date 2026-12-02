/** Caractères autorisés dans un nom d'invité : lettres (accents compris), chiffres, espace, _ et -. */
const GUEST_NAME_PATTERN = /^[\p{L}\p{N}_\- ]{2,20}$/u;

/**
 * Nettoie le nom choisi par un invité. Renvoie undefined s'il est invalide
 * (balises HTML, caractères spéciaux, trop court ou trop long).
 */
export function sanitizeGuestName(raw: unknown): string | undefined {
    if (typeof raw !== 'string') return undefined;
    const name = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
    return GUEST_NAME_PATTERN.test(name) ? name : undefined;
}

/** Choisit le nom définitif à afficher dans les salons. */
export function resolvePlayerName(options: {
    userId: number | null | undefined;
    authenticatedName?: string;
    customName?: string;
    playerId: string;
}): string {
    const authenticatedName = options.authenticatedName?.trim();
    if (options.userId != null && authenticatedName) {
        return authenticatedName;
    }

    // Ne jamais réutiliser un nom mis en cache : il peut provenir d'une session
    // authentifiée précédente sur la même connexion WebSocket.
    return sanitizeGuestName(options.customName) || `Player_${options.playerId.substring(0, 4)}`;
}

/**
 * Évite qu'un invité se fasse passer pour quelqu'un d'autre :
 * - si le nom appartient à un compte inscrit, ou
 * - s'il est déjà porté par un joueur du salon,
 * l'invité reçoit un nom suffixé (« Alice_invité », puis « Alice_invité2 »…).
 */
export function makeGuestNameUnique(
    name: string,
    takenInRoom: Iterable<string>,
    isRegisteredName: boolean
): string {
    const taken = new Set(Array.from(takenInRoom, n => n.toLowerCase()));
    if (!isRegisteredName && !taken.has(name.toLowerCase())) return name;

    const base = `${name.slice(0, 20)}_invité`;
    let candidate = base;
    for (let i = 2; taken.has(candidate.toLowerCase()); i++) {
        candidate = `${base}${i}`;
    }
    return candidate;
}
