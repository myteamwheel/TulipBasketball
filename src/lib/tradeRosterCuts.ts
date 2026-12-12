export type CutPlayer = { id: string; name: string; position: string; starter: boolean; value: number | null };
export type ActiveTradeRoster = { active: number; ownedIds: string[]; players: CutPlayer[] };
export type TradeRosterContext = { limit: number; checkedAt: string; rosters: Record<string, ActiveTradeRoster> };
export type RosterTradeAsset = { id: string; assetType: "player" | "pick" };

export function rosterCutPlan(roster: ActiveTradeRoster, outgoing: RosterTradeAsset[], incoming: RosterTradeAsset[], limit: number) {
  const outgoingPlayers = new Set(outgoing.filter(asset => asset.assetType === "player").map(asset => asset.id));
  const incomingPlayers = new Set(incoming.filter(asset => asset.assetType === "player").map(asset => asset.id));
  const candidates = roster.players.filter(player => !outgoingPlayers.has(player.id) && !incomingPlayers.has(player.id));
  const afterTrade = roster.active - (roster.players.filter(player => outgoingPlayers.has(player.id)).length) + incomingPlayers.size;
  const required = Math.max(0, afterTrade - limit);
  const suggested = candidates
    .filter(player => !player.starter && player.value !== null)
    .sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity) || a.name.localeCompare(b.name))
    .slice(0, required).map(player => player.id);
  return { afterTrade, required, candidates, suggested };
}

export function selectedCutCost(plan: ReturnType<typeof rosterCutPlan>, selected: string[]) {
  const candidates = plan.candidates.filter(player => selected.includes(player.id));
  if (candidates.length !== plan.required || candidates.some(player => player.value === null)) return null;
  return candidates.reduce((sum, player) => sum + (player.value ?? 0), 0);
}


export function tradeEdgeVersusKeepingRoster(packageEdge: number, tradeCutCost: number | null, keepCutCost: number | null) {
  return tradeCutCost === null || keepCutCost === null ? null : packageEdge + keepCutCost - tradeCutCost;
}
