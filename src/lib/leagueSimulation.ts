import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { SLEEPER_LEAGUE_ID } from "@/lib/config";
import { getAllCurrentRosterEntries, getAllManagers } from "@/lib/queries";
import { getLatestSlotMap } from "@/lib/teamMetrics";
import { getMatchups, getNflState, getRosters, getWinnersBracket, type SleeperMatchup } from "@/lib/sleeper";
import { projectOptimalWeeklyPoints } from "@/lib/lineupProjection";
import { loadWeeklyLineup } from "./weeklyLineup";
import { playoffStatus, readStandings, submittedLineup } from "./outlookInputs";
import { championshipPath, runLeagueSimulation, type SimulationContext } from "./simulationCore";
import type { TeamWindow } from "./teamOutlook";

function weeklyPairs(rows: SleeperMatchup[], ids: Map<number, string>) {
  const groups = new Map<number, string[]>();
  for (const row of rows) {
    const id = ids.get(row.roster_id);
    if (!id || row.matchup_id == null) continue;
    const group = groups.get(row.matchup_id) ?? [];
    group.push(id);
    groups.set(row.matchup_id, group);
  }
  const pairs = [...groups.values()].filter((g): g is [string,string] => g.length === 2);
  return pairs.length * 2 === ids.size && new Set(pairs.flat()).size === ids.size ? pairs : [];
}

export async function simulateDynastyBoys(iterations = 2500) {
  const [managers, entries, slotMap, weekly, rosters] = await Promise.all([
    getAllManagers(), getAllCurrentRosterEntries(), getLatestSlotMap(),
    loadWeeklyLineup().catch(() => null), getRosters(SLEEPER_LEAGUE_ID).catch(() => []),
  ]);
  const settings = weekly?.league.settings;
  const regularWeeks = Number(settings?.playoff_week_start) - 1;
  const playoffTeams = Number(settings?.playoff_teams);
  const ids = new Map(managers.map(m => [m.sleeperRosterId, m.id]));
  const validRules = Number.isInteger(regularWeeks) && regularWeeks > 0 && regularWeeks <= 18 &&
    Number.isInteger(playoffTeams) && playoffTeams > 0 && playoffTeams <= ids.size &&
    !Number(settings?.league_average_match) && !Number(settings?.divisions) && Number(settings?.start_week ?? 1) === 1;
  const standings = validRules ? readStandings(rosters, [...ids.keys()], regularWeeks) : null;
  const completed = standings?.completed ?? 0;
  const remaining = standings ? regularWeeks - completed : 0;
  const week = weekly?.week ?? 0;
  const season = weekly?.season ?? 0;
  const weeks = Array.from({ length: remaining }, (_, i) => completed + i + 1);
  const requests = new Set(weeks);
  if (weekly?.active) requests.add(week);
  const [matchups, games] = await Promise.all([
    Promise.all([...requests].map(async n => [n, await getMatchups(SLEEPER_LEAGUE_ID, n).catch(() => [])] as const)),
    standings && !remaining ? getWinnersBracket(SLEEPER_LEAGUE_ID).catch(() => []) : [],
  ]);
  const byWeek = new Map(matchups);
  const schedule = weeks.map(n => ({ pairs: weeklyPairs(byWeek.get(n) ?? [], ids) }));
  const bracket = championshipPath(games ?? [], ids, playoffTeams);
  const projected = weekly?.projected ?? new Map<string, number>();
  const slots = weekly?.league.roster_positions.filter(slot => slot !== "BN").length ?? 0;
  const teams = managers.map(manager => {
    const record = standings?.records.get(manager.sleeperRosterId);
    const match = byWeek.get(week)?.find(m => m.roster_id === manager.sleeperRosterId);
    const lineup = submittedLineup(match, projected, slots);
    const optimal = projectOptimalWeeklyPoints(entries.filter(e => e.managerId === manager.id).map(e => ({
      id: e.playerId, position: e.player.position, projectedPpg: projected.get(e.player.sleeperId) ?? null,
      slot: slotMap.get(`${manager.id}:${e.playerId}`) ?? "BENCH",
    })));
    // A complete optimized lineup gets the weight of three games. If coverage
    // is insufficient, use actual points per completed regular-season game.
    const ppg = record && completed ? record.points / completed : null;
    const mean = optimal == null ? ppg : ((record?.points ?? 0) + 3 * optimal) / (completed + 3);
    return { managerId: manager.id, record, lineup, ppg, mean, optimal };
  });
  const context: SimulationContext = {
    teams: teams.map(t => ({
      id: t.managerId, mean: t.mean ?? 0, sd: Math.max(12, (t.mean ?? 0) * .2),
      baseWins: t.record?.wins ?? 0, ties: t.record?.ties ?? 0, basePoints: t.record?.points ?? 0,
    })),
    weeks: schedule, playoffTeams: validRules ? playoffTeams : 0, seed: 20260817, bracket,
  };
  const ready = !!standings && teams.every(t => t.mean != null) &&
    schedule.every(w => w.pairs.length > 0) && (remaining > 0 || !!bracket);
  const outcomes = ready ? runLeagueSimulation(context, iterations) : [];
  const wins = teams.map(t => (t.record?.wins ?? 0) + (t.record?.ties ?? 0) / 2);
  const rows = teams.map((team, i) => {
    const result = outcomes.find(r => r.teamId === team.managerId);
    const status = !standings ? "Standings unavailable" : remaining ? playoffStatus(wins[i], wins, remaining, playoffTeams)
      : !result ? "Awaiting bracket" : !result.playoffProbability ? "Eliminated"
      : bracket?.at(-1)?.winner === team.managerId ? "Champion"
      : bracket?.some(g => g.winner && g.winner !== team.managerId &&
          [g.a, g.b].some(side => typeof side === "string" ? side === team.managerId :
            bracket.find(prev => prev.id === side)?.winner === team.managerId)) ? "Lost in playoffs" : "Qualified";
    const playoffProbability = status === "Eliminated" ? 0 : status === "Clinched" ? 1 : result?.playoffProbability ?? null;
    const championshipProbability = status === "Eliminated" ? 0 : result?.championshipProbability ?? null;
    const window: TeamWindow = playoffProbability == null ? "MIDDLE" :
      playoffProbability <= .28 ? "REBUILDER" : playoffProbability >= .62 ? "CONTENDER" : "MIDDLE";
    return { ...team, status, playoffProbability, championshipProbability, window,
      expectedWins: result?.expectedWins ?? null,
      powerRank: ready ? teams.filter(t => t.mean! > team.mean!).length + 1 : null };
  });
  return {
    rows, context, iterations, ready, completedWeeks: completed, remaining, standingsAvailable: !!standings,
    projectionSeason: season, projectionWeek: week, active: weekly?.active ?? false,
    checkedAt: new Date().toISOString(), lineupWeight: 3 / (completed + 3),
  };
}

export async function getCachedDynastyBoysSimulation() {
  const [latestRun, state] = await Promise.all([
    prisma.refreshRun.findFirst({
      where: { league: { sleeperId: SLEEPER_LEAGUE_ID }, finishedAt: { not: null } },
      orderBy: { finishedAt: "desc" }, select: { id: true },
    }),
    getNflState().catch(() => null),
  ]);
  const key = [latestRun?.id ?? "unrefreshed", state?.season, state?.week].join(":");
  return unstable_cache(() => simulateDynastyBoys(), ["dynasty-boys-league-simulation-v4", key], { revalidate: 60 })();
}
