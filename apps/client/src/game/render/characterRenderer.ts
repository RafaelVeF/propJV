import {
  GAMEPLAY_CONFIG,
  HUNTER_HITBOX_RADIUS,
  PlayerRole,
  DEFAULT_PROPS,
  getPlayerHurtbox,
  getCircleWallRect,
  getPropCollisionRect,
  getPropWallRect,
  type CharacterColorId,
  type CharacterHatId,
  type DecorObject,
  type PropDefinition,
  type Rectangle
} from '@prop-hunt/shared';
import { networkManager } from '../../network/networkManager';
import type { HunterSprites } from '../assets';
import { ABOVE_FADE_SMOOTHING, OBJECT_FADE, OBJECT_FADE_MIN_ALPHA, fadeAlphaForDistance } from '../map/aboveFade';
import type { GameState } from '../state';
import { drawPlayerDuck } from './playerCharacterAnimation';
import {
  drawHunterSprite,
  HUNTER_BODY_HEIGHT,
  HUNTER_BODY_WIDTH,
  type HunterAnimState,
  type HunterAnimator
} from './hunterAnimation';

/** Tout ce qu'il faut pour dessiner un personnage (joueur local ou distant) */
export interface RenderableCharacter {
  characterId?: string;
  x: number;
  y: number;
  prop: PropDefinition;
  variantIndex: number;
  health: number;
  maxHealth: number;
  lastHitTimestamp: number | undefined;
  bodyColor: string;
  glowColor: string;
  label: string;
  playerCharacter?: boolean;
  hunterAnim?: HunterAnimState;
  skinId?: number;
  hunterColor?: CharacterColorId;
  propColor?: CharacterColorId;
  hunterHat?: CharacterHatId;
  propHat?: CharacterHatId;
  /** Identifiant pour la transparence de proximité (absent = jamais estompé, ex : joueur local) */
  fadeKey?: string;
  /** Opacité du sprite (1 = opaque), calculée par applyProximityFade */
  alpha?: number;
  /** Pas d'ombre projetée (propriété Tiled "ombre" = false sur l'objet ou sur son image) */
  noShadow?: boolean;
}

/**
 * Liste des personnages visibles à dessiner, triés par profondeur (Y-Sorting).
 * Règle d'or 2D top-down : plus Y est petit (plus haut / plus au fond), plus l'entité est dessinée tôt.
 * Plus Y est grand (plus bas / au premier plan), plus l'entité est dessinée tard (devant les autres).
 */
