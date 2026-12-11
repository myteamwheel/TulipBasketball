import TradeTeamSelector from "@/components/TradeTeamSelector";
import { formatDateTimeEastern } from "@/lib/format";
import TradeFinderBoard from "@/components/TradeFinderBoard";
import { getTradeFinderData } from "@/lib/tradeFinder";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export default async function TradeFinderPage({ searchParams }: { searchParams: Promise<{ team?: string; target?: string }> }) {
  const { team, target } = await searchParams;
  const data = await getTradeFinderData(team);
  if (!data) return <div className="rounded-lg border border-amber-800 bg-amber-950/30 p-6 text-sm text-amber-200">Orlando Oswalds has not been resolved yet. The next scheduled Sleeper sync will retry.</div>;
  // Older persisted snapshots included copies of packages already in Target Finder.
  const directShop = data.shopMatches.filter(match => match.target.offers.length > 0);
  return <div className="min-w-0 space-y-6"><div><h1 className="text-xl font-semibold text-neutral-100">Trade Lab</h1><p className="mt-1 max-w-3xl text-sm leading-5 text-neutral-500">League-aware targets with roster-space and team-motive checks. Suggestions computed {formatDateTimeEastern(data.computedAt)}.</p></div><TradeTeamSelector key={data.primaryManagerId} id={data.primaryManagerId} teams={data.managers} target={target} /><TradeFinderBoard key={data.primaryManagerId + (target ?? "")} data={{ ...data, shopMatches: directShop }} initialTarget={target}/></div>;
}
