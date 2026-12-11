import { recentRead } from './recentRead';
import { prisma } from './prisma';
import { getAllCurrentRosterEntries } from './queries';
import { computePlayerMarketData } from './marketMetrics';
import { verifiedKtcArchive } from './verifiedKtc';
import { getSupplementalKtc, supplementalKtc } from './supplementalKtc';
import { getLeagueHistory } from './leagueHistory';
import { SLEEPER_LEAGUE_ID, KTC_FORMAT } from './config';
import { ownershipCompletion } from './ownershipMarket';
import { publicTeamName } from './publicIdentity';
import matchups from '@/data/trade-matchups.json';
import { ageOn, mergeInsightHistory, ownedQuotes, saleFollowup, windowRange, supportedOwnershipStart, DAY, type HistoryQuote, type InsightWindow } from './marketInsightsCore';
export type TargetRow = {
  id: string; name: string; position: string; owner: string; age: number|null; change7d: number|null; change30d: number|null; current: number|null; currentAt: string|null; stale: boolean;
  ranges: Record<InsightWindow, ReturnType<typeof windowRange>>;
};
export type HoldRow = { id: string; playerId: string; player: string; position: string; age: number|null; team: string; basis: string; start: string; end: string|null; days: number; high: HistoryQuote|null; latest: HistoryQuote|null; drop: number|null; starts: number; points: number; weeks: number; quotes: number };
export type SaleRow = { playerId: string; player: string; team: string; at: string; transaction: string; horizon: number; sold: HistoryQuote; later: HistoryQuote; change: number };
export type InsightsData = { asOf: string; lineupChecked: string; targets: TargetRow[]; holds: HoldRow[]; sales: SaleRow[]; profilesAvailable: boolean; managerNames: string[] };
async function loadMarketInsights(): Promise<InsightsData> {
  const now=new Date();
  const [entries, history, intervals, profileResult, transactions, captures] = await Promise.all([
    getAllCurrentRosterEntries(), getLeagueHistory(),
    prisma.ownershipInterval.findMany({where:{manager:{league:{sleeperId:SLEEPER_LEAGUE_ID}}},include:{player:true,manager:true},orderBy:{validFrom:'asc'}}),
    prisma.$queryRaw<{playerId:string;birthDate:string|null}[]>`SELECT "playerId", "birthDate" FROM "PlayerFootballProfile"`.then(rows=>({rows,ok:true})).catch(()=>({rows:[],ok:false})),
    prisma.transaction.findMany({where:{league:{sleeperId:SLEEPER_LEAGUE_ID},status:'complete'},select:{sleeperTransactionId:true,rawPayload:true}}),
    prisma.rosterSnapshot.groupBy({by:['playerId','managerId'],where:{manager:{league:{sleeperId:SLEEPER_LEAGUE_ID}}},_min:{observedAt:true}}),
  ]);
  const players=new Map([...intervals,...entries].map(e=>[e.playerId,e.player]));
  const ids=[...players.keys()];
  const observations=await prisma.ktcObservation.findMany({
    where:{playerId:{in:ids},format:KTC_FORMAT,validationStatus:{not:'REJECTED'},observedAt:{lte:now},value:{gt:0}},
    orderBy:{observedAt:'asc'},select:{playerId:true,value:true,observedAt:true,sourceUrl:true,validationStatus:true,validationNote:true},
  });
  const recorded=new Map<string,typeof observations>();
  for(const q of observations) { const rows=recorded.get(q.playerId)??[]; rows.push(q);recorded.set(q.playerId,rows); }
  const market=new Map(ids.map(id=>[id,computePlayerMarketData(now,recorded.get(id)??[])]));
  const birth=new Map(profileResult.rows.map(r=>[r.playerId,r.birthDate]));
  const bySleeper=new Map([...players.values()].map(p=>[p.sleeperId,p]));
  const series=new Map<string,HistoryQuote[]>();
  for (const p of players.values()) {
    const official=verifiedKtcArchive.players[p.sleeperId];
    const boards=p.ktcId?getSupplementalKtc(p.sleeperId,p.ktcId):undefined;
    series.set(p.id,mergeInsightHistory(
      official && p.ktcId===String(official.ktcId) ? official.rows.map(([at,value])=>({at,value,source:official.url,daily:true})) : [],
      boards?.rows.map(([at,value,source])=>({at,value,source:supplementalKtc.sources[source][0],daily:true})) ?? [],
      (recorded.get(p.id)??[]).filter(q=>q.validationStatus==='VALID').map(q=>({at:q.observedAt.toISOString(),value:q.value,source:q.sourceUrl?.startsWith('https://')?q.sourceUrl:'https://keeptradecut.com/dynasty-rankings',daily:false})),now));
  }
  const targets=entries.map(e=>{
    const m=market.get(e.playerId)!;
    const current=m.isStale||m.pendingReview ? null : m.currentValue;
    const quotes=series.get(e.playerId)??[];
    return {id:e.playerId,name:e.player.fullName,position:e.player.position,owner:publicTeamName(e.manager),age:ageOn(birth.get(e.playerId)??null,now),change7d:m.change7d?.points??null,change30d:m.change30d?.points??null,current,currentAt:m.currentObservedAt,stale:m.isStale||m.pendingReview,
      ranges:Object.fromEntries((['1y','2y','all'] as const).map(w=>[w,windowRange(quotes,now,w,current)])) as TargetRow['ranges']};
  });
  const transactionById=new Map(transactions.map(t=>[t.sleeperTransactionId,t.rawPayload]));
  const capturedFrom=new Map(captures.map(r=>[`${r.managerId}:${r.playerId}`,r._min.observedAt]));
  const holds:HoldRow[]=intervals.filter(e=>e.validFrom<now).map(e=>{
    const acquisition=e.sourceTransactionId?ownershipCompletion(transactionById.get(e.sourceTransactionId)??'',e.player.sleeperId,e.manager.sleeperRosterId,'adds'):null;
    const capture=capturedFrom.get(`${e.managerId}:${e.playerId}`);
    const start=supportedOwnershipStart(+e.validFrom,+e.createdAt,capture?+capture:null,acquisition?+acquisition:null);
    const end=e.validTo && e.validTo<now ? e.validTo : now;
    const qs=ownedQuotes(series.get(e.playerId)??[],start.at,+end);
    const high=qs.reduce<HistoryQuote|null>((a,b)=>!a||b.value>a.value?b:a,null);
    const latest=qs.at(-1)??null;
    let starts=0,points=0,weeks=0;
    for(const week of matchups.weeks) {
      if(week.start<start.at||week.start>=+end)continue;
      const season=history.seasons.find(s=>s.leagueId===week.leagueId);
      const manager=season?.managers.find(m=>m.ownerId===e.manager.sleeperUserId);
      const row=week.rows.find(r=>r.roster_id===manager?.rosterId);
      if(!row?.players?.includes(e.player.sleeperId)||!row.starters||!row.starters_points||row.starters.length!==row.starters_points.length)continue;
      const i=row.starters.indexOf(e.player.sleeperId);
      if(i>=0&&!Number.isFinite(row.starters_points[i]))continue;
      weeks++;
      if(i>=0&&Number.isFinite(row.starters_points[i])){starts++;points+=row.starters_points[i];}
    }
    return {id:e.id,playerId:e.playerId,player:e.player.fullName,position:e.player.position,age:ageOn(birth.get(e.playerId)??null,now),team:publicTeamName(e.manager),basis:start.basis,start:new Date(start.at).toISOString(),end:e.validTo?.toISOString()??null,days:Math.max(0,Math.floor((+end-start.at)/DAY)),high,latest,drop:high&&latest&&new Set(qs.map(q=>q.at.slice(0,10))).size>=2 ? high.value-latest.value:null,starts,points:Math.round(points*10)/10,weeks,quotes:qs.length};
  }).filter(r=>!r.end||Date.parse(r.start)<Date.parse(r.end));
  const sales:SaleRow[]=[];
  const seen=new Set<string>();
  for (const season of history.seasons) for(const tx of season.trades) {
    if(tx.type!=='trade'||tx.status!=='complete'||!Number.isSafeInteger(tx.status_updated)||tx.status_updated>+now)continue;
    if(seen.has(tx.transaction_id))continue;
    seen.add(tx.transaction_id);
    for(const [pid,to] of Object.entries(tx.adds??{})){
      const from=tx.drops?.[pid];
      if(from==null||from===to)continue;
      const p=bySleeper.get(pid);if(!p)continue;
      const past=season.managers.find(m=>m.rosterId===from);
      const currentManager=entries.find(e=>e.manager.sleeperUserId===past?.ownerId)?.manager;
      const team=currentManager?publicTeamName(currentManager):past?.name??`Roster ${from}`;
      for(const horizon of [30,90]){
        const result=saleFollowup(series.get(p.id)??[],tx.status_updated,horizon,now);
        if(result)sales.push({playerId:p.id,player:p.fullName,team,at:new Date(tx.status_updated).toISOString(),transaction:tx.transaction_id,horizon,sold:result.sale,later:result.later,change:result.change});
      }
    }
  }
  return {asOf:now.toISOString(),lineupChecked:matchups.checkedAt,targets,holds,sales,profilesAvailable:profileResult.ok,managerNames:[...new Set(entries.map(e=>publicTeamName(e.manager)))].sort()};
}

export const getMarketInsights = recentRead(loadMarketInsights, 120_000);
