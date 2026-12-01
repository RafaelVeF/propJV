import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTourPoints } from '../../client/src/game/tour/tourLoader.js';
import { TourManager } from '../../client/src/game/tour/TourManager.js';
import {
  extractWallColliders,
  findSafeArrivalPosition,
  stepTourPlayerPosition
} from '../../client/src/game/tour/localPhysics.js';
import type { TourDataset } from '../../client/src/game/tour/tourTypes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TOUR_JSON_PATH = path.resolve(__dirname, '../../client/src/data/tourPoints.json');
const MAP_TMJ_PATH = path.resolve(__dirname, '../../client/public/assets/maps/map_01_32p.tmj');

function loadDataset(): TourDataset {
  return JSON.parse(fs.readFileSync(TOUR_JSON_PATH, 'utf8')) as TourDataset;
}

describe('Visite Guidée JPO (tourPoints.json, tourLoader, TourManager, localPhysics)', () => {
  it('1. tourPoints.json contient les 8 zones attendues (7 obligatoires + 1 optionnelle) et la salle serveur est placée à l\'extérieur', () => {
    const dataset = loadDataset();
    assert.equal(dataset.points.length, 8);

    const required = dataset.points.filter((p) => !p.optional);
    const optional = dataset.points.filter((p) => p.optional);
    assert.equal(required.length, 7);
    assert.equal(optional.length, 1);
    assert.equal(optional[0].id, 'restrooms');

    for (const p of dataset.points) {
      assert.ok(p.id && p.title && p.category && p.categoryAccent && p.description && p.tiledObjectName);
      assert.ok(p.description.split('\n').length <= 3, `texte factuel court (<= 3 phrases/lignes) pour ${p.id}`);
      assert.equal('funFact' in p, false, `aucune anecdote inventée pour ${p.id}`);
    }

    assert.ok(dataset.meta.welcomeHint.trim().length > 0);
    assert.ok(Array.isArray(dataset.meta.programHighlights) && dataset.meta.programHighlights.length >= 3);
    assert.equal(dataset.meta.departmentUrl, 'https://iut-amiens.u-picardie.fr/');
    assert.equal(
      dataset.meta.departmentLinkLabel,
      "Site du département Informatique — IUT d'Amiens"
    );
    assert.equal('parcoursupUrl' in dataset.meta, false, 'lien Parcoursup remplacé par IUT Amiens');

    // Server2 dans map_01_32p.tmj occupe y = 23..355 (mur sud à y = 352..384) :
    // le POI server_room doit se trouver dans le couloir extérieur (y > 400).
    const serverPoi = dataset.points.find((p) => p.id === 'server_room')!;
    assert.ok(serverPoi, 'server_room présent');
    assert.ok(serverPoi.fallbackPosition.y >= 416, 'trigger salle serveur placé dans le couloir extérieur');

    // Un seul POI principal Salles de TP regroupant TP 1 à TP 10
    const tpPoi = dataset.points.find((p) => p.id === 'tp_rooms')!;
    assert.equal(tpPoi.markerLabel, 'TP 1');
    assert.deepEqual(
      tpPoi.extraMarkers?.map((m) => m.label),
      ['TP 2', 'TP 3', 'TP 4', 'TP 5', 'TP 6', 'TP 7', 'TP 8', 'TP 9', 'TP 10']
    );

    // Bureaux des professeurs : 1 principal + 2 extraMarkers dont le bureau Resp. BUT2 / BUT3 avec titre & description dédiés
    const teachersPoi = dataset.points.find((p) => p.id === 'teachers_offices')!;
    assert.equal(teachersPoi.extraMarkers?.length, 2);
    assert.equal(teachersPoi.extraMarkers?.[0].label, 'Bureaux des professeurs');
    assert.equal(teachersPoi.extraMarkers?.[1].label, 'Bureaux des professeurs — Resp. BUT2 / BUT3');
    assert.equal(
      teachersPoi.extraMarkers?.[1].title,
      'Bureau des professeurs (Responsables BUT2 & BUT3)'
    );
    assert.equal(
      teachersPoi.extraMarkers?.[1].description,
      'Bureau de M. Loge, responsable des BUT3, et de M. Brassart, responsable des BUT2.'
    );

    // Deux emplacements Sanitaires (Nord-Est + Milieu-Gauche Toilette1)
    const restroomsPoi = dataset.points.find((p) => p.id === 'restrooms')!;
    assert.equal(restroomsPoi.extraMarkers?.length, 1);
    assert.equal(restroomsPoi.extraMarkers?.[0].label, 'Sanitaires');
    assert.equal(restroomsPoi.extraMarkers?.[0].imageUrl, '/assets/iut/toilette.jpg');

    // Photos réelles associées aux POI demandés + 2 photoSpots hors progression
    assert.equal(dataset.points.find((p) => p.id === 'exam_room')?.imageUrl, '/assets/iut/salle_examen.jpg');
    assert.equal(dataset.points.find((p) => p.id === 'workspace')?.imageUrl, '/assets/iut/coin_travail.jpg');
    assert.equal(teachersPoi.imageUrl, '/assets/iut/couloir_prof.jpg');
    assert.equal(dataset.photoSpots?.length, 2);
    assert.deepEqual(
      dataset.photoSpots?.map((s) => s.imageUrl),
      ['/assets/iut/couloir_tp.jpg', '/assets/iut/escalier_bc.jpg']
    );

    // Espace de travail placé dans la zone ouverte juste au-dessus du point 3 (TP 1)
    const workspacePoi = dataset.points.find((p) => p.id === 'workspace')!;
    assert.ok(workspacePoi.fallbackPosition.x >= 2400 && workspacePoi.fallbackPosition.y < tpPoi.fallbackPosition.y);
  });

  it('2. resolveTourPoints utilise fallbackPosition quand le calque TourPoints est absent, et surcharge depuis Tiled quand présent', () => {
    const dataset = loadDataset();
    const mapWithoutTourLayer = JSON.parse(fs.readFileSync(MAP_TMJ_PATH, 'utf8'));
    const fallbackResolved = resolveTourPoints(dataset.points, mapWithoutTourLayer);

    assert.equal(fallbackResolved.length, 8);
    assert.ok(fallbackResolved.every((p) => p.source === 'fallback'));
    assert.deepEqual(fallbackResolved.map((p) => p.order), [1, 2, 3, 4, 5, 6, 7, 8]);

    // Simulation d'une couche Tiled TourPoints dans un groupe avec décalage
    const mapWithTourLayer = {
      layers: [
        {
          name: 'JPO',
          type: 'group',
          offsetx: 10,
          offsety: 20,
          layers: [
            {
              name: 'TourPoints',
              type: 'objectgroup',
              objects: [
                {
                  name: 'poi_secretariat',
                  x: 500,
                  y: 600,
                  width: 20,
                  height: 10,
                  properties: [{ name: 'radius', value: 110 }]
                },
                {
                  name: 'TP_Nord',
                  x: 3100,
                  y: 120,
                  properties: [{ name: 'poiId', value: 'tp_rooms' }]
                }
              ]
            }
          ]
        }
      ]
    };

    const hybridResolved = resolveTourPoints(dataset.points, mapWithTourLayer);
    const sec = hybridResolved.find((p) => p.id === 'secretariat')!;
    assert.equal(sec.source, 'tiled');
    assert.deepEqual(sec.position, { x: 520, y: 625 });
    assert.equal(sec.radius, 110);

    const tp = hybridResolved.find((p) => p.id === 'tp_rooms')!;
    assert.equal(tp.extraMarkers.length, 1);
    assert.deepEqual(tp.extraMarkers[0], { x: 3110, y: 140, label: 'TP_Nord' });

    const others = hybridResolved.filter((p) => p.id !== 'secretariat');
    assert.ok(others.every((p) => p.source === 'fallback'));
  });

  it('3. TourManager calcule la progression obligatoire, ignore les optionnels pour la complétion et émet onTourCompleted à la fermeture du 7e POI', () => {
    const dataset = loadDataset();
    const resolved = resolveTourPoints(dataset.points);
    let completedCalls = 0;
    const openedHistory: Array<{ id: string; isFirstVisit: boolean }> = [];

    const manager = new TourManager(resolved, {
      onPointOpened: (point, _snapshot, isFirstVisit) => {
        openedHistory.push({ id: point.id, isFirstVisit });
      },
      onTourCompleted: () => {
        completedCalls += 1;
      }
    });

    assert.equal(manager.getSnapshot().visitedRequiredCount, 0);
    assert.equal(manager.getSnapshot().totalRequiredCount, 7);
    assert.equal(manager.getSnapshot().nextPoint?.id, 'secretariat');

    // Visiter l'étape optionnelle ne fait pas avancer le compteur principal X / 7
    manager.openPoint('restrooms');
    manager.closeActivePoint();
    assert.equal(manager.getSnapshot().visitedRequiredCount, 0);
    assert.equal(manager.getSnapshot().visitedOptionalCount, 1);
    assert.equal(manager.getSnapshot().isCompleted, false);

    // Visite des 6 premières étapes obligatoires
    const requiredIds = resolved.filter((p) => !p.optional).map((p) => p.id);
    for (const id of requiredIds.slice(0, 6)) {
      manager.openPoint(id);
      manager.closeActivePoint();
    }
    assert.equal(manager.getSnapshot().visitedRequiredCount, 6);
    assert.equal(manager.getSnapshot().nextPoint?.id, requiredIds[6]);
    assert.equal(completedCalls, 0);

    // Ouverture de la 7e étape : complétée, mais le bilan attend la fermeture de la bulle en cours
    manager.openPoint(requiredIds[6]);
    assert.equal(manager.getSnapshot().visitedRequiredCount, 7);
    assert.equal(manager.getSnapshot().isCompleted, true);
    assert.equal(manager.getSnapshot().nextPoint, null);
    assert.equal(completedCalls, 0);

    manager.closeActivePoint();
    assert.equal(completedCalls, 1, 'onTourCompleted déclenché une seule fois à la fermeture');

    // Rouvrir un point déjà visité ne redéclenche pas onTourCompleted et signale isFirstVisit = false
    manager.openPoint('secretariat');
    manager.closeActivePoint();
    assert.equal(completedCalls, 1);

    const secOpens = openedHistory.filter((entry) => entry.id === 'secretariat');
    assert.deepEqual(
      secOpens.map((e) => e.isFirstVisit),
      [true, false],
      'isFirstVisit vrai uniquement à la première découverte'
    );

    // Reset remet tout à zéro
    manager.reset();
    assert.equal(manager.getSnapshot().visitedRequiredCount, 0);
    assert.equal(manager.getSnapshot().isCompleted, false);
    manager.destroy();
  });

  it('4. localPhysics bloque les murs Tiled et valide toutes les positions du circuit', () => {
    const dataset = loadDataset();
    const rawMap = JSON.parse(fs.readFileSync(MAP_TMJ_PATH, 'utf8'));
    const walls = extractWallColliders(rawMap);
    const mapW = rawMap.width * rawMap.tilewidth;
    const mapH = rawMap.height * rawMap.tileheight;

    assert.ok(walls.length > 1000);

    const resolved = resolveTourPoints(dataset.points, rawMap);
    for (const p of resolved) {
      const safe = findSafeArrivalPosition(
        p.position.x,
        p.position.y,
        mapW,
        mapH,
        walls,
        []
      );
      assert.deepEqual(safe, p.position, `position du POI accessible et hors mur pour ${p.id}`);

      for (const extra of p.extraMarkers) {
        const safeExtra = findSafeArrivalPosition(extra.x, extra.y, mapW, mapH, walls, []);
        assert.deepEqual(
          safeExtra,
          { x: extra.x, y: extra.y },
          `extraMarker accessible et hors mur pour ${p.id} (${extra.label ?? '?'})`
        );
      }
    }

    for (const spot of dataset.photoSpots ?? []) {
      const safeSpot = findSafeArrivalPosition(
        spot.position.x,
        spot.position.y,
        mapW,
        mapH,
        walls,
        []
      );
      assert.deepEqual(
        safeSpot,
        spot.position,
        `photoSpot accessible et hors mur pour ${spot.id}`
      );
    }

    // Déplacement contre un mur artificiel
    const pos = { x: 100, y: 100 };
    const blockingWall = [{ x: 112, y: 60, width: 32, height: 80 }];
    stepTourPlayerPosition(pos, 1, 0, 0.2, 1000, 1000, blockingWall, []);
    assert.equal(pos.x, 100, 'bloqué sur X par le mur');
  });
});
