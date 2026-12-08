import test from 'node:test';import assert from 'node:assert/strict';
import {helpForPath,metricDefinition,pageHelp,metricDefinitions} from './dashboardHelp';
import {returningEventIds,distribution,draftCohort} from './tendencyMetrics';
import history from '@/data/league-history.json';
test('all dashboard destinations have route-specific reading guidance',()=>{
 for(const route of ['/','/league','/players','/trade-review','/trade-finder','/transactions','/draft-grades','/forecast','/projections','/team-outlook','/team-outlook/trade-impact','/market-insights','/manager-tendencies','/pick-trade-outcomes','/waivers','/audit','/audit/league','/audit/report','/audit/research','/refresh-history','/settings','/data-export','/players/p','/league/m']){const help=helpForPath(route);assert.ok(help,route);assert.ok(help.purpose&&help.read&&help.use);}
 assert.equal(helpForPath('/players/p')?.title,'Player profile');assert.equal(helpForPath('/league/m')?.title,'Team roster profile');
});
test('metric explanations resolve real labels and all guide terms are defined',()=>{
 assert.ok(metricDefinition('Known dynasty capital')?.includes('Player capital plus draft capital'));
 assert.ok(metricDefinition('Current KTC'));assert.ok(metricDefinition('Draft capital'));
 for(const page of pageHelp)for(const term of page.terms)assert.ok(metricDefinitions[term],term);
});
test('conference shares include unknowns and subdivision rollups do not double count',()=>{
 const items=['SEC','Big Ten','Unknown','FCS'].map((g,i)=>({owner:'o',player:g,season:'2025',at:null,weight:i+1,age:null}));
 assert.equal(distribution(items,r=>r.player).reduce((n,r)=>n+r.count,0),10);
 assert.equal(distribution(items,r=>r.player).reduce((n,r)=>n+r.share,0),100);
});
test('returning-player identification looks before the filtered year and ignores repeated copies',()=>{
 const first={id:'1',owner:'a',player:'p',at:'2024-01-01'},next={...first,id:'2',at:'2025-01-01'};
 assert.deepEqual([...returningEventIds([next,first,next])],['2']);
});
test('the draft cohort includes the startup and excludes unfinished drafts, using actual receiving rosters',()=>{
 const rows=draftCohort(history.seasons,(league,roster)=>league+':'+roster,{});
 assert.equal(rows.length,528);assert.equal(rows.filter(r=>r.season==='2021').length,288);
 const startup=history.seasons.find(s=>s.season==='2021')!,pick=startup.drafts.find(d=>d.completed)!.picks[0];
 assert.equal(rows.find(r=>r.season==='2021'&&r.player===pick.playerId)?.owner,startup.leagueId+':'+pick.rosterId);
 assert.equal(rows.find(r=>r.season==='2021')?.at,null);
});
