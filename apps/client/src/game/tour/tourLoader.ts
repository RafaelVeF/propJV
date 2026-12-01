import type {
  ResolvedTourPoint,
  TourCoordinates,
  TourExtraMarker,
  TourPointDefinition
} from './tourTypes.js';

export const TOUR_POINTS_LAYER_NAME = 'TourPoints';
export const DEFAULT_INTERACTION_RADIUS = 92;

interface TiledPropertyLike {
  name?: string;
  value?: unknown;
}

interface TiledObjectLike {
  name?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  properties?: TiledPropertyLike[];
}

interface TiledLayerLike {
  name?: string;
  type?: string;
  offsetx?: number;
  offsety?: number;
  objects?: TiledObjectLike[];
  layers?: TiledLayerLike[];
}

interface TiledMapWithLayers {
  layers?: TiledLayerLike[];
}

interface ExtractedTiledPoi {
  position: TourCoordinates;
  radius?: number;
}

interface CollectedTourObjects {
  primaryByName: Map<string, ExtractedTiledPoi>;
  extrasByKey: Map<string, TourExtraMarker[]>;
}

function getNumericProperty(props: TiledPropertyLike[] | undefined, key: string): number | undefined {
  const found = props?.find((p) => p.name?.toLowerCase() === key.toLowerCase());
  const num = Number(found?.value);
  return Number.isFinite(num) ? num : undefined;
}

function getStringProperty(props: TiledPropertyLike[] | undefined, key: string): string | undefined {
  const found = props?.find((p) => p.name?.toLowerCase() === key.toLowerCase());
  return typeof found?.value === 'string' && found.value.trim() ? found.value.trim() : undefined;
}

function collectTourObjects(
  layers: TiledLayerLike[] | undefined,
  offsetX = 0,
  offsetY = 0,
  target: CollectedTourObjects = { primaryByName: new Map(), extrasByKey: new Map() }
): CollectedTourObjects {
  if (!Array.isArray(layers)) return target;

  for (const layer of layers) {
    const ox = offsetX + (layer.offsetx ?? 0);
    const oy = offsetY + (layer.offsety ?? 0);

    if (layer.type === 'group' && Array.isArray(layer.layers)) {
      collectTourObjects(layer.layers, ox, oy, target);
      continue;
    }

    if (
      layer.type === 'objectgroup' &&
      layer.name?.trim().toLowerCase() === TOUR_POINTS_LAYER_NAME.toLowerCase()
    ) {
      for (const obj of layer.objects ?? []) {
        const px = Math.round((obj.x ?? 0) + ox + (obj.width ?? 0) / 2);
        const py = Math.round((obj.y ?? 0) + oy + (obj.height ?? 0) / 2);
        const linkedPoiId = getStringProperty(obj.properties, 'poiId')?.toLowerCase();
        const label = getStringProperty(obj.properties, 'label');
        const key = obj.name?.trim().toLowerCase() || linkedPoiId;
        if (!key) continue;

        if (linkedPoiId) {
          const list = target.extrasByKey.get(linkedPoiId) ?? [];
          const title = getStringProperty(obj.properties, 'title');
          const description = getStringProperty(obj.properties, 'description');
          const extraLabel = label ?? (obj.name?.trim() || undefined);
          list.push({
            x: px,
            y: py,
            ...(extraLabel !== undefined ? { label: extraLabel } : {}),
            ...(title !== undefined ? { title } : {}),
            ...(description !== undefined ? { description } : {})
          });
          target.extrasByKey.set(linkedPoiId, list);
          continue;
        }

        if (target.primaryByName.has(key)) {
          const list = target.extrasByKey.get(key) ?? [];
          const title = getStringProperty(obj.properties, 'title');
          const description = getStringProperty(obj.properties, 'description');
          list.push({
            x: px,
            y: py,
            ...(label !== undefined ? { label } : {}),
            ...(title !== undefined ? { title } : {}),
            ...(description !== undefined ? { description } : {})
          });
          target.extrasByKey.set(key, list);
          continue;
        }

        const radius = getNumericProperty(obj.properties, 'radius');
        target.primaryByName.set(key, {
          position: { x: px, y: py },
          radius: radius !== undefined && radius > 0 ? Math.round(radius) : undefined
        });
      }
    }
  }

  return target;
}

export function resolveTourPoints(
  definitions: readonly TourPointDefinition[],
  tiledMap?: unknown
): ResolvedTourPoint[] {
  const mapLike = (tiledMap && typeof tiledMap === 'object' ? tiledMap : undefined) as
    | TiledMapWithLayers
    | undefined;
  const collected = collectTourObjects(mapLike?.layers);

  const sortedDefs = [...definitions].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id)
  );

  return sortedDefs.map((def) => {
    const nameKey = def.tiledObjectName.trim().toLowerCase();
    const idKey = def.id.trim().toLowerCase();
    const match = collected.primaryByName.get(nameKey);
    const tiledExtras = [
      ...(collected.extrasByKey.get(idKey) ?? []),
      ...(collected.extrasByKey.get(nameKey) ?? [])
    ];
    const jsonExtras: TourExtraMarker[] = (def.extraMarkers ?? []).map((m) => ({
      x: Math.round(m.x),
      y: Math.round(m.y),
      ...(m.label !== undefined ? { label: m.label } : {}),
      ...(m.title !== undefined ? { title: m.title } : {}),
      ...(m.description !== undefined ? { description: m.description } : {}),
      ...(m.imageUrl !== undefined ? { imageUrl: m.imageUrl } : {})
    }));
    const extraMarkers = tiledExtras.length > 0 ? tiledExtras : jsonExtras;

    const baseRadius =
      def.interactionRadius && def.interactionRadius > 0
        ? def.interactionRadius
        : DEFAULT_INTERACTION_RADIUS;

    if (match) {
      return {
        ...def,
        position: { ...match.position },
        radius: match.radius ?? baseRadius,
        extraMarkers,
        source: 'tiled'
      };
    }

    return {
      ...def,
      position: {
        x: Math.round(def.fallbackPosition.x),
        y: Math.round(def.fallbackPosition.y)
      },
      radius: baseRadius,
      extraMarkers,
      source: 'fallback'
    };
  });
}
