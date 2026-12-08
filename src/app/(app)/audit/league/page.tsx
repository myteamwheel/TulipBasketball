import { supplementalKtc } from "@/lib/supplementalKtc";
import Link from "next/link";
import { FROZEN_TABLES, frozenRows, leagueAudit, rollingLast15, type Cell } from "@/lib/leagueAssetAudit";
import { getLeagueHistory } from "@/lib/leagueHistory";
import { liveLeagueOpportunities } from "@/lib/liveLeagueOpportunities";
import { formatDateTimeEastern } from "@/lib/format";
import { verifiedKtcArchive } from "@/lib/verifiedKtc";

export const dynamic = "force-dynamic";
export const metadata = { title: "League Asset Audit · Dynasty Boys" };

const HEADERS: Record<string, string> = {
  percent_from_high: "% from high", percent_above_low: "% above low", recent_position_pct: "Recent range %",
  acquisition_range_pct: "Entry range %", disposal_range_pct: "Exit range %", owned_change: "Owned change",
  post_disposal_change: "30-day post-disposal change", change: "At-trade raw difference", percent: "At-trade raw return %",
  median_trade_return_pct: "Median raw at-trade return %", entry_timing_n: "Entry timing sample", exit_timing_n: "Exit timing sample",
  missed_peak: "Peak minus exit", evidence: "Signal evidence",
};
const LEADS: Record<string, string[]> = {
  managers: ["team", "trades", "fully_priced_trades", "median_trade_return_pct", "paired_prices", "median_owned_change", "retained_percent", "net_firsts", "entry_timing_n", "median_entry_range_pct", "exit_timing_n", "median_exit_range_pct"],
  ownership: ["team", "player", "position", "start", "end", "method", "observations", "entry", "exit_value", "high", "low", "acquisition_range_pct", "disposal_range_pct", "owned_change", "missed_peak", "post_disposal_change"],
  opportunities: ["team", "player", "position", "current", "recommended_action", "signal_confidence", "historical_high", "historical_low", "percent_from_high", "percent_above_low", "recent_position_pct", "change_7d_pct", "entry_range_pct", "gain_since_entry", "evidence"],
  trades: ["team", "completed", "transaction", "priced", "assets", "change", "percent", "net_firsts", "net_picks", "sent_subtotal", "received_subtotal"],
};
const display = (value: Cell | undefined) => value === null || value === undefined || value === "" ? "N/A" : typeof value === "number" ? value.toLocaleString("en-US") : typeof value === "boolean" ? value ? "Yes" : "No" : value;

