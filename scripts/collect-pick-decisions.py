"""Build a reproducible draft-vs-sale ledger. Raw transaction and price feeds stay off the client."""
import argparse, csv, json, re, subprocess, tempfile, unicodedata
from collections import defaultdict, Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

DATA = Path("src/data")
EAST = ZoneInfo("America/New_York")
SF = "https://docs.google.com/spreadsheets/d/1n5aqip8iFCpltO8deiS7q9m3u_dFvKTZpwzfZXVTpgs/export?format=csv&gid=991742784"
TODAY = datetime.now(EAST).date()

def load(name):
    return json.loads((DATA/(name+".json")).read_text())

def day(ms):
    return datetime.fromtimestamp(ms/1000, EAST).date()

def norm(s):
    text = "".join(c for c in unicodedata.normalize("NFD",s.lower()) if not unicodedata.combining(c))
    return re.sub("[^a-z0-9]","",re.sub(r"\b(jr|sr|ii|iii|iv|v)\b","",text))

def read(url):
    return subprocess.check_output(["curl","--compressed","-fsSL","--retry","2","--max-time","120",url])

def pick(p):
    return f"{p['season']}:{p['round']}:{p['roster_id']}"

def archive_key(asset):
    return ("pick:" if ":" in asset else "player:")+asset

