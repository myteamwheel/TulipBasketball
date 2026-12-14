import Link from "next/link";
import {getManagerResearch} from "@/lib/managerResearch";
import {getAllManagers} from "@/lib/queries";
import {publicTeamName} from "@/lib/publicIdentity";
import PickTradeOutcomesBoard from "@/components/PickTradeOutcomesBoard";
import PickDecisionBoard from "@/components/PickDecisionBoard";
import data from "@/data/pick-decisions.json";
import history from "@/data/league-history.json";
import type {Decision} from "@/lib/pickDecision";

export const dynamic="force-dynamic";
export const metadata={title:"Pick Trade Outcomes · Dynasty Boys"};
export default async function Page({searchParams}:{searchParams:Promise<{view?:string}>}){
  const legacy=(await searchParams).view==="trades";
  const names:Record<string,string>={};
  for(const season of [...history.seasons].reverse())for(const m of season.managers){
    if(m.ownerId)names["owner:"+m.ownerId]=m.name;
  }
  if(!legacy)for(const m of await getAllManagers().catch(()=>[]))names["owner:"+m.sleeperUserId]=publicTeamName(m);
  const nav="rounded-lg border px-4 py-3 text-sm font-medium ";
  const active="border-emerald-500 bg-emerald-950/40 text-emerald-300";
  return <div className="min-w-0 space-y-5">
    <div><h1 className="text-2xl font-semibold">Pick Trade Outcomes</h1>
      <p className="mt-2 max-w-3xl text-sm text-neutral-400">{legacy?"Follow the players each manager received from the day they spent a pick.":"Did managers get more by drafting or by trading the same pick? Compare returns and actual lineup production by round."}</p>
    </div>
    <nav aria-label="Pick studies" className="flex flex-wrap gap-2">
      <Link className={nav+(!legacy?active:"border-neutral-700")} aria-current={!legacy?"page":undefined} href="/pick-trade-outcomes">Draft vs. trade</Link>
      <Link className={nav+(legacy?active:"border-neutral-700")} aria-current={legacy?"page":undefined} href="/pick-trade-outcomes?view=trades">From the trade date</Link>
    </nav>
    {legacy?<PickTradeOutcomesBoard data={await getManagerResearch()}/>:<PickDecisionBoard data={data.rows as unknown as Decision[]} names={names} through={data.through} future={data.futureSales}/>}
  </div>;
}
