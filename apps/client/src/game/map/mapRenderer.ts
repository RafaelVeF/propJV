import { DEFAULT_MAP_ID, type DecorLayout, type DecorRoom, type SubMap } from '@prop-hunt/shared';
import { fetchDecorLayout, fetchMapData, TILESET_URL } from './mapLoader';
import {
  ABOVE_FADE_SMOOTHING,
  buildSolidGrid,
  classifyAboveTiles,
  computeAboveTileAlpha,
  type SolidGrid
} from './aboveFade';
import {
  buildLightWallGrid,
  parseLightBlockers,
  parseLightSources,
  type LightBlocker,
  type LightSource,
  type LightWallGrid
} from './lightParser';

const ABOVE_LAYER_NAME = 'above';
const NIGHT_LAYER_NAME = 'Night';
const COLLISION_LAYER_NAME = 'Collision';

/**
 * Chargement et rendu de la carte Tiled :
 *  - drawGround() : tous les calques sauf "above" (dessinés sous les personnages)
 *  - drawAbove()  : le calque "above" (dessiné par-dessus, avec transparence autour du point de vue)
 */
export class MapRenderer {
  private mapData: any = null;
  private decorLayout: DecorLayout | null = null;
  private readonly tilesetImg = new Image();

  private lightSources: LightSource[] | null = null;
  private lightWallGrid: LightWallGrid | null = null;
  private lightBlockers: LightBlocker[] | null = null;

  // Données précalculées pour la transparence du calque "above"
  private aboveTileAlpha: Float32Array | null = null;
  private aboveTileIsPillar: Uint8Array | null = null;
  private solidGrid: SolidGrid | null = null;

  private mapId = DEFAULT_MAP_ID;

  /**
   * Sol et calque de nuit précalculés en une seule image chacun. Dessiner les ~9 000 tuiles
   * une par une avec un zoom non entier laissait des traits fins entre les tuiles (bords
   * tombant sur des demi-pixels), visibles ou non selon la position de la caméra.
   */
  private groundCache: HTMLCanvasElement | null = null;
  private groundCacheKey: string | null = null;
  private nightCache: HTMLCanvasElement | null = null;
  private nightCacheBuilt = false;

  constructor(tilesetUrl = TILESET_URL) {
    this.tilesetImg.src = tilesetUrl;
  }

  public getMapId(): string {
    return this.mapId;
  }

  /** Charge une autre carte (choisie par le vote) ; sans effet si c'est déjà celle-ci */
  public loadMap(mapId: string): void {
    if (mapId === this.mapId && (this.mapData || this.isLoading)) return;
    this.mapId = mapId;
    this.mapData = null;
    this.decorLayout = null;
    this.aboveTileAlpha = null;
    this.aboveTileIsPillar = null;
    this.solidGrid = null;
    this.lightSources = null;
    this.lightWallGrid = null;
    this.clearLayerCaches();
    this.load();
  }

  private isLoading = false;

  public load(): void {
    const requestedId = this.mapId;
    this.isLoading = true;
    // Fichier et lecture partagés avec le préchargement du vote : instantané si la carte est déjà préchargée
    Promise.all([fetchMapData(requestedId), fetchDecorLayout(requestedId)])
      .then(([data, layout]) => {
        if (requestedId !== this.mapId) return; // Une autre carte a été demandée entre-temps
        this.isLoading = false;
        this.mapData = data;
        this.clearLayerCaches();
        // Décor, props transformables et sous-cartes : même lecture que le serveur
        this.decorLayout = layout;
        this.decorLayout.warnings.forEach(w => console.warn(`[MAP] ${w}`));
        console.log('[MAP] Carte chargée avec succès !', data.width, 'x', data.height);
      })
      .catch(err => {
        this.isLoading = false;
        console.error('[MAP] Erreur de chargement de la carte:', err);
      });
  }

  private isReady(): boolean {
    return Boolean(this.mapData && this.tilesetImg.complete);
  }

  public getMapData(): any {
    return this.mapData;
  }

  /** Décor, catalogue de props et sous-cartes lus dans la carte (null tant qu'elle n'est pas chargée) */
  public getDecorLayout(): DecorLayout | null {
    return this.decorLayout;
  }

