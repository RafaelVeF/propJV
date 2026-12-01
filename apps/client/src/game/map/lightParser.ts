export type LightKind = 'lamp' | 'window';
export type WindowDir = 'north' | 'south' | 'east' | 'west';

export interface LightSource {
    id: string;
    kind: LightKind;
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
    color: { r: number; g: number; b: number };
    intensity: number;
    dir?: WindowDir;
}

export interface LightWallGrid {
    width: number;
    height: number;
    tileW: number;
    tileH: number;
    /** 1 = mur bloquant, 0 = libre */
    solid: Uint8Array;
}

export interface LightBlocker {
    x: number;
    y: number;
    width: number;
    height: number;
}

const DEFAULT_LAMP = {
    radius: 175,
    color: { r: 255, g: 198, b: 120 }, // Doré chaleureux
    intensity: 0.95
};

const DEFAULT_WINDOW = {
    radius: 165,
    color: { r: 215, g: 236, b: 255 }, // Lumière naturelle du jour
    intensity: 0.85
};

function getTiledProp(obj: any, name: string): any {
    if (!Array.isArray(obj?.properties)) return undefined;
    return obj.properties.find((p: any) => p.name?.toLowerCase() === name.toLowerCase())?.value;
}

function parseHexColor(hex: unknown): { r: number; g: number; b: number } | null {
    if (typeof hex !== 'string') return null;
    const clean = hex.replace('#', '');
    const rgb = clean.length === 8 ? clean.slice(2) : clean;
    if (rgb.length !== 6) return null;
    const num = parseInt(rgb, 16);
    if (Number.isNaN(num)) return null;
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function inferKind(rawType: string | undefined): LightKind {
    const s = (rawType ?? '').toLowerCase();
    if (s.includes('window') || s.includes('fenetre') || s.includes('fenêtre')) return 'window';
    return 'lamp';
}

/** Extrait les sources lumineuses du calque d'objets LIGHT */
export function parseLightSources(mapData: any): LightSource[] {
    if (!mapData || !Array.isArray(mapData.layers)) return [];

    const sources: LightSource[] = [];
    const tileW = mapData.tilewidth ?? 32;
    const tileH = mapData.tileheight ?? 32;

    for (const layer of mapData.layers) {
        if (layer.type !== 'objectgroup' || !(layer.name ?? '').toLowerCase().startsWith('light')) continue;
        if (!Array.isArray(layer.objects)) continue;

        for (const obj of layer.objects) {
            const rawType = obj.class ?? obj.type ?? getTiledProp(obj, 'kind') ?? obj.name;
            if (isBlockerType(rawType)) continue;
            const kind = inferKind(rawType);
            const defaults = kind === 'window' ? DEFAULT_WINDOW : DEFAULT_LAMP;

            const w = obj.width > 0 ? obj.width : tileW;
            const h = obj.height > 0 ? obj.height : tileH;
            const x = obj.width > 0 ? obj.x + w / 2 : obj.x;
            const y = obj.gid ? obj.y - h / 2 : (obj.height > 0 ? obj.y + h / 2 : obj.y);

            const customRadius = Number(getTiledProp(obj, 'radius'));
            const customIntensity = Number(getTiledProp(obj, 'intensity'));
            const customColor = parseHexColor(getTiledProp(obj, 'color'));
            const rawDir = String(getTiledProp(obj, 'dir') ?? '').toLowerCase();
            const customDir: WindowDir | undefined =
                rawDir === 'north' || rawDir === 'south' || rawDir === 'east' || rawDir === 'west'
                    ? rawDir
                    : undefined;

            sources.push({
                id: `light_${obj.id ?? sources.length}`,
                kind,
                x,
                y,
                width: w,
                height: h,
                radius: customRadius > 0 ? customRadius : defaults.radius,
                color: customColor ?? defaults.color,
                intensity: customIntensity > 0 ? customIntensity : defaults.intensity,
                dir: customDir
            });
        }
    }

    return sources;
}

/** Construit la grille des murs bloquants depuis le calque Collision */
export function buildLightWallGrid(mapData: any): LightWallGrid | null {
    if (!mapData || !Array.isArray(mapData.layers)) return null;
    const layer = mapData.layers.find((l: any) => l.type === 'tilelayer' && l.name === 'Collision');
    if (!layer || !Array.isArray(layer.data)) return null;

    const width = layer.width ?? mapData.width;
    const height = layer.height ?? mapData.height;
    const solid = new Uint8Array(layer.data.length);
    for (let i = 0; i < layer.data.length; i++) {
        solid[i] = layer.data[i] !== 0 ? 1 : 0;
    }

    return {
        width,
        height,
        tileW: mapData.tilewidth ?? 32,
        tileH: mapData.tileheight ?? 32,
        solid
    };
}

function isBlockerType(rawType: string | undefined): boolean {
    const s = (rawType ?? '').toLowerCase();
    return s.includes('anti_light') || s.includes('antilight') || s.includes('blocker');
}

/** Extrait les rectangles "anti_light" du calque LIGHT (ou d'un calque dédié anti_light) */
export function parseLightBlockers(mapData: any): LightBlocker[] {
    if (!mapData || !Array.isArray(mapData.layers)) return [];

    const blockers: LightBlocker[] = [];
    for (const layer of mapData.layers) {
        const name = (layer.name ?? '').toLowerCase();
        if (layer.type !== 'objectgroup' || (!name.startsWith('light') && !name.includes('anti_light'))) continue;
        if (!Array.isArray(layer.objects)) continue;

        for (const obj of layer.objects) {
            const rawType = obj.class ?? obj.type ?? getTiledProp(obj, 'kind') ?? obj.name;
            if (!isBlockerType(rawType) && !name.includes('anti_light')) continue;
            if (obj.width > 0 && obj.height > 0) {
                blockers.push({ x: obj.x, y: obj.y, width: obj.width, height: obj.height });
            }
        }
    }
    return blockers;
}