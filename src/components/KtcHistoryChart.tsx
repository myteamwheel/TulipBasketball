"use client";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDateEastern, formatDateTimeEastern, formatPoints, formatSigned } from "@/lib/format";

interface Quote { value: number; observedAt: string }
interface Point extends Quote { validationStatus: string }
interface Ownership { id: string; manager: string; start: string; end: string; open: boolean; high: Quote | null; low: Quote | null }
const DAY_MS = 86400000;
const WINDOWS = [{ label: "30D", days: 30 }, { label: "90D", days: 90 }, { label: "1Y", days: 365 }, { label: "All", days: null }];
const COLORS = ["#2563eb", "#7c3aed", "#0e7490", "#b45309", "#be185d"];
function easternDay(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
function dailyClose(points: Point[]) {
  const days = new Map<string, Point>();
  for (const point of points) days.set(easternDay(point.observedAt), point);
  return [...days.values()];
}

export default function KtcHistoryChart({ points, ownership = [], career = [] }: {
  points: Point[]; ownership?: Ownership[]; career?: (Quote | null)[];
}) {
  const [windowDays, setWindowDays] = useState<number | null>(90);
  const [mode, setMode] = useState<"daily" | "raw">("daily");
  const [stintId, setStintId] = useState("");
  const [season, setSeason] = useState("");
  const valid = useMemo(() => points
    .filter(q => q.validationStatus === "VALID" && Number.isFinite(q.value) && q.value > 0 && Number.isFinite(Date.parse(q.observedAt)))
    .sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt)), [points]);
  const activeStint = ownership.find(s => s.id === stintId);
  const years = [...new Set(valid.map(q => easternDay(q.observedAt).slice(0, 4)))].reverse();
  const end = valid.at(-1);
  const filtered = (mode === "daily" ? dailyClose(valid) : valid).filter(q => {
    const at = Date.parse(q.observedAt);
    if (activeStint && !(at >= Date.parse(activeStint.start) && at < Date.parse(activeStint.end))) return false;
    if (season && !easternDay(q.observedAt).startsWith(season)) return false;
    return activeStint || season || windowDays === null || !end || at >= Date.parse(end.observedAt) - windowDays * DAY_MS;
  });
  const chartData: { ts: number; value: number | null }[] = [];
  for (const quote of filtered) {
    const ts = Date.parse(quote.observedAt);
    const prior = chartData.at(-1);
    if (prior && ts - prior.ts > 7 * DAY_MS) chartData.push({ ts: (prior.ts + ts) / 2, value: null });
    chartData.push({ ts, value: quote.value });
  }
  const first = filtered[0], last = filtered.at(-1);
  const from = first ? Date.parse(first.observedAt) : 0;
  const to = last ? Date.parse(last.observedAt) : 0;
  const delta = first && last && filtered.length >= 2 ? last.value - first.value : null;
  const shown = (activeStint ? [activeStint] : ownership);
  const inView = (ts: number) => ts >= from && ts <= to;
  const scale = chartData.flatMap(p => p.value === null ? [] : [p.value]);
  const careerMarkers = career.flatMap((q, i) => q && inView(Date.parse(q.observedAt))
    ? [{ ...q, title: i === 0 ? "Recorded high" : "Recorded low", color: i === 0 ? "#15803d" : "#b45309" }] : []);
  const ownedMarkers = shown.flatMap(s => [s.high, s.low].flatMap((q, i) => q && inView(Date.parse(q.observedAt))
    ? [{ ...q, title: s.manager + (i === 0 ? " ownership high" : " ownership low"), color: "#2563eb" }] : []));
  for (const q of [...careerMarkers, ...ownedMarkers]) scale.push(q.value);
  const minimum = scale.length ? Math.min(...scale) : 0, maximum = scale.length ? Math.max(...scale) : 0;
  if (!valid.length) return <p className="text-sm text-neutral-500">No validated observations yet.</p>;
  return <div className="market-chart">
    <div className="market-chart-toolbar">
      <div className="market-chart-windows" role="group" aria-label="Chart period">
        {WINDOWS.map(item => <button type="button" key={item.label} aria-pressed={!activeStint && !season && windowDays === item.days} onClick={() => { setStintId(""); setSeason(""); setWindowDays(item.days); }} className={!activeStint && !season && windowDays === item.days ? "active" : ""}>{item.label}</button>)}
      </div>
      <div className="market-chart-windows" role="group" aria-label="Chart data mode">
        <button type="button" aria-pressed={mode === "daily"} className={mode === "daily" ? "active" : ""} onClick={() => setMode("daily")}>Daily close</button>
        <button type="button" aria-pressed={mode === "raw"} className={mode === "raw" ? "active" : ""} onClick={() => setMode("raw")}>All observations</button>
      </div>
    </div>
    <div className="my-2 flex flex-wrap gap-3 text-xs">
      <label>Season <select className="rounded border border-neutral-700 bg-neutral-900 p-1" value={season} onChange={e => { setSeason(e.target.value); setStintId(""); }}><option value="">Any</option>{years.map(year => <option key={year}>{year}</option>)}</select></label>
      {ownership.length ? <label>Ownership stint <select className="max-w-full rounded border border-neutral-700 bg-neutral-900 p-1" value={stintId} onChange={e => { setStintId(e.target.value); setSeason(""); }}><option value="">All recorded stints</option>{ownership.map(stint => <option key={stint.id} value={stint.id}>{stint.manager} · {formatDateEastern(stint.start)}</option>)}</select></label> : null}
    </div>
    <div className="market-chart-summary">
      <div><strong>{last ? formatPoints(last.value) : "—"}</strong><span>KTC · latest in view {last ? formatDateEastern(last.observedAt) : "unavailable"}</span></div>
      <div className={delta === null ? "" : delta >= 0 ? "positive" : "negative"}>{delta === null ? "No comparable change" : formatSigned(delta) + " pts in view"}</div>
    </div>
    {filtered.length >= 2 && to > from ? <div className="market-chart-plot">
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
          <XAxis dataKey="ts" type="number" scale="time" domain={[from, to]} minTickGap={30} tick={{ fontSize: 11, fill: "var(--chart-tick)" }} tickFormatter={ts => formatDateEastern(new Date(Number(ts)).toISOString())} />
          <YAxis domain={[Math.max(0, minimum - 20), maximum + 20]} tick={{ fontSize: 11, fill: "var(--chart-tick)" }} />
          <Tooltip labelFormatter={ts => formatDateTimeEastern(new Date(Number(ts)).toISOString())} formatter={value => [formatPoints(Number(value)) + " KTC", "Value"]} contentStyle={{ background: "var(--surface)", color: "var(--foreground)", border: "1px solid var(--border-strong)", borderRadius: 8, fontSize: 13 }} />
          {shown.map((stint, index) => {
            const start = Date.parse(stint.start), end = Date.parse(stint.end);
            const color = COLORS[index % COLORS.length];
            if (end < from || start > to) return null;
            return <ReferenceArea key={stint.id} x1={Math.max(start, from)} x2={Math.min(end, to)} fill={color} fillOpacity={0.12} stroke="none" />;
          })}
          {shown.flatMap(stint => [{ at: Date.parse(stint.start), label: "Acquired" }, ...(!stint.open ? [{ at: Date.parse(stint.end), label: "Disposed" }] : [])]
            .filter(event => inView(event.at)).map(event => <ReferenceLine key={stint.id + event.label} x={event.at} stroke="#64748b" strokeDasharray="3 3" />))}
          <Line type="linear" dataKey="value" stroke="var(--positive)" strokeWidth={2} connectNulls={false} dot={filtered.length <= 15} activeDot={{ r: 5 }} isAnimationActive={false} />
          {[...ownedMarkers, ...careerMarkers].map((q, i) => <ReferenceDot key={q.title + q.observedAt + i} x={Date.parse(q.observedAt)} y={q.value} r={4} fill={q.color} />)}
        </LineChart>
      </ResponsiveContainer>
    </div> : <p className="market-chart-plot market-chart-empty">There are fewer than two observations in this view.</p>}
    {shown.length ? <ul className="flex flex-wrap gap-x-3 text-xs text-neutral-400">
      {shown.map((stint, i) => <li key={stint.id}><span aria-hidden style={{ color: COLORS[i % COLORS.length] }}>● </span>{stint.manager}</li>)}
    </ul> : null}
    <p className="market-chart-note">Shading marks verified ownership. Dashed lines mark acquisitions and disposals. Colored dots mark recorded extremes. A break indicates more than seven days between observations.</p>
  </div>;
}
