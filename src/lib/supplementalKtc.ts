import data from "@/data/supplemental-ktc-2026-12-07.json";
import type { DailyTradePrice } from "@/lib/historicalKtc";

type PriceRow = readonly [day: string, price: number, source: number, capturedAt: string | null];
type Series = { name: string; ktcId: number; rows: readonly PriceRow[] };
type Supplemental = {
  version: string; format: string; sources: readonly (readonly [string, string])[];
  players: Record<string, Series>;
};
export const supplementalKtc = data as unknown as Supplemental;
const eastern = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

export function getSupplementalKtc(sleeperId: string, ktcId?: string | null): Series | undefined {
  const match = Object.hasOwn(supplementalKtc.players, sleeperId) ? supplementalKtc.players[sleeperId] : undefined;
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
