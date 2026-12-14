import test from "node:test";
import assert from "node:assert/strict";
import { readStandings, playoffStatus, submittedLineup, leagueProjections } from "./outlookInputs";
import { championshipPath, runLeagueSimulation, type SimulationContext } from "./simulationCore";
import { projectOptimalWeeklyPoints } from "./lineupProjection";

const wins = [4,6,11,8,6,12,11,8,4,2,4,2];
const context: SimulationContext = {
  teams: wins.map((baseWins, i) => ({ id: String(i+1), baseWins, basePoints: 1000 + i, mean: 110, sd: 25 })),
  weeks: [{ pairs: [["6","10"],["11","4"],["2","7"],["9","12"],["3","5"],["1","8"]] }],
  seed: 1, playoffTeams: 6,
};

test("Week 14 standings preserve clinches and eliminations even after a hypothetical trade", () => {
  for (const id of [1, 9, 10, 11, 12]) assert.equal(playoffStatus(wins[id-1], wins, 1, 6), "Eliminated");
  for (const id of [3,4,6,7,8]) assert.equal(playoffStatus(wins[id-1], wins, 1, 6), "Clinched");
  assert.equal(playoffStatus(6, wins, 1, 6), "In contention");
  assert.equal(playoffStatus(5, wins, 1, 6), "In contention");
  for (const override of [undefined, { "11": { mean: 500 }, "1": { mean: 500 } }]) {
    const rows = runLeagueSimulation(context, 500, override);
    assert.equal(rows.reduce((s,r) => s + r.playoffProbability, 0), 6);
    assert.ok(Math.abs(rows.reduce((s,r) => s + r.championshipProbability, 0) - 1) < 1e-9);
    for (const row of rows) {
      assert.ok(row.championshipProbability <= row.playoffProbability);
      if ([1, 9, 10, 11, 12].includes(+row.teamId)) {
        assert.equal(row.playoffProbability, 0);
        assert.equal(row.championshipProbability, 0);
      } else if (![2,5].includes(+row.teamId)) assert.equal(row.playoffProbability, 1);
      assert.ok(row.expectedWins >= wins[+row.teamId-1] && row.expectedWins <= wins[+row.teamId-1]+1);
    }
  }
});

test("verified standings use official decimals, reject partial feeds and mixed weeks", () => {
  const rows = wins.map((w,i) => ({
    roster_id:i+1, owner_id:null, players:null, starters:null, reserve:null, taxi:null,
    settings:{wins:w,losses:13-w,ties:0,fpts:1171,fpts_decimal:28}
  }));
  const ids = rows.map(r => r.roster_id);
  assert.equal(readStandings(rows, ids, 14)?.records.get(11)?.points,1171.28);
  assert.equal(readStandings(rows.slice(1), ids, 14),null);
  rows[0].settings.wins++;
  assert.equal(readStandings(rows, ids, 14),null);
});

test("a settled bracket locks wins and losses, excluding consolation games", () => {
  const games = [
    {m:1,r:1,t1:4,t2:8,w:4},{m:2,r:1,t1:2,t2:7,w:7},
    {m:3,r:2,t1:6,t2:4,t2_from:{w:1},w:6},{m:4,r:2,t1:3,t2:7,t2_from:{w:2},w:3},
    {m:5,r:2,t1:8,t2:2,w:8,p:5},{m:6,r:3,t1:6,t2:3,t1_from:{w:3},t2_from:{w:4},w:3,p:1}
  ];
  const ids = new Map(context.teams.map(t => [+t.id, t.id]));
  assert.equal(championshipPath(games.slice(1),ids,6),undefined);
  const bracket = championshipPath(games,ids,6);
  assert.equal(bracket?.length,5);
  const results = runLeagueSimulation({...context, weeks:[], bracket},100);
  assert.equal(results.find(t=>t.teamId==="3")?.championshipProbability,1);
  assert.equal(results.find(t=>t.teamId==="8")?.championshipProbability,0);
  assert.equal(results.find(t=>t.teamId==="8")?.playoffProbability,1);
  assert.equal(results.find(t=>t.teamId==="11")?.playoffProbability,0);
});

test("submitted starters and actual points are separate, and missing rows never masquerade as zeros", () => {
  const projected = leagueProjections({q:{pts_half_ppr:12,pass_td:3,pass_int:1},r:{pts_half_ppr:0,rec:0},b:{pts_half_ppr:40,rec:80},x:{adp:101}},
    {pass_td:4,pass_int:-1,rec:.5});
  const match = {matchup_id:2,roster_id:11,points:95.86,custom_points:null,starters:["q","r"],players:["q","r","b"]};
  assert.deepEqual(submittedLineup(match,projected,2),{scored:95.86,projection:11,covered:2,slots:2});
  for (const id of ["x","q","0","missing"]) {
    assert.equal(submittedLineup({...match,starters:["q",id]},projected,2).projection,null);
  }
  assert.equal(submittedLineup({...match,custom_points:0},projected,2).scored,0);
});

test("an optimized superflex total requires every slot, without IR, taxi or duplicate players", () => {
  const team = ["QB","QB","RB","RB","WR","WR","TE","WR","TE","WR"].map((position,i) =>
    ({id:String(i),position,projectedPpg:10}));
  assert.equal(projectOptimalWeeklyPoints(team),100);
  for (const invalid of [{slot:"IR"},{slot:"TAXI"},{id:"1"},{projectedPpg:null}]) {
    assert.equal(projectOptimalWeeklyPoints([{...team[0],...invalid},...team.slice(1)]),null);
  }
});
