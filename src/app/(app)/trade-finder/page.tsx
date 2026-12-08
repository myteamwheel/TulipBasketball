import { formatDateTimeEastern } from "@/lib/format";
import TradeFinderBoard from "@/components/TradeFinderBoard";
import { getTradeFinderData } from "@/lib/tradeFinder";

export const dynamic = "force-dynamic";

export default async function TradeFinderPage({ searchParams }: { searchParams: Promise<{ team?: string; target?: string }> }) {
  const { team, target } = await searchParams;
  const data = await getTradeFinderData(team);
  if (!data) return <div className="rounded-lg border border-amber-800 bg-amber-950/30 p-6 text-sm text-amber-200">Orlando Oswalds has not been resolved yet. The next scheduled Sleeper sync will retry.</div>;
  return <div className="min-w-0 space-y-6"><div><h1 className="text-xl font-semibold text-neutral-100">Trade Lab</h1><p className="mt-1 max-w-3xl text-sm leading-5 text-neutral-500">League-aware targets with roster-space and team-motive checks. Suggestions computed {formatDateTimeEastern(data.computedAt)}.</p></div><form className="flex flex-wrap items-end gap-2 rounded-lg border border-neutral-800 bg-neutral-900 p-3" action="/trade-finder"><label className="text-xs text-neutral-300">Analyze trades for<select name="team" defaultValue={data.primaryManagerId} className="mt-1 block min-h-11 min-w-56 rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-neutral-100">{data.managers.map((manager) => <option key={manager.id} value={manager.id}>{manager.name}</option>)}</select></label>{target ? <input type="hidden" name="target" value={target}/> : null}<button className="min-h-11 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white" type="submit">View team</button></form><TradeFinderBoard key={data.primaryManagerId + (target ?? "")} data={data} initialTarget={target}/></div>;
}
