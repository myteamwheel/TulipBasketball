export type Result = [number | null, number | null, number | null, string, string[]?, string[]?] | null;
export type Pricing = "observed" | "75" | "100";
type Marks = { weight: number | null; cost: number | null; results: Result[] };
export type Sale = {
  owner: string; date: string; tx: string; sent: string; got: string; solo: boolean;
  weight: number | null; cost: number | null; results: Result[]; models?: Partial<Record<Pricing,Marks>>;
};
export type Decision = {
  key: string; year: number; round: number; slot: number; player: string; owner: string;
  at: string; baseline: number | null; playerMarks: (number | null)[]; draft: Result[]; sales: Sale[]; models?: Partial<Record<Pricing,Result[]>>;
};
export type Metric = "growth" | "recoup" | "points" | "use" | "either" | "net";
export type Scope = "matched" | "all" | "solo";
export type Observation = {
  decision: Decision; sale?: Sale; owner: string; route: "draft" | "trade";
  result: Result; cost: number | null;
};
export type Reading = { value: number | null; wins: number; n: number; pending: number; missing: number };
export const isRate = (metric: Metric) => !["points","net"].includes(metric);

export function measure(row: Observation, metric: Metric): number | null {
  if (!row.result) return null;
  const [value, points, starts] = row.result;
  const base = row.cost;
  const net = value == null || !base ? null : value - base;
  const growth = net == null || !base ? null : Number(net >= Math.max(base * .1, 250));
  const use = points == null || starts == null ? null : Number(points >= 100 || starts >= 8);
  switch (metric) {
    case "net": return net;
    case "growth": return growth;
    case "recoup": return net == null ? null : Number(net >= 0);
    case "points": return points;
    case "use": return use;
    case "either": return growth || use ? 1 : growth == null || use == null ? null : 0;
  }
}

// The matched league comparison contains each slot once on both sides.
// Manager comparisons instead compare that manager's independent decisions.
export function observations(data: Decision[], horizon: number, scope: Scope, hold: boolean, saleBasis = false, pricing: Pricing = "observed") {
  const rows: Observation[] = [];
  for (const decision of data) {
    const outcome = (decision.models?.[pricing] ?? decision.draft)[horizon];
    const result: Result = !hold || !outcome ? outcome : [decision.playerMarks[horizon],outcome[1],outcome[2],"player mark"];
    const draft: Observation = { decision, route:"draft", owner:decision.owner, result, cost:decision.baseline };
    const sales = scope === "all" ? decision.sales : decision.sales.slice(-1);
    if (scope === "solo" && !sales[0]?.solo) continue;
    if (scope !== "all" && !sales.length) continue;
    rows.push(draft);
    for (const original of sales) {
      const alt = original.models?.[pricing];
      const sale = alt ? {...original, ...alt} : original;
      rows.push({decision, route:"trade", sale, owner:sale.owner, result:sale.results[horizon],
        cost:saleBasis ? sale.cost : decision.baseline});
    }
  }
  return rows;
}

export function compare(rows: Observation[], metric: Metric, paired: boolean) {
  const usable = new Map<string, number>();
  if (paired) for (const row of rows) {
    if (measure(row, metric) != null) usable.set(row.decision.key, (usable.get(row.decision.key) ?? 0) + 1);
  }
  function read(route: Observation["route"]): Reading {
    let n=0, pending=0, missing=0, sum=0;
    for (const row of rows) {
      if (row.route !== route) continue;
      const v = measure(row,metric);
      if (!row.result) pending++;
      else if (v == null || (paired && usable.get(row.decision.key) !== 2)) missing++;
      else { n++; sum+=v; }
    }
    return { n, pending, missing, wins:isRate(metric) ? sum : 0, value:n ? sum/n * (isRate(metric) ? 100 : 1) : null };
  }
  const draft=read("draft"), trade=read("trade");
  const edge=draft.value==null || trade.value==null ? null : draft.value-trade.value;
  return {draft, trade, edge};
}

// Compare like-for-like observations and keep ties distinct from missing data.
export function headToHead(rows:Observation[], metric:Metric) {
  const draft = new Map(rows.filter(row=>!row.sale).map(row=>[row.decision.key,measure(row,metric)]));
  let drafted=0, traded=0, tied=0;
  for (const row of rows) {
    if (!row.sale) continue;
    const a=draft.get(row.decision.key), b=measure(row,metric);
    if (a==null || b==null) continue;
    if (a>b) drafted++;
    else if (b>a) traded++;
    else tied++;
  }
  return {drafted,traded,tied};
}

// Keep one-sided evidence when stress testing the complete-case win rate.
// Every unresolved mature decision can independently be a win or a loss.
export function edgeBounds(rows: Observation[], metric: Metric) {
  if (!isRate(metric)) return null;
  const {draft,trade}=compare(rows,metric,false);
  const d=draft.n+draft.missing, t=trade.n+trade.missing;
  if (!d || !t) return null;
  return {
    low:100*(draft.wins/d-(trade.wins+trade.missing)/t),
    high:100*((draft.wins+draft.missing)/d-trade.wins/t),
  };
}

export function saleCoverage(rows: Observation[], metric: Metric) {
  const sales=rows.filter(r=>r.sale && r.result);
  const unknown=sales.filter(r=>measure(r,metric)==null);
  const deals=(list:Observation[])=>new Set(list.map(r=>r.sale?.tx)).size;
  const prelisting=unknown.filter(r=>r.result?.[4]?.some(g=>g.includes("first quote"))).length;
  const faab=unknown.filter(r=>r.result?.[4]?.some(g=>g.includes("FAAB only"))).length;
  return {total:sales.length, deals:deals(sales), unknown:unknown.length, unknownDeals:deals(unknown), prelisting, faab};
}
