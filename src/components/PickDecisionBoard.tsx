"use client";
import { useState } from "react";
import { edgeBounds, saleCoverage, type Pricing, compare, headToHead, isRate, measure, observations, type Decision, type Metric, type Observation, type Reading, type Scope } from "@/lib/pickDecision";
import { researchBox as box, researchControl as control, ResearchTable, StatCard } from "./ResearchShared";

const metrics: Record<Metric, [string,string]> = {
  growth: ["Significant KTC gain","A win requires at least 10% growth and 250 KTC above the starting value. No starts required."],
  recoup: ["Value recovered","A win means the route retained or returned at least the starting value."],
  net: ["Average KTC gain","Mean KTC remaining or recovered minus starting value. Includes losses and recorded releases."],
  points: ["Average lineup points","Actual starting points credited to that manager after draft day, through the checkpoint or first disposal. Bench scoring is excluded."],
  use: ["Meaningful starts","At least 100 starting points or eight starts over the selected period. Package credit is proportional."],
  either: ["KTC gain or lineup use","Significant KTC growth, 100 starting points or eight starts. An unknown component cannot turn an uncertain case into a loss."],
};
const rounds = [1,2,3,4];
const count = (n:number|null) => n==null ? "—" : n.toLocaleString("en-US",{maximumFractionDigits:1});
const color=(edge:number|null)=>edge==null || Math.abs(edge)<.05 ? "text-neutral-400" : edge>0 ? "text-emerald-400" : "text-sky-400";
const pickLabel = (d:Decision)=>`${d.year} · ${d.round}.${String(d.slot).padStart(2,"0")}`;
function listSize(r:Reading,rate:boolean) {
  return rate ? `${r.wins}/${r.n} wins` : `${r.n} evaluated`;
}
function evidence(r:Reading,rate:boolean) {
  return `${listSize(r,rate)} · ${r.missing} unresolved · ${r.pending} pending`;
}
const cell = "p-2 align-top tabular-nums";
const line = "border-t border-neutral-800";
const small = "mt-1 block text-xs leading-5 text-neutral-400";
const select = "mt-1 block w-full "+control;

