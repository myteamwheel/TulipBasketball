import type {ReactNode} from 'react';
export const researchControl='min-h-11 rounded-lg border border-neutral-700 bg-neutral-950 px-3 text-sm text-neutral-200';
export const researchBox='min-w-0 rounded-xl border border-neutral-800 bg-neutral-900 p-4 sm:p-5';
export const num=(v:number|null|undefined)=>v==null?'N/A':Number.isInteger(v)?v.toLocaleString():v.toLocaleString(undefined,{maximumFractionDigits:1});
export const pct=(v:number|null)=>v===null?'N/A':v.toFixed(1)+'%';
export function ResearchTable({ headers, children, minWidth = 800, sort }: {
  headers: string[];
  children: ReactNode;
  minWidth?: number;
  sort?: { column: number; descending: boolean; change: (column: number) => void };
}) {
  return <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm" style={{ minWidth }}>
    <thead className="text-xs text-neutral-400"><tr>{headers.map((header, index) => {
      const active = sort?.column === index;
      return <th key={header} scope="col" className="p-2 align-bottom" aria-sort={active ? sort.descending ? "descending" : "ascending" : undefined}>
        {sort ? <button type="button" className="min-h-11 text-left hover:text-emerald-300" onClick={() => sort.change(index)}>
          {header} <span aria-hidden="true">{active ? sort.descending ? "↓" : "↑" : "↕"}</span>
        </button> : header}
      </th>;
    })}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}
export function StatCard({label,value,detail}:{label:string;value:string;detail:string}){return <div className={researchBox}><p className="text-xs text-neutral-400">{label}</p><p className="mt-2 text-2xl font-semibold text-emerald-300">{value}</p><p className="mt-2 text-xs leading-5 text-neutral-500">{detail}</p></div>;}
