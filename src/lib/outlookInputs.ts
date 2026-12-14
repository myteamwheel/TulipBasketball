import type { SleeperRoster, SleeperMatchup } from "./sleeper";

export function readStandings(rosters: SleeperRoster[], ids: number[], regularWeeks: number) {
  if (rosters.length !== ids.length || !ids.length) return null;
  const byId = new Map(rosters.map(r => [r.roster_id, r.settings]));
  const records = new Map<number, { wins: number; losses: number; ties: number; points: number }>();
  const games = new Set<number>();
  let balance = 0;
  for (const id of ids) {
    const s = byId.get(id);
    if (!s || ![s.wins, s.losses, s.ties].every(n => Number.isInteger(n) && n >= 0) ||
        !Number.isFinite(s.fpts) || !Number.isFinite(s.fpts_decimal ?? 0)) return null;
    games.add(s.wins + s.losses + s.ties);
    balance += s.wins - s.losses;
    records.set(id, { wins: s.wins, losses: s.losses, ties: s.ties, points: s.fpts + (s.fpts_decimal ?? 0) / 100 });
  }
  const completed = [...games][0];
  if (balance || games.size !== 1 || completed > regularWeeks || records.size !== ids.length) return null;
  return { completed, records };
}

// Only use strict record bounds. Points-for tiebreaks can still change before the last week closes.
export function playoffStatus(wins: number, allWins: number[], gamesLeft: number, berths: number) {
  if (allWins.filter(w => w > wins + gamesLeft).length >= berths) return "Eliminated";
  if (allWins.filter(w => w + gamesLeft >= wins).length <= berths) return "Clinched";
  return "In contention";
}

type StatLines = Record<string, Record<string, number>>;
export function leagueProjections(lines: StatLines, scoring: Record<string, number>) {
  const projected = new Map<string, number>();
  for (const [id, stats] of Object.entries(lines)) {
    // Unprojected players often have only an ADP in the feed.
    if (!stats || !Number.isFinite(stats.pts_half_ppr)) continue;
    const points = Object.entries(scoring).reduce((sum, [stat, weight]) => sum + weight * (stats[stat] ?? 0), 0);
    if (Number.isFinite(points)) projected.set(id, points);
  }
  return projected;
}

export function submittedLineup(match: SleeperMatchup | undefined, projected: Map<string, number>, slots: number) {
  const starters = match?.starters ?? [];
  const ids = [...new Set(starters.filter(id => id && id !== "0"))];
  const known = ids.filter(id => projected.has(id));
  const scored = match?.custom_points ?? match?.points;
  return {
    scored: typeof scored === "number" && Number.isFinite(scored) ? scored : null,
    covered: known.length,
    slots,
    projection: slots > 0 && known.length === slots && starters.length === slots
      ? known.reduce((sum, id) => sum + projected.get(id)!, 0) : null,
  };
}
