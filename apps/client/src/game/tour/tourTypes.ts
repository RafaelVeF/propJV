export interface TourCoordinates {
  x: number;
  y: number;
}

export type TourLabelPosition = 'top' | 'bottom' | 'left' | 'right';

export type TourCategoryAccent =
  | 'pedagogie'
  | 'administration'
  | 'infrastructure'
  | 'vie-etudiante'
  | 'commodites';

export interface TourExtraMarker {
  x: number;
  y: number;
  label?: string;
  title?: string;
  description?: string;
  imageUrl?: string | null;
}

export interface TourMarkerOverride {
  roomLabel?: string;
  title?: string;
  description?: string;
  imageUrl?: string | null;
}

export interface TourPhotoSpot {
  id: string;
  title: string;
  caption: string;
  imageUrl: string;
  position: TourCoordinates;
  interactionRadius?: number;
}

export interface TourPointDefinition {
  id: string;
  order: number;
  title: string;
  markerLabel?: string;
  category: string;
  categoryAccent: TourCategoryAccent;
  description: string;
  highlights?: string[];
  hours?: string | null;
  imageUrl?: string | null;
  optional: boolean;
  tiledObjectName: string;
  fallbackPosition: TourCoordinates;
  interactionRadius?: number;
  labelPosition?: TourLabelPosition;
  extraMarkers?: TourExtraMarker[];
}

export interface TourProgramHighlight {
  label: string;
  detail: string;
}

export interface TourMetadata {
  mapId: string;
  departmentTitle: string;
  welcomeHint: string;
  startSpawn: TourCoordinates;
  completionTitle: string;
  completionSummary: string;
  programHighlights: TourProgramHighlight[];
  departmentLinkLabel?: string | null;
  departmentUrl?: string | null;
}

export interface TourDataset {
  meta: TourMetadata;
  points: TourPointDefinition[];
  photoSpots?: TourPhotoSpot[];
}

export interface ResolvedTourPoint extends TourPointDefinition {
  position: TourCoordinates;
  radius: number;
  extraMarkers: TourExtraMarker[];
  source: 'tiled' | 'fallback';
}

export interface TourProgressSnapshot {
  visitedIds: ReadonlySet<string>;
  visitedRequiredCount: number;
  totalRequiredCount: number;
  visitedOptionalCount: number;
  totalOptionalCount: number;
  isCompleted: boolean;
  nextPoint: ResolvedTourPoint | null;
  activePoint: ResolvedTourPoint | null;
}

export interface TourManagerEvents {
  onProgressChanged?: (snapshot: TourProgressSnapshot) => void;
  onPointOpened?: (
    point: ResolvedTourPoint,
    snapshot: TourProgressSnapshot,
    isFirstVisit: boolean,
    markerOverride?: TourMarkerOverride
  ) => void;
  onPointClosed?: (snapshot: TourProgressSnapshot) => void;
  onTourCompleted?: (snapshot: TourProgressSnapshot) => void;
}
