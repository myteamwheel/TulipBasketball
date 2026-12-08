import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, ageMatches, mergeInsightHistory, windowRange, saleFollowup, ownedQuotes, DAY, type HistoryQuote } from './marketInsightsCore';
const now = new Date('2026-12-08T12:00:00Z');
const q = (at: string, value: number, daily=true): HistoryQuote => ({at, value, daily, source:'https://keeptradecut.com'});
test('age filters use completed birthdays and strict under/over thresholds', () => {
  assert.equal(ageOn('1999-12-09',now),26); assert.equal(ageOn('1999-12-08',now),27);
  assert.equal(ageMatches(27,'over27'),false); assert.equal(ageMatches(25,'under25'),false);
  assert.equal(ageMatches(null,'all'),true); assert.equal(ageMatches(null,'under27'),false);
  assert.equal(ageOn('2000-02-30',now),null);
});
test('conflicting daily sources, future and invalid prices are withheld; official source wins', () => {
  const rows=mergeInsightHistory([q('2026-01-01',5000),q('2026-01-01',5500),q('2026-01-02',4000)], [q('2026-01-01',5000),q('2026-01-02',4100)], [q('2026-12-09',9000),q('2026-12-07',0)], now);
  assert.deepEqual(rows.map(x=>x.value),[4000]);
});
test('window peaks exclude older quotes and stale/absent current values stay null', () => {
  const rows=[q('2024-01-01',9000),q('2025-11-01',7000),q('2026-11-01',6000),q('2026-12-08',4000)];
  assert.equal(windowRange(rows,now,'1y',4000)?.drop,2000);
  assert.equal(windowRange(rows,now,'2y',4000)?.drop,3000);
  assert.equal(windowRange(rows,now,'all',4000)?.drop,5000);
  assert.equal(windowRange(rows,now,'all',null)?.drop,null);
});
test('sales require mature horizons, pre-sale daily prices and nearby follow-up coverage', () => {
  const sold=Date.parse('2026-11-01T12:00:00Z');
  const rows=[q('2026-10-31',5000),q('2026-11-01',7000),q('2026-11-30',3500)];
  assert.equal(saleFollowup(rows,sold,30,now)?.change,-1500);
  assert.equal(saleFollowup(rows,sold,90,now),null);
  assert.equal(saleFollowup([rows[0]],sold,30,now),null);
});
test('daily closes cannot be attributed to partial ownership days', () => {
  const start=Date.parse('2026-11-01T12:00:00Z'),end=start+2*DAY;
  assert.deepEqual(ownedQuotes([q('2026-11-01',1000),q('2026-11-02',2000),q('2026-11-03',3000)],start,end).map(x=>x.value),[2000]);
});
test('synthetic January ownership is bounded by capture; completed acquisition can establish earlier ownership', async () => {
  const {supportedOwnershipStart}=await import('./marketInsightsCore');
  const baseline=Date.parse('2026-01-01'),created=Date.parse('2026-09-20'),capture=Date.parse('2026-08-13'),acquired=Date.parse('2026-05-31');
  assert.equal(supportedOwnershipStart(baseline,created,capture,null).at,capture);
  assert.equal(supportedOwnershipStart(baseline,created,null,null).at,created);
  assert.equal(supportedOwnershipStart(baseline,created,capture,acquired).at,acquired);
});
test('a daily close is withheld around UTC midnight until the Eastern day has ended', async () => {
  const {priorInsightQuote}=await import('./marketInsightsCore');
  const rows=[q('2026-10-31',5000)];
  assert.equal(priorInsightQuote(rows,Date.parse('2026-11-01T02:00:00Z')),null);
  assert.equal(priorInsightQuote(rows,Date.parse('2026-11-01T06:00:00Z'))?.value,5000);
});
