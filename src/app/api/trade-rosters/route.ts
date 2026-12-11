import { getAllManagers } from "@/lib/queries";
import { getLiveRosterPlayerQuotes, getVerifiedLiveRosters } from "@/lib/liveRosterRead";
import type { TradeRosterContext } from "@/lib/tradeRosterCuts";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [{ league, rosters }, managers] = await Promise.all([getVerifiedLiveRosters(), getAllManagers()]);
    const limit = league.roster_positions.filter(slot => !["IR", "TAXI"].includes(slot)).length;
    if (!limit) throw new Error("Active roster limit is unavailable");
    const playersById = new Map(
      (await getLiveRosterPlayerQuotes(rosters.flatMap(roster => roster.players ?? []))).map(player => [player.sleeperId, player]),
    );
    const context: TradeRosterContext = { limit, checkedAt: new Date().toISOString(), rosters: {} };
    for (const roster of rosters) {
      const team = managers.find(manager => manager.sleeperRosterId === roster.roster_id && manager.sleeperUserId === roster.owner_id);
      if (!team) continue;
      const held = new Set([...(roster.reserve ?? []), ...(roster.taxi ?? [])]);
      const active = (roster.players ?? []).filter(id => !held.has(id));
      const starters = new Set(roster.starters ?? []);
      context.rosters[team.id] = { active: active.length, ownedIds: (roster.players ?? []).flatMap(id => {
        const player = playersById.get(id);
        return player ? [player.id] : [];
      }), players: active.flatMap(id => {
        const player = playersById.get(id);
        return player ? [{ id: player.id, name: player.fullName, position: player.position, value: player.value, starter: starters.has(id) }] : [];
      }) };
    }
    return Response.json(context, { headers: { "Cache-Control": "public, max-age=20, s-maxage=30" } });
  } catch {
    return Response.json({ error: "Sleeper roster or market data could not be verified." }, { status: 503 });
  }
}
