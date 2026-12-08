import test from 'node:test';
import assert from 'node:assert/strict';
import {acquisitionEvents,secAtEntry,buildPickStudy,classifyUnion,rate,type ResearchMove,type ResearchWeek,type QuoteAccess} from './managerResearchCore';
import {DAY} from './marketInsightsCore';
const at=Date.parse('2023-02-01T12:00:00Z');
const move=(id:string,extra:Partial<ResearchMove>={}):ResearchMove=>({id,at,season:'2023',leagueId:'l',type:'trade',adds:{p:'owner:a'},drops:{p:'owner:b'},picks:[{season:'2024',round:1,original:1,from:'owner:a',to:'owner:b',own:true}],...extra});
const quotes:QuoteAccess={player:()=>[],asset:()=>null};
const cw={season:'2023',week:1,start:at+200*DAY};
const week:ResearchWeek={...cw,rows:[{owner:'owner:a',players:['p'],starters:['p'],points:[15]}]};
test('age uses acquisition date; repeat downloads do not create repeat acquisitions',()=>{
 const m=move('t'),p={p:{name:'Player',position:'RB',birthDate:'2000-04-01',college:'Georgia',draftYear:2021}};
 const rows=acquisitionEvents([m,m],p);assert.equal(rows.length,1);assert.equal(rows[0].age,22);assert.equal(rows[0].sec,true);
});
test('conference affiliations use entry cohort for Texas and Oklahoma; unknown remains unknown',()=>{
 assert.equal(secAtEntry('Texas',2024),false);assert.equal(secAtEntry('Texas',2025),true);assert.equal(secAtEntry('Oklahoma',null),null);assert.equal(secAtEntry(null,null),null);assert.equal(secAtEntry('Southern California',2022),false);
});
test('pick-only swaps excluded; mixed rounds counted once per perspective',()=>{
 const row=move('t',{picks:[...move('t').picks,{season:'2025',round:3,original:2,from:'owner:a',to:'owner:b',own:false}]});
 const out=buildPickStudy([row,row,move('swap',{id:'swap',adds:{},drops:{}})],[],[],quotes,at+400*DAY);
 assert.equal(out.length,1);assert.deepEqual(out[0].rounds,[1,3]);assert.deepEqual(out[0].ownRounds,[1]);assert.equal(out[0].pickCount,2);
});
test('bench points are never credited and missing weekly data remains unknown',()=>{
 const [missing]=buildPickStudy([move('t')],[],[cw],quotes,at+400*DAY);assert.equal(missing.anyUse,null);assert.equal(missing.meaningful,null);
 const bench={...week,rows:[{...week.rows[0],starters:['other'],points:[30]}]};
 const [row]=buildPickStudy([move('t')],[bench],[cw],quotes,at+400*DAY);assert.equal(row.points,0);assert.equal(row.anyUse,false);assert.equal(row.lineupComplete,true);
});
test('first disposal ends lineup credit; reacquisition does not count toward original pick trade',()=>{
 const sell=move('sell',{at:at+100*DAY,adds:{p:'owner:c'},drops:{p:'owner:a'},picks:[]});
 const reacquire=move('buy',{at:at+150*DAY,adds:{p:'owner:a'},drops:{p:'owner:c'},picks:[]});
 const [row]=buildPickStudy([move('t'),sell,reacquire],[week],[cw],quotes,at+400*DAY);assert.equal(row.starts,0);assert.equal(row.expectedWeeks,0);
});
test('lineup credit follows owner identity into a new season and pending cohort is excluded from rates',()=>{
 const next={...week,season:'2024',start:at+300*DAY};const [row]=buildPickStudy([move('t')],[next],[{...cw,season:'2024',start:next.start}],quotes,at+350*DAY);
 assert.equal(row.starts,1);assert.equal(row.points,15);assert.equal(row.mature,false);assert.equal(rate([row],'anyUse').assessed,0);
});
test('appreciation is separate from a realized flip and extra outgoing collateral prevents attribution',()=>{
 const q=(value:number)=>({value,at:new Date(at-DAY).toISOString(),source:'https://keeptradecut.com',daily:false});
 const prices:QuoteAccess={player:()=>[{...q(5000),at:new Date(at+20*DAY).toISOString()},{...q(5500),at:new Date(at+30*DAY).toISOString()}],asset:()=>q(4000)};
 const sell=move('sell',{at:at+100*DAY,adds:{x:'owner:a',p:'owner:c'},drops:{p:'owner:a',extra:'owner:a',x:'owner:c'},picks:[]});
 const [row]=buildPickStudy([move('t'),sell],[],[],prices,at+400*DAY);assert.equal(row.appreciation,true);assert.equal(row.recovered,null);assert.equal(row.flipUnknown,1);
});
test('an isolated fully priced resale must recover full original cost, not just appreciate',()=>{
 const q=(value:number)=>({value,at:new Date(at-DAY).toISOString(),source:'https://keeptradecut.com',daily:false});
 const sell=move('sell',{at:at+100*DAY,adds:{x:'owner:a',p:'owner:c'},drops:{p:'owner:a',x:'owner:c'},picks:[]});
 const prices:QuoteAccess={player:()=>[],asset:id=>q(id.startsWith('pick:')?5000:6000)};
 const [row]=buildPickStudy([move('t'),sell],[],[],prices,at+400*DAY);assert.equal(row.cost,5000);assert.equal(row.flipReturn,6000);assert.equal(row.recovered,true);assert.equal(row.payoff,true);
});
test('unknown is not failure in outcome percentages',()=>{
 assert.equal(classifyUnion(null,false),null);assert.equal(classifyUnion(true,null),true);
 const row=buildPickStudy([move('t')],[],[cw],quotes,at+400*DAY)[0];assert.equal(rate([row],'meaningful').percent,null);assert.equal(rate([row],'meaningful').unknown,1);assert.equal(rate([row],'meaningful').floor,0);assert.equal(rate([row],'meaningful').ceiling,100);
});
test('entire first ownership captures development after year one and keeps ongoing holdings pending',()=>{
 const later={...week,start:at+500*DAY};const calendar=[{...cw,start:later.start}];
 const sell=move('later-sale',{at:at+600*DAY,adds:{p:'owner:c'},drops:{p:'owner:a'},picks:[]});
 const year=buildPickStudy([move('t'),sell],[later],calendar,quotes,at+700*DAY)[0];
 const tenure=buildPickStudy([move('t'),sell],[later],calendar,quotes,at+700*DAY,null)[0];
 assert.equal(year.points,0);assert.equal(tenure.points,15);assert.equal(tenure.mature,true);
 const open=buildPickStudy([move('t')],[later],calendar,quotes,at+700*DAY,null)[0];assert.equal(open.mature,false);assert.equal(open.anyUse,true);
});
test('ever scored is true after a positive start even when later negative scores erase the net points',()=>{
 const negative={...week,week:2,start:week.start+7*DAY,rows:[{...week.rows[0],points:[-20]}]};
 const [row]=buildPickStudy([move('t')],[week,negative],[cw,{...cw,week:2,start:negative.start}],quotes,at+400*DAY);
 assert.equal(row.points,-5);assert.equal(row.anyUse,true);
});
test('ambiguous transfer lists are not treated as a distinct college or falsely assigned a conference', async()=>{
 const {canonicalCollege}=await import('./managerResearchCore');
 assert.equal(canonicalCollege('N.C. State'),'NC State');
 assert.equal(canonicalCollege('Southern Methodist'),'SMU');
 assert.equal(canonicalCollege('Texas-San Antonio'),'UTSA');
 assert.equal(canonicalCollege('Alabama; Georgia Tech'),null);
 assert.equal(secAtEntry('Alabama; Georgia Tech',2020),null);
 assert.equal(secAtEntry('Alabama',2020),true);
});
