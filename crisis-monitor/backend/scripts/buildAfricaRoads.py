"""Build src/data/africaRoads.json: the major roads of Africa and the Middle East, from Natural Earth's 1:10m roads
(public domain, https://www.naturalearthdata.com). Each road is cut where it crosses a border, tagged with its
country, simplified to ~1 km and rounded to ~100 m.

    curl -L -o /tmp/ne/roads.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_roads.geojson
    python3 scripts/buildAfricaRoads.py /tmp/ne/roads.geojson

Output: [[country, label, [[lon, lat], ...]], ...]
"""
import json, sys, math

src = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ne/roads.geojson"
shapes = json.load(open("src/data/africaShapes.json"))
rings = []
for code, rs in shapes.items():
    for r in rs:
        xs = [p[0] for p in r]; ys = [p[1] for p in r]
        rings.append((code, r, (min(xs), min(ys), max(xs), max(ys))))

def inside(x, y, r):
    c = False
    j = len(r) - 1
    for i in range(len(r)):
        xi, yi = r[i]; xj, yj = r[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c

cache = {}
def country(x, y):
    k = (round(x, 2), round(y, 2))
    if k in cache: return cache[k]
    best = None
    for code, r, (a, b, c, d) in rings:
        if a <= x <= c and b <= y <= d and inside(x, y, r):
            best = code; break
    cache[k] = best
    return best

def dp(pts, eps):
    if len(pts) < 3: return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    n = math.hypot(dx, dy) or 1e-12
    imax, dmax = 0, 0
    for i in range(1, len(pts) - 1):
        x, y = pts[i]
        d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / n
        if d > dmax: imax, dmax = i, d
    if dmax <= eps: return [pts[0], pts[-1]]
    return dp(pts[: imax + 1], eps)[:-1] + dp(pts[imax:], eps)

d = json.load(open(src))
out = []
skip = {"Ferry Route", "Ferry, seasonal", "Track"}
for f in d["features"]:
    p = f["properties"]
    if p.get("type") in skip or not f["geometry"]: continue
    g = f["geometry"]
    lines = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
    for line in lines:
        xs = [c[0] for c in line]; ys = [c[1] for c in line]
        if max(xs) < -26 or min(xs) > 64 or max(ys) < -36 or min(ys) > 43: continue
        run, rc = [], None
        for x, y in line:
            c = country(x, y)
            if c != rc and run:
                if rc and len(run) >= 2: out.append([rc, p.get("label") or "", run])
                run = [run[-1]] if c and rc else []
            rc = c
            run.append([x, y])
        if rc and len(run) >= 2: out.append([rc, p.get("label") or "", run])

res = []
for c, label, pts in out:
    s = dp(pts, 0.008)
    s = [[round(x, 3), round(y, 3)] for x, y in s]
    if len(s) >= 2 and s[0] != s[-1] or len(s) > 2: res.append([c, label, s])
json.dump(res, open("src/data/africaRoads.json", "w"), separators=(",", ":"))
print(len(res), "roads", sum(len(r[2]) for r in res), "points")