export function collectCharacters(state: GameState, hunterAnimator?: HunterAnimator, viewport?: Rectangle): RenderableCharacter[] {
  const { player, spectator } = state;
  const characters: RenderableCharacter[] = [];

  // Le joueur local n'est plus dessiné une fois mort
  if (!spectator.active) {
    const localAnim = (state.localPlayerRole === PlayerRole.HUNTER && networkManager.localPlayerId)
      ? hunterAnimator?.get(networkManager.localPlayerId)
      : undefined;
    characters.push({
      characterId: 'local-player',
      x: player.x,
      y: player.y,
      prop: player.currentProp,
      variantIndex: player.variantIndex,
      health: player.health,
      maxHealth: player.maxHealth,
      lastHitTimestamp: player.lastHitTimestamp,
      bodyColor: '#ef4444',
      glowColor: '#dc2626',
      label: state.localPlayerRole === PlayerRole.HUNTER ? 'Moi : Chasseur' : `Moi : ${player.currentProp.displayName}`,
      playerCharacter: state.localPlayerRole !== PlayerRole.HUNTER && player.currentProp.internalName === 'prop_human',
      hunterAnim: localAnim,
      skinId: player.skinId,
      hunterColor: player.hunterColor,
      propColor: player.propColor,
      hunterHat: player.hunterHat,
      propHat: player.propHat
    });
  }

  state.otherPlayers.forEach((op, id) => {
    if (op.role === PlayerRole.SPECTATOR) return; // Les morts sont invisibles
    const isSpectated = spectator.active && !spectator.freeCam && id === spectator.targetId;
    const propToDraw = op.currentProp || DEFAULT_PROPS[0];
    const remoteAnim = op.role === PlayerRole.HUNTER ? hunterAnimator?.get(id) : undefined;
    characters.push({
      characterId: `player:${id}`,
      x: op.x,
      y: op.y,
      prop: propToDraw,
      variantIndex: op.variantIndex ?? 0,
      health: op.health ?? propToDraw.health,
      maxHealth: op.maxHealth ?? propToDraw.health,
      lastHitTimestamp: op.lastHitTimestamp,
      bodyColor: op.role === PlayerRole.HUNTER ? '#f97316' : '#a855f7',
      glowColor: op.role === PlayerRole.HUNTER ? '#ea580c' : '#7c3aed',
      // Les joueurs transformés en props s'estompent comme les objets de décor (sinon ils se trahiraient)
      fadeKey: op.role === PlayerRole.PROP ? `player:${id}` : undefined,
      label: `${isSpectated ? '👁 ' : ''}${op.name || 'Joueur'} : ${op.role === PlayerRole.HUNTER ? 'Chasseur' : propToDraw.displayName}`,
      playerCharacter: op.role === PlayerRole.PROP && propToDraw.internalName === 'prop_human',
      hunterAnim: remoteAnim,
      skinId: op.skinId,
      hunterColor: op.hunterColor,
      propColor: op.propColor,
      hunterHat: op.hunterHat,
      propHat: op.propHat
    });
  });

  // Clones statiques (leurres) posés par les Props.
  // Rendu volontairement identique à un objet de décor (mêmes couleurs de repli, même ombre,
  // même transparence de proximité) : le chasseur ne doit voir aucune différence.
  state.clones.forEach((clone) => {
    const prop = clone.prop;
    if (viewport) {
      const box = getPlayerHurtbox(clone.x, clone.y, prop, clone.variantIndex ?? 0);
      if (!intersects(box, viewport)) return;
    }
    characters.push({
      characterId: `clone:${clone.id}`,
      x: clone.x,
      y: clone.y,
      prop,
      variantIndex: clone.variantIndex ?? 0,
      health: prop.health,
      maxHealth: prop.health,
      lastHitTimestamp: undefined,
      bodyColor: '#a855f7',
      glowColor: '#7c3aed',
      label: `Clone : ${prop.displayName}`,
      fadeKey: `clone:${clone.id}`
    });
  });

  // Objets de décor : dessinés EXACTEMENT comme un joueur transformé en cet objet (même prop, même
  // ombre, pas de barre de vie) pour qu'on ne puisse pas les distinguer à l'œil.
  // Les objets posés au sol (tapis) sont dessinés à part, sous tout le monde (drawGroundDecor).
  state.decor.forEach(decor => {
    if (decor.ground || (viewport && !intersects(decor.bounds, viewport))) return;
    const prop = decor.prop;
    characters.push({
      x: decor.x,
      y: decor.y,
      prop,
      variantIndex: decor.variantIndex,
      health: prop.health,
      maxHealth: prop.health,
      lastHitTimestamp: undefined,
      bodyColor: '#a855f7',
      glowColor: '#7c3aed',
      fadeKey: `decor:${decor.id}`,
      label: `Décor : ${prop.displayName}`,
      noShadow: decor.noShadow
    });
  });

  // Tri par profondeur croissante : ceux qui sont plus haut sont dessinés d'abord, ceux plus bas passent devant
  characters.sort((a, b) => depthOf(a) - depthOf(b));
  return characters;
}

/**
 * Profondeur d'affichage : le bas du pied (rectangle de collision Tiled) pour un objet ou un joueur
 * transformé, sinon la position au sol. On ne trie pas sur le bas de l'image, car beaucoup d'images
 * ont du vide transparent en bas (ex : la cloison de toilettes finit 22 px au-dessus du bas de son image)
 * et passeraient alors devant les objets posés juste devant elles.
 */
