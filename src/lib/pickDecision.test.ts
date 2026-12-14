import assert from "node:assert/strict";
import test from "node:test";
import ledger from "../data/pick-decisions.json";
import { compare, headToHead, measure, observations, type Decision, type Sale } from "./pickDecision";

const sale:Sale = { owner:"b",date:"2023-05-30",tx:"1",sent:"1.01",got:"WR",solo:true,weight:1,cost:3200,results:[[4300,180,10,"held"],null] };
const d:Decision = { key:"2023:1:1", year:2023,round:1,slot:1,player:"QB",owner:"a",at:"2023-06-01",baseline:4000,playerMarks:[3900,null],draft:[[4400,0,0,"resold"],null],sales:[{...sale,tx:"0"},sale] };
test("zero starts can be a win and the optional player mark separates a resale from holding",()=>{
  const rows=observations([d],0,"matched",false);
  assert.equal(rows.length,2);
  assert.equal(rows[1].sale?.tx,"1");
  assert.equal(measure(rows[0],"growth"),1);
  assert.equal(measure(rows[0],"either"),1);
  assert.equal(measure(rows[1],"growth"),0);
  assert.equal(measure(rows[1],"either"),1);
  assert.equal(measure(observations([d],0,"matched",true)[0],"growth"),0);
  assert.equal(compare(rows,"growth",true).edge,100);
  assert.equal(compare(rows,"points",true).edge,-180);
  assert.equal(compare(rows,"net",true).edge,100);
});
test("same-slot comparisons exclude both sides of missing or immature outcomes",()=>{
  const unknown=observations([{...d,draft:[[null,5,1,"unknown"]]}],0,"matched",false);
  assert.equal(compare(unknown,"recoup",true).trade.n,0);
  assert.equal(compare(unknown,"either",true).edge,null);
  assert.equal(compare(unknown,"points",true).draft.n,1);
  const pending=compare(observations([d],1,"matched",false),"net",true);
  assert.equal(pending.trade.pending,1);
  assert.equal(pending.draft.missing,0);
});
test("standalone mode never cherry-picks an earlier sale; every decision mode retains all managers",()=>{
  const row={...d,sales:[sale,{...sale,solo:false}]};
  assert.equal(observations([row],0,"solo",false).length,0);
  const all=observations([row,{...d,key:"2",sales:[]}],0,"all",false);
  assert.equal(compare(all,"growth",false).draft.n,2);
  assert.equal(compare(all,"growth",false).trade.n,2);
  assert.equal(compare(all.filter(r=>r.owner==="a"),"recoup",false).edge,null);
});
test("ledger has a single selection per slot and no duplicate sale of a pick within a deal",()=>{
  const data=ledger.rows as unknown as Decision[];
  assert.ok(data.length>=240);
  assert.equal(new Set(data.map(d=>d.key)).size,data.length);
  assert.equal(new Set(data.map(d=>[d.year,d.round,d.slot].join("/"))).size,data.length);
  for(const row of data){
    assert.equal(new Set(row.sales.map(s=>s.tx)).size,row.sales.length);
    for(const s of row.sales) {
      assert.ok(s.weight===null || (s.weight>0 && s.weight<=1));
      assert.equal(s.results.length,2);
      assert.equal(s.results[1]===null,row.draft[1]===null);
    }
  }
});

test("a different seller cost changes the return hurdle without changing actual production",()=>{
  const rows=observations([d],0,"matched",false,true);
  assert.equal(measure(rows[1],"growth"),1);
  assert.equal(measure(rows[1],"points"),180);
  assert.deepEqual(headToHead(rows,"growth"),{drafted:0,traded:0,tied:1});
  assert.deepEqual(headToHead(rows,"points"),{drafted:0,traded:1,tied:0});
  assert.deepEqual(headToHead(rows,"net"),{drafted:0,traded:1,tied:0});
  assert.equal(measure({...rows[1],cost:null},"net"),null);
  assert.equal(measure({...rows[1],result:[1200,0,0,"held"],cost:1000},"growth"),0);
});
test("matured draft holds reconcile to their anniversary values and package fractions stay bounded",()=>{
  const shares=new Map<string,number>();
  for(const row of ledger.rows as unknown as Decision[]){
    for(const [i,outcome] of row.draft.entries()){
      if(outcome?.[3]==="held" && row.playerMarks[i]!=null) assert.equal(outcome[0],row.playerMarks[i]);
      if(outcome?.[3]==="released") assert.equal(outcome[0],0);
    }
    for(const s of row.sales) {
      if(s.solo)assert.equal(s.weight,1);
      if(s.weight==null)continue;
      const key=s.tx+s.owner;
      shares.set(key,(shares.get(key)??0)+s.weight);
    }
  }
  assert.ok([...shares.values()].every(x=>x<=1.0001));
});

import { edgeBounds, saleCoverage } from "./pickDecision";
import archive from "../data/pick-ktc-archive.json";

test("archived charts use unique positive pre-capture Superflex observations",()=>{
  assert.equal(archive.format,"Superflex");
  for(const [key,p] of Object.entries(archive.assets)){
    assert.equal(p.rows.length,new Set(p.rows.map(r=>r[0])).size);
    if(key.includes(":"))assert.equal(p.name.slice(0,4)+":"+p.name[9],key);
    for(const [day,value,index] of p.rows as [string,number,number][]){
      assert.ok(value>0&&value<=9999);
      const capture=archive.sources[index].match(/web\/(\d{8})\d{6}id_\/https:\/\/keeptradecut.com\/dynasty-rankings\//);
      assert.ok(capture && day.replaceAll("-","")<capture[1]);
    }
  }
});
test("unpriced decisions count per pick and bounds retain known evidence on either side",()=>{
  const cash={...sale,results:[[null,0,0,"missing",["FAAB only"]],null]} as Sale;
  const rows=observations([{...d,sales:[cash]},{...d,key:"other",sales:[cash]}],0,"all",false);
  assert.deepEqual(saleCoverage(rows,"growth"),{total:2,deals:1,unknown:2,unknownDeals:1,prelisting:0,faab:2});
  assert.deepEqual(edgeBounds(rows,"growth"),{low:0,high:100});
  assert.equal(edgeBounds(rows,"points"),null);
  assert.equal(edgeBounds(observations([d],1,"all",false),"growth"),null);
});
test("estimated returns stay isolated and cannot overwrite a priced sale",()=>{
  const data=ledger.rows as unknown as Decision[];
  const strict=observations(data,0,"all",false);
  for(const pricing of ["75","100"] as const){
    const scenario=observations(data,0,"all",false,false,pricing);
    assert.equal(strict.length,scenario.length);
    assert.ok(scenario.some((r,i)=>r.result?.[0]!=null && strict[i].result?.[0]==null));
    strict.forEach((r,i)=>{
      if(r.result?.[0]!=null)assert.equal(scenario[i].result?.[0],r.result[0]);
      assert.ok(!r.result?.[5]?.some(n=>n.startsWith("Estimate")));
      if(r.result?.[4]?.some(g=>g.includes("FAAB only")))assert.equal(scenario[i].result?.[0],null);
    });
  }
});