def main():
    args=argparse.ArgumentParser()
    args.add_argument("--sheet")
    args.add_argument("--offline",action="store_true")
    opt=args.parse_args()
    history=load("league-history")["seasons"]
    moves=load("league-moves-history")["seasons"]
    archived=load("trade-chart-prices")["prices"]
    metadata=load("manager-research-metadata")
    players=metadata["players"]
    selections=load("draft-selections")["picks"]
    raw={m["transaction_id"]:(int(s["season"]),m) for s in moves for m in s["transactions"]}
    for s in history:
        for m in s["trades"]:
            raw.setdefault(m["transaction_id"],(int(s["season"]),m))
    newest=max(history,key=lambda s:int(s["season"]))
    if not opt.offline:
        for w in range(1,19):
            url=f"https://api.sleeper.app/v1/league/{newest['leagueId']}/transactions/{w}"
            for m in json.loads(read(url)):
                if m["status"]=="complete":
                    raw[m["transaction_id"]]=(int(newest["season"]),m)
    owners={(int(s["season"]),r["rosterId"]):r["ownerId"] for s in history for r in s["managers"]}
    drafts={d["id"]:d for s in history for d in s["drafts"] if d["completed"]}
    selected={}
    for row in selections:
        if row["auction"] or row["round"] not in (1,2,3,4):continue
        d=drafts[row["draft"]]
        choice=next(p for p in d["picks"] if p["overall"]==row["overall"])
        origin=d["slotToRoster"][str(choice["slot"])]
        assert choice["playerId"]==row["playerId"] and owners[row["year"],choice["rosterId"]]==row["owner"]
        key=f"{row['year']}:{row['round']}:{origin}"
        assert key not in selected
        selected[key]=dict(row,slot=choice["slot"],roster=choice["rosterId"],ts=int(datetime.fromisoformat(metadata["draftDates"][row["draft"]].replace("Z","+00:00")).timestamp()*1000))
    assert len(selected)==len(selections) and len(selected)>=240

    # Never join ambiguous names. Direct ID profiles and dated, transaction-specific
    # quotes take precedence over the name-indexed public Superflex sheet.
    series=defaultdict(dict)
    names=defaultdict(set)
    for pid,p in players.items():names[norm(p["name"])].add(pid)
    for p in selections:names[norm(p["name"])].add(p["playerId"])
    with tempfile.TemporaryDirectory() as td:
        path=Path(opt.sheet) if opt.sheet else Path(td)/"sf.csv"
        if not opt.sheet:path.write_bytes(read(SF))
        with path.open() as file:
            header,*lines=csv.reader(file)
        assert len(lines)>1000 and header[0]=="Date"
        counts=Counter(norm(h) for h in header)
        for i,h in enumerate(header[1:],1):
            hits=names[norm(h)]
            if len(hits)==1 and counts[norm(h)]==1:asset=next(iter(hits))
            elif re.fullmatch(r"20\d\d Mid [1-4]..",h):asset=h[:4]+":"+h.split()[2][0]
            else:continue
            for row in lines:
                if len(row)>i and row[i]:
                    value=int(row[i].replace(",",""))
                    if 0<value<=9999:series[asset][row[0]]=value
    legacy=Path(opt.sheet).with_name("legacy.csv") if opt.sheet else None
    source=legacy.read_text() if legacy and legacy.exists() else read("https://raw.githubusercontent.com/G-Sher/dynasty-daddy/main/data/datasource.csv").decode()
    for row in csv.reader(source.splitlines()):
        asset=row[2]
        if re.fullmatch(r"20\d\d Mid [1-4]..",row[3]):
            asset=row[3][:4]+":"+row[3].split()[2][0]
        if asset and row[11].isdigit() and 0<int(row[11])<=9999:series[asset].setdefault(row[13][:10],int(row[11]))
    for f in ("supplemental-ktc-2026-12-07","supplemental-ktc-sleeperleader-2026-12-07"):
        for pid,p in load(f)["players"].items():
            for dt,v,*_ in p["rows"]:
                if 0<v<=9999:series[pid].setdefault(dt,v)
    official=load("verified-ktc-2026-12-07")
    for name,p in official["picks"].items():
        if " Mid " in name:series[name[:4]+":"+name.split()[2][0]].update(p["rows"])
    for pid,p in official["players"].items():series[pid].update(p["rows"])
    for p in load("trade-profile-quotes")["quotes"]:
        for q in p["history"]:
            d=q["d"]
            series[p["playerId"]]["20"+d[:2]+"-"+d[2:4]+"-"+d[4:]]=q["v"]
    for p in selections:
        for k in ("at","one","two","three"):
            q=p[k]
            if q and q["value"]>0:series[p["playerId"]][q["date"]]=q["value"]

    def price(asset,dt,tx=None):
        if tx:
            q=archived.get(tx,{}).get(archive_key(asset))
            if q and "KTC" in q["method"] and "POST" not in q["method"] and 0<q["value"]<=9999 and 0<(dt-date.fromisoformat(q["date"])).days<=7:
                return q["value"]
        chart=series[asset.rsplit(":",1)[0] if ":" in asset else asset]
        for age in range(1 if tx else 0,8 if tx else 15):
            v=chart.get((dt-timedelta(days=age)).isoformat())
            if v and 0<v<=9999:return v
        return None

    def label(a):
        if ":" in a:
            y,r,orig=a.split(":")
            return f"{y} R{r} (#{orig})"
        return players.get(a,{}).get("name",a)

    sales=defaultdict(list)
    exits=defaultdict(list)
    for tx,(year,m) in sorted(raw.items(),key=lambda item:(item[1][1]["status_updated"],item[0])):
        at=m["status_updated"]
        if m["status"]!="complete" or not at or at<m["created"]:continue
        sent=defaultdict(list);received=defaultdict(list)
        for pid,rid in (m.get("drops") or {}).items():
            if (m.get("adds") or {}).get(pid)!=rid:sent[rid].append(pid)
        for pid,rid in (m.get("adds") or {}).items():
            if (m.get("drops") or {}).get(pid)!=rid:received[rid].append(pid)
        for p in m.get("draft_picks") or []:
            if p["previous_owner_id"]==p["owner_id"]:continue
            sent[p["previous_owner_id"]].append(pick(p))
            received[p["owner_id"]].append(pick(p))
        for rid,basket in sent.items():
            owner=owners.get((year,rid))
            if not owner:continue
            deal=dict(tx=tx,at=at,owner=owner,rid=rid,sent=basket,got=received[rid],kind=m["type"],cash=bool(m.get("waiver_budget")))
            for asset in basket:
                exits[owner,asset].append(deal)
                if ":" in asset and m["type"]=="trade":sales[asset].append(deal)

    def share(deal,asset):
        if deal["cash"]:return None
        if len(deal["sent"])==1:return 1
        values={a:price(a,day(deal["at"]),deal["tx"]) for a in deal["sent"]}
        if not all(values.values()):return None
        return values[asset]/sum(values.values())

    weeks={(int(w["season"]),w["week"],owners.get((int(w["season"]),row["roster_id"]))):row
           for w in load("trade-matchups")["weeks"] for row in w["rows"]}
    calendar=[(int(w["season"]),w["week"],w["start"]) for w in metadata["calendar"] if w["week"]<=17]
    def track(asset,owner,since,cutoff,origin,own_quote=None):
        # Only the first ownership period is credited. If a returned pick is
        # exercised, follow its actual player. A resale locks proceeds at sale.
        disposal=next((x for x in exits[owner,asset] if x["at"]>since and day(x["at"])<=cutoff),None)
        if ":" in asset and not disposal and asset in selected:
            d=selected[asset]
            if day(d["ts"])<=cutoff:
                if d["owner"]!=owner:return None,None,None,"owner changed"
                return track(d["playerId"],owner,max(since,d["ts"]),cutoff,origin)
        end=disposal["at"] if disposal else None
        pts=starts=0
        valid=True
        if ":" not in asset:
            for year,w,ts in calendar:
                if ts<max(origin,since) or day(ts)>cutoff or (end and ts>=end):continue
                row=weeks.get((year,w,owner))
                if not row or not row.get("starters") or len(row["starters"])!=len(row.get("starters_points") or []):
                    valid=False;continue
                if asset in row["starters"]:
                    value=row["starters_points"][row["starters"].index(asset)]
                    if value is None:valid=False
                    else:pts+=value;starts+=1
        if not valid:pts=starts=None
        if not disposal:
            if not any(y==cutoff.year and o==owner for (y,_),o in owners.items()):
                return None,pts,starts,"manager left"
            value=own_quote if own_quote is not None else price(asset,cutoff)
            return value,pts,starts,"held" if value is not None else "no quote"
        if disposal["kind"]!="trade":
            return (0 if disposal["kind"] in ("free_agent","waiver") else None),pts,starts,"released" if disposal["kind"] in ("free_agent","waiver") else "other exit"
        part=share(disposal,asset)
        quotes=[price(a,day(disposal["at"]),disposal["tx"]) for a in disposal["got"]]
        value=sum(quotes)*part if quotes and all(quotes) and part is not None else None
        return value,pts,starts,"resold" if value is not None else "unpriced resale"

    def measure(assets,owner,since,d,weight,year,drafted):
        origin=d["ts"]
        target=date.fromisoformat(d["start"]).replace(year=d["year"]+year)
        if target>TODAY:return None
        milestone=d["one" if year==1 else "two"]
        quote=milestone["value"] if milestone and milestone["value"]>0 and 0<=(target-date.fromisoformat(milestone["date"])).days<=14 else None
        if not assets or weight is None:return [None,None,None,"unallocated"]
        tracks=[track(a,owner,since,target,origin,quote if drafted else None) for a in assets]
        def total(i):
            return None if any(t[i] is None for t in tracks) else round(sum(t[i] for t in tracks)*weight,2)
        return [total(0),total(1),total(2),", ".join(sorted(set(t[3] for t in tracks)))]

    decisions=[]
    for key,d in selected.items():
        base=d["at"]["value"] if d["at"] and d["at"]["value"]>0 else None
        sale_list=sales[key]
        item=dict(key=key,year=d["year"],round=d["round"],slot=d["slot"],player=d["name"],owner="owner:"+d["owner"],
                  baseline=base,at=d["start"],playerMarks=[d[k]["value"] if d[k] and d[k]["value"]>0 else None for k in ("one","two")],draft=[measure([d["playerId"]],d["owner"],d["ts"],d,1,y,True) for y in (1,2)],sales=[])
        for deal in sale_list:
            weight=share(deal,key)
            item["sales"].append(dict(owner="owner:"+deal["owner"],date=str(day(deal["at"])),tx=deal["tx"],
                sent=", ".join(map(label,deal["sent"])),got=", ".join(map(label,deal["got"])),
                solo=len(deal["sent"])==1 and not deal["cash"],weight=round(weight,5) if weight is not None else None,
                cost=price(key,day(deal["at"]),deal["tx"]),
                results=[measure(deal["got"],deal["owner"],deal["at"],d,weight,y,False) for y in (1,2)]))
        decisions.append(item)
    assert all(sum(d["year"]==y for d in decisions)==48 for y in set(d["year"] for d in decisions))
    assert all(0 < t["weight"] <= 1 for d in decisions for t in d["sales"] if t["weight"] is not None)
    result=dict(through=str(TODAY),rows=decisions,futureSales=sum(len(v) for k,v in sales.items() if k not in selected and int(k.split(":")[0])>max(d["year"] for d in selections)))
    output=DATA/"pick-decisions.json"
    temp=output.with_suffix(".tmp")
    temp.write_text(json.dumps(result,separators=(",",":"),ensure_ascii=False)+"\n")
    temp.replace(output)
    for y in range(2):
        mature=[d for d in decisions if d["draft"][y]]
        pairs=[d for d in mature if d["sales"] and d["baseline"] and d["draft"][y][0] is not None and d["sales"][-1]["results"][y][0] is not None]
        print(y+1,len(mature),"mature",len(pairs),"matched",Counter(d["round"] for d in pairs))
        print(Counter(t["results"][y][3] for d in mature for t in d["sales"]).most_common(10))
if __name__=="__main__":main()
