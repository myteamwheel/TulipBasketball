import { STARTING_REQUIREMENTS } from "./config";

export interface LineupProjectionAsset {
  id: string;
  position: string;
  projectedPpg: number | null;
  slot?: string | null;
}

export function projectOptimalWeeklyPoints(input: LineupProjectionAsset[]): number | null {
  const pool = input.filter(a => a.projectedPpg != null && Number.isFinite(a.projectedPpg) &&
    a.slot !== "IR" && a.slot !== "TAXI").sort((a, b) => b.projectedPpg! - a.projectedPpg!);
  const used = new Set<string>();
  let total = 0;
  for (const [slot, count] of Object.entries(STARTING_REQUIREMENTS)) {
    const eligible = slot === "SUPERFLEX" ? ["QB", "RB", "WR", "TE"]
      : slot === "FLEX" ? ["RB", "WR", "TE"] : [slot];
    for (let i = 0; i < count; i++) {
      const best = pool.find(a => !used.has(a.id) && eligible.includes(a.position));
      if (!best) return null;
      used.add(best.id);
      total += best.projectedPpg!;
    }
  }
  return Math.round(total * 10) / 10;
}
