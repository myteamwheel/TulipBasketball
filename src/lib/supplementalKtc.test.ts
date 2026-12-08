import assert from "node:assert/strict";
import test from "node:test";
import { getSupplementalKtc, originalSupplementalKtc, priorSupplementalKtc, supplementalKtc } from "./supplementalKtc";

test("supplemental archive preserves identity, date bounds and provenance", () => {
  const total = Object.values(supplementalKtc.players).reduce((sum, series) => sum + series.rows.length, 0);
  assert.equal(Object.keys(supplementalKtc.players).length, 816);
  assert.equal(total, 38997);
  assert.equal(Object.values(originalSupplementalKtc.players).reduce((sum, x) => sum + x.rows.length, 0), 19273);
  assert.ok(Object.values(supplementalKtc.players).every(p => new Set(p.rows.map(([date]) => date)).size === p.rows.length));
  const row = getSupplementalKtc("10213", "1460");
  assert.ok(row);
  assert.equal(getSupplementalKtc("10213", "1461"), undefined);
  assert.equal(getSupplementalKtc("13342"), undefined);
  const quote = priorSupplementalKtc("10213", new Date("2026-09-08T01:00:00Z"), "1460");
  assert.ok(quote);
  assert.ok(quote.date < "2026-09-07");
  assert.match(quote.sourceUrls[0], /^https:\/\/(github\.com\/|www\.sleeperleader\.com\/)/);
  assert.equal(priorSupplementalKtc("10213", new Date("2020-12-31T12:00:00Z")), null);
});
