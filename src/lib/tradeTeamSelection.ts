export function resolveTradeTeam(managers: { id: string }[], requested: string | undefined, defaultId: string): string {
  return requested && managers.some((manager) => manager.id === requested) ? requested : defaultId;
}

export function tradeFinderCacheKey(managerId: string): string {
  return `team-v1:${managerId}`;
}
