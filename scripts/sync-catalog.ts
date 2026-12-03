import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PROPS,
  MAP_ASSETS_DIR,
  OFFICIAL_MAPS,
  parseDecorLayout,
  type OfficialMapSize,
  type PropDefinition,
  type TiledMapLike
} from '../packages/shared/src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(REPO_ROOT, 'apps', 'client', 'public');
const MAPS_DIR = path.join(PUBLIC_DIR, 'assets', 'maps');
const SEED_SQL_PATH = path.join(REPO_ROOT, 'database', 'sql', 'seed.sql');
const OUTPUT_SQL_PATH = path.join(REPO_ROOT, 'database', 'sql', 'catalog_sync.sql');

const INTERNAL_NAME_PATTERN = /^[a-z0-9_]{1,100}$/;

const BASE_PROP_ENGLISH_LABELS: Record<string, string> = {
  prop_wall_painting: 'Wall Painting',
  prop_chair: 'Chair',
  prop_desk: 'Desk',
  prop_bag: 'Backpack',
  prop_can: 'Soda Can',
  prop_vending_machine: 'Vending Machine'
};

const ROUND_DURATION_BY_SIZE: Record<OfficialMapSize, number> = {
  small: 180,
  medium: 240,
  large: 360
};

interface MapSyncEntry {
  internalName: string;
  assetPath: string;
  hidingTime: number;
  roundDuration: number;
  labelEn: string;
  labelFr: string;
  propInternalNames: string[];
}

interface PropSyncEntry {
  internalName: string;
  health: number;
  assetPath: string;
  width: number;
  height: number;
  hitboxRadius: number;
  labelEn: string;
  labelFr: string;
  allVariantAssetPaths: string[];
}

function sqlString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

