import {getManagerResearch} from '@/lib/managerResearch';
import PickTradeOutcomesBoard from '@/components/PickTradeOutcomesBoard';
export const dynamic='force-dynamic';
export const metadata={title:'Pick Trade Outcomes · Dynasty Boys'};
export default async function Page(){const data=await getManagerResearch();return <div className="min-w-0 space-y-6"><div><p className="text-xs uppercase tracking-widest text-emerald-400">The cost of spending picks</p><h1 className="mt-2 text-2xl font-semibold">Pick Trade Outcomes</h1><p className="mt-2 max-w-3xl text-sm text-neutral-400">Across the league’s history, how often did trading picks for players produce lineup points, an appreciation opportunity, or a verified return through resale? Compare firsts through fourths with explicit outcome definitions and coverage.</p></div><PickTradeOutcomesBoard data={data}/></div>;}
