import { strict as assert } from "node:assert";
import { test } from "node:test";
import { stageDailyHistory } from "./historicalObservations";

const source = "community-sf";
const base = { source, label: "Jordan Love", date: "2024-10-27", value: 8035, format: "SF-0.5PPR-noTEP" };
const identities = new Map([["Jordan Love", ["sleeper:6804|ktc:596"]]]);

test("deduplicates a repeated daily record without inventing an observation time", () => {
  const result = stageDailyHistory([base, base], identities);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.duplicates, 1);
  assert.equal(result.accepted[0].date, "2024-10-27");
  assert.equal(result.accepted[0].precision, "date");
  assert.equal("observedAt" in result.accepted[0], false);
});

test("keeps same-date contradictions out of validated records", () => {
  const result = stageDailyHistory([base, {...base, value: 8024}], identities);
  assert.equal(result.accepted.length, 0);
  assert.equal(result.conflicts.length, 2);
});

test("quarantines missing, ambiguous, zero, wrong-format and invalid-date records", () => {
  const mapping = new Map([["Jordan Love", ["one", "two"]]]);
  const result = stageDailyHistory([base, {...base, label:"Unknown"}, {...base,value:0}, {...base,format:"1QB"}, {...base,date:"2024-02-30"}], mapping);
  assert.equal(result.accepted.length, 0);
  assert.equal(result.rejected.length, 5);
});

test("preserves distinct daily values and source identity", () => {
  const result = stageDailyHistory([base, {...base,date:"2024-10-28",value:8000}, {...base,source:"ktc-chart"}], identities);
  assert.equal(result.accepted.length, 3);
  assert.equal(result.conflicts.length, 0);
});

test("rejects quotes after a supplied audit cutoff", () => {
  const result = stageDailyHistory([base, {...base,date:"2024-10-28"}], identities, "2024-10-27");
  assert.equal(result.accepted.length, 1);
  assert.equal(result.rejected.length, 1);
});
