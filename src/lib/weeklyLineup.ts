import { cache } from "react";
import { SLEEPER_LEAGUE_ID } from "./config";
import { getLeague, getNflState, getSleeperProjectionLines } from "./sleeper";
import { leagueProjections } from "./outlookInputs";

// A fixed, complete week of Sleeper projections for lineup comparisons.
// The active start/sit board deliberately omits players after their games.
export const loadWeeklyLineup = cache(async () => {
  const [state, league] = await Promise.all([getNflState(), getLeague(SLEEPER_LEAGUE_ID)]);
  const season = Number(league.season);
  const week = state.week;
  const active = Number(state.season) === season && state.season_type === "regular";
  const lines = active ? await getSleeperProjectionLines(season, week).catch(() => ({})) : {};
  return { season, week, active, league, projected: leagueProjections(lines ?? {}, league.scoring_settings) };
});
