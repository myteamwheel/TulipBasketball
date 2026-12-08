/** Date-only historical quotes are staged separately from timestamped data.
 * Identity candidates must be explicitly reviewed before calling this function.
 */
export type DailyHistoryRow = {
  source: string;
  label: string;
  date: string;
  value: number;
  format: string;
};
export type StagedDailyHistory = DailyHistoryRow & { identity: string; precision: "date" };
export type RejectedDailyHistory = { row: DailyHistoryRow; reason: string };

const FORMAT = "SF-0.5PPR-noTEP";

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const t = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === date;
}

export function stageDailyHistory(rows: DailyHistoryRow[], identities: ReadonlyMap<string, readonly string[]>, asOfDate?: string) {
  if (asOfDate !== undefined && !validDate(asOfDate)) throw new Error("Invalid audit cutoff date");
  const groups = new Map<string, Map<number, StagedDailyHistory>>();
  const rejected: RejectedDailyHistory[] = [];
  let duplicates = 0;
  for (const row of rows) {
    const candidates = identities.get(row.label) ?? [];
    const reason = !row.source.trim() ? "missing source" : !validDate(row.date) ? "invalid date" : asOfDate && row.date > asOfDate ? "after audit cutoff" :
      row.format !== FORMAT ? "incompatible format" : !Number.isInteger(row.value) || row.value <= 0 || row.value > 10000 ? "invalid or unavailable value" :
      candidates.length !== 1 ? "identity not uniquely verified" : "";
    if (reason) { rejected.push({row, reason}); continue; }
    const identity = candidates[0];
    const key = JSON.stringify([row.source, identity, row.date, row.format]);
    const values = groups.get(key) ?? new Map<number, StagedDailyHistory>();
    if (values.has(row.value)) duplicates++;
    else values.set(row.value, {...row, identity, precision:"date"});
    groups.set(key, values);
  }
  const accepted: StagedDailyHistory[] = [], conflicts: StagedDailyHistory[] = [];
  for (const values of groups.values()) {
    (values.size === 1 ? accepted : conflicts).push(...values.values());
  }
  return {accepted, conflicts, rejected, duplicates};
}
