"""Probe WeatherAPI grid snapping for the 50 Bangkok khet Points.

Usage:
  WEATHERAPI_KEY=... python3 probe.py fetch <coords.csv> <out_dir>   # 50 calls, saves raw JSON per khet
  python3 probe.py analyze <coords.csv> <out_dir>                    # no network

The key is read from the environment only; it is never written to disk.
"""
import csv, json, math, os, sys, time, urllib.parse, urllib.request
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP


def bkk_points(path):
    with open(path, encoding="utf-8-sig") as f:
        return [r for r in csv.DictReader(f) if r["prov_code"] == "10"]


def fetch(points, out_dir):
    key = os.environ["WEATHERAPI_KEY"]
    os.makedirs(out_dir, exist_ok=True)
    for r in points:
        q = f'{r["lat"]},{r["lon"]}'
        url = "https://api.weatherapi.com/v1/forecast.json?" + urllib.parse.urlencode(
            {"key": key, "q": q, "days": 1, "aqi": "no", "alerts": "no"})
        with urllib.request.urlopen(url, timeout=30) as resp:
            body = resp.read()
        with open(os.path.join(out_dir, f'{r["dist_code"]}.json'), "wb") as f:
            f.write(body)
        time.sleep(0.3)


def nws_hi_f(t, rh):
    simple = 0.5 * (t + 61.0 + (t - 68.0) * 1.2 + rh * 0.094)
    if (simple + t) / 2 < 80:
        return (simple + t) / 2
    hi = (-42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh
          - 6.83783e-3 * t * t - 5.481717e-2 * rh * rh + 1.22874e-3 * t * t * rh
          + 8.5282e-4 * t * rh * rh - 1.99e-6 * t * t * rh * rh)
    if rh < 13 and 80 <= t <= 112:
        hi -= ((13 - rh) / 4) * math.sqrt((17 - abs(t - 95)) / 17)
    elif rh > 85 and 80 <= t <= 87:
        hi += ((rh - 85) / 10) * ((87 - t) / 5)
    return hi


def heat_index_c(temp_c, rh):
    hi_c = (nws_hi_f(temp_c * 9 / 5 + 32, rh) - 32) * 5 / 9
    return float(Decimal(str(hi_c)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def analyze(points, out_dir):
    assert heat_index_c(35.8, 79) == 59.5, heat_index_c(35.8, 79)
    rows, groups = [], defaultdict(list)
    for r in points:
        d = json.load(open(os.path.join(out_dir, f'{r["dist_code"]}.json'), encoding="utf-8"))
        loc, day = d["location"], d["forecast"]["forecastday"][0]
        hours = [(h["time"], h["temp_c"], h["humidity"]) for h in day["hour"]]
        his = [heat_index_c(t, rh) for _, t, rh in hours]
        imax = max(range(len(his)), key=his.__getitem__)
        grid = (loc["lat"], loc["lon"])
        hour_blob = json.dumps(day["hour"], sort_keys=True)
        rows.append(dict(code=r["dist_code"], name=r["dist_th"], lat=r["lat"], lon=r["lon"],
                         glat=loc["lat"], glon=loc["lon"], gname=loc["name"], date=day["date"],
                         maxhi=his[imax], maxhour=hours[imax][0][11:], blob=hour_blob,
                         hours=hours))
        groups[grid].append(rows[-1])

    print(f"forecast date: {rows[0]['date']}  points: {len(rows)}  distinct grid: {len(groups)}")
    print("\n| dist_code | เขต | input lat,lon | grid lat,lon | location.name | Daily Max HI (°C) | ชั่วโมง |")
    print("|---|---|---|---|---|---|---|")
    for x in rows:
        print(f"| {x['code']} | {x['name']} | {x['lat']},{x['lon']} | {x['glat']},{x['glon']} | {x['gname']} | {x['maxhi']} | {x['maxhour']} |")

    print("\ncollapse groups (grid shared by >1 khet):")
    for g, xs in groups.items():
        if len(xs) > 1:
            same = len({x["blob"] for x in xs}) == 1
            print(f"  {g}: {', '.join(x['name'] for x in xs)}  hour[] byte-identical={same}")

    # differences between distinct grid points
    reps = [xs[0] for xs in groups.values()]
    cells = defaultdict(list)
    for x in rows:
        cells[x["blob"]].append(x)
    print(f"\ndistinct hour[] blobs across all 50 (effective weather cells): {len(cells)}")
    for i, xs in enumerate(cells.values(), 1):
        print(f"  cell {i}: maxHI {xs[0]['maxhi']} @ {xs[0]['maxhour']}, grid points {len({(x['glat'], x['glon']) for x in xs})}: "
              + ", ".join(x["name"] for x in xs))
    temps = list(zip(*[[t for _, t, _ in x["hours"]] for x in reps]))
    hums = list(zip(*[[h for _, _, h in x["hours"]] for x in reps]))
    tspread = [max(c) - min(c) for c in temps]
    hspread = [max(c) - min(c) for c in hums]
    print(f"per-hour temp_c spread across grid points: min {min(tspread):.1f} max {max(tspread):.1f} mean {sum(tspread)/24:.2f}")
    print(f"per-hour humidity spread across grid points: min {min(hspread)} max {max(hspread)} mean {sum(hspread)/24:.1f}")
    maxes = [x["maxhi"] for x in reps]
    top = max(maxes)
    print(f"Daily Max HI across grid points: min {min(maxes)} max {top} spread {top - min(maxes):.1f}")
    print("grid points attaining Bangkok max:", [(x["gname"], x["glat"], x["glon"]) for x in reps if x["maxhi"] == top])
    # per-hour: which grid point holds the hourly max HI
    win = defaultdict(int)
    for i in range(24):
        his = [heat_index_c(x["hours"][i][1], x["hours"][i][2]) for x in reps]
        m = max(his)
        for x, h in zip(reps, his):
            if h == m:
                win[(x["glat"], x["glon"])] += 1
    print("hours (of 24) each grid point ties/holds the hourly Bangkok max HI:")
    for g, n in sorted(win.items(), key=lambda kv: -kv[1]):
        print(f"  {g}: {n}")
    # distribution of daily max HI
    dist = defaultdict(int)
    for m in maxes:
        dist[m] += 1
    print("Daily Max HI distribution over grid points:", dict(sorted(dist.items())))


if __name__ == "__main__":
    cmd, csv_path, out_dir = sys.argv[1:4]
    pts = bkk_points(csv_path)
    assert len(pts) == 50, len(pts)
    if cmd == "fetch":
        fetch(pts, out_dir)
    analyze(pts, out_dir)
