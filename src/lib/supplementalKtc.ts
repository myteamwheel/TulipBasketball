import data from "@/data/supplemental-ktc-2026-12-07.json";
import extraData from "@/data/supplemental-ktc-sleeperleader-2026-12-07.json";
import type { DailyTradePrice } from "@/lib/historicalKtc";

type PriceRow = readonly [day: string, price: number, source: number, capturedAt: string | null];
type Series = { name: string; ktcId: number; rows: readonly PriceRow[] };
type Supplemental = {
  version: string; format: string; sources: readonly (readonly [string, string])[];
  players: Record<string, Series>;
};
export const originalSupplementalKtc = data as unknown as Supplemental;
const addition = extraData as unknown as Supplemental;

function withAdditionalBoards(base: Supplemental, next: Supplemental): Supplemental {
  const combined = { ...base.players };
  for (const [sleeperId, series] of Object.entries(next.players)) {
    const prior = combined[sleeperId];
    if (prior && prior.ktcId !== series.ktcId) continue;
    const supplemental = series.rows.map(([day, value, source, captured]) =>
      [day, value, base.sources.length + source, captured] as const);
    const savedDays = new Set(prior?.rows.map(([day]) => day));
    const rows = [...(prior?.rows ?? []), ...supplemental.filter(([day]) => !savedDays.has(day))];
    combined[sleeperId] = { ...series, rows: rows.sort((a, b) => a[0].localeCompare(b[0])) };
  }
  return { version: next.version, format: base.format, sources: [...base.sources, ...next.sources], players: combined };
}

export const supplementalKtc = withAdditionalBoards(originalSupplementalKtc, addition);
const eastern = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

export function getSupplementalKtc(sleeperId: string, ktcId?: string | null, archive = supplementalKtc): Series | undefined {
  const match = Object.hasOwn(archive.players, sleeperId) ? archive.players[sleeperId] : undefined;
  return match && (!ktcId || String(match.ktcId) === ktcId) ? match : undefined;
}

export function priorSupplementalKtc(sleeperId: string, when: Date, ktcId?: string | null): DailyTradePrice | null {
  const series = getSupplementalKtc(sleeperId, ktcId);
  if (!series || !Number.isFinite(+when)) return null;
  const boundary = eastern.format(when);
  const oldest = new Date(Date.parse(boundary) - 7 * 86400000).toISOString().slice(0, 10);
  // Do not use a same-day board even if it has a capture time. The third-party
  // snapshot establishes a board date, not an exact upstream pricing event.
  const row = series.rows.findLast(([day]) => day < boundary && day >= oldest);
  return row ? { date: row[0], value: row[1], sourceUrls: [supplementalKtc.sources[row[2]][0]],
    method: "SUPPLEMENTAL_KTC_BOARD" } : null;
}