export default function PickDecisionBoard({data,names,through,future}:{
  data:Decision[];names:Record<string,string>;through:string;future:number;
}) {
  const [pricing,setPricing]=useState<Pricing>("observed");
  const [onlyGaps,setOnlyGaps]=useState(false);
  const [saleBasis,setSaleBasis]=useState(false);
  const [year,setYear]=useState("all"), [h,setH]=useState(0), [scope,setScope]=useState<Scope>("matched");
  const [metric,setMetric]=useState<Metric>("growth"), [hold,setHold]=useState(false);
  const [person,setPerson]=useState("all"), [round,setRound]=useState(0), [limit,setLimit]=useState(16);
  const [sort,setSort]=useState({column:1,descending:true});
  const rate=isRate(metric);
  const unit=rate?"pp":metric==="points"?"pts":"KTC";
  const format=(v:number|null)=>v==null?"—":rate?v.toFixed(1)+"%":count(v);
  const advantage=(v:number|null)=>v==null?"Not enough data":Math.abs(v)<.05?"Even":`${v>0?"Draft":"Trade"} +${count(Math.abs(v))} ${unit}`;
  const name=(id:string)=>names[id]??"Former manager";
  const years=[...new Set(data.map(d=>d.year))].sort((a,b)=>b-a);
  const filtered=data.filter(d=>year==="all"||d.year===Number(year));
  const leagueRows=observations(filtered,h,scope,hold,saleBasis,pricing);
  const direct=headToHead(leagueRows,metric);
  const standalone=compare(observations(filtered,h,"solo",hold,saleBasis,pricing),metric,true);
  const paired=scope!=="all";
  const overall=compare(leagueRows,metric,paired);
  const bounds=edgeBounds(leagueRows,metric);
  const signed=(x:number)=> (x>0?"+":"")+x.toFixed(1);
  const groups=rounds.map(n=>compare(leagueRows.filter(r=>r.decision.round===n),metric,paired));
  const scale=rate?100:Math.max(1,...groups.flatMap(g=>[Math.abs(g.draft.value??0),Math.abs(g.trade.value??0)]));
  const managers=[...new Set([...Object.keys(names),...data.flatMap(d=>[d.owner,...d.sales.map(s=>s.owner)])])];
  const managerRows=observations(filtered,h,"all",hold,saleBasis,pricing).filter(r=>scope!=="solo"||!r.sale||r.sale.solo);
  const table=managers.map(owner=>{
    const mine=managerRows.filter(row=>row.owner===owner);
    return { owner, coverage:saleCoverage(mine,metric), cells:[0,...rounds].map(n=>compare(mine.filter(r=>!n||r.decision.round===n),metric,false)) };
  }).sort((a,b)=>{
    const dir=sort.descending?-1:1;
    if(!sort.column)return name(a.owner).localeCompare(name(b.owner))*dir;
    const x=a.cells[sort.column-1].edge,y=b.cells[sort.column-1].edge;
    return x==null && y==null?name(a.owner).localeCompare(name(b.owner)):x==null?1:y==null?-1:(x-y)*dir;
  });
  const inspect=(id:string,n:number)=>{
    setOnlyGaps(false);setPerson(id);setRound(n);setLimit(16);
    document.getElementById("pick-evidence")?.scrollIntoView({block:"start"});
  };
  const details=(person==="all"?leagueRows:managerRows.filter(row=>row.owner===person))
    .filter(r=>!round||r.decision.round===round).sort((a,b)=>Number(!a.result)-Number(!b.result));
  const detailSummary=compare(details,metric,person==="all"&&paired);
  const coverage=saleCoverage(details,metric);
  const detailBounds=edgeBounds(details,metric);
  const pairedKeys=new Set<string>();
  if (paired && person==="all") {
    const seen=new Set<string>();
    for(const r of details) if(measure(r,metric)!=null){
      if(seen.has(r.decision.key)) pairedKeys.add(r.decision.key);
      seen.add(r.decision.key);
    }
  }
  const detailOutcome=(row:Observation)=>{
    if(!row.result)return "Pending";
    const v=measure(row,metric);
    if(v==null)return "Unknown";
    if(paired && person==="all" && !pairedKeys.has(row.decision.key))return "Unpaired";
    return rate?v?"Win":"Miss":count(v)+" "+unit;
  };
  const visible=onlyGaps?details.filter(r=>r.result && (measure(r,metric)==null || detailOutcome(r)==="Unpaired")):details;
  return <div className="space-y-5">
    <section className={box}>
      <div className="grid gap-3 text-xs text-neutral-400 sm:grid-cols-2 xl:grid-cols-5">
        <label>Checkpoint<select className={select} value={h} onChange={e=>setH(Number(e.target.value))}><option value={0}>1 year after draft</option><option value={1}>2 years after draft</option></select></label>
        <label>Measure<select className={select} value={metric} onChange={e=>setMetric(e.target.value as Metric)}>{Object.entries(metrics).map(([k,v])=><option key={k} value={k}>{v[0]}</option>)}</select></label>
        <label>League comparison<select className={select} value={scope} onChange={e=>setScope(e.target.value as Scope)}><option value="matched">Same pick · last sale</option><option value="solo">Same pick · sent alone</option><option value="all">All selections and sales</option></select></label>
        <label>Draft class<select className={select} value={year} onChange={e=>setYear(e.target.value)}><option value="all">All rookie drafts</option>{years.map(y=><option key={y}>{y}</option>)}</select></label>
        <label>Draft valuation<select className={select} value={String(hold)} onChange={e=>setHold(e.target.value==="true")}><option value="false">Credit actual resale</option><option value="true">Assume player held</option></select></label>
      </div>
      <label className="mt-4 block text-xs text-neutral-400">Historical pricing
        <select className={select} value={pricing} onChange={e=>setPricing(e.target.value as Pricing)}>
          <option value="observed">Dated KTC only</option>
          <option value="75">Estimate unlisted picks at 75% of the previous class</option>
          <option value="100">Estimate unlisted picks at 100% of the previous class</option>
        </select>
      </label>
      {pricing!=="observed"&&<p className="mt-2 text-sm text-amber-300">Sensitivity test · For picks traded before the first archived quote, use {pricing}% of the previous draft class’s same-round mid price available at the time. These are assumptions. Missing player prices and FAAB-only returns stay unresolved.</p>}
      <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={saleBasis} onChange={e=>setSaleBasis(e.target.checked)} className="size-4 accent-emerald-500"/>Measure the seller against the pick’s KTC quote on the trade date</label>
      <p className="mt-3 text-sm leading-6">{metrics[metric][1]}</p>
      <p className={small}>{saleBasis?"Drafting uses the player’s entry KTC. Selling uses the pick’s historical round quote at sale. The seller may have had a longer holding period.":"Both routes use the selected player’s pre-draft KTC as the starting value."}</p>
      <p className={small}>{paired?"Each pick counts once. Compare the last seller with the manager who made that exact selection. Both sides need evidence.":"Every rookie selection and every sale counts separately. A frequently traded pick can appear multiple times."} {hold?"The draft side uses the player’s anniversary KTC even if sold. Lineup credit always follows actual ownership.":"An early sale locks in the value received at resale."}</p>
    </section>

    <div className="grid gap-3 md:grid-cols-3">
      <StatCard label="Draft the player" value={format(overall.draft.value)} detail={evidence(overall.draft,rate)}/>
      <StatCard label="Trade the pick" value={format(overall.trade.value)} detail={evidence(overall.trade,rate)}/>
      <div className={box}><p className="text-xs text-neutral-400">League edge · {h+1} year{h?"s":""}</p><p className={"mt-2 text-2xl font-semibold "+color(overall.edge)}>{advantage(overall.edge)}</p><p className={small}>{rate?"pp = percentage points. ":""}{paired?"Same-slot results only.":"Different groups of decisions."} {Math.min(overall.draft.n,overall.trade.n)<10?"Small sample.":"Historical results can reflect roster needs and timing."}</p></div>
    </div>

    <section className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Which rounds favored drafting?</h2>
        <div className="flex gap-4 text-xs"><span className="text-emerald-400">● Draft</span><span className="text-sky-400">● Trade</span></div></div>
      {bounds&&<p className="my-2 text-sm leading-6">Across all mature decisions, the possible draft edge ranges from <strong>{signed(bounds.low)} to {signed(bounds.high)} pp</strong>. {bounds.low<0&&bounds.high>0?"Missing results could reverse the lead. ":""}This assigns every unknown first against drafting, then in its favor, keeping known results on either side.</p>}
      {paired&&<p className={small}>Across evaluated pairs, drafting led on {direct.drafted}, trading led on {direct.traded} and {direct.tied} tied{rate?" (both met or both missed the threshold)":""}.</p>}
      {scope==="matched" && standalone.edge!=null && <div className="mt-3 rounded-lg border border-neutral-700 px-3 py-2 text-xs leading-5">
        <strong>When the pick was sent alone</strong> · {advantage(standalone.edge)} across {standalone.draft.n} pairs.
        {overall.edge!=null && overall.edge*standalone.edge<0?" The direction reverses when packages are excluded.":""}
        {standalone.draft.n<10?" Too few cases to draw a firm conclusion.":""}
      </div>}
      {groups.map((g,i)=><button key={i} type="button" className="mt-3 grid w-full items-center gap-3 rounded-lg border border-neutral-800 p-3 text-left hover:border-neutral-600 sm:grid-cols-[5rem_1fr_11rem]" onClick={()=>inspect("all",i+1)}>
        <span className="text-sm font-medium">Round {i+1}</span>
        <span className="space-y-2">{[g.draft,g.trade].map((r,k)=><span className="grid grid-cols-[2.6rem_1fr_6.5rem] items-center gap-2 text-xs sm:grid-cols-[3rem_1fr_9rem]" key={k}>
          <span>{k?"Trade":"Draft"}</span>
          <span className="relative block h-3 rounded bg-neutral-800">
            {!rate&&<span className="absolute left-1/2 h-3 border-l border-neutral-500"/>}
            <span className={"absolute h-3 rounded "+(k?"bg-sky-400":"bg-emerald-500")} style={{width:Math.abs(r.value??0)/scale*(rate?100:50)+"%",left:rate?"0%":(r.value??0)>=0?"50%":(50+(r.value??0)/scale*50)+"%"}}/>
          </span><span className="text-right tabular-nums">{format(r.value)} <span className="text-neutral-400">· {rate?r.wins+"/": "n "}{r.n}</span></span>
        </span>)}</span>
        <span className={"text-sm font-semibold sm:text-right "+color(g.edge)}>{advantage(g.edge)}<span className={small}>{Math.min(g.draft.n,g.trade.n)<10?"Thin sample · ":""}Inspect picks →</span></span>
      </button>)}
      <p className={small}>Bars show {rate?"win rates and wins / evaluated":"averages and sample sizes, with zero in the center"}. Unresolved cases stay outside the calculation. A large edge can come from a handful of picks.</p>
    </section>

    <section className={box}>
      <h2 className="text-lg font-semibold">Manager edge by round</h2>
      <p className={small}>Each manager’s own draft decisions versus {scope==="solo"?"their standalone sales":"all their sales"}, including earlier flips. A manager rarely both sells and selects the same pick. Each cell lists draft first, then trade. Sort by draft edge or select a cell for the decisions.</p>
      <ResearchTable headers={["Manager","All rounds","1st","2nd","3rd","4th"]} minWidth={1030} sort={{...sort,change:column=>setSort({column,descending:column!==sort.column||!sort.descending})}}>
        {table.map(t=><tr key={t.owner} className={line}>
          <th className={cell}><button type="button" className="text-left hover:underline" onClick={()=>inspect(t.owner,0)}>{name(t.owner)}</button><span className={small}>{t.coverage.total-t.coverage.unknown}/{t.coverage.total} mature sales scored</span></th>
          {t.cells.map((g,i)=><td key={i} className={cell}><button type="button" className="w-full rounded text-left hover:bg-neutral-800" onClick={()=>inspect(t.owner,i)}>
            <span className={"font-medium "+color(g.edge)}>{g.edge==null?"—":advantage(g.edge)}</span>
            <span className={small}>{format(g.draft.value)} / {format(g.trade.value)}</span>
            <span className="text-xs text-neutral-500">n {g.draft.n} / {g.trade.n}{g.edge!=null && Math.min(g.draft.n,g.trade.n)<5?" · thin":""}</span>
          </button></td>)}
        </tr>)}
      </ResearchTable>
      <p className={small}>A dash means at least one side has no evaluated decisions. Thin means fewer than five on either side. Draft class, trade timing and package size differ across managers.</p>
    </section>

    <section id="pick-evidence" className={box+" scroll-mt-44"}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Decision ledger</h2>
      <div className="flex flex-wrap gap-2"><select aria-label="Inspect manager" className={control+" max-w-full"} value={person} onChange={e=>{setPerson(e.target.value);setLimit(16);}}><option value="all">League comparison</option>{table.map(t=><option key={t.owner} value={t.owner}>{name(t.owner)}</option>)}</select>
      <select aria-label="Inspect round" className={control} value={round} onChange={e=>{setRound(+e.target.value);setLimit(16);}}><option value={0}>All rounds</option>{rounds.map(n=><option key={n} value={n}>Round {n}</option>)}</select></div></div>
      <div className="mt-3 grid gap-2 text-sm md:grid-cols-2">{[detailSummary.draft,detailSummary.trade].map((r,i)=><div className="rounded-lg bg-neutral-950 p-3" key={i}>{i?"Trade":"Draft"} · {format(r.value)}<span className={small}>{evidence(r,rate)}</span></div>)}</div>
      <div className="my-3 rounded-lg border border-neutral-700 p-3 text-sm leading-6">
        <p><strong>{coverage.total-coverage.unknown} of {coverage.total} mature pick sales scored</strong> across {coverage.deals} distinct trades in this selection. One trade can include multiple picks.</p>
        {!!coverage.unknown&&<p>{coverage.unknown} sales in {coverage.unknownDeals} trades lack a result. {coverage.prelisting>0&&<>{coverage.prelisting} involve a pick traded before its first archived price. </>}{coverage.faab>0&&<>{coverage.faab} involve a FAAB-only return. </>}Reasons can overlap. Check the ledger for details.</p>}
        {paired&&person==="all"&&<p className={small}>The paired chart also excludes priced sales when the drafting side is unknown.</p>}
        {detailBounds&&<p className={small}>Possible draft edge with unresolved outcomes included · {signed(detailBounds.low)} to {signed(detailBounds.high)} pp</p>}
      </div>
      <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyGaps} onChange={e=>{setOnlyGaps(e.target.checked);setLimit(16);}} className="size-4 accent-emerald-500"/>Show only unresolved or unpaired decisions</label>
      <ResearchTable headers={["Pick / selected player","Decision","Starting KTC","Return KTC","Starts","Lineup pts","Outcome"]} minWidth={840}>
        {visible.slice(0,limit).map(r=><tr key={r.decision.key+(r.sale?.tx??"draft")} className={line}>
          <td className={cell}>{pickLabel(r.decision)}<span className={small}>{r.decision.player}</span></td>
          <td className={cell}><span className={r.sale?"text-sky-400":"text-emerald-400"}>{r.sale?"Trade":"Draft"}</span> · {name(r.owner)}
          {r.sale?<details className="mt-1 max-w-xs text-xs leading-5 text-neutral-400"><summary className="cursor-pointer">{r.sale.date} · {r.sale.weight==null?"Unallocated":(r.sale.weight*100).toFixed(1)+"% share"}</summary>
          <p>Sent {r.sale.sent}</p><p>Received {r.sale.got||"no priced assets"}</p><p>Pick benchmark at sale · {count(r.sale.cost)} KTC{pricing!=="observed" && r.decision.sales.find(s=>s.tx===r.sale?.tx)?.cost==null && r.sale.cost!=null?" (estimated)":""}</p><p>Transaction {r.sale.tx}</p></details>:<span className={small}>{r.decision.at} · player mark {count(r.decision.playerMarks[h])}</span>}</td>
          <td className={cell}>{count(r.cost)}{!r.cost&&<span className={small}>{saleBasis&&r.sale?"Missing sale quote":"Missing entry quote"}</span>}</td><td className={cell}>{count(r.result?.[0]??null)}<span className={small}>{r.result?.[3]}</span>
            {r.result?.[4]?.map(g=><span key={g} className="block max-w-xs whitespace-normal text-xs text-amber-300">{g}</span>)}
            {r.result?.[5]?.map(g=><span key={g} className={small+" max-w-xs whitespace-normal"}>{g}</span>)}
          </td>
          <td className={cell}>{count(r.result?.[2]??null)}</td><td className={cell}>{count(r.result?.[1]??null)}</td><td className={cell}>{detailOutcome(r)}</td>
        </tr>)}
      </ResearchTable>
      {!visible.length&&<p className={small}>No decisions for these filters.</p>}
      {visible.length>limit&&<button className={control+" mt-3"} onClick={()=>setLimit(limit+32)}>Show more · {visible.length-limit} remaining</button>}
    </section>

    <details className={box}><summary className="cursor-pointer font-semibold">How to interpret the comparison · {data.length} picks</summary>
      <div className="mt-3 space-y-3 text-sm leading-6 text-neutral-400">
        <p>Updated {through} from Sleeper draft, transaction and matchup records, KTC player histories and archived Superflex boards. Covers {years.at(-1)}–{years[0]} rookie drafts and earlier deals involving those picks. The startup auction and {future} sales of future picks are outside the comparison. Incomplete years stay pending.</p>
        <p>By default both sides use the selected player’s pre-draft Superflex KTC as a common opportunity cost. That player is a proxy for what the seller could have taken. The actual future selection was unknown when the pick was sold. The optional sale quote in the ledger shows the price at the time. A winning result here does not establish a causal advantage.</p>
        <p>Both sides stop at the same draft anniversary. The archived draft start date represents all selections in that class. Players still held receive their checkpoint price. A standalone resale locks in its proceeds immediately. If an incoming pick was used, follow the selection until the checkpoint or its first exit. A documented release returns zero. Reacquisitions and later flips of the proceeds are excluded.</p>
        <p>In a package, a pick receives its fraction of outgoing KTC across all incoming assets, starts and points. The same rule applies to bundled resales. These allocations are estimates. Fractional starts are possible. The comparison counts players and picks. Net waiver budget (FAAB) is shown separately and excluded from KTC. FAAB-only returns stay unresolved. Standalone mode requires that the final seller sent only the pick.</p>
        <p>Historical pricing uses the seven UTC dates before trade creation, including archived mid-round and round-average prices. A listed date beside a missing trade price is the UTC cutoff. Estimated prices are available only in the two sensitivity tests. Draft entries use the previous seven days and checkpoint values allow fourteen days. Missing prices, unverified exits and incomplete coverage remain unknown. Paired results exclude the other side too. Early years have more missing prices, so compare sample sizes.</p>
        <p>Lineup credit uses recorded Sleeper starts in Weeks 1–17 after the draft and before first disposal. It excludes points earned before draft day and after resale. An early trade can also deliver benefits before the draft. The separate trade study measures from the transaction date.</p>
      </div>
    </details>
  </div>;
}