  public getTilesetImage(): HTMLImageElement {
    return this.tilesetImg;
  }

  public getMapDimensions(): { width: number; height: number } {
    if (this.mapData?.width && this.mapData?.tilewidth && this.mapData?.height && this.mapData?.tileheight) {
      return {
        width: this.mapData.width * this.mapData.tilewidth,
        height: this.mapData.height * this.mapData.tileheight
      };
    }
    return { width: 800, height: 800 };
  }

  /** Dessine une tuile du tileset (tileId au format Tiled, commençant à 1) à l'index i du calque */
  private drawTile(ctx: CanvasRenderingContext2D, tileId: number, i: number, layerWidth: number) {
    const tileW = this.mapData.tilewidth;
    const tileH = this.mapData.tileheight;
    const cols = Math.floor(this.tilesetImg.width / tileW);
    const id = tileId - 1; // Tiled commence les ID à 1, on veut du 0-indexé
    const sx = (id % cols) * tileW;
    const sy = Math.floor(id / cols) * tileH;
    const dx = (i % layerWidth) * tileW;
    const dy = Math.floor(i / layerWidth) * tileH;
    ctx.drawImage(this.tilesetImg, sx, sy, tileW, tileH, dx, dy, tileW, tileH);
  }

  private clearLayerCaches(): void {
    this.groundCache = null;
    this.groundCacheKey = null;
    this.nightCache = null;
    this.nightCacheBuilt = false;
  }

