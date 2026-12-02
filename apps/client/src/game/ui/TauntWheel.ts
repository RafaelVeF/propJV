import type { EquippedTauntSlot } from '@prop-hunt/shared';
import { RadialMenu } from './RadialMenu';

export const DEFAULT_PLAYABLE_TAUNTS: EquippedTauntSlot[] = [
  {
    slot: 1,
    tauntId: 1,
    internalName: 'taunt_chicken',
    displayName: 'Cot-cot',
    audioPath: '/assets/audio/chicken.ogg',
    icon: 'bird',
    cooldown: 4
  },
  {
    slot: 2,
    tauntId: 2,
    internalName: 'taunt_evil_laugh',
    displayName: 'Rire machiavélique',
    audioPath: '/assets/audio/evil_laugh.ogg',
    icon: 'flame',
    cooldown: 8
  },
  {
    slot: 3,
    tauntId: 3,
    internalName: 'taunt_whistle',
    displayName: 'Sifflement',
    audioPath: '/assets/audio/whistle.ogg',
    icon: 'music',
    cooldown: 5
  },
  {
    slot: 4,
    tauntId: 4,
    internalName: 'taunt_horn',
    displayName: 'Klaxon de clown',
    audioPath: '/assets/audio/horn.wav',
    icon: 'megaphone',
    cooldown: 5
  },
  {
    slot: 5,
    tauntId: 5,
    internalName: 'taunt_boing',
    displayName: 'Ressort Boing',
    audioPath: '/assets/audio/boing.wav',
    icon: 'music',
    cooldown: 4.5
  },
  {
    slot: 6,
    tauntId: 6,
    internalName: 'taunt_quack',
    displayName: 'Coin-coin moqueur',
    audioPath: '/assets/audio/duck_quack.wav',
    icon: 'bird',
    cooldown: 4
  }
];

const tauntCanvasIcons = new Map<string, HTMLCanvasElement>();

export function getTauntCanvasIcon(iconKey: string): HTMLCanvasElement {
  const cached = tauntCanvasIcons.get(iconKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 44;
  canvas.height = 44;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const stroke = iconKey === 'bird'
      ? '#facc15'
      : iconKey === 'flame'
        ? '#f87171'
        : iconKey === 'music'
          ? '#38bdf8'
          : '#a78bfa';
    const fillBg = iconKey === 'bird'
      ? 'rgba(250, 204, 21, 0.22)'
      : iconKey === 'flame'
        ? 'rgba(248, 113, 113, 0.22)'
        : iconKey === 'music'
          ? 'rgba(56, 189, 248, 0.22)'
          : 'rgba(167, 139, 250, 0.22)';

    ctx.beginPath();
    ctx.arc(22, 22, 18, 0, Math.PI * 2);
    ctx.fillStyle = fillBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke;
    ctx.stroke();

    ctx.strokeStyle = stroke;
    ctx.fillStyle = stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;

    if (iconKey === 'music') {
      // Double croche vectorielle nette
      ctx.beginPath();
      ctx.arc(16, 28, 3.3, 0, Math.PI * 2);
      ctx.arc(27, 26, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(19, 28);
      ctx.lineTo(19, 15);
      ctx.lineTo(30, 13);
      ctx.lineTo(30, 26);
      ctx.stroke();
    } else if (iconKey === 'bird') {
      // Silhouette stylisée de poule/canard + bec
      ctx.beginPath();
      ctx.arc(21, 23, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(20, 14, 2.5, 0, Math.PI * 2);
      ctx.arc(23.5, 14.5, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(27.5, 20.5);
      ctx.lineTo(33.5, 22);
      ctx.lineTo(27.5, 24);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(24, 20.5, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (iconKey === 'flame') {
      // Flamme stylisée bicolore
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(22, 11);
      ctx.bezierCurveTo(28, 17, 30, 21, 29, 26);
      ctx.arc(22, 26, 7, 0, Math.PI, false);
      ctx.bezierCurveTo(14, 21, 17, 16, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(22, 27, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Mégaphone vectoriel
      ctx.beginPath();
      ctx.moveTo(13, 20);
      ctx.lineTo(26, 14);
      ctx.lineTo(26, 30);
      ctx.lineTo(13, 24);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(29, 22, 4, -0.7, 0.7);
      ctx.stroke();
    }
  }
  tauntCanvasIcons.set(iconKey, canvas);
  return canvas;
}

export interface TauntWheelConfig {
  tauntsList?: EquippedTauntSlot[];
  onSelectTaunt: (taunt: EquippedTauntSlot) => void;
}

/**
 * Roue radiale des Taunts des Props en partie (ouverture par défaut via [F]).
 */
export class TauntWheel extends RadialMenu<EquippedTauntSlot> {
  private readonly cooldownUntilById = new Map<number, number>();
  private readonly onTriggerTaunt: (taunt: EquippedTauntSlot) => void;

  constructor(config: TauntWheelConfig) {
    const initialList = config.tauntsList && config.tauntsList.length > 0
      ? config.tauntsList
      : DEFAULT_PLAYABLE_TAUNTS;

    super({
      title: 'Taunts',
      toggleKey: 'f',
      sliceCount: Math.max(3, Math.min(8, initialList.length)),
      hasPagination: initialList.length > 8,
      items: initialList,
      getItemDisplay: (taunt) => {
        const remainingMs = Math.max(0, (this.cooldownUntilById.get(taunt.tauntId) ?? 0) - Date.now());
        const remainingSec = Math.ceil(remainingMs / 1000);
        return {
          id: taunt.tauntId,
          name: taunt.displayName,
          iconSource: getTauntCanvasIcon(taunt.icon),
          statText: remainingSec > 0 ? `Recharge : ${remainingSec}s` : `Prêt (${taunt.cooldown}s)`,
          actionHint: remainingSec > 0 ? 'Indisponible' : 'Déclencher [F]'
        };
      },
      onSelect: (taunt) => {
        const now = Date.now();
        const readyAt = this.cooldownUntilById.get(taunt.tauntId) ?? 0;
        if (now < readyAt) return;
        this.cooldownUntilById.set(taunt.tauntId, now + Math.max(1, taunt.cooldown) * 1000);
        this.onTriggerTaunt(taunt);
      }
    });

    this.onTriggerTaunt = config.onSelectTaunt;
  }

  public override setItems(items: EquippedTauntSlot[]): void {
    const clean = items.filter(Boolean);
    super.setItems(clean.length > 0 ? clean : DEFAULT_PLAYABLE_TAUNTS);
  }
}
