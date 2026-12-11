import type {HistorySeason} from './leagueHistorySource';
export function draftCohort(seasons:Pick<HistorySeason,'leagueId'|'season'|'drafts'>[],owner:(league:string,roster:number)=>string,dates:Record<string,string|null>){
 return seasons.flatMap(s=>s.drafts.filter(d=>d.completed).flatMap(d=>d.picks.filter(p=>Number.isInteger(p.rosterId)&&p.rosterId>0).map(p=>({owner:owner(s.leagueId,p.rosterId),player:p.playerId,season:s.season,at:dates[d.id]??null,draft:d.id,round:p.round}))));
}
export type RosterRecord={owner:string;player:string;season:string;firstAt:string|null;weeks:number;starts:number;points:number;ageSum:number;ageWeeks:number;youngWeeks:number};
export type CohortItem={owner:string;player:string;season:string;at:string|null;weight:number;age:number|null;ageWeight?:number;youngWeight?:number};
export function uniqueCohort(items:CohortItem[],byOwner=false):CohortItem[]{
 const saved=new Map<string,CohortItem>();
 for(const item of items){const id=(byOwner?item.owner+':':'')+item.player;const before=saved.get(id);if(!before||item.at&&(!before.at||item.at<before.at))saved.set(id,{...item,weight:1});}
 return [...saved.values()];
}
export function distribution(items:CohortItem[],group:(row:CohortItem)=>string){
 const counts=new Map<string,number>();let total=0;for(const item of items){if(!Number.isFinite(item.weight)||item.weight<=0)continue;const name=group(item)||'Unknown';counts.set(name,(counts.get(name)??0)+item.weight);total+=item.weight;}
 return [...counts].map(([name,count])=>({name,count,share:total?count/total*100:0,total})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}
export function tendencySummary(items:CohortItem[],college:(id:string)=>string|null){
 const total=items.reduce((n,r)=>n+r.weight,0),knownAge=items.reduce((n,r)=>n+(r.ageWeight??(r.age===null?0:r.weight)),0),young=items.reduce((n,r)=>n+(r.youngWeight??(r.age!==null&&r.age<25?r.weight:0)),0);
 const averageAge=knownAge?items.reduce((n,r)=>n+(r.age??0)*(r.ageWeight??(r.age===null?0:r.weight)),0)/knownAge:null;
 const schools=distribution(items,r=>college(r.player)??'Unknown').filter(r=>r.name!=='Unknown');
 const schoolTotal=schools.reduce((n,r)=>n+r.count,0);
 return {total,uniquePlayers:new Set(items.map(r=>r.player)).size,knownAge,young,youngShare:knownAge?young/knownAge*100:null,averageAge,schoolCount:schools.length,topSchool:schools[0]?.name??null,topThreeShare:schoolTotal?schools.slice(0,3).reduce((n,r)=>n+r.count,0)/schoolTotal*100:null};
}
export function conferenceLeans(team:CohortItem[],league:CohortItem[],conference:(r:CohortItem)=>string){const baseline=new Map(distribution(league,conference).map(r=>[r.name,r.share]));return distribution(team,conference).filter(r=>r.name!=='Unknown').map(r=>({...r,leagueShare:baseline.get(r.name)??0,lean:r.share-(baseline.get(r.name)??0)})).sort((a,b)=>b.lean-a.lean);}
export function returningEventIds(events:{id:string;owner:string;player:string;at:string}[]):Set<string>{const seen=new Set<string>(),returning=new Set<string>(),ids=new Set<string>();for(const e of [...events].sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id))){if(ids.has(e.id))continue;ids.add(e.id);const key=e.owner+':'+e.player;if(seen.has(key))returning.add(e.id);seen.add(key);}return returning;}


export function conferenceCategory(background: { conference: string | null; division: string } | null | undefined, subdivision = false) {
  if (!background) return "Unknown";
  if (subdivision || background.division === "FCS") return background.division;
  return background.conference ?? "Unknown";
}
