export function resolveTradeTeam(managers: { id: string }[], requested: string | undefined, defaultId: string): string {
  return requested && managers.some((manager) => manager.id === requested) ? requested : defaultId;
}

export function tradeFinderCacheKey(managerId: string): string {
  return `team-v3:${managerId}`;
}


export function tradeSnapshotIsReusable(
  snapshot: { computedAt: number; marketAt: number; marketStale: boolean },
  { now, latestRefreshStartedAt, marketMaxAgeMs }: { now: number; latestRefreshStartedAt: number; marketMaxAgeMs: number },
) {
  const age = now - snapshot.computedAt;
  if (!Number.isFinite(age) || age < 0 || snapshot.computedAt < latestRefreshStartedAt) return false;
  if (snapshot.marketStale) return age < 120_000;
  const marketAge = now - snapshot.marketAt;
  return age < 24 * 3_600_000 && Number.isFinite(marketAge) && marketAge >= 0 && marketAge < marketMaxAgeMs;
}
