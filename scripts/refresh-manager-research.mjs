import {readFile,writeFile,rename} from 'node:fs/promises';
import Papa from 'papaparse';
import {profileResolver} from './lib/researchProfiles.mjs';
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const [history,moves,lineups]=await Promise.all(['src/data/league-history.json','src/data/league-moves-history.json','src/data/trade-matchups.json'].map(json));
async function fetchText(url){const r=await fetch(url,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error(`${r.status} ${url}`);return r.text();}
const catalogUrl='https://api.sleeper.app/v1/players/nfl';
const profilesUrl='https://github.com/nflverse/nflverse-data/releases/download/players/players.csv';
const scheduleUrl='https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv';
const [catalog,profilesCsv,scheduleCsv]=await Promise.all([fetchText(catalogUrl).then(JSON.parse),fetchText(profilesUrl),fetchText(scheduleUrl)]);
const draftDates=Object.fromEntries(await Promise.all(history.seasons.flatMap(s=>s.drafts.filter(d=>d.completed).map(async d=>{const source=await fetchText(`https://api.sleeper.app/v1/draft/${d.id}`).then(JSON.parse),start=Number(source.start_time);return [d.id,Number.isSafeInteger(start)&&start>0&&start<=Date.now()?new Date(start).toISOString():null];}))));
const profileRows=Papa.parse(profilesCsv,{header:true,skipEmptyLines:true});
const games=Papa.parse(scheduleCsv,{header:true,skipEmptyLines:true});
if(profileRows.errors.length||games.errors.length||!profileRows.meta.fields?.includes('gsis_id')||!games.meta.fields?.includes('gameday'))throw Error(JSON.stringify({profileFields:profileRows.meta.fields,profileErrors:profileRows.errors.slice(0,2),gameFields:games.meta.fields,gameErrors:games.errors.slice(0,2)}));
const profile=profileResolver(profileRows.data);
const needed=new Set([...moves.seasons.flatMap(s=>s.transactions.flatMap(t=>[...Object.keys(t.adds??{}),...Object.keys(t.drops??{})])),...history.seasons.flatMap(s=>[...s.trades.flatMap(t=>[...Object.keys(t.adds??{}),...Object.keys(t.drops??{})]),...s.drafts.flatMap(d=>d.picks.map(p=>p.playerId))]),...lineups.weeks.flatMap(w=>w.rows.flatMap(r=>r.players??[]))]);
const players={};
const validYear=value=>{const year=Number(value);return Number.isInteger(year)&&year>=1950&&year<=new Date().getUTCFullYear()+1?year:null;};
for(const id of needed){const c=catalog[id],p=profile(c);if(!c&&!p)continue;players[id]={name:c?.full_name??p?.display_name??id,position:c?.position??p?.position??'UNK',birthDate:c?.birth_date??p?.birth_date??null,college:c?.college??p?.college_name??null,draftYear:validYear(p?.draft_year),entryYear:validYear(p?.rookie_season)??validYear(p?.draft_year)??validYear(c?.metadata?.rookie_year)};}
const calendar=new Map();
const years=new Set(history.seasons.map(s=>s.season));
for(const g of games.data){if(!years.has(g.season)||g.game_type!=='REG'||!g.gameday)continue;const key=`${g.season}:${g.week}`,at=Date.parse(g.gameday+'T00:00:00Z');const prior=calendar.get(key);if(!prior||at<prior.start)calendar.set(key,{season:g.season,week:Number(g.week),start:at});}
if(Object.keys(players).length<500||calendar.size<90)throw Error('Research coverage dropped; preserving prior archive');
const file='src/data/manager-research-metadata.json';
await writeFile(file+'.tmp',JSON.stringify({checkedAt:new Date().toISOString(),sources:{catalog:catalogUrl,profiles:profilesUrl,calendar:scheduleUrl,conference:'https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/cfb_groups'},players,draftDates,calendar:[...calendar.values()].sort((a,b)=>a.start-b.start)}));await rename(file+'.tmp',file);
console.log(JSON.stringify({players:Object.keys(players).length,weeks:calendar.size}));
