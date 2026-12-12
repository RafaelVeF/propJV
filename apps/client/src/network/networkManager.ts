import { MessageType, type NetworkMessage, type ServerPerfStats } from '@prop-hunt/shared';
import { getToken } from '../services/authService';
import { loadGuestCharacterColors } from '../services/lockerService';

export type NetworkMessageHandler<T = any> = (payload: T, message: NetworkMessage<T>) => void;

export interface NetworkStats {
  rxPacketsPerSec: number;
  txPacketsPerSec: number;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  pingMs: number;
  serverPerf: ServerPerfStats | null;
}

class NetworkManager {
  private socket: WebSocket | null = null;
  private listeners: Map<MessageType, Set<NetworkMessageHandler>> = new Map();
  private openListeners: Set<() => void> = new Set();
  private closeListeners: Set<() => void> = new Set();

  public localPlayerId: string | null = null;
  public isConnected: boolean = false;

  private rxPacketsWindow = 0;
  private txPacketsWindow = 0;
  private rxBytesWindow = 0;
  private txBytesWindow = 0;
  private lastStatsReset = performance.now();
  private pingMs = 0;
  private serverPerf: ServerPerfStats | null = null;
  private cachedStats: Omit<NetworkStats, 'pingMs' | 'serverPerf'> = {
    rxPacketsPerSec: 0,
    txPacketsPerSec: 0,
    rxBytesPerSec: 0,
    txBytesPerSec: 0
  };

  constructor() {
    this.connect();
    setInterval(() => {
      if (this.isConnected && this.socket?.readyState === WebSocket.OPEN) {
        this.send(MessageType.PING, { t: performance.now() });
      }
    }, 1000);
  }

  public connect(url: string = import.meta.env.VITE_GAME_SERVER_URL ?? `ws://${window.location.hostname || 'localhost'}:8080`): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      // Le jeton n'est plus mis dans l'URL (elle est écrite dans les journaux des serveurs) :
      // il est envoyé dans les messages CREATE_ROOM / JOIN_ROOM, et le serveur le fait vérifier en base.
      this.socket = new WebSocket(url);

      this.socket.onopen = () => {
        console.log('[NetworkManager] Connecté au serveur de jeu WebSocket');
        this.isConnected = true;
        this.openListeners.forEach(listener => listener());
      };

      this.socket.onmessage = (event) => {
        try {
          const raw = typeof event.data === 'string' ? event.data : '';
          this.rxPacketsWindow++;
          this.rxBytesWindow += raw.length;
          const message: NetworkMessage = JSON.parse(raw);

          if (message.type === MessageType.PONG && typeof message.payload?.t === 'number') {
            this.pingMs = Math.max(1, Math.round(performance.now() - message.payload.t));
            return;
          }
          if (message.type === MessageType.GAME_STATE_UPDATE && message.payload?.perf) {
            this.serverPerf = message.payload.perf;
          }

          // Enregistrement automatique de l'ID du joueur local lors du WELCOME
          if (message.type === MessageType.WELCOME && message.payload?.player?.id) {
            this.localPlayerId = message.payload.player.id;
          }

          // Notification des abonnés à ce type de message
          const handlers = this.listeners.get(message.type);
          if (handlers) {
            handlers.forEach(handler => handler(message.payload, message));
          }
        } catch (err) {
          console.error('[NetworkManager] Erreur lors de la lecture du message :', err);
        }
      };

      this.socket.onclose = () => {
        console.warn('[NetworkManager] Déconnecté du serveur de jeu');
        this.isConnected = false;
        this.closeListeners.forEach(listener => listener());

        // Tentative de reconnexion automatique après 2 secondes
        setTimeout(() => {
          if (!this.isConnected) {
            this.connect(url);
          }
        }, 2000);
      };

      this.socket.onerror = (err) => {
        console.error('[NetworkManager] Erreur WebSocket :', err);
      };
    } catch (err) {
      console.error('[NetworkManager] Impossible d\'initialiser le WebSocket :', err);
    }
  }

  public send<T = any>(type: MessageType, payload: T): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      console.warn('[NetworkManager] Impossible d\'envoyer le message, socket non connecté :', type);
      return;
    }

    let enrichedPayload = payload;
    if (
      (type === MessageType.CREATE_ROOM || type === MessageType.JOIN_ROOM) &&
      payload &&
      typeof payload === 'object'
    ) {
      const rawObj = payload as Record<string, unknown>;
      const token = 'token' in rawObj ? (rawObj.token as string | null | undefined) : getToken();
      const guestColors = !token ? loadGuestCharacterColors() : null;
      enrichedPayload = {
        ...rawObj,
        ...(!('token' in rawObj) ? { token: token ?? null } : {}),
        ...(guestColors
          ? {
            hunterColor: guestColors.hunterColor,
            propColor: guestColors.propColor,
            droneColor: guestColors.droneColor,
            hunterHat: guestColors.hunterHat,
            propHat: guestColors.propHat
          }
          : {})
      } as T;
    }

    const message: NetworkMessage<T> = {
      type,
      payload: enrichedPayload,
      timestamp: Date.now()
    };

    const serialized = JSON.stringify(message);
    this.txPacketsWindow++;
    this.txBytesWindow += serialized.length;
    this.socket.send(serialized);
  }

  public on<T = any>(type: MessageType, handler: NetworkMessageHandler<T>): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(handler as NetworkMessageHandler);

    return () => this.off(type, handler);
  }

  public off<T = any>(type: MessageType, handler: NetworkMessageHandler<T>): void {
    const handlers = this.listeners.get(type);
    if (handlers) {
      handlers.delete(handler as NetworkMessageHandler);
    }
  }

  public onOpen(listener: () => void): () => void {
    this.openListeners.add(listener);
    if (this.isConnected) listener();
    return () => this.openListeners.delete(listener);
  }

  public onClose(listener: () => void): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  public getStats(): NetworkStats {
    const now = performance.now();
    const elapsed = (now - this.lastStatsReset) / 1000;
    if (elapsed >= 1) {
      this.cachedStats = {
        rxPacketsPerSec: Math.round(this.rxPacketsWindow / elapsed),
        txPacketsPerSec: Math.round(this.txPacketsWindow / elapsed),
        rxBytesPerSec: Math.round(this.rxBytesWindow / elapsed),
        txBytesPerSec: Math.round(this.txBytesWindow / elapsed)
      };
      this.rxPacketsWindow = 0;
      this.txPacketsWindow = 0;
      this.rxBytesWindow = 0;
      this.txBytesWindow = 0;
      this.lastStatsReset = now;
    }
    return {
      ...this.cachedStats,
      pingMs: this.pingMs,
      serverPerf: this.serverPerf
    };
  }
}

export const networkManager = new NetworkManager();