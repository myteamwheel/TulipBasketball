import assert from "node:assert/strict";
import test from "node:test";
import { retryDatabasePressure } from "./databasePressure";

test("a saturated pool is retried without disguising a failure", async () => {
  let count = 0;
  const delays: number[] = [];
  const value = await retryDatabasePressure(async () => {
    if (++count < 3) throw new Error("Postgres: (EMAXCONN) max client connections reached");
    return 7;
  }, async ms => { delays.push(ms); });
  assert.equal(value, 7);
  assert.equal(count, 3);
  assert.deepEqual(delays, [400, 1200]);
  await assert.rejects(retryDatabasePressure(async () => { throw new Error("EMAXCONN"); }, async () => {}), /EMAXCONN/);
});

test("a validation failure is not retried", async () => {
  let count = 0;
  await assert.rejects(retryDatabasePressure(async () => {
    count++;
    throw new Error("incomplete Sleeper data");
  }, async () => { throw new Error("unexpected retry"); }), /incomplete Sleeper data/);
  assert.equal(count, 1);
});
