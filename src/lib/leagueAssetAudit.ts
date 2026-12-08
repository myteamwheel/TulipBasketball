import snapshot from "@/data/league-asset-audit-2026-12-07.json";
import type { SleeperTradedPick } from "@/lib/sleeper";
import type { LeagueHistory } from "@/lib/leagueHistorySource";

export type Cell = string | number | boolean | null;
export type AuditRow = Record<string, Cell>;
export const leagueAudit = snapshot as {
  version: string; captured: string; teams: string[];
  benchmarks: AuditRow[]; stints: AuditRow[]; trades: AuditRow[]; gross: AuditRow[];
  "manager-by-season-position": AuditRow[]; "independent-dec-07-reconciliation": AuditRow[];
  "comparison-summary": AuditRow[]; "net-assets-all-valuations": AuditRow[];
  "orlando-trades-since-christian-watson": AuditRow[]; "historical-price-coverage": AuditRow[];
  "canceled-asset-legs": AuditRow[]; "selected-trades": AuditRow[];
  "sleeper-replay-boundary-gaps": AuditRow[]; "excluded-trades-in-windows": AuditRow[];
};

export const FROZEN_TABLES = {
  managers: ["benchmarks", "Manager benchmarks"],
  "managers-by-season": ["manager-by-season-position", "Manager results by season and position"],
  "dec-07-reconciliation": ["independent-dec-07-reconciliation", "December 7 reconciliation"],
  ownership: ["stints", "Ownership and timing"],
  trades: ["trades", "Trade comparisons"],
  gross: ["gross", "Gross transaction ledger"],
  "frozen-last-15": ["selected-trades", "December 7 · Last 15 trades"],
  "net-trades": ["net-assets-all-valuations", "Net assets and lost acquisitions"],
  "cancellations": ["canceled-asset-legs", "Intermediate cancellations"],
  "valuation-methods": ["comparison-summary", "Valuation comparisons"],
  "orlando-audit": ["orlando-trades-since-christian-watson", "Orlando trade audit"],
  "coverage": ["historical-price-coverage", "Historical KTC coverage"],
  "unresolved": ["sleeper-replay-boundary-gaps", "Ownership discrepancies"],
  "excluded": ["excluded-trades-in-windows", "Excluded and one-sided trades"],
} as const;

export function frozenRows(table: string): AuditRow[] | null {
  return Object.hasOwn(FROZEN_TABLES, table) ? leagueAudit[FROZEN_TABLES[table as keyof typeof FROZEN_TABLES][0]] : null;
}

/** Stable quotes are retained by refresh; qualification is recalculated from the latest archive. */
export function rollingLast15(history: LeagueHistory, rosterIds = [1, 10, 11]): AuditRow[] {
  const targetName = new Map(history.seasons[0]?.managers.map(m => [m.rosterId, m.name]));
  const trades = new Map(history.seasons.flatMap(s => s.trades.filter(tx =>
    tx.status === "complete" && tx.type === "trade" && Number.isSafeInteger(tx.status_updated) && tx.status_updated > 0)
    .map(tx => [tx.transaction_id, { tx, year: s.season }] as const)));
  const sorted = [...trades.values()].sort((a, b) =>
    b.tx.status_updated - a.tx.status_updated || b.tx.transaction_id.localeCompare(a.tx.transaction_id));
  return rosterIds.flatMap(rid => sorted.flatMap(({ tx, year }) => {
    if (!tx.roster_ids.includes(rid)) return [];
    const received: string[] = [], sent: string[] = [];
    for (const [pid, to] of Object.entries(tx.adds ?? {})) {
      const from = tx.drops?.[pid];
      if (from === to) continue;
      const label = history.players[pid]?.name ?? `Sleeper player ${pid}`;
      if (to === rid) received.push(label);
      if (from === rid) sent.push(label);
    }
    for (const raw of tx.draft_picks ?? []) {
      if (!raw || typeof raw !== "object") continue;
      const pick = raw as SleeperTradedPick;
      if (!pick.season || !Number.isInteger(pick.round) || !Number.isInteger(pick.roster_id)) continue;
      const label = `${pick.season} round ${pick.round} · original roster ${pick.roster_id}`;
      if (pick.owner_id === rid && pick.previous_owner_id !== rid) received.push(label);
      if (pick.previous_owner_id === rid && pick.owner_id !== rid) sent.push(label);
    }
    if (!received.length || !sent.length) return [];
    return [{ team: targetName.get(rid) ?? `Roster ${rid}`, completed: new Date(tx.status_updated).toISOString(),
      season: Number(year), transaction: tx.transaction_id, received: received.join(" | "), sent: sent.join(" | ") }];
  }).slice(0, 15).map((row, i) => ({ rank: i + 1, ...row })));
}

function* auditCsvLines(rows: AuditRow[]): Generator<string> {
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const cell = (value: Cell | undefined) => {
    if (value === undefined || value === null || value === "") return "";
    const text = String(value);
    const safe = typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  yield columns.map(cell).join(",") + "\r\n";
  for (const row of rows) yield columns.map(c => cell(row[c])).join(",") + "\r\n";
}

export function encodeAuditCsv(rows: AuditRow[]): string {
  return [...auditCsvLines(rows)].join("");
}

export function streamAuditCsv(rows: AuditRow[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const lines = auditCsvLines(rows);
  return new ReadableStream({
    pull(controller) {
      let block = "";
      while (block.length < 64 * 1024) {
        const line = lines.next();
        if (line.done) {
          if (block) controller.enqueue(encoder.encode(block));
          controller.close();
          return;
        }
        block += line.value;
      }
      controller.enqueue(encoder.encode(block));
    },
  });
}