function depthOf(c: RenderableCharacter): number {
  if (c.hunterAnim) return c.y;
  const foot = getPropCollisionRect(c.x, c.y, c.prop, c.variantIndex);
  return foot ? foot.y + foot.height : c.y;
}

function intersects(a: Rectangle, b: Rectangle): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** Objets posés au sol (tapis) : dessinés juste après le sol, sous les personnages et les autres objets */
export function drawGroundDecor(ctx: CanvasRenderingContext2D, decor: DecorObject[], propImages: Map<string, HTMLImageElement>): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (const d of decor) {
    if (!d.ground) continue;
    const variant = d.prop.variants[d.variantIndex] ?? d.prop.variants[0];
    const img = variant ? getImage(propImages, variant.assetPath) : null;
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, d.bounds.x, d.bounds.y, d.bounds.width, d.bounds.height);
    }
  }
  ctx.restore();
}

/** Image d'un prop, chargée à la demande si elle n'est pas encore dans le cache */
function getImage(propImages: Map<string, HTMLImageElement>, path: string): HTMLImageElement | null {
  if (!path) return null;
  let img = propImages.get(path);
  if (!img) {
    img = new Image();
    img.src = path;
    propImages.set(path, img);
  }
  return img;
}

/** Opacité lissée de chaque objet (clé = fadeKey), pour des transitions sans clignotement */
const objectAlphas = new Map<string, number>();

/**
 * Transparence de proximité des objets (décor ET joueurs transformés en props) :
 * un objet proche du point de vue s'estompe pour révéler ce qui se cache derrière.
 * Elle dépend uniquement de la distance, jamais de ce qu'il y a derrière : aucun indice pour le chasseur.
 */
export function applyProximityFade(characters: RenderableCharacter[], viewX: number, viewY: number): void {
  const seen = new Set<string>();
  for (const c of characters) {
    if (!c.fadeKey) continue;
    seen.add(c.fadeKey);
    // Distance entre le point de vue et le bord le plus proche du sprite
    const box = getPlayerHurtbox(c.x, c.y, c.prop, c.variantIndex);
    const nearestX = Math.max(box.x, Math.min(viewX, box.x + box.width));
    const nearestY = Math.max(box.y, Math.min(viewY, box.y + box.height));
    const target = fadeAlphaForDistance(Math.hypot(viewX - nearestX, viewY - nearestY), OBJECT_FADE, OBJECT_FADE_MIN_ALPHA);
    const current = objectAlphas.get(c.fadeKey) ?? target;
    const alpha = current + (target - current) * ABOVE_FADE_SMOOTHING;
    objectAlphas.set(c.fadeKey, alpha);
    c.alpha = alpha < 0.995 ? alpha : 1;
  }
  // Oubli des objets disparus (nouvelle disposition, joueur parti...)
  for (const key of objectAlphas.keys()) {
    if (!seen.has(key)) objectAlphas.delete(key);
  }
}

/**
 * Dessine un personnage ou un prop : ombre, sprite (ou forme de repli),
 * barre de vie temporaire après un coup, et hitbox de debug (touche H).
 */
