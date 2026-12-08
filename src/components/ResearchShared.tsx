import type {ReactNode} from 'react';
export const researchControl='min-h-11 rounded-lg border border-neutral-700 bg-neutral-950 px-3 text-sm text-neutral-200';
export const researchBox='min-w-0 rounded-xl border border-neutral-800 bg-neutral-900 p-4 sm:p-5';
export const num=(v:number|null|undefined)=>v==null?'N/A':Number.isInteger(v)?v.toLocaleString():v.toLocaleString(undefined,{maximumFractionDigits:1});
export const pct=(v:number|null)=>v===null?'N/A':v.toFixed(1)+'%';
export function ResearchTable({headers,children,minWidth=800}:{headers:string[];children:ReactNode;minWidth?:number}){return <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm" style={{minWidth}}><thead className="text-xs text-neutral-500"><tr>{headers.map(h=><th key={h} scope="col" className="p-2 align-bottom">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;}
export function StatCard({label,value,detail}:{label:string;value:string;detail:string}){return <div className={researchBox}><p className="text-xs text-neutral-400">{label}</p><p className="mt-2 text-2xl font-semibold text-emerald-300">{value}</p><p className="mt-2 text-xs leading-5 text-neutral-500">{detail}</p></div>;}
