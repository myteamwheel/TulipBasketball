import archive from "@/data/verified-ktc-2026-12-07.json";
import type { DailyTradePrice } from "@/lib/historicalKtc";

export type VerifiedDailyRow = readonly [date: string, value: number];
type Chart = { ktcId: number; name: string; url: string; rows: readonly VerifiedDailyRow[] };
type Archive = { version: string; through: string; format: string; players: Record<string, Chart>; picks: Record<string, Chart> };

export const verifiedKtcArchive = archive as unknown as Archive;
const DAY = 86400000;
const eastern = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

function priorChartQuote(chart: Chart | undefined, date: Date, method: DailyTradePrice["method"]): DailyTradePrice | null {
  if (!chart || !Number.isFinite(+date)) return null;
  const tradeDay = eastern.format(date);
  const oldestDay = new Date(Date.parse(tradeDay) - 7 * DAY).toISOString().slice(0, 10);
  let day: string | undefined;
  let price: number | undefined;
  for (let i = chart.rows.length - 1; i >= 0; i--) {
    const [observationDay, value] = chart.rows[i];
    if (observationDay >= tradeDay) continue;
    if (observationDay < oldestDay || (day !== undefined && day !== observationDay)) break;
    if (price !== undefined && price !== value) return null;
    day = observationDay;
    price = value;
  }
  return day && price !== undefined ? { value: price, date: day, sourceUrls: [chart.url], method } : null;
}

export function priorVerifiedKtcPlayer(sleeperId: string, date: Date) {
  return priorChartQuote(verifiedKtcArchive.players[sleeperId], date, "ARCHIVED_KTC_PRE_TRADE");
}

export function priorVerifiedKtcPick(year: string, round: number, date: Date) {
  const suffix = ["", "1st", "2nd", "3rd", "4th"][round];
  return suffix ? priorChartQuote(verifiedKtcArchive.picks[`${year} Mid ${suffix}`], date, "ARCHIVED_KTC_PICK_TIER") : null;
}

export function getVerifiedKtcRange(rows: readonly VerifiedDailyRow[]) {
  if (!rows.length) return null;
  let high = rows[0], low = rows[0];
  for (const row of rows) {
    if (row[1] > high[1]) high = row;
    if (row[1] < low[1]) low = row;
  }
  return { high, low, count: rows.length };
}