  /** Image vide à la taille de la carte (null si le navigateur refuse le canvas) */
  private createLayerCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
    const { width, height } = this.getMapDimensions();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx };
  }

  /** Dessine tuile par tuile les calques retenus par `keep` (à l'échelle 1, donc sans jointure) */
  private drawTileLayers(ctx: CanvasRenderingContext2D, keep: (layerName: string) => boolean): void {
    this.mapData.layers.forEach((layer: any) => {
      if (layer.type !== 'tilelayer' || !keep(layer.name)) return;
      for (let i = 0; i < layer.data.length; i++) {
        if (layer.data[i] !== 0) this.drawTile(ctx, layer.data[i], i, layer.width);
      }
    });
  }

  /** Sol et murs (tout sauf le calque "above"), plus les murs de fermeture de la sous-carte jouée */
  public drawGround(ctx: CanvasRenderingContext2D, subMap: SubMap | null = null): void {
    if (!this.isReady()) return;
    const keepGround = (name: string) => name !== ABOVE_LAYER_NAME && name !== NIGHT_LAYER_NAME;
    // Les murs de fermeture changent avec la sous-carte : l'image est refaite à ce moment-là
    const key = subMap ? `${subMap.name}:${subMap.closureTiles.length}` : '';
    if (!this.groundCache || this.groundCacheKey !== key) {
      const layer = this.createLayerCanvas();
      if (layer) {
        this.drawTileLayers(layer.ctx, keepGround);
        subMap?.closureTiles.forEach(t => this.drawTile(layer.ctx, t.gid, t.index, this.mapData.width));
        this.groundCache = layer.canvas;
        this.groundCacheKey = key;
      }
    }
    if (this.groundCache) {
      ctx.drawImage(this.groundCache, 0, 0);
      return;
    }
    // Secours : dessin tuile par tuile
    this.drawTileLayers(ctx, keepGround);
    subMap?.closureTiles.forEach(t => this.drawTile(ctx, t.gid, t.index, this.mapData.width));
  }

  public drawNightLayer(ctx: CanvasRenderingContext2D, nightFactor: number): void {
    if (!this.isReady() || nightFactor <= 0.01) return;
    const keepNight = (name: string) => name === NIGHT_LAYER_NAME;
    if (!this.nightCacheBuilt) {
      this.nightCacheBuilt = true;
      const hasNightLayer = this.mapData.layers.some((l: any) => l.type === 'tilelayer' && l.name === NIGHT_LAYER_NAME);
      const layer = hasNightLayer ? this.createLayerCanvas() : null;
      if (layer) {
        this.drawTileLayers(layer.ctx, keepNight);
        this.nightCache = layer.canvas;
      }
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, nightFactor));
    if (this.nightCache) ctx.drawImage(this.nightCache, 0, 0);
    else this.drawTileLayers(ctx, keepNight);
    ctx.restore();
  }

  public getLightSources(): LightSource[] {
    if (!this.mapData) return [];
    if (!this.lightSources) {
      this.lightSources = parseLightSources(this.mapData);
      console.log(`[LIGHTING] ${this.lightSources.length} sources lumineuses chargées sur ${this.mapId}`);
    }
    return this.lightSources;
  }

  public getLightWallGrid(): LightWallGrid | null {
    if (!this.mapData) return null;
    if (!this.lightWallGrid) {
      this.lightWallGrid = buildLightWallGrid(this.mapData);
    }
    return this.lightWallGrid;
  }

  public getLightBlockers(): LightBlocker[] {
    if (!this.mapData) return [];
    if (!this.lightBlockers) {
      this.lightBlockers = parseLightBlockers(this.mapData);
    }
    return this.lightBlockers;
  }

  /** Assombrit tout ce qui est hors de la zone jouable de la sous-carte */
  public drawOutsideZone(ctx: CanvasRenderingContext2D, zone: DecorRoom | null): void {
    if (!zone || !this.mapData) return;
    const { width, height } = this.getMapDimensions();
    ctx.save();
    ctx.beginPath();
    ctx.rect(-width, -height, width * 3, height * 3);
    if (zone.ellipse) {
      ctx.ellipse(zone.x + zone.width / 2, zone.y + zone.height / 2, zone.width / 2, zone.height / 2, 0, 0, Math.PI * 2);
    } else if (zone.polygon) {
      zone.polygon.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
    } else {
      ctx.rect(zone.x, zone.y, zone.width, zone.height);
    }
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fill('evenodd');
    ctx.restore();
  }

  /**
   * Calque "above" : passe devant les personnages pour l'effet de profondeur.
   * Les tuiles proches du point de vue (viewX, viewY) s'estompent en douceur pour voir ce qu'il y a derrière.
   */
  public drawAbove(ctx: CanvasRenderingContext2D, viewX: number, viewY: number): void {
    if (!this.isReady()) return;
    const tileW = this.mapData.tilewidth;
    const tileH = this.mapData.tileheight;

    this.mapData.layers.forEach((layer: any) => {
      if (layer.type !== 'tilelayer' || layer.name !== ABOVE_LAYER_NAME) return;
      this.prepareAboveLayer(layer);
      const alphas = this.aboveTileAlpha!;

      for (let i = 0; i < layer.data.length; i++) {
        if (layer.data[i] === 0) continue;
        const dx = (i % layer.width) * tileW;
        const dy = Math.floor(i / layer.width) * tileH;

        const targetAlpha = computeAboveTileAlpha(
          viewX, viewY, dx, dy, tileW, tileH,
          Boolean(this.aboveTileIsPillar?.[i]),
          this.solidGrid
        );
        // Lissage dans le temps pour éviter tout clignotement
        alphas[i] += (targetAlpha - alphas[i]) * ABOVE_FADE_SMOOTHING;

        if (alphas[i] < 0.995) {
          ctx.save();
          ctx.globalAlpha = alphas[i];
          this.drawTile(ctx, layer.data[i], i, layer.width);
          ctx.restore();
        } else {
          this.drawTile(ctx, layer.data[i], i, layer.width);
        }
      }
    });
  }

  /** Calculs faits une seule fois par carte : classement pilier/mur et grille de collision */
  private prepareAboveLayer(layer: any): void {
    if (this.aboveTileAlpha && this.aboveTileAlpha.length === layer.data.length) return;
    this.aboveTileAlpha = new Float32Array(layer.data.length).fill(1);
    this.aboveTileIsPillar = classifyAboveTiles(layer);
    const collisionLayer = this.mapData.layers.find((l: any) => l.type === 'tilelayer' && l.name === COLLISION_LAYER_NAME);
    this.solidGrid = collisionLayer ? buildSolidGrid(collisionLayer) : null;
  }
}
