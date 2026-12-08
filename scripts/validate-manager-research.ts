import {readFile,writeFile} from 'node:fs/promises';
import {acquisitionEvents,buildPickStudy,rate,type ResearchMove,type ResearchWeek} from '../src/lib/managerResearchCore';
async function main(){
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const [history,archive,meta,lineups]=await Promise.all(['src/data/league-history.json','src/data/league-moves-history.json','src/data/manager-research-metadata.json','src/data/trade-matchups.json'].map(read));
const owner=(leagueId:string,rid:number)=>{const m=history.seasons.find((s:{leagueId:string})=>s.leagueId===leagueId)?.managers.find((m:{rosterId:number})=>m.rosterId===rid);return m?.ownerId?'owner:'+m.ownerId:`${leagueId}:roster:${rid}`;};
const moves:ResearchMove[]=[];const seen=new Set<string>();let independentPerspectives=0;
for(const season of archive.seasons)for(const t of season.transactions){if(seen.has(t.transaction_id)||t.status!=='complete'||!Number.isSafeInteger(t.status_updated)||t.status_updated<t.created)continue;seen.add(t.transaction_id);
 const picks=(t.draft_picks??[]).filter((p:{previous_owner_id:number;owner_id:number})=>p.previous_owner_id!==p.owner_id);
 if(t.type==='trade')for(const rid of new Set(picks.map((p:{previous_owner_id:number})=>p.previous_owner_id)))if(Object.entries(t.adds??{}).some(([pid,to])=>to===rid&&t.drops?.[pid]!==rid))independentPerspectives++;
 moves.push({id:t.transaction_id,at:t.status_updated,season:season.season,leagueId:season.leagueId,type:t.type,adds:Object.fromEntries(Object.entries(t.adds??{}).map(([pid,rid])=>[pid,owner(season.leagueId,Number(rid))])),drops:Object.fromEntries(Object.entries(t.drops??{}).map(([pid,rid])=>[pid,owner(season.leagueId,Number(rid))])),picks:picks.map((p:{season:string;round:number;roster_id:number;previous_owner_id:number;owner_id:number})=>({season:p.season,round:p.round,original:p.roster_id,from:owner(season.leagueId,p.previous_owner_id),to:owner(season.leagueId,p.owner_id),own:p.previous_owner_id===p.roster_id}))});
}
const weeks:ResearchWeek[]=lineups.weeks.map((w:{season:string;week:number;start:number;leagueId:string;rows:{roster_id:number;players:string[];starters:string[];starters_points:number[]}[]})=>({...w,rows:w.rows.map(r=>({owner:owner(w.leagueId,r.roster_id),players:r.players,starters:r.starters,points:r.starters_points}))}));
const rows=buildPickStudy(moves,weeks,meta.calendar,{player:()=>[],asset:()=>null},Date.now());
if(rows.length!==independentPerspectives)throw Error(`Perspective mismatch ${rows.length}/${independentPerspectives}`);
const acquisitions=acquisitionEvents(moves,meta.players);
const round=(n:number)=>rows.filter(r=>r.rounds.some(x=>n===4?x>=4:x===n));
const summary={scope:'Dated recovered transactions only; production adds later live moves and validated price observations',transactions:moves.length,qualifyingPerspectives:rows.length,independentPerspectives,acquisitions:acquisitions.length,managerPlayerPairs:new Set(acquisitions.map(a=>a.owner+':'+a.player)).size,productionByRound:[1,2,3,4].map(n=>({round:n,anyUse:rate(round(n),'anyUse'),meaningful:rate(round(n),'meaningful')})),missingBirthdays:acquisitions.filter(a=>a.age===null).length,missingCollege:acquisitions.filter(a=>a.college===null).length};
await writeFile('/tmp/dynasty-manager-research-validation.json',JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));

}
main().catch(error=>{console.error(error);process.exitCode=1;});
