"""Propagate verified prior-UTC-day chart observations to historical trade views."""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

DATA = Path("src/data")


def load(key):
    return json.loads((DATA / (key + ".json")).read_text())


def main():
    archive = load("pick-ktc-archive")
    recovered = load("trade-chart-prices")
    estimates = load("dynastyprocess-historical-estimates")
    quotes = {k: {d: (v, src) for d, v, src in p["rows"]}
              for k, p in archive["assets"].items()}
    added = removed = 0
    for season in load("league-history")["seasons"]:
        for t in season["trades"]:
            tx = t["transaction_id"]
            day = (datetime.fromtimestamp(t["created"]/1000, timezone.utc).date()-timedelta(days=1)).isoformat()
            assets = {f"player:{p}": p for p in t["adds"] or {}}
            for p in t.get("draft_picks") or []:
                key = f"{p['season']}:{p['round']}"
                assets[f"pick:{key}:{p['roster_id']}"] = key
            for asset, key in assets.items():
                point = quotes.get(key, {}).get(day)
                previous = recovered["prices"].get(tx, {}).get(asset)
                if not point or (previous and previous["method"] != "ARCHIVED_KTC_POST_TRADE"):
                    continue
                value, src = point
                method = "ARCHIVED_KTC_PICK_TIER" if ":" in key else "ARCHIVED_KTC_PLAYER"
                recovered["prices"].setdefault(tx, {})[asset] = dict(
                    value=value, date=day, sourceUrls=[archive["sources"][src]], method=method)
                added += 1
                if estimates["prices"].get(tx, {}).pop(asset, None):
                    removed += 1
                    if not estimates["prices"][tx]:
                        del estimates["prices"][tx]
    for key, data in [("trade-chart-prices", recovered), ("dynastyprocess-historical-estimates", estimates)]:
        path = DATA / (key + ".json")
        if load(key) != data:
            path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"{added} prior-day observations, {removed} superseded estimates")


if __name__ == "__main__":
    main()
