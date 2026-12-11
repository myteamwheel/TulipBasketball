import {getManagerTendenciesData} from '@/lib/managerResearch';
import ManagerTendenciesBoard from '@/components/ManagerTendenciesBoard';
export const dynamic='force-dynamic';
export const metadata={title:'Manager Tendencies · Dynasty Boys'};
export default async function Page(){const data=await getManagerTendenciesData();return <div className="min-w-0 space-y-6"><div><p className="text-xs uppercase tracking-widest text-emerald-400">Know the league</p><h1 className="mt-2 text-2xl font-semibold">Manager Tendencies</h1><p className="mt-2 max-w-3xl text-sm text-neutral-400">The players they reacquire, colleges they gravitate toward, ages they trade for, and positions they actually roster. Explore how each manager’s preferences change over time.</p></div><ManagerTendenciesBoard data={data}/></div>;}
