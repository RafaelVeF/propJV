import { type CharacterColorId, type HunterEmoteDefinition } from '@prop-hunt/shared';
import { isImageReady } from '../assets';
import { getRecoloredSpriteSource } from '../render/paletteSwap';
import { RadialMenu } from './RadialMenu';

export interface EmoteWheelConfig {
  emotesList: HunterEmoteDefinition[];
  emoteImages: Map<string, HTMLImageElement>;
  getSkinId?: () => number | undefined;
  getHunterColor?: () => CharacterColorId | undefined;
  onSelectEmote: (emote: HunterEmoteDefinition) => void;
}

/**
 * Roue radiale d'emotes des Chasseurs (aperçu découpé depuis le spritesheet de chaque emote recoloré via Méthode 2).
 */
export class EmoteWheel extends RadialMenu<HunterEmoteDefinition> {
  constructor(config: EmoteWheelConfig) {
    super({
      title: 'Emotes',
      sliceCount: Math.max(3, Math.min(8, config.emotesList.length || 3)),
      hasPagination: config.emotesList.length > 8,
      items: config.emotesList,
      imagesMap: config.emoteImages,
      getItemDisplay: (emote) => {
        const col = emote.previewFrame % emote.cols;
        const row = Math.floor(emote.previewFrame / emote.cols);
        const rawImg = config.emoteImages.get(emote.assetPath);
        const iconSource = isImageReady(rawImg)
          ? getRecoloredSpriteSource(rawImg, 'hunter', config.getHunterColor?.() ?? 'base')
          : undefined;
        return {
          id: emote.id,
          name: emote.name,
          iconPath: emote.assetPath,
          iconSource,
          sourceRect: {
            sx: col * emote.frameWidth,
            sy: row * emote.frameHeight,
            sw: emote.frameWidth,
            sh: emote.frameHeight
          },
          statText: `${emote.frameCount} frames`,
          actionHint: 'Jouer l\'emote'
        };
      },
      onSelect: (selectedEmote) => {
        config.onSelectEmote(selectedEmote);
      }
    });
  }
}
