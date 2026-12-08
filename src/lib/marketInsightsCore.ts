export const DAY = 86400000;
export type HistoryQuote = { value: number; at: string; source: string; daily: boolean };
export type InsightWindow = '1y' | '2y' | 'all';
export function ageOn(birth: string | null, now: Date): number | null {
  if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return null;
  const d = new Date(birth + 'T00:00:00Z');
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== birth || d > now) return null;
  let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}
export function ageMatches(age: number | null, filter: string): boolean {
  return filter === 'all' || (age !== null && (filter === 'under25' ? age < 25 : filter === 'over25' ? age > 25 : filter === 'under27' ? age < 27 : filter === 'over27' ? age > 27 : false));
}
/** Official archives have priority. Conflicting values within a daily source are withheld. */
export function mergeInsightHistory(official: HistoryQuote[], boards: HistoryQuote[], recorded: HistoryQuote[], now: Date): HistoryQuote[] {
  const accepted = new Map<string, HistoryQuote>();
  const blocked = new Set<string>();
  for (const group of [official, boards]) {
    const days = new Map<string, HistoryQuote[]>();
    for (const q of group) {
      if (!Number.isFinite(q.value) || q.value <= 0 || q.value > 9999 || !Number.isFinite(Date.parse(q.at)) || Date.parse(q.at) > +now) continue;
      const day = q.at.slice(0, 10);
      days.set(day, [...(days.get(day) ?? []), q]);
    }
    for (const [day, rows] of days) {
      if (accepted.has(day) || blocked.has(day)) continue;
      if (new Set(rows.map(q => q.value)).size > 1) blocked.add(day);
      else accepted.set(day, rows[0]);
    }
  }
  return [...accepted.values(), ...recorded.filter(q => Number.isFinite(q.value) && q.value > 0 && q.value <= 9999 && Number.isFinite(Date.parse(q.at)) && Date.parse(q.at) <= +now)].sort((a,b) => Date.parse(a.at)-Date.parse(b.at));
}
export function windowRange(quotes: HistoryQuote[], now: Date, window: InsightWindow, current: number | null) {
  const boundary = new Date(now);
  if (window !== 'all') boundary.setUTCFullYear(boundary.getUTCFullYear() - (window === '1y' ? 1 : 2));
  const rows = quotes.filter(q => Date.parse(q.at) <= +now && (window === 'all' || Date.parse(q.at) >= +boundary));
  if (!rows.length) return null;
  const high = rows.reduce((a,b) => b.value > a.value ? b : a);
  const low = rows.reduce((a,b) => b.value < a.value ? b : a);
  const days = new Set(rows.map(q => q.at.slice(0,10))).size;
  return { high, low, count: rows.length, days, first: rows[0].at, last: rows.at(-1)!.at,
    drop: current === null ? null : Math.max(0, high.value-current),
    dropPercent: current === null ? null : Math.max(0, (high.value-current)/high.value*100),
    rebound: current === null ? null : current-low.value };
}
/** Wait through Eastern midnight (05:00 UTC); this is conservative during daylight time. */
export function priorInsightQuote(quotes: HistoryQuote[], at: number, maxDays=7) {
  return quotes.filter(q => (q.daily ? Date.parse(q.at.slice(0,10)) + DAY + 5*3600000 : Date.parse(q.at)) <= at && at-Date.parse(q.at) <= maxDays*DAY).at(-1) ?? null;
}
export function saleFollowup(quotes: HistoryQuote[], soldAt: number, horizon: number, now: Date) {
  const target = soldAt + horizon*DAY;
  if (target > +now) return null;
  const sale = priorInsightQuote(quotes, soldAt);
  const later = priorInsightQuote(quotes, target);
  if (!sale || !later || Date.parse(later.at) <= soldAt) return null;
  return { sale, later, change: later.value-sale.value };
}
export function ownedQuotes(quotes: HistoryQuote[], start: number, end: number) {
  return quotes.filter(q => Date.parse(q.at) >= start && (q.daily ? Date.parse(q.at.slice(0,10))+DAY+5*3600000 : Date.parse(q.at)) < end);
}
/** Legacy replay baselines do not establish acquisition. Use completion or first actual capture. */
export function supportedOwnershipStart(validFrom: number, createdAt: number, firstCapture: number|null, completedAcquisition: number|null) {
  if(completedAcquisition!==null && Number.isFinite(completedAcquisition))return {at:completedAcquisition,basis:'Verified acquisition'};
  const capture=firstCapture!==null && firstCapture>=validFrom ? firstCapture : createdAt;
  return {at:Math.max(validFrom,capture),basis:'First recorded ownership'};
}