function readNumericTiledProp(
  properties: Array<{ name?: string; value?: unknown }> | undefined,
  propName: string,
  fallback: number
): number {
  const found = properties?.find((p) => p.name?.toLowerCase() === propName.toLowerCase());
  const parsed = Number(found?.value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : fallback;
}

function assetExistsOnDisk(assetPath: string): boolean {
  if (!assetPath.startsWith('/assets/')) return false;
  const diskPath = path.join(PUBLIC_DIR, ...assetPath.slice(1).split('/'));
  return fs.existsSync(diskPath) && fs.statSync(diskPath).isFile();
}

function validateSeedSqlAssets(errors: string[]): void {
  if (!fs.existsSync(SEED_SQL_PATH)) {
    errors.push(`Fichier référentiel introuvable : ${SEED_SQL_PATH}`);
    return;
  }

  const seedContent = fs.readFileSync(SEED_SQL_PATH, 'utf8');

  // 1. Vérification des icônes SVG de tous les succès déclarés dans seed.sql
  const achMatches = seedContent.matchAll(/\(\s*'(ach_[a-z0-9_]+)'\s*,/g);
  const seenAchievements = new Set<string>();
  for (const match of achMatches) {
    const achName = match[1];
    seenAchievements.add(achName);
    const svgAssetPath = `/assets/achievements/${achName}.svg`;
    if (!assetExistsOnDisk(svgAssetPath)) {
      errors.push(`[seed.sql][achievements] Icône SVG manquante pour "${achName}" : ${svgAssetPath}`);
    }
  }
  if (seenAchievements.size === 0) {
    errors.push('[seed.sql] Aucun succès (ach_*) détecté dans seed.sql.');
  }

  // 2. Vérification de tous les chemins '/assets/...' référencés dans seed.sql (taunts, weapons, seeker_classes)
  const assetMatches = seedContent.matchAll(/'(\/assets\/[^']+)'/g);
  const seenAssets = new Set<string>();
  for (const match of assetMatches) {
    const assetPath = match[1];
    seenAssets.add(assetPath);
    if (!assetExistsOnDisk(assetPath)) {
      errors.push(`[seed.sql] Asset référencé introuvable sur disque : ${assetPath}`);
    }
  }
  if (seenAssets.size === 0) {
    errors.push('[seed.sql] Aucun chemin /assets/... détecté dans seed.sql.');
  }
}

export function buildCatalogSync(): { sql: string; errors: string[]; mapsCount: number; propsCount: number } {
  const errors: string[] = [];

  validateSeedSqlAssets(errors);

  if (!fs.existsSync(MAPS_DIR)) {
    errors.push(`Dossier des cartes introuvable : ${MAPS_DIR}`);
    return { sql: '', errors, mapsCount: 0, propsCount: 0 };
  }

  const tmjFiles = fs
    .readdirSync(MAPS_DIR)
    .filter((f) => f.toLowerCase().endsWith('.tmj'))
    .sort((a, b) => a.localeCompare(b));

  if (tmjFiles.length === 0) {
    errors.push(`Aucune carte .tmj trouvée dans ${MAPS_DIR}`);
  }

  const maps: MapSyncEntry[] = [];
  const propsByName = new Map<string, PropSyncEntry>();

  const registerProp = (prop: PropDefinition): void => {
    if (prop.internalName === 'prop_human') return;

    if (!INTERNAL_NAME_PATTERN.test(prop.internalName)) {
      errors.push(
        `[props] internal_name invalide "${prop.internalName}" (attendu: [a-z0-9_], <= 100 caractères)`
      );
    }

    const variantPaths = (prop.variants ?? []).map((v) => v.assetPath).filter(Boolean);
    const allPaths = Array.from(new Set([prop.assetPath, ...variantPaths].filter(Boolean)));

    if (!prop.assetPath) {
      errors.push(`[props] "${prop.internalName}" n'a aucun asset_path principal.`);
    }

    const existing = propsByName.get(prop.internalName);
    if (!existing) {
      propsByName.set(prop.internalName, {
        internalName: prop.internalName,
        health: Math.max(1, Math.round(prop.health)),
        assetPath: prop.assetPath,
        width: Math.max(1, Math.round(prop.width)),
        height: Math.max(1, Math.round(prop.height)),
        hitboxRadius: Math.max(1, Math.round(prop.hitboxRadius)),
        labelEn: BASE_PROP_ENGLISH_LABELS[prop.internalName] ?? prop.displayName,
        labelFr: prop.displayName,
        allVariantAssetPaths: allPaths
      });
    } else {
      for (const p of allPaths) {
        if (!existing.allVariantAssetPaths.includes(p)) {
          existing.allVariantAssetPaths.push(p);
        }
      }
    }
  };

  // Enregistrement initial des DEFAULT_PROPS (hors prop_human)
  for (const baseProp of DEFAULT_PROPS) {
    registerProp(baseProp);
  }

  // Chargement unique par fichier Tiled référencé par les 4 cartes officielles
  const parsedTmjCache = new Map<
    string,
    { hidingTime: number; propInternalNames: string[] }
  >();

  for (const officialMap of OFFICIAL_MAPS) {
    if (!INTERNAL_NAME_PATTERN.test(officialMap.internalName)) {
      errors.push(
        `[maps] Nom de carte invalide "${officialMap.internalName}" (attendu: [a-z0-9_], <= 100 caractères)`
      );
    }

    const fileName = `${officialMap.mapId}.tmj`;
    const assetPath = `${MAP_ASSETS_DIR}${fileName}`;
    if (!assetExistsOnDisk(assetPath)) {
      errors.push(`[maps] Fichier carte introuvable : ${assetPath}`);
      continue;
    }

    let parsed = parsedTmjCache.get(officialMap.mapId);
    if (!parsed) {
      const diskPath = path.join(MAPS_DIR, fileName);
      const rawJson = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as TiledMapLike & {
        properties?: Array<{ name?: string; value?: unknown }>;
      };
      const layout = parseDecorLayout(rawJson, MAP_ASSETS_DIR);

      for (const prop of layout.catalog.props) {
        registerProp(prop);
      }

      const hidingTime = readNumericTiledProp(rawJson.properties, 'hiding_time', 30);
      const mapPropNames = Array.from(
        new Set(
          layout.catalog.transformable
            .filter((p) => p.internalName !== 'prop_human')
            .map((p) => p.internalName)
            .sort((a, b) => a.localeCompare(b))
        )
      );

      parsed = { hidingTime, propInternalNames: mapPropNames };
      parsedTmjCache.set(officialMap.mapId, parsed);
    }

    maps.push({
      internalName: officialMap.internalName,
      assetPath,
      hidingTime: parsed.hidingTime,
      roundDuration: ROUND_DURATION_BY_SIZE[officialMap.size],
      labelEn: officialMap.labels.en,
      labelFr: officialMap.labels.fr,
      propInternalNames: parsed.propInternalNames
    });
  }

  // Vérification sur disque de toutes les images de props et de leurs variantes
  const baseOrder = new Map(DEFAULT_PROPS.map((p, idx) => [p.internalName, idx]));
  const sortedProps = Array.from(propsByName.values()).sort((a, b) => {
    const rankA = baseOrder.get(a.internalName) ?? 10_000;
    const rankB = baseOrder.get(b.internalName) ?? 10_000;
    if (rankA !== rankB) return rankA - rankB;
    return a.internalName.localeCompare(b.internalName);
  });

  for (const prop of sortedProps) {
    for (const imgPath of prop.allVariantAssetPaths) {
      if (!assetExistsOnDisk(imgPath)) {
        errors.push(`[props] Asset manquant pour "${prop.internalName}" : ${imgPath}`);
      }
    }
  }

  // Construction déterministe de database/sql/catalog_sync.sql
  const lines: string[] = [
    '-- ============================================================================',
    '-- FICHIER GÉNÉRÉ AUTOMATIQUEMENT PAR `pnpm sync:catalog` (scripts/sync-catalog.ts)',
    '-- NE PAS MODIFIER MANUELLEMENT : relancer `pnpm sync:catalog` après toute édition Tiled.',
    '-- Idempotent (ON DUPLICATE KEY UPDATE / INSERT IGNORE) — aucun DELETE ni TRUNCATE.',
    '-- Compatible MySQL 8+ et TiDB Cloud. Prérequis : exécuter schema.sql puis seed.sql avant.',
    '-- ============================================================================',
    '',
    'SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;',
    ''
  ];

  // 1. Maps
  lines.push('-- 1. Synchronisation des cartes (maps)');
  lines.push('INSERT INTO maps (internal_name, hiding_time, round_duration, asset_path) VALUES');
  lines.push(
    maps
      .map(
        (m) =>
          `(${sqlString(m.internalName)}, ${m.hidingTime}, ${m.roundDuration}, ${sqlString(m.assetPath)})`
      )
      .join(',\n')
  );
  lines.push('ON DUPLICATE KEY UPDATE');
  lines.push('    hiding_time = VALUES(hiding_time),');
  lines.push('    round_duration = VALUES(round_duration),');
  lines.push('    asset_path = VALUES(asset_path);');
  lines.push('');

  // 2. Maps translations
  lines.push('-- 2. Libellés officiels des 4 cartes (maps_translations)');
  lines.push('INSERT INTO maps_translations (map_id, language_id, display_name)');
  lines.push('SELECT m.map_id, l.language_id, v.display_name');
  lines.push('FROM (');
  const mapTransUnions: string[] = [];
  maps.forEach((m, idx) => {
    const prefixEn = idx === 0 ? '    SELECT ' : '    UNION ALL SELECT ';
    mapTransUnions.push(
      `${prefixEn}${sqlString(m.internalName)}${idx === 0 ? ' AS internal_name' : ''}, 'en'${idx === 0 ? ' AS lang_code' : ''}, ${sqlString(m.labelEn)}${idx === 0 ? ' AS display_name' : ''}`
    );
    mapTransUnions.push(
      `    UNION ALL SELECT ${sqlString(m.internalName)}, 'fr', ${sqlString(m.labelFr)}`
    );
  });
  lines.push(mapTransUnions.join('\n'));
  lines.push(') AS v');
  lines.push('INNER JOIN maps m ON m.internal_name = v.internal_name');
  lines.push('INNER JOIN languages l ON l.language_code = v.lang_code');
  lines.push('ON DUPLICATE KEY UPDATE');
  lines.push('    display_name = VALUES(display_name);');
  lines.push('');

  // 3. Props
  lines.push('-- 3. Synchronisation du catalogue des props (DEFAULT_PROPS + familles Tiled)');
  lines.push('INSERT INTO props (internal_name, health, asset_path, width, height, hitbox_radius) VALUES');
  lines.push(
    sortedProps
      .map(
        (p) =>
          `(${sqlString(p.internalName)}, ${p.health}, ${sqlString(p.assetPath)}, ${p.width}, ${p.height}, ${p.hitboxRadius})`
      )
      .join(',\n')
  );
  lines.push('ON DUPLICATE KEY UPDATE');
  lines.push('    health = VALUES(health),');
  lines.push('    asset_path = VALUES(asset_path),');
  lines.push('    width = VALUES(width),');
  lines.push('    height = VALUES(height),');
  lines.push('    hitbox_radius = VALUES(hitbox_radius);');
  lines.push('');

  // 4. Props translations
  lines.push('-- 4. Libellés par défaut des props (props_translations)');
  lines.push('INSERT IGNORE INTO props_translations (prop_id, language_id, display_name)');
  lines.push('SELECT p.prop_id, l.language_id, v.display_name');
  lines.push('FROM (');
  const propTransUnions: string[] = [];
  sortedProps.forEach((p, idx) => {
    const prefixEn = idx === 0 ? '    SELECT ' : '    UNION ALL SELECT ';
    propTransUnions.push(
      `${prefixEn}${sqlString(p.internalName)}${idx === 0 ? ' AS internal_name' : ''}, 'en'${idx === 0 ? ' AS lang_code' : ''}, ${sqlString(p.labelEn)}${idx === 0 ? ' AS display_name' : ''}`
    );
    propTransUnions.push(
      `    UNION ALL SELECT ${sqlString(p.internalName)}, 'fr', ${sqlString(p.labelFr)}`
    );
  });
  lines.push(propTransUnions.join('\n'));
  lines.push(') AS v');
  lines.push('INNER JOIN props p ON p.internal_name = v.internal_name');
  lines.push('INNER JOIN languages l ON l.language_code = v.lang_code;');
  lines.push('');

  // 5. Maps <-> Props
  const mapPropPairs: Array<{ mapName: string; propName: string }> = [];
  for (const m of maps) {
    for (const propName of m.propInternalNames) {
      mapPropPairs.push({ mapName: m.internalName, propName });
    }
  }

  lines.push('-- 5. Association des props transformables par carte (maps_props)');
  lines.push('INSERT IGNORE INTO maps_props (prop_id, map_id)');
  lines.push('SELECT p.prop_id, m.map_id');
  lines.push('FROM (');
  lines.push(
    mapPropPairs
      .map((pair, idx) =>
        idx === 0
          ? `    SELECT ${sqlString(pair.mapName)} AS map_name, ${sqlString(pair.propName)} AS prop_name`
          : `    UNION ALL SELECT ${sqlString(pair.mapName)}, ${sqlString(pair.propName)}`
      )
      .join('\n')
  );
  lines.push(') AS v');
  lines.push('INNER JOIN props p ON p.internal_name = v.prop_name');
  lines.push('INNER JOIN maps m ON m.internal_name = v.map_name;');
  lines.push('');

  return {
    sql: lines.join('\n'),
    errors,
    mapsCount: maps.length,
    propsCount: sortedProps.length
  };
}

function main(): void {
  const isCheckMode = process.argv.includes('--check');
  const { sql, errors, mapsCount, propsCount } = buildCatalogSync();

  if (errors.length > 0) {
    console.error('[sync:catalog] Échec de validation des assets / identifiants :');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const normalizeLf = (s: string) => s.replace(/\r\n/g, '\n');

  if (isCheckMode) {
    if (!fs.existsSync(OUTPUT_SQL_PATH)) {
      console.error(
        `[sync:catalog:check] Fichier manquant : ${OUTPUT_SQL_PATH}. Exécutez "pnpm sync:catalog".`
      );
      process.exit(1);
    }
    const currentSql = normalizeLf(fs.readFileSync(OUTPUT_SQL_PATH, 'utf8'));
    if (currentSql !== normalizeLf(sql)) {
      console.error(
        '[sync:catalog:check] database/sql/catalog_sync.sql n\'est pas à jour avec les cartes Tiled / DEFAULT_PROPS. Exécutez "pnpm sync:catalog".'
      );
      process.exit(1);
    }
    console.log(
      `[sync:catalog:check] OK — ${mapsCount} carte(s), ${propsCount} prop(s) et tous les assets du référentiel sont valides et synchronisés.`
    );
    return;
  }

  fs.mkdirSync(path.dirname(OUTPUT_SQL_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_SQL_PATH, normalizeLf(sql), 'utf8');
  console.log(
    `[sync:catalog] Généré ${path.relative(REPO_ROOT, OUTPUT_SQL_PATH)} (${mapsCount} carte(s), ${propsCount} prop(s)).`
  );
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === __filename) {
  main();
}