export function drawCharacter(
  ctx: CanvasRenderingContext2D,
  character: RenderableCharacter,
  propImages: Map<string, HTMLImageElement>,
  showHitbox: boolean,
  hunterSprites?: HunterSprites | Map<string, HunterSprites>,
  emoteImages?: Map<string, HTMLImageElement>
): void {
  const {
    characterId, playerCharacter, x: posX, y: posY, prop, variantIndex, health, maxHealth,
    lastHitTimestamp, bodyColor, glowColor, label, hunterAnim, skinId, hunterColor, propColor, hunterHat, propHat
  } = character;

  const variants = prop.variants || [];
  const variant = variants[variantIndex] || variants[0] || {
    assetPath: prop.assetPath,
    width: prop.width,
    height: prop.height,
    orientationName: 'Défaut'
  };

  const bodyW = hunterAnim ? HUNTER_BODY_WIDTH : (variant.width || prop.width || 32);
  const bodyH = hunterAnim ? HUNTER_BODY_HEIGHT : (variant.height || prop.height || 32);
  // Chasseur : même rayon que sa hitbox côté serveur
  const radius = hunterAnim ? HUNTER_HITBOX_RADIUS : (prop.hitboxRadius || 10);
  const assetPath = variant.assetPath || prop.assetPath;

  // Point d'ancrage : (posX, posY) est le centre de la hitbox physique au sol
  // Le corps du prop/personnage s'élève au-dessus de ses pieds
  const bodyX = posX - bodyW / 2;
  const bodyY = posY + radius - bodyH;

  // Opacité de proximité : appliquée à l'ombre et au sprite (pas à la barre de vie ni au debug)
  const spriteAlpha = character.alpha ?? 1;


  // B. Rendu du Chasseur animé ou du Prop (Méthode 2 sur les bases Hunter & Duck)
  const propImg = getImage(propImages, assetPath);
  const drewPlayerCharacter = Boolean(
    playerCharacter && !hunterAnim?.activeEmote && characterId &&
    drawPlayerDuck(ctx, characterId, posX, posY, radius, Date.now(), spriteAlpha, propColor ?? 'base', propHat ?? 'none')
  );
  const resolvedHunterSprites = hunterSprites instanceof Map
    ? hunterSprites.get('Hunter')
    : hunterSprites;
  const drewHunter = Boolean(
    !drewPlayerCharacter && hunterAnim && resolvedHunterSprites &&
    drawHunterSprite(ctx, resolvedHunterSprites, hunterAnim, posX, posY, radius, Date.now(), emoteImages, skinId, hunterColor ?? 'base', hunterHat ?? 'none')
  );
  if (drewPlayerCharacter) {
    // Joueur humain animé à partir des spritesheets Aseprite du canard.
  } else if (drewHunter) {
    // Sprite Chasseur animé dessiné
  } else if (propImg && propImg.complete && propImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = spriteAlpha;
    ctx.imageSmoothingEnabled = false; // Rendu pixel art net
    ctx.drawImage(propImg, bodyX, bodyY, bodyW, bodyH);
    ctx.restore();
  } else {
    // Rendu géométrique par défaut (ex: forme humanoïde ou boîte)
    ctx.save();
    ctx.globalAlpha = spriteAlpha;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 10;
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.roundRect(bodyX, bodyY, bodyW, bodyH, 4);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Repère visuel pour le mode humanoïde
    if (prop.internalName === 'prop_human') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.fillRect(bodyX + 4, bodyY + 6, bodyW - 8, 8);
    }
    ctx.restore();
  }

  // C. BARRE DE VIE DYNAMIQUE (Visible UNIQUEMENT pendant shows_infos_duration après un hit)
  const now = Date.now();
  const timeSinceHit = now - (lastHitTimestamp || 0);
  const isHealthBarVisible = (lastHitTimestamp !== undefined && lastHitTimestamp > 0)
    && (timeSinceHit < GAMEPLAY_CONFIG.shows_infos_duration);

  if (isHealthBarVisible) {
    const safeMax = Math.max(1, maxHealth);
    const safeHealth = Math.max(0, Math.min(safeMax, health));
    const healthRatio = safeHealth / safeMax;

    // Couleurs selon les pourcentages demandés :
    // - Vert par défaut (> 50%)
    // - Jaune à 50% ou moins (<= 0.50)
    // - Rouge à 25% ou moins (<= 0.25)
    let healthColor = '#22c55e'; // Vert
    if (healthRatio <= 0.25) {
      healthColor = '#ef4444'; // Rouge
    } else if (healthRatio <= 0.50) {
      healthColor = '#eab308'; // Jaune
    }

    const barW = Math.max(34, bodyW + 4);
    const barH = 5;
    const barX = posX - barW / 2;
    const barY = bodyY - 12;

    // Fondu progressif d'estompement sur la dernière seconde
    const timeRemaining = GAMEPLAY_CONFIG.shows_infos_duration - timeSinceHit;
    const fadeAlpha = timeRemaining < 1000 ? Math.max(0, timeRemaining / 1000) : 1;

    ctx.save();
    ctx.globalAlpha = fadeAlpha;

    // 1. Fond sombre de la barre de vie
    ctx.fillStyle = 'rgba(10, 10, 10, 0.85)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 2);
    ctx.fill();

    // 2. Remplissage coloré de la vie restante
    const fillW = Math.max(0, (barW - 2) * healthRatio);
    if (fillW > 0) {
      ctx.fillStyle = healthColor;
      ctx.shadowColor = healthColor;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.roundRect(barX + 1, barY + 1, fillW, barH - 2, 1);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // 3. Bordure fine
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 2);
    ctx.stroke();

    // 4. Texte des HP au-dessus de la barre
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.strokeText(`${Math.ceil(safeHealth)} / ${safeMax} HP`, posX, barY - 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.ceil(safeHealth)} / ${safeMax} HP`, posX, barY - 3);

    ctx.restore();
  }

  // D. Visualisation DEBUG de la Hitbox (activable via touche 'H')
  if (showHitbox) {
    ctx.save();

    // 1. Hitbox physique active utilisée par le serveur : rectangle de l'objet (Tiled) ou cercle
    const collisionRect = hunterAnim ? null : getPropCollisionRect(posX, posY, prop, variantIndex);
    ctx.beginPath();
    if (collisionRect) {
      ctx.rect(collisionRect.x, collisionRect.y, collisionRect.width, collisionRect.height);
    } else {
      ctx.arc(posX, posY, radius, 0, Math.PI * 2);
    }
    ctx.fillStyle = 'rgba(34, 197, 94, 0.25)'; // Vert translucide
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#22c55e'; // Vert fluo
    ctx.stroke();

    // 1 bis. Rectangle « murs » d'un joueur transformé (pied étiré vers le haut, contre les murs seulement)
    const isDecor = character.fadeKey?.startsWith('decor:') ?? false;
    const wallRect = isDecor ? null : collisionRect
      ? getPropWallRect(posX, posY, prop, variantIndex)
      : getCircleWallRect(posX, posY, radius);
    if (wallRect && (!collisionRect || wallRect.height > collisionRect.height + 0.5)) {
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = '#38bdf8'; // Bleu : collision contre les murs
      ctx.strokeRect(wallRect.x, wallRect.y, wallRect.width, wallRect.height);
      ctx.setLineDash([]);
    }

    // 2. Croix centrale de la hitbox physique (point de collision)
    ctx.beginPath();
    ctx.moveTo(posX - 4, posY);
    ctx.lineTo(posX + 4, posY);
    ctx.moveTo(posX, posY - 4);
    ctx.lineTo(posX, posY + 4);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 3. Cadre englobant le sprite du prop (width x height de la variante)
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(234, 179, 8, 0.8)'; // Jaune pointillé
    ctx.lineWidth = 1;
    ctx.strokeRect(bodyX, bodyY, bodyW, bodyH);

    // 4. Label debug au-dessus (incluant l'orientation courante)
    const debugLabelY = isHealthBarVisible ? (bodyY - 24) : (bodyY - 6);
    const orientationTag = variant.orientationName ? ` [${variant.orientationName}]` : '';
    ctx.font = '9px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(label ? `${label}${orientationTag}` : `${prop.displayName}${orientationTag} [R${radius}]`, posX, debugLabelY);

    ctx.restore();
  }
}
