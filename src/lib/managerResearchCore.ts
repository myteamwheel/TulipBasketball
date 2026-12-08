import {ageOn, DAY, ownedQuotes, type HistoryQuote} from './marketInsightsCore';
export type PlayerMeta={name:string;position:string;birthDate:string|null;college:string|null;draftYear:number|null;entryYear?:number|null;conferenceEntry?:{conference:string;division:string};conferenceCurrent?:{conference:string;division:string}};
export type ResearchPick={season:string;round:number;original:number;from:string;to:string;own:boolean};
export type ResearchMove={id:string;at:number;season:string;leagueId:string;type:string;adds:Record<string,string>;drops:Record<string,string>;picks:ResearchPick[]};
export type ResearchWeek={season:string;week:number;start:number;rows:{owner:string;players:string[]|null;starters:string[]|null;points:number[]|null}[]};
export type CalendarWeek={season:string;week:number;start:number};
export type Acquisition={id:string;moveId:string;owner:string;at:string;season:string;channel:string;player:string;name:string;position:string;age:number|null;college:string|null;sec:boolean|null;partners:string[]};
const SEC=new Set(['alabama','auburn','florida','georgia','kentucky','lsu','louisiana state','mississippi','ole miss','mississippi state','tennessee','vanderbilt','arkansas','south carolina']);
export function canonicalCollege(college:string|null):string|null {
  if(!college?.trim()||/[;|]/.test(college))return null;
  const aliases:Record<string,string>={'southern methodist':'SMU','texas-san antonio':'UTSA','louisiana state':'LSU','mississippi':'Ole Miss','southern california':'USC','ohio st.':'Ohio State','penn st.':'Penn State','north carolina state':'NC State','n.c. state':'NC State','n.c. state university':'NC State','texas a & m':'Texas A&M','miami (fl)':'Miami','miami (fla.)':'Miami'};
  const clean=college.trim();return aliases[clean.toLowerCase()]??clean;
}
/** Listed final college at entry, not a player's full transfer or fan-affiliation history. */
export function secAtEntry(college:string|null,draftYear:number|null):boolean|null {
  if(!college)return null;
  const canonical=canonicalCollege(college);if(!canonical)return null;
  const name=canonical.toLowerCase();
  if(SEC.has(name))return true;
  if(['texas','oklahoma','texas a&m','missouri'].includes(name))return draftYear===null?null:draftYear>=(name==='texas'||name==='oklahoma'?2025:2013);
  return false;
}
export function acquisitionEvents(moves:ResearchMove[],players:Record<string,PlayerMeta>):Acquisition[]{
  const seen=new Set<string>();const rows:Acquisition[]=[];
  for(const m of moves){if(!['trade','waiver','free_agent'].includes(m.type))continue;
    for(const [player,owner]of Object.entries(m.adds)){
      if(m.drops[player]===owner)continue;
      const id=`${m.id}:${player}:${owner}`;if(seen.has(id))continue;seen.add(id);
      const p=players[player];
      rows.push({id,moveId:m.id,owner,at:new Date(m.at).toISOString(),season:m.season,channel:m.type==='trade'?'Trade':'Pickup',player,name:p?.name??player,position:p?.position??'UNK',age:ageOn(p?.birthDate??null,new Date(m.at)),college:canonicalCollege(p?.college??null),sec:secAtEntry(p?.college??null,p?.draftYear??null),partners:m.type==='trade'?[...new Set([...Object.values(m.adds),...Object.values(m.drops),...m.picks.flatMap(p=>[p.from,p.to])])].filter(o=>o!==owner):[]});
    }
  }
  return rows;
}
export type PickStudyRow={id:string;transaction:string;owner:string;at:string;season:string;rounds:number[];ownRounds:number[];pickCount:number;sent:string[];received:string[];packageType:'Picks only'|'Mixed package';mature:boolean;starts:number;points:number;coveredWeeks:number;expectedWeeks:number;lineupComplete:boolean;anyUse:boolean|null;meaningful:boolean|null;appreciation:boolean|null;appreciatedPlayers:number;marketObserved:number;marketTotal:number;cost:number|null;flipReturn:number|null;flipCount:number;flipUnknown:number;recovered:boolean|null;payoff:boolean|null;endReasons:string[];costEvidence:{asset:string;quote:HistoryQuote|null}[];resaleEvidence:{transaction:string;at:string;assets:{asset:string;quote:HistoryQuote|null}[]}[]};
export type QuoteAccess={player:(id:string)=>HistoryQuote[];asset:(id:string,at:number)=>HistoryQuote|null};
export function classifyUnion(a:boolean|null,b:boolean|null):boolean|null{return a===true||b===true?true:a===false&&b===false?false:null;}
export function rate(rows:PickStudyRow[],metric:'payoff'|'anyUse'|'meaningful'|'appreciation'|'recovered'){
  const mature=rows.filter(r=>r.mature),assessed=mature.filter(r=>r[metric]!==null),wins=assessed.filter(r=>r[metric]===true).length;
  return {total:rows.length,mature:mature.length,pending:rows.length-mature.length,assessed:assessed.length,unknown:mature.length-assessed.length,wins,percent:assessed.length?wins/assessed.length*100:null,floor:mature.length?wins/mature.length*100:null,ceiling:mature.length?(wins+mature.length-assessed.length)/mature.length*100:null};
}
export function buildPickStudy(moves:ResearchMove[],weeks:ResearchWeek[],calendar:CalendarWeek[],quotes:QuoteAccess,now:number,horizonDays:number|null=365):PickStudyRow[]{
  const ordered=[...new Map(moves.map(m=>[m.id,m])).values()].sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  const rows:PickStudyRow[]=[];
  for(const m of ordered){if(m.type!=='trade')continue;
    for(const owner of new Set(m.picks.filter(p=>p.from!==p.to).map(p=>p.from))){
      const sentPicks=m.picks.filter(p=>p.from===owner&&p.to!==owner);
      const received=Object.keys(m.adds).filter(id=>m.adds[id]===owner&&m.drops[id]!==owner);
      if(!sentPicks.length||!received.length)continue;
      const sentPlayers=Object.keys(m.drops).filter(id=>m.drops[id]===owner&&m.adds[id]!==owner);
      const sent=[...sentPlayers.map(id=>'player:'+id),...sentPicks.map(p=>`pick:${p.season}:${p.round}:${p.original}`)];
      const incomingPicks=m.picks.some(p=>p.to===owner&&p.from!==owner);
      const costQuotes=sent.map(id=>quotes.asset(id,m.at));
      const cost=costQuotes.every(q=>q!==null)?costQuotes.reduce((a,q)=>a+q!.value,0):null;
      const horizon=horizonDays===null?now:Math.min(now,m.at+horizonDays*DAY);let disposedCount=0;let positiveStarts=0;let starts=0,points=0,coveredWeeks=0,expectedWeeks=0,appreciatedPlayers=0,marketObserved=0,flipReturn=0,flipCount=0,flipUnknown=0;
      const endReasons:string[]=[];
      const resaleEvidence:PickStudyRow['resaleEvidence']=[];
      for(const pid of received){
        const disposal=ordered.find(tx=>tx.at>m.at&&tx.at<horizon&&tx.drops[pid]===owner&&tx.adds[pid]!==owner);
        const end=disposal?.at??horizon;
        if(disposal)disposedCount++;
        endReasons.push(disposal?`${pid}: ${disposal.type} on ${new Date(end).toISOString().slice(0,10)}`:`${pid}: no recorded disposal before observation horizon`);
        const relevant=calendar.filter(w=>w.start>m.at&&w.start<end);
        for(const cw of relevant){expectedWeeks++;
          const w=weeks.find(w=>w.season===cw.season&&w.week===cw.week);
          const r=w?.rows.find(r=>r.owner===owner);
          if(!r?.players||!r.starters||!r.points||r.starters.length!==r.points.length||!r.players.includes(pid))continue;
          const i=r.starters.indexOf(pid);if(i>=0&&!Number.isFinite(r.points[i]))continue;
          coveredWeeks++;if(i>=0){starts++;points+=r.points[i];if(r.points[i]>0)positiveStarts++;}
        }
        const baseline=quotes.asset('player:'+pid,m.at);
        const owned=ownedQuotes(quotes.player(pid),m.at,end);
        if(baseline&&owned.length>=2){marketObserved++;if(owned.some(q=>q.value>=baseline.value*1.1&&q.value-baseline.value>=250))appreciatedPlayers++;}
        if(disposal?.type==='trade'){
          const outgoingPlayers=Object.keys(disposal.drops).filter(id=>disposal.drops[id]===owner&&disposal.adds[id]!==owner);
          const outgoingPicks=disposal.picks.filter(p=>p.from===owner&&p.to!==owner);
          if(outgoingPlayers.length!==1||outgoingPlayers[0]!==pid||outgoingPicks.length){flipUnknown++;continue;}
          const incoming=[...Object.keys(disposal.adds).filter(id=>disposal.adds[id]===owner&&disposal.drops[id]!==owner).map(id=>'player:'+id),...disposal.picks.filter(p=>p.to===owner&&p.from!==owner).map(p=>`pick:${p.season}:${p.round}:${p.original}`)];
          const values=incoming.map(id=>quotes.asset(id,disposal.at));
          resaleEvidence.push({transaction:disposal.id,at:new Date(disposal.at).toISOString(),assets:incoming.map((asset,i)=>({asset,quote:values[i]}))});
          if(!values.length||values.some(q=>!q)){flipUnknown++;continue;}
          flipCount++;flipReturn+=values.reduce((a,q)=>a+q!.value,0);
        }
      }
      const mature=horizonDays===null?disposedCount===received.length:now>=m.at+horizonDays*DAY;
      const lineupComplete=coveredWeeks===expectedWeeks;
      const anyUse=positiveStarts>0?true:mature&&lineupComplete?false:null;
      const meaningful=points>=100||starts>=8?true:mature&&lineupComplete?false:null;
      // A sparse series can prove a spike happened, but cannot prove it never happened.
      const appreciation=appreciatedPlayers>0?true:mature&&marketObserved===received.length?false:null;
      const recovered=cost!==null&&flipReturn>=cost?true:mature&&flipUnknown===0&&(flipCount===0||cost!==null)?false:null;
      rows.push({id:`${m.id}:${owner}`,transaction:m.id,owner,at:new Date(m.at).toISOString(),season:m.season,rounds:[...new Set(sentPicks.map(p=>p.round))].sort(),ownRounds:[...new Set(sentPicks.filter(p=>p.own).map(p=>p.round))],pickCount:sentPicks.length,sent,received,packageType:sentPlayers.length||incomingPicks?'Mixed package':'Picks only',mature,starts,points:Math.round(points*10)/10,coveredWeeks,expectedWeeks,lineupComplete,anyUse,meaningful,appreciation,appreciatedPlayers,marketObserved,marketTotal:received.length,cost,flipReturn:flipCount?flipReturn:null,flipCount,flipUnknown,recovered,payoff:classifyUnion(meaningful,recovered),endReasons,costEvidence:sent.map((asset,i)=>({asset,quote:costQuotes[i]})),resaleEvidence});
    }
  }
  return rows;
}