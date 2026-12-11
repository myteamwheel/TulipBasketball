// Incoming players need an active spot; transferring IR/taxi eligibility is not assumed.
export function fitsRoster(current: number, outgoingActive: number, incomingPlayers: number, limit: number) {
  return current - outgoingActive + incomingPlayers <= limit;
}
export function boundedTradeFitScore(score: number) {
  if (!Number.isFinite(score)) return 1;
  return Math.max(1, Math.min(92, Math.round(score)));
}
type AssetEvidence = { isPick: boolean; age: number | null; position: string; hasProjection: boolean; value: number; needed: boolean };
export function windowMotive(window: string, incoming: AssetEvidence[], outgoingValue: number): string | null {
  const meaningful = incoming.filter(a => a.value >= outgoingValue * .35);
  if (window === "REBUILDER") {
    if (meaningful.some(a => a.isPick || (a.age !== null && a.age <= (a.position === "QB" ? 27 : a.position === "TE" ? 25 : 24)))) return "Rebuilding fit: receives meaningful young-player or draft-pick value.";
    return null;
  }
  if (window === "CONTENDER") {
    if (meaningful.some(a => !a.isPick && a.hasProjection && a.needed)) return "Contending fit: receives current weekly production at a position of need.";
    return null;
  }
  return meaningful.some(a => a.isPick || (a.hasProjection && a.needed)) ? "Balanced fit: receives draft flexibility or weekly production at a position of need." : null;
}


export function rosterCutsRequired(current: number, outgoingActive: number, incomingPlayers: number, limit: number): number | null {
  const postTrade = current - outgoingActive + incomingPlayers;
  if (postTrade <= limit) return 0;
  // A conditional offer can preserve or improve an existing overage.
  // A compliant roster must be able to absorb the deal as proposed.
  return current > limit && postTrade <= current ? postTrade - limit : null;
}

export function packageMotive(window: string, incoming: AssetEvidence[], outgoing: AssetEvidence[]): string | null {
  const outgoingValue = outgoing.reduce((total, asset) => total + asset.value, 0);
  const defaultMotive = windowMotive(window, incoming, outgoingValue);
  if (window === "REBUILDER") {
    const futureValue = incoming.filter(asset => asset.isPick || (asset.age !== null &&
      asset.age <= (asset.position === "QB" ? 27 : asset.position === "TE" ? 25 : 24)))
      .reduce((total, asset) => total + asset.value, 0);
    return futureValue >= outgoingValue * .55 ? defaultMotive : null;
  }
  if (defaultMotive) return defaultMotive;
  const outgoingWeekly = outgoing.filter(asset => asset.hasProjection && !asset.isPick);
  if (window === "CONTENDER" && incoming.some(asset => !asset.isPick && asset.hasProjection &&
    asset.value >= outgoingValue * .5 && outgoingWeekly.length === 0)) {
    return "Turns draft or development capital into a player with weekly production.";
  }
  if (window !== "CONTENDER" && incoming.some(asset => asset.isPick && asset.value >= outgoingValue * .25)) {
    return "Adds a meaningful draft pick to the return.";
  }
  return null;
}


export function preservesStartingQuarterbacks(available: number, outgoing: number, incoming: number): boolean {
  return outgoing === 0 || available - outgoing + incoming >= Math.min(2, available);
}
