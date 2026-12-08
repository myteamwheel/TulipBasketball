import { getMarketInsights } from '@/lib/marketInsights';
import MarketInsightsBoard from '@/components/MarketInsightsBoard';
export const dynamic='force-dynamic';
export default async function MarketInsightsPage(){
  const data=await getMarketInsights();
  return <div className="min-w-0 space-y-6"><div><p className="text-xs font-medium uppercase tracking-widest text-emerald-400">League market research</p><h1 className="mt-2 text-2xl font-semibold text-neutral-100">Market Insights</h1><p className="mt-2 max-w-3xl text-sm text-neutral-400">Find discounted players, review peaks and recoveries, and see what each manager received from holding or selling. Every comparison carries its observed coverage.</p></div><MarketInsightsBoard data={data}/></div>;
}
