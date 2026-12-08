import assert from "node:assert/strict";
import test from "node:test";
import { analyzeOwnershipMarket } from "./ownershipMarket";

const at = (hour: number) => new Date(Date.UTC(2026, 11, 7, hour));
const quotes = [ { observedAt: at(8), value: 9000 }, { observedAt: at(17), value: 4000 }, { observedAt: at(19), value: 6000 }, { observedAt: at(20), value: 2000 } ];

test("completion boundaries exclude quotes from before acquisition and at disposal", () => {
  const result = analyzeOwnershipMarket(quotes, at(16), at(20));
  assert.equal(result.high?.value, 6000);
  assert.equal(result.low?.value, 4000);
  assert.equal(result.acquisitionQuote?.value, 9000);
  assert.equal(result.disposalQuote?.value, 6000);
  assert.equal(result.observations, 2);
});
test("unknown acquisition cannot produce a confirmed ownership range", () => {
  assert.equal(analyzeOwnershipMarket(quotes, null, at(20)).high, null);
});
