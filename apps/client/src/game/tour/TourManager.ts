import type {
  ResolvedTourPoint,
  TourManagerEvents,
  TourMarkerOverride,
  TourProgressSnapshot
} from './tourTypes.js';

export class TourManager {
  private points: ResolvedTourPoint[] = [];
  private readonly pointsById = new Map<string, ResolvedTourPoint>();
  private readonly visitedIds = new Set<string>();
  private activePointId: string | null = null;
  private completionEmitted = false;
  private cachedSnapshot: TourProgressSnapshot;
  private readonly listeners = new Set<TourManagerEvents>();

  constructor(initialPoints: readonly ResolvedTourPoint[] = [], events?: TourManagerEvents) {
    if (events) {
      this.listeners.add(events);
    }
    this.setPoints(initialPoints, false);
    this.cachedSnapshot = this.buildSnapshot();
  }

  public subscribe(events: TourManagerEvents): () => void {
    this.listeners.add(events);
    return () => {
      this.listeners.delete(events);
    };
  }

  public setPoints(nextPoints: readonly ResolvedTourPoint[], notify = true): void {
    this.points = [...nextPoints].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    this.pointsById.clear();
    for (const point of this.points) {
      this.pointsById.set(point.id, point);
    }
    if (this.activePointId && !this.pointsById.has(this.activePointId)) {
      this.activePointId = null;
    }
    this.cachedSnapshot = this.buildSnapshot();
    if (notify) {
      this.emitProgressChanged();
    }
  }

  public getPoints(): readonly ResolvedTourPoint[] {
    return this.points;
  }

  public getPointById(id: string): ResolvedTourPoint | undefined {
    return this.pointsById.get(id);
  }

  public isVisited(id: string): boolean {
    return this.visitedIds.has(id);
  }

  public getActivePoint(): ResolvedTourPoint | null {
    return this.activePointId ? (this.pointsById.get(this.activePointId) ?? null) : null;
  }

  public getSnapshot(): TourProgressSnapshot {
    return this.cachedSnapshot;
  }

  public openPoint(id: string, markerOverride?: TourMarkerOverride): ResolvedTourPoint | null {
    const point = this.pointsById.get(id);
    if (!point) return null;

    const isFirstVisit = !this.visitedIds.has(id);
    this.visitedIds.add(id);
    this.activePointId = id;
    this.cachedSnapshot = this.buildSnapshot();

    if (isFirstVisit) {
      this.emitProgressChanged();
    }

    for (const listener of this.listeners) {
      listener.onPointOpened?.(point, this.cachedSnapshot, isFirstVisit, markerOverride);
    }

    return point;
  }

  public closeActivePoint(): void {
    if (!this.activePointId) return;
    this.activePointId = null;
    this.cachedSnapshot = this.buildSnapshot();

    for (const listener of this.listeners) {
      listener.onPointClosed?.(this.cachedSnapshot);
    }

    if (this.cachedSnapshot.isCompleted && !this.completionEmitted) {
      this.completionEmitted = true;
      for (const listener of this.listeners) {
        listener.onTourCompleted?.(this.cachedSnapshot);
      }
    }
  }

  /** Lieux déjà découverts (progression rechargée) : pas de nouvelle annonce ni de bilan automatique */
  public restoreVisited(ids: readonly string[]): void {
    this.visitedIds.clear();
    for (const id of ids) {
      if (this.pointsById.has(id)) this.visitedIds.add(id);
    }
    this.activePointId = null;
    this.cachedSnapshot = this.buildSnapshot();
    this.completionEmitted = this.cachedSnapshot.isCompleted;
    this.emitProgressChanged();
  }

  public getVisitedIds(): string[] {
    return [...this.visitedIds];
  }

  public reset(): void {
    this.visitedIds.clear();
    this.activePointId = null;
    this.completionEmitted = false;
    this.cachedSnapshot = this.buildSnapshot();
    this.emitProgressChanged();
  }

  public destroy(): void {
    this.listeners.clear();
    this.activePointId = null;
  }

  private computeNextPoint(): ResolvedTourPoint | null {
    for (const point of this.points) {
      if (!point.optional && !this.visitedIds.has(point.id)) {
        return point;
      }
    }
    return null;
  }

  private buildSnapshot(): TourProgressSnapshot {
    let totalRequiredCount = 0;
    let visitedRequiredCount = 0;
    let totalOptionalCount = 0;
    let visitedOptionalCount = 0;

    for (const point of this.points) {
      if (point.optional) {
        totalOptionalCount += 1;
        if (this.visitedIds.has(point.id)) visitedOptionalCount += 1;
      } else {
        totalRequiredCount += 1;
        if (this.visitedIds.has(point.id)) visitedRequiredCount += 1;
      }
    }

    const isCompleted = totalRequiredCount > 0 && visitedRequiredCount >= totalRequiredCount;

    return {
      visitedIds: new Set(this.visitedIds),
      visitedRequiredCount,
      totalRequiredCount,
      visitedOptionalCount,
      totalOptionalCount,
      isCompleted,
      nextPoint: this.computeNextPoint(),
      activePoint: this.getActivePoint()
    };
  }

  private emitProgressChanged(): void {
    for (const listener of this.listeners) {
      listener.onProgressChanged?.(this.cachedSnapshot);
    }
  }
}
