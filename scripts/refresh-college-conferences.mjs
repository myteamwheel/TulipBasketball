import {readFile,writeFile,rename} from 'node:fs/promises';
import Papa from 'papaparse';
const base='https://github.com/sportsdataverse/sportsdataverse-data/releases/download/cfb_groups/';
const names=['cfb_team_group_seasons','cfb_group_seasons','cfb_team_aliases'];
const tables=await Promise.all(names.map(async name=>{const r=await fetch(base+name+'.csv',{signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error(`${name}: ${r.status}`);const p=Papa.parse(await r.text(),{header:true,skipEmptyLines:true});if(p.errors.length)throw Error(`${name}: invalid CSV`);return p.data;}));
const [members,groups,aliases]=tables;
const clean=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
const candidates=new Map();const add=(name,id)=>{if(!name)return;const key=clean(name);if(!key)return;const ids=candidates.get(key)??new Set();ids.add(id);candidates.set(key,ids);};
const years=members.filter(r=>Number(r.season)>=1990&&Number(r.season)<=new Date().getUTCFullYear());
for(const r of years)add(r.team_name,r.team_id);
for(const r of aliases)if(r.value)add(r.value,r.team_id);
const index=Object.fromEntries([...candidates].filter(([,ids])=>ids.size===1).map(([key,ids])=>[key,[...ids][0]]));
const overrides={'Albany':'UAlbany','Appalachian State':'App State','Minnesota State Moorhead':'Minnesota St Moorhead','LSU':'LSU','Louisiana State':'LSU','Miami (FL)':'Miami','Miami (OH)':'Miami (OH)','North Carolina State':'NC State','N.C. State':'NC State','Southern Methodist':'SMU','Texas-San Antonio':'UTSA','Tennessee-Martin':'UT Martin','Shepherd (WV)':'Shepherd','Malone (OH)':'Malone','Minnesota State':'Minnesota State Mankato','Southern California':'USC'};
const knownNames=new Map(years.map(r=>[clean(r.team_name),r.team_id]));
for(const [alias,target]of Object.entries(overrides)){const id=knownNames.get(clean(target))??index[clean(target)];if(id)index[clean(alias)]=id;}
const groupMap=new Map(groups.map(g=>[`${g.group_id}:${g.season}`,g]));
const memberships={};for(const r of years){if(!r.conference_id||!r.subdivision_id||r.sources_agree==='false')continue;const g=groupMap.get(`${r.conference_id}:${r.season}`);if(!g)continue;const label=r.subdivision_id==='cfb:fbs'?(g.short_name||g.name):g.name.replace(/ Football Conference$| Conference$/,'');const row=[label,r.subdivision_id.replace('cfb:','').toUpperCase()];const key=`${r.team_id}:${r.season}`;if(memberships[key]&&JSON.stringify(memberships[key])!==JSON.stringify(row))throw Error('Conflicting school membership '+key);memberships[key]=row;}
if(Object.keys(memberships).length<5000)throw Error('Membership coverage too small; preserving prior archive');
const latestYear=Math.max(...years.map(r=>Number(r.season)));
const file='src/data/college-conferences.json';
await writeFile(file+'.tmp',JSON.stringify({checkedAt:new Date().toISOString(),firstYear:1990,latestYear,credit:'SportsDataverse, CC BY 4.0',sources:names.map(n=>base+n+'.csv'),index,memberships}));await rename(file+'.tmp',file);
const meta=JSON.parse(await readFile('src/data/manager-research-metadata.json','utf8'));const unmatched=[...new Set(Object.values(meta.players).map(p=>p.college).filter(Boolean))].filter(c=>!index[clean(c)]);console.log(JSON.stringify({schools:Object.keys(index).length,memberships:Object.keys(memberships).length,latestYear,unmatched}));
