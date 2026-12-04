/**
 * Limites anti-abus du serveur de jeu.
 *
 * - TokenBucket : débit de messages d'une connexion (rafale autorisée, puis débit moyen).
 *   Un client normal envoie bien moins de 20 messages par seconde (déplacements envoyés
 *   seulement quand ils changent, tirs, chat).
 * - ConnectionLimiter : nombre de connexions WebSocket simultanées, au total et par adresse IP.
 */

export class TokenBucket {
    private tokens: number;
    private lastRefill: number;

    constructor(
        /** Taille de la rafale autorisée */
        private readonly capacity: number,
        /** Jetons rendus par seconde (débit moyen autorisé) */
        private readonly refillPerSecond: number,
        now: number = Date.now()
    ) {
        this.tokens = capacity;
        this.lastRefill = now;
    }

    /** Consomme un jeton si possible. false = message à ignorer. */
    public tryConsume(now: number = Date.now(), cost = 1): boolean {
        const elapsedSec = Math.max(0, now - this.lastRefill) / 1000;
        this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillPerSecond);
        this.lastRefill = now;
        if (this.tokens < cost) return false;
        this.tokens -= cost;
        return true;
    }
}

/** Réglages par défaut (modifiables par variables d'environnement, voir index.ts) */
export const WS_RATE_LIMITS = {
    /** Tous les messages : rafale de 120, puis 60 par seconde */
    messages: { capacity: 120, refillPerSecond: 60 },
    /** Créer / rejoindre un salon (appel à l'API derrière) : rafale de 6, puis 1 toutes les 2 s */
    rooms: { capacity: 6, refillPerSecond: 0.5 },
    /** Chat : rafale de 5 messages, puis 1 par seconde */
    chat: { capacity: 5, refillPerSecond: 1 },
    /** Messages ignorés tolérés sur une fenêtre avant de fermer la connexion */
    maxDroppedPerWindow: 300,
    droppedWindowMs: 10_000
} as const;

/** Compte les messages ignorés d'une connexion ; au-delà du seuil, la connexion est fermée. */
export class AbuseCounter {
    private windowStart: number;
    private dropped = 0;

    constructor(
        private readonly maxDropped: number = WS_RATE_LIMITS.maxDroppedPerWindow,
        private readonly windowMs: number = WS_RATE_LIMITS.droppedWindowMs,
        now: number = Date.now()
    ) {
        this.windowStart = now;
    }

    /** Enregistre un message ignoré. true = abus manifeste, fermer la connexion. */
    public recordDrop(now: number = Date.now()): boolean {
        if (now - this.windowStart > this.windowMs) {
            this.windowStart = now;
            this.dropped = 0;
        }
        this.dropped += 1;
        return this.dropped > this.maxDropped;
    }
}

export class ConnectionLimiter {
    private readonly perIp = new Map<string, number>();
    private total = 0;

    constructor(
        private readonly maxTotal: number,
        private readonly maxPerIp: number
    ) {}

    /** Réserve une place pour cette adresse. false = refuser la connexion. */
    public tryAcquire(ip: string): boolean {
        const current = this.perIp.get(ip) ?? 0;
        if (this.total >= this.maxTotal || current >= this.maxPerIp) return false;
        this.perIp.set(ip, current + 1);
        this.total += 1;
        return true;
    }

    /** Libère la place à la fermeture de la connexion. */
    public release(ip: string): void {
        const current = this.perIp.get(ip) ?? 0;
        if (current <= 0) return;
        if (current === 1) this.perIp.delete(ip);
        else this.perIp.set(ip, current - 1);
        this.total = Math.max(0, this.total - 1);
    }

    public getTotal(): number {
        return this.total;
    }
}

/** Lit un entier positif dans une variable d'environnement, ou la valeur par défaut. */
export function readPositiveIntEnv(value: string | undefined, fallback: number): number {
    const parsed = Number.parseInt(value ?? '', 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
