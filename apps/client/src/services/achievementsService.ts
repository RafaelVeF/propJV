import type {
  AchievementsOverviewResponse,
  ClaimAchievementResponse,
  VisitAchievementsReportResponse
} from '@prop-hunt/shared';
import { createAuthFetch } from './authFetch';

export class AchievementsServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = 'AchievementsServiceError';
    this.status = status;
  }
}

const authFetch = createAuthFetch(
  'Vous devez être connecté pour accéder aux succès.',
  (message, status) => new AchievementsServiceError(message, status)
);

export async function fetchAchievementsOverview(): Promise<AchievementsOverviewResponse> {
  return authFetch<AchievementsOverviewResponse>('/api/achievements', { method: 'GET' });
}

export async function claimAchievementReward(achievementId: number): Promise<ClaimAchievementResponse> {
  return authFetch<ClaimAchievementResponse>(`/api/achievements/${achievementId}/claim`, {
    method: 'POST'
  });
}

/** Envoie les succès de la visite libre débloqués localement (identifiants de freeplayContent.json) */
export async function reportVisitAchievements(ids: string[]): Promise<VisitAchievementsReportResponse> {
  return authFetch<VisitAchievementsReportResponse>('/api/achievements/visit', {
    method: 'POST',
    body: JSON.stringify({ ids })
  });
}
