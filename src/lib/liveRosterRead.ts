import { prisma } from "@/lib/prisma";
import { KTC_FORMAT, MARKET_SOURCE_MAX_AGE_MS, SLEEPER_LEAGUE_ID } from "@/lib/config";
import { getLeague, getRosters, validateSleeperRosterSnapshot } from "@/lib/sleeper";
import { recentRead } from "@/lib/recentRead";

export const getVerifiedLiveRosters = recentRead(async () => {
  const [league, rosters] = await Promise.all([getLeague(SLEEPER_LEAGUE_ID), getRosters(SLEEPER_LEAGUE_ID)]);
  const owners = rosters.flatMap(roster => roster.owner_id
    ? [{ user_id: roster.owner_id, display_name: "", metadata: null }]
    : []);
  validateSleeperRosterSnapshot(league, owners, rosters);
  return { league, rosters };
}, 30_000);

export async function getLiveRosterPlayerQuotes(ids: string[]) {
  if (!ids.length) return [];
  const cutoff = new Date(Date.now() - MARKET_SOURCE_MAX_AGE_MS);
  return prisma.$queryRaw<{
    id: string; sleeperId: string; fullName: string; position: string; status: string | null;
    value: number | null; observedAt: Date | null;
  }[]>`
    SELECT p.id, p."sleeperId", p."fullName", p.position, p.status, quote.value, quote."observedAt"
    FROM "Player" p
    LEFT JOIN LATERAL (
      SELECT k.value, k."observedAt" FROM "KtcObservation" k
      WHERE k."playerId" = p.id AND k.format = ${KTC_FORMAT}
        AND k."validationStatus" = 'VALID' AND k.value > 0
        AND k."observedAt" BETWEEN ${cutoff} AND now()
      ORDER BY k."observedAt" DESC, k."createdAt" DESC
      LIMIT 1
    ) quote ON true
    WHERE p."sleeperId" = ANY(${ids}::text[])
  `;
}
