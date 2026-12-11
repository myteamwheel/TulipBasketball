import { recentRead } from './recentRead';
import {cache} from 'react';
import {prisma} from './prisma';
import {getAllManagers} from './queries';
import {getLeagueHistory,getFrozenTradePrices} from './leagueHistory';
import {SLEEPER_LEAGUE_ID,KTC_FORMAT} from './config';
import {publicTeamName} from './publicIdentity';
import {collegeBackground,collegeReference} from './collegeConferences';
import {ageOn} from './marketInsightsCore';
import {draftCohort,type RosterRecord} from './tendencyMetrics';
import draftSelections from '@/data/draft-selections.json';
import {tradeTransferIsValid} from './dataIntegrity';
import {mergeInsightHistory,priorInsightQuote,type HistoryQuote} from './marketInsightsCore';
import {verifiedKtcArchive} from './verifiedKtc';
import {getSupplementalKtc,supplementalKtc} from './supplementalKtc';
import {acquisitionEvents,buildPickStudy,canonicalCollege,type ResearchMove,type ResearchWeek,type PlayerMeta} from './managerResearchCore';
import type {SleeperTransaction,SleeperTradedPick} from './sleeper';
import recoveredMoves from '@/data/league-moves-history.json';
import metadata from '@/data/manager-research-metadata.json';
import matchups from '@/data/trade-matchups.json';
import recoveredPrices from '@/data/trade-chart-prices.json';
import type {RecoveredTradePrices} from './historicalKtc';
export type RosterMix={owner:string;season:string;weeks:number;total:number;positions:Record<string,number>;colleges:Record<string,number>};
export type ManagerResearchData=Awaited<ReturnType<typeof loadManagerResearch>>;
async function loadManagerResearch(includePickStudy = true){
  const now=new Date();
  const [history,managers,stored,dbPlayers,profiles,frozenPrices,currentEntries]=await Promise.all([
    getLeagueHistory(),getAllManagers(),
    prisma.transaction.findMany({where:{league:{sleeperId:SLEEPER_LEAGUE_ID},status:'complete'},select:{id:true,sleeperTransactionId:true,rawPayload:true}}),
    includePickStudy ? prisma.player.findMany({select:{id:true,sleeperId:true,ktcId:true,fullName:true,position:true}}) : [],
    prisma.$queryRaw<{sleeperId:string;birthDate:string|null;college:string|null;draftYear:number|null}[]>`SELECT "sleeperId","birthDate",college,"draftYear" FROM "PlayerFootballProfile"`.catch(()=>[]),
    includePickStudy ? getFrozenTradePrices() : new Map(),
    prisma.ownershipInterval.findMany({where:{validTo:null,manager:{isActive:true,league:{sleeperId:SLEEPER_LEAGUE_ID}}},include:{player:true,manager:true}}),
  ]);
  const owners:Record<string,string>={};
  for(const s of history.seasons)for(const m of s.managers)owners[m.ownerId?'owner:'+m.ownerId:`${s.leagueId}:roster:${m.rosterId}`]=m.name;
  for(const m of managers)owners['owner:'+m.sleeperUserId]=publicTeamName(m);
  const owner=(leagueId:string,rid:number)=>{const m=history.seasons.find(s=>s.leagueId===leagueId)?.managers.find(m=>m.rosterId===rid);return m?.ownerId?'owner:'+m.ownerId:`${leagueId}:roster:${rid}`;};
  const raw=new Map<string,{tx:SleeperTransaction;leagueId:string;season:string}>();
  const add=(tx:SleeperTransaction,leagueId:string,season:string)=>raw.set(tx.transaction_id,{tx,leagueId,season});
  for(const s of recoveredMoves.seasons)for(const tx of s.transactions)add(tx as unknown as SleeperTransaction,s.leagueId,s.season);
  for(const s of history.seasons)for(const tx of s.transactions??s.trades)add(tx,s.leagueId,s.season);
  const current=history.seasons.find(s=>s.leagueId===SLEEPER_LEAGUE_ID);
  for(const row of stored){try{add(JSON.parse(row.rawPayload),SLEEPER_LEAGUE_ID,current?.season??String(now.getUTCFullYear()));}catch{}}
  const moves:ResearchMove[]=[];let excluded=0;
  for(const {tx,leagueId,season}of raw.values()){
    if(tx.status!=='complete'||!Number.isSafeInteger(tx.status_updated)||tx.status_updated<=0||tx.status_updated>+now||tx.status_updated<tx.created){excluded++;continue;}
    if(tx.type==='trade'&&!tradeTransferIsValid(tx)){excluded++;continue;}
    const picks=(tx.draft_picks as SleeperTradedPick[]??[]).filter(p=>Number.isInteger(p.round)&&p.round>0&&p.previous_owner_id!==p.owner_id).map(p=>({season:String(p.season),round:p.round,original:p.roster_id,from:owner(leagueId,p.previous_owner_id),to:owner(leagueId,p.owner_id),own:p.roster_id===p.previous_owner_id}));
    moves.push({id:tx.transaction_id,at:tx.status_updated,leagueId,season,type:tx.type,adds:Object.fromEntries(Object.entries(tx.adds??{}).map(([id,rid])=>[id,owner(leagueId,rid)])),drops:Object.fromEntries(Object.entries(tx.drops??{}).map(([id,rid])=>[id,owner(leagueId,rid)])),picks});
  }
  moves.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  const players:Record<string,PlayerMeta>=Object.fromEntries(Object.entries(metadata.players).map(([id,p])=>[id,{...p}]));
  for(const p of profiles)if(players[p.sleeperId])players[p.sleeperId]={...players[p.sleeperId],birthDate:p.birthDate??players[p.sleeperId].birthDate,college:players[p.sleeperId].college??p.college,draftYear:p.draftYear??players[p.sleeperId].draftYear};
  for(const [id,p]of Object.entries(history.players))if(!players[id])players[id]={name:p.name,position:p.position,birthDate:null,college:null,draftYear:null};
  for(const e of currentEntries)if(!players[e.player.sleeperId])players[e.player.sleeperId]={name:e.player.fullName,position:e.player.position,birthDate:null,college:null,draftYear:null};
  for(const p of Object.values(players)){p.conferenceEntry=collegeBackground(p.college,p.entryYear??p.draftYear);p.conferenceCurrent=collegeBackground(p.college,p.entryYear??p.draftYear,'current');}
  const acquisitions=acquisitionEvents(moves,players);
  const weeks:ResearchWeek[]=matchups.weeks.map(w=>({season:w.season,week:w.week,start:w.start,rows:w.rows.map(r=>({owner:owner(w.leagueId,r.roster_id),players:r.players,starters:r.starters,points:r.starters_points}))}));
  const rosterLedger=new Map<string,RosterRecord>();
  const remember=(owner:string,player:string,season:string,at:string|null)=>{
    const key=owner+':'+season+':'+player;const record=rosterLedger.get(key)??{owner,player,season,firstAt:at,weeks:0,starts:0,points:0,ageSum:0,ageWeeks:0,youngWeeks:0};
    if(at&&(!record.firstAt||at<record.firstAt))record.firstAt=at;rosterLedger.set(key,record);return record;
  };
  for(const r of acquisitions)remember(r.owner,r.player,r.season,r.at);
  for(const m of moves)for(const [player,from]of Object.entries(m.drops))remember(from,player,m.season,new Date(m.at).toISOString());
  const dates:Record<string,string|null>={...Object.fromEntries(draftSelections.picks.map(p=>[p.draft,p.start])),...metadata.draftDates};
  const draftRows=draftCohort(history.seasons,owner,dates);
  for(const d of draftRows)remember(d.owner,d.player,d.season,d.at);
  const currentRoster=[...new Map(currentEntries.map(e=>[e.player.sleeperId,{owner:'owner:'+e.manager.sleeperUserId,player:e.player.sleeperId,season:current?.season??String(now.getUTCFullYear()),at:now.toISOString()}])).values()];
  for(const r of currentRoster)remember(r.owner,r.player,r.season,r.at);
  for(const week of weeks)for(const row of week.rows){if(!row.players)continue;for(const player of new Set(row.players)){
    const r=remember(row.owner,player,week.season,new Date(week.start).toISOString());r.weeks++;
    const age=ageOn(players[player]?.birthDate??null,new Date(week.start));if(age!==null){r.ageSum+=age;r.ageWeeks++;if(age<25)r.youngWeeks++;}
    const i=row.starters?.indexOf(player)??-1;if(i>=0&&row.points&&Number.isFinite(row.points[i])){r.starts++;r.points+=row.points[i];}
  }}
  const tendencyData = {asOf:now.toISOString(),historyChecked:history.checkedAt,metadataChecked:metadata.checkedAt,lineupChecked:matchups.checkedAt,owners,players,acquisitions,rosterPlayers:[...rosterLedger.values()],currentRoster,draftSelections:draftRows,collegeReference,seasons:history.seasons.map(s=>s.season).sort().reverse(),coverage:{seasons:history.seasons.length,moves:moves.length,trades:moves.filter(m=>m.type==='trade').length,pickups:moves.filter(m=>['waiver','free_agent'].includes(m.type)).length,excluded,chainComplete:history.chainComplete},sources:metadata.sources};;
  if (!includePickStudy) return { ...tendencyData, rosterMix: [], pickTrades: [], lifetimePickTrades: [] };
  const mix=new Map<string,RosterMix>();
  for(const w of weeks){for(const row of w.rows){if(!row.players)continue;const key=`${row.owner}:${w.season}`,m=mix.get(key)??{owner:row.owner,season:w.season,weeks:0,total:0,positions:{},colleges:{}};m.weeks++;
    for(const id of new Set(row.players)){const p=players[id];if(!p||!['QB','RB','WR','TE'].includes(p.position))continue;m.total++;m.positions[p.position]=(m.positions[p.position]??0)+1;const college=canonicalCollege(p.college);if(college)m.colleges[college]=(m.colleges[college]??0)+1;}
    mix.set(key,m);
  }}
  const needed=new Set(moves.flatMap(m=>[...Object.keys(m.adds),...Object.keys(m.drops)]));
  const relevant=dbPlayers.filter(p=>needed.has(p.sleeperId));
  const observations=await prisma.ktcObservation.findMany({where:{playerId:{in:relevant.map(p=>p.id)},format:KTC_FORMAT,validationStatus:'VALID',value:{gt:0},observedAt:{lte:now}},select:{playerId:true,value:true,observedAt:true,sourceUrl:true},orderBy:{observedAt:'asc'}});
  const recorded=new Map<string,HistoryQuote[]>();
  for(const q of observations){const list=recorded.get(q.playerId)??[];list.push({at:q.observedAt.toISOString(),value:q.value,source:q.sourceUrl?.startsWith('https://')?q.sourceUrl:'https://keeptradecut.com/dynasty-rankings',daily:false});recorded.set(q.playerId,list);}
  const dbBySleeper=new Map(relevant.map(p=>[p.sleeperId,p]));
  const series=new Map<string,HistoryQuote[]>();
  for(const pid of needed){const p=dbBySleeper.get(pid),official=verifiedKtcArchive.players[pid],boards=getSupplementalKtc(pid,p?.ktcId);
    series.set(pid,mergeInsightHistory(official&&(!p?.ktcId||p.ktcId===String(official.ktcId))?official.rows.map(([at,value])=>({at,value,source:official.url,daily:true})):[],boards?.rows.map(([at,value,i])=>({at,value,source:supplementalKtc.sources[i][0],daily:true}))??[],p?recorded.get(p.id)??[]:[],now));
  }
  const dailyQuotes=(recoveredPrices as RecoveredTradePrices).prices;
  function assetPrice(id:string,at:number):HistoryQuote|null{
    const tx=moves.find(m=>m.at===at);
    const key=id.startsWith('player:')?dbBySleeper.get(id.slice(7))?.id:id;
    const preserved=tx&&key?frozenPrices.get(tx.id)?.[key]:null;
    const frozen=preserved?.timing==='AT_OR_BEFORE'&&preserved.value>0?priorInsightQuote([{at:preserved.observedAt,value:preserved.value,source:'https://keeptradecut.com/dynasty-rankings',daily:false}],at):null;
    if(frozen)return frozen;
    if(id.startsWith('player:'))return priorInsightQuote(series.get(id.slice(7))??[],at);
    const [,year,round]=id.split(':');const suffix=['','1st','2nd','3rd','4th'][Number(round)];
    const chart=suffix?verifiedKtcArchive.picks[`${year} Mid ${suffix}`]:null;
    const quote=chart?priorInsightQuote(mergeInsightHistory(chart.rows.map(([day,value])=>({at:day,value,source:chart.url,daily:true})),[],[],now),at):null;
    if(quote)return quote;
    // A preserved first-party quote remains eligible only at the corresponding trade boundary.
    const saved=tx?dailyQuotes[tx.id]?.[id]:null;
    if(saved?.method.includes('KTC')&&!saved.method.includes('POST'))return priorInsightQuote([{at:saved.date,value:saved.value,source:saved.sourceUrls[0],daily:true}],at);
    return null;
  }
  const reviewIds=new Map(stored.map(r=>[r.sleeperTransactionId,r.id]));
  const access={player:(id:string)=>series.get(id)??[],asset:assetPrice};
  const identify=(r:ReturnType<typeof buildPickStudy>[number])=>({...r,reviewId:reviewIds.get(r.transaction)??'sleeper-'+r.transaction});
  const pickTrades=buildPickStudy(moves,weeks,metadata.calendar,access,+now).map(identify);
  const lifetimePickTrades=buildPickStudy(moves,weeks,metadata.calendar,access,+now,null).map(identify);
  return { ...tendencyData, rosterMix:[...mix.values()], pickTrades, lifetimePickTrades };
}
export const getManagerResearch=cache(recentRead(() => loadManagerResearch(), 120_000));
export const getManagerTendenciesData=cache(recentRead(async () => {
  const { rosterMix, pickTrades, lifetimePickTrades, ...data } = await loadManagerResearch(false);
  void rosterMix; void pickTrades; void lifetimePickTrades;
  const relevant = new Set([...data.rosterPlayers, ...data.acquisitions].map(row => row.player));
  return { ...data, players: Object.fromEntries(Object.entries(data.players).filter(([id]) => relevant.has(id))) };
}, 120_000));
export type ManagerTendenciesData = Awaited<ReturnType<typeof getManagerTendenciesData>>;
