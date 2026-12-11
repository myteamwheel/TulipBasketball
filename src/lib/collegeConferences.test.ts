import test from 'node:test';import assert from 'node:assert/strict';
import {collegeBackground} from './collegeConferences';
import {distribution,uniqueCohort,tendencySummary} from './tendencyMetrics';
test('Big Ten and SEC realignments are dated to the season before NFL entry',()=>{
 assert.equal(collegeBackground('Oregon',2020).conference,'Pac-12');
 assert.equal(collegeBackground('Oregon',2025).conference,'Big Ten');
 assert.equal(collegeBackground('USC',2023).conference,'Pac-12');
 assert.equal(collegeBackground('USC',2025).conference,'Big Ten');
 assert.equal(collegeBackground('Texas',2024).conference,'Big 12');
 assert.equal(collegeBackground('Texas',2025).conference,'SEC');
});
test('FCS, lower division and current alignment are distinct',()=>{
 assert.equal(collegeBackground('North Dakota State',2021).division,'FCS');
 assert.equal(collegeBackground('North Dakota State',2021).conference,'Missouri Valley');
 assert.equal(collegeBackground('Eastern Illinois',2014).division,'FCS');
 assert.equal(collegeBackground('Chadron State',2021).division,'D2');
 assert.equal(collegeBackground('Oregon',2020,'current').conference,'Big Ten');
 assert.equal(collegeBackground('No College',2018).conference,'Other pathways');
});
test('school transition and missing entry years never use a guessed historical conference',()=>{
 assert.equal(collegeBackground('James Madison',2020).division,'FCS');
 assert.equal(collegeBackground('James Madison',2025).division,'FBS');
 assert.equal(collegeBackground('Texas',null).conference,'Unknown');
 assert.equal(collegeBackground('Unknown College',2023).conference,'Unknown');assert.equal(collegeBackground('Chadron State',2008).division,'Unknown');
 assert.equal(collegeBackground('Florida; LSU',2023).conference,'Unknown');
});
test('unique players and weekly roster spots use distinct denominators',()=>{
 const items=[{owner:'a',player:'p',season:'2022',at:'2022-01-01',weight:10,age:24},{owner:'a',player:'p',season:'2023',at:'2023-01-01',weight:8,age:25},{owner:'b',player:'q',season:'2023',at:'2023-01-01',weight:2,age:28}];
 assert.equal(uniqueCohort(items).length,2);assert.equal(distribution(items,r=>r.player)[0].share,90);
 assert.equal(distribution(uniqueCohort(items),r=>r.player)[0].share,50);
 assert.equal(tendencySummary(items,()=>null).youngShare,50);
 assert.equal(tendencySummary(uniqueCohort(items),()=>null).youngShare,50);
});


test("FCS conferences share one recalculated historical roster percentage", async () => {
 const { conferenceCategory, distribution } = await import("./tendencyMetrics");
 const items = [
  { player: "a", school: "North Dakota State", weight: 5 },
  { player: "b", school: "Eastern Illinois", weight: 3 },
  { player: "c", school: "Michigan", weight: 2 },
 ].map(row => ({ ...row, owner: "owner", season: "2026", at: null, age: null }));
 const schools = new Map(items.map(row => [row.player, row.school]));
 const grouped = distribution(items, row => conferenceCategory(collegeBackground(schools.get(row.player) ?? null, 2014)));
 assert.deepEqual(grouped.map(({ name, count, share }) => [name, count, share]), [["FCS", 8, 80], ["Big Ten", 2, 20]]);
});
