import assert from "node:assert/strict";
import test from "node:test";
import { priorVerifiedKtcPlayer, priorVerifiedKtcPick, getVerifiedKtcRange, verifiedKtcArchive } from "./verifiedKtc";

test("a dated chart cannot price a trade during the same Eastern day", () => {
  const quote = priorVerifiedKtcPlayer("6804", new Date("2026-12-08T00:30:00Z"));
  assert.ok(quote);
  assert.ok(quote.date < "2026-12-07");
});
test("no pick quote is invented before the first published observation", () => {
  assert.equal(priorVerifiedKtcPick("2029", 3, new Date("2026-09-07T16:00:00Z")), null);
});
test("verified archive identifies providers and preserves both ownership and source precision", () => {
  assert.equal(Object.keys(verifiedKtcArchive.players).length, 61);
  assert.equal(Object.keys(verifiedKtcArchive.picks).length, 36);
  const row = verifiedKtcArchive.players["6804"];
  assert.equal(row.ktcId, 596);
  const range = getVerifiedKtcRange(row.rows);
  assert.ok(range && range.low[0] < "2026-12-07");
  assert.equal(getVerifiedKtcRange([]), null);
});

test("an ambiguous prior day falls back to the next earlier unambiguous day within seven days", () => {
  const quote = priorVerifiedKtcPick("2029", 4, new Date("2026-11-20T20:10:36.507Z"));
  assert.equal(quote?.date, "2026-11-18");
  assert.equal(quote?.value, 1421);
});