export default async function LeagueAssetAuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const input = await searchParams;
  const query = Object.fromEntries(Object.entries(input).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const table = query.table ?? "managers";
  const live = table === "rolling-last-15" ? await getLeagueHistory() : null;
  const source = table === "opportunities" ? await liveLeagueOpportunities() : live ? rollingLast15(live) : frozenRows(table);
  const base = source ?? leagueAudit.benchmarks;
  const fields = Object.keys(base[0] ?? {});
  const columns = [...new Set([...(LEADS[table] ?? []), ...fields])].filter(k => k !== "profile" && fields.includes(k));
  const text = (query.q ?? "").slice(0, 80).trim().toLowerCase();
  const filters: [string, string | undefined][] = [
    ["team", query.team], [fields.includes("season") ? "season" : "year", query.season],
    ["position", query.position], ["method", query.method], ["retained", query.retained],
  ];
  const dateKey = fields.includes("start") ? "start" : fields.includes("completed") ? "completed" : null;
  const rows = base.filter(row =>
    filters.every(([key, value]) => !value || !fields.includes(key) || String(row[key]) === value) &&
    (!dateKey || !query.from || String(row[dateKey]).slice(0, 10) >= query.from) &&
    (!dateKey || !query.to || String(row[dateKey]).slice(0, 10) <= query.to) &&
    (!text || Object.values(row).some(value => String(value ?? "").toLowerCase().includes(text))));
  const sort = query.sort && columns.includes(query.sort) ? query.sort : null;
  if (sort) rows.sort((a, b) => {
    const x = a[sort], y = b[sort];
    if (x == null || x === "") return y == null || y === "" ? 0 : 1;
    if (y == null || y === "") return -1;
    const comparison = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true });
    return query.dir === "asc" ? comparison : -comparison;
  });
  const pages = Math.max(1, Math.ceil(rows.length / 40));
  const requested = Number(query.page);
  const page = Number.isInteger(requested) ? Math.max(1, Math.min(pages, requested)) : 1;
  const href = (changes: Record<string, string>) => "/audit/league?" + new URLSearchParams({ ...query, ...changes });
  const download = (key: string, fixed = true) => "/api/audit/league-history?" + new URLSearchParams({ table: key, ...(fixed ? { version: leagueAudit.version } : {}) });
  const select = (name: string, title: string, options: string[]) =>
    <label className="flex flex-col gap-1">{title}<select className="rounded border border-neutral-700 bg-neutral-900 p-1" name={name} defaultValue={query[name] ?? ""}><option value="">Any</option>{options.map(value => <option key={value} value={value}>{value === "true" ? "Currently rostered" : value === "false" ? "Past stint" : value}</option>)}</select></label>;
  const seasonField = fields.includes("season") ? "season" : "year";

  return <main className="min-w-0 space-y-5">
    <Link href="/audit" className="text-sm text-emerald-400">← Audit overview</Link>
    <div>
      <h1 className="text-2xl font-semibold">League asset audit</h1>
      <p className="mt-1 text-sm text-neutral-400">12 teams · Frozen checkpoint {formatDateTimeEastern(leagueAudit.captured)} · {leagueAudit.version}</p>
    </div>
    <nav aria-label="Audit tables" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {[["opportunities", "Live opportunities"], ["rolling-last-15", "Rolling last 15"], ...Object.entries(FROZEN_TABLES).map(([key, [, title]]) => [key, title])].map(([key, label]) =>
        <Link className={key === table ? "font-semibold text-emerald-300" : "text-neutral-400 hover:underline"} key={key} href={`/audit/league?table=${key}`} aria-current={key === table ? "page" : undefined}>{label}</Link>)}
    </nav>
    <div className="flex flex-wrap gap-4 text-xs">
      {source ? <a className="underline" href={download(table, !live && table !== "opportunities")}>Download this table</a> : null}
      <a className="underline" href={download("player-prices")}>Verified player quotes</a>
      <a className="underline" href={`/api/audit/player-board-history?version=${supplementalKtc.version}`}>Recovered KTC boards</a>
      <a className="underline" href={download("pick-prices")}>Verified pick quotes</a>
      <a className="underline" href={download("archive-extremes")}>Chart highs and lows</a>
      <Link className="underline" href="/data-export">Dashboard export</Link>
    </div>
    <p className="text-sm text-neutral-400">{table === "opportunities"
      ? "Archived prices add context to the existing recommendations. Price position alone does not trigger a buy or sell."
      : live ? `Sleeper archive checked ${formatDateTimeEastern(live.checkedAt)}. Rebuilt from the latest saved completed trades.`
      : "Timing ranks require comparable observations. Empty prices have no assigned value. Trade returns are raw KTC at the transaction, before any package premium."}</p>
    {table === "managers" ? <p className="text-xs text-neutral-500">Compare medians alongside the sample sizes. Trade retention measures whether the acquired ownership stint was still open at the checkpoint. Pick flows use exact asset identities. The frozen history includes 61 verified player charts through {verifiedKtcArchive.through}.</p> : null}
    <form className="flex flex-wrap items-end gap-3 text-xs">
      <input type="hidden" name="table" value={table} />
      <label className="flex flex-col gap-1">Search <input className="rounded border border-neutral-700 bg-neutral-900 p-1" type="search" name="q" defaultValue={query.q} /></label>
      {fields.includes("team") ? select("team", "Team", [...new Set(base.map(row => String(row.team)))].sort()) : null}
      {fields.includes(seasonField) ? select("season", "Season", [...new Set(base.map(row => String(row[seasonField])))].sort().reverse()) : null}
      {fields.includes("position") ? select("position", "Position", [...new Set(base.map(row => String(row.position)))].sort()) : null}
      {fields.includes("method") ? select("method", table === "valuation-methods" ? "Valuation method" : "Acquisition method", [...new Set(base.map(row => String(row.method)))].sort()) : null}
      {fields.includes("retained") ? select("retained", "Ownership", ["true", "false"]) : null}
      {dateKey ? <><label className="flex flex-col gap-1">From <input className="rounded border border-neutral-700 bg-neutral-900 p-1" type="date" name="from" defaultValue={query.from} /></label><label className="flex flex-col gap-1">To <input className="rounded border border-neutral-700 bg-neutral-900 p-1" type="date" name="to" defaultValue={query.to} /></label></> : null}
      <button className="rounded border border-emerald-800 px-3 py-1.5" type="submit">Apply filters</button>
    </form>
    <div className="max-w-full overflow-x-auto rounded-lg border border-neutral-800">
      <table className="w-full text-left text-xs">
        <thead className="bg-neutral-900"><tr>{columns.map(key => <th scope="col" aria-sort={sort === key ? query.dir === "asc" ? "ascending" : "descending" : "none"} className="whitespace-nowrap p-2" key={key}><Link href={href({ sort: key, dir: sort === key && query.dir !== "asc" ? "asc" : "desc", page: "1" })}>{HEADERS[key] ?? key.replaceAll("_", " ")}{sort === key ? query.dir === "asc" ? " ↑" : " ↓" : ""}</Link></th>)}</tr></thead>
        <tbody>{rows.slice((page - 1) * 40, page * 40).map((row, idx) => <tr key={idx} className="border-t border-neutral-800">{columns.map(key =>
          <td className={key === "evidence" ? "min-w-64 p-2 align-top" : "max-w-80 p-2 align-top"} key={key}>
            {key === "player" && row.profile ? <Link className="underline" href={`/players/${row.profile}`}>{display(row[key])}</Link> : display(row[key])}
          </td>)}</tr>)}</tbody>
      </table>
      {!rows.length ? <p className="p-4 text-sm">No rows match these filters.</p> : null}
    </div>
    <div className="flex gap-4 text-xs text-neutral-400">
      {page > 1 ? <Link className="underline" href={href({ page: String(page - 1) })}>Previous</Link> : null}
      <span>{rows.length.toLocaleString()} rows · page {page}/{pages}</span>
      {page < pages ? <Link className="underline" href={href({ page: String(page + 1) })}>Next</Link> : null}
    </div>
  </main>;
}
