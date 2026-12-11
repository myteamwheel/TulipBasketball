import { SLEEPER_LEAGUE_ID } from "@/lib/config";
import { getLiveRosterPlayerQuotes, getVerifiedLiveRosters } from "@/lib/liveRosterRead";
import { publicTeamName } from "@/lib/publicIdentity";
import { getAllManagers } from "@/lib/queries";
import { recentRead } from "@/lib/recentRead";
import { getWeekTransactions } from "@/lib/sleeper";
import { recentAvailableDrops, type WaiverAlertFeed } from "@/lib/waiverAlerts";

export const dynamic = "force-dynamic";

const readAlerts = recentRead(async (): Promise<WaiverAlertFeed> => {
  const [{ league, rosters }, managers] = await Promise.all([getVerifiedLiveRosters(), getAllManagers()]);
  const activeWeek = Number(league.settings.leg ?? league.settings.last_scored_leg ?? 0);
  if (!Number.isInteger(activeWeek) || activeWeek < 0 || activeWeek > 18) throw new Error("Sleeper week unavailable");
  const weeks = Array.from({ length: Math.min(activeWeek + 1, 3) }, (_, index) => activeWeek - index);
  const weeksOfMoves = await Promise.all(weeks.map(week => getWeekTransactions(league.league_id, week)));
  const now = Date.now();
  const drops = recentAvailableDrops(weeksOfMoves.flat(), new Set(rosters.flatMap(roster => roster.players ?? [])), now);
  const quotes = new Map((await getLiveRosterPlayerQuotes(drops.map(drop => drop.sleeperId))).map(player => [player.sleeperId, player]));
  const managersByRoster = new Map(managers.map(manager => [manager.sleeperRosterId, publicTeamName(manager)]));
  const eligiblePositions = new Set(["QB", "RB", "WR", "TE"]);
  let unpricedCount = 0;
  const alerts = drops.flatMap(drop => {
    const quote = quotes.get(drop.sleeperId);
    if (quote && !eligiblePositions.has(quote.position)) return [];
    if (!quote?.value || !quote.observedAt) {
      unpricedCount++;
      return [];
    }
    return [{
      id: `${drop.transactionId}:${drop.sleeperId}`,
      playerId: quote.id, name: quote.fullName, position: quote.position, status: quote.status, value: quote.value,
      droppedAt: new Date(drop.at).toISOString(), droppedBy: managersByRoster.get(drop.rosterId) ?? `Roster ${drop.rosterId}`,
      rosterId: drop.rosterId, pricedAt: quote.observedAt.toISOString(),
    }];
  });
  return {
    checkedAt: new Date(now).toISOString(), leagueId: SLEEPER_LEAGUE_ID, unpricedCount,
    primaryRosterId: managers.find(manager => manager.isPrimaryTeam)?.sleeperRosterId ?? null,
    alerts: alerts.sort((a, b) => b.value - a.value || b.droppedAt.localeCompare(a.droppedAt)),
  };
}, 45_000);

export async function GET() {
  try {
    return Response.json(await readAlerts(), { headers: { "Cache-Control": "public, max-age=15, s-maxage=30" } });
  } catch {
    return Response.json({ error: "Recent Sleeper drops or current market prices could not be verified." }, { status: 503 });
  }
}
