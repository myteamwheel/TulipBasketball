import test from 'node:test';
import assert from 'node:assert/strict';
import { boundedTradeFitScore, fitsRoster, packageMotive, preservesStartingQuarterbacks, rosterCutsRequired, windowMotive } from './tradeEligibility';
test('overfull rosters and incoming taxi players still need real space', () => {
 assert.equal(fitsRoster(25, 1, 3, 24), false);
 assert.equal(fitsRoster(24, 0, 1, 24), false);
 assert.equal(fitsRoster(25, 2, 1, 24), true);
});
test('window fit rejects old production for rebuilders and picks-only contender returns', () => {
 const veteran = {isPick:false, age:32, position:'QB', hasProjection:true, value:5000, needed:true};
 assert.equal(windowMotive('REBUILDER', [veteran], 5000), null);
 assert.ok(windowMotive('CONTENDER', [veteran], 5000));
 assert.equal(windowMotive('CONTENDER', [{...veteran,isPick:true}], 5000), null);
 assert.ok(windowMotive('REBUILDER', [{...veteran,age:23}], 5000));
 assert.equal(windowMotive('REBUILDER', [{...veteran,age:23,value:300},veteran], 5000), null);
});
test('trade fit scores preserve target ordering instead of tying at the low-confidence ceiling', () => {
 assert.equal(boundedTradeFitScore(67), 67);
 assert.equal(boundedTradeFitScore(82), 82);
 assert.ok(boundedTradeFitScore(82) > boundedTradeFitScore(67));
 assert.equal(boundedTradeFitScore(120), 92);
});


test("conditional trades label existing cleanup without increasing the active overage", () => {
 assert.equal(rosterCutsRequired(27, 2, 1, 24), 2);
 assert.equal(rosterCutsRequired(27, 1, 1, 24), 3);
 assert.equal(rosterCutsRequired(27, 0, 1, 24), null);
 assert.equal(rosterCutsRequired(24, 0, 1, 24), null);
 assert.equal(rosterCutsRequired(27, 3, 0, 24), 0);
});

test("a contender can exchange futures for direct weekly production at a different position", () => {
 const future = { isPick: true, age: null, position: "PICK", hasProjection: false, value: 4500, needed: false };
 const player = { isPick: false, age: 28, position: "WR", hasProjection: true, value: 4200, needed: false };
 assert.ok(packageMotive("CONTENDER", [player], [future]));
 assert.equal(packageMotive("CONTENDER", [{ ...player, hasProjection: false }], [future]), null);
 assert.ok(packageMotive("REBUILDER", [future], [player]));
});


test("a rebuilder requires most incoming package value in future assets", () => {
 const veteran = { isPick: false, age: 31, position: "RB", hasProjection: true, value: 3000, needed: false };
 const prospect = { ...veteran, age: 22, value: 2000 };
 assert.equal(packageMotive("REBUILDER", [veteran, prospect], [{ ...prospect, value: 4500 }]), null);
 assert.ok(packageMotive("REBUILDER", [{ ...prospect, value: 3000 }, veteran], [{ ...prospect, value: 5000 }]));
});

test("superflex teams retain their two usable starting quarterbacks", () => {
 assert.equal(preservesStartingQuarterbacks(2, 1, 0), false);
 assert.equal(preservesStartingQuarterbacks(2, 1, 1), true);
 assert.equal(preservesStartingQuarterbacks(3, 1, 0), true);
});
