"""Download OpenStreetMap data for central Tamale -> Target -> Tamale Airport and write city.json.

The raw download is kept in osm-cache/, so running this again costs no internet.
"""
import gzip
import heapq
import json
import math
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).parent
CACHE = HERE / "osm-cache"
WEST, SOUTH, EAST, NORTH = -0.860, 9.374, -0.805, 9.413
COLS, ROWS = 4, 3
# the strip of land along the Savelugu road up to the airport: west, east, south, north, pieces
STRIP = (-0.885, -0.820, NORTH, 9.575, 6)
# the drive, in order: (label, lon, lat). Positions from OpenStreetMap search.
# The route starts just north of the overhead. Places in LABEL_ONLY sit beside the route:
# turning off to touch them made the race double back on itself.
START = (-0.84225, 9.40850)
LABEL_ONLY = {"Central Market", "Central Mosque"}
STOPS = [
    ("Central Market", -0.84287, 9.40458),
    ("Interchange (overhead)", -0.84194, 9.40378),
    ("Central Mosque", -0.84110, 9.40180),
    ("Tamale Teaching Hospital", -0.82458, 9.39139),
    ("Target", -0.81131, 9.37792),
    ("Tamale Airport", -0.87138, 9.55679),  # car park of the new terminal, checked on satellite
]
NOT_FOR_CARS = {"footway", "path", "pedestrian", "steps", "cycleway", "bridleway", "corridor", "proposed", "construction"}
K = 111320 * math.cos(math.radians((SOUTH + NORTH) / 2))


def metres(a, b):
    return math.hypot((a[0] - b[0]) * K, (a[1] - b[1]) * 111320)


def fetch(name, w, s, e, n):
    """Return the parsed pieces for a box, splitting it when it holds too much for one request."""
    file = CACHE / f"{name}.osm"
    if not file.exists():
        req = urllib.request.Request(
            f"https://api.openstreetmap.org/api/0.6/map?bbox={w:.5f},{s:.5f},{e:.5f},{n:.5f}",
            headers={"User-Agent": "map-viewer", "Accept-Encoding": "gzip"},
        )
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    data = gzip.decompress(data)
        except urllib.error.HTTPError as err:
            if err.code != 400 or n - s < 0.002:
                raise
            mid = (s + n) / 2
            return fetch(name + "a", w, s, e, mid) + fetch(name + "b", w, mid, e, n)
        CACHE.mkdir(exist_ok=True)
        file.write_bytes(data)
        print("downloaded piece", name)
        time.sleep(1)
    return [ET.parse(file).getroot()]


def pieces():
    for col in range(COLS):
        for row in range(ROWS):
            dx, dy = (EAST - WEST) / COLS, (NORTH - SOUTH) / ROWS
            yield f"{col}-{row}", WEST + dx * col, SOUTH + dy * row, WEST + dx * (col + 1), SOUTH + dy * (row + 1)
    w, e, s, n, count = STRIP
    for i in range(count):
        yield f"north-{i}", w, s + (n - s) * i / count, e, s + (n - s) * (i + 1) / count


nodes, ways = {}, {}
for root in (r for piece in pieces() for r in fetch(*piece)):
    for n in root.findall("node"):
        nodes[n.get("id")] = (float(n.get("lon")), float(n.get("lat")))
    for w in root.findall("way"):
        ways[w.get("id")] = (
            [r.get("ref") for r in w.findall("nd")],
            {t.get("k"): t.get("v") for t in w.findall("tag")},
        )

buildings, areas, roads, graph = [], [], [], {}
for refs, tags in ways.values():
    refs = [r for r in refs if r in nodes]
    if len(refs) < 2:
        continue
    pts = [nodes[r] for r in refs]
    kind = tags.get("highway")
    if "building" in tags and len(pts) > 3:
        name = tags.get("name", "")
        special = "mosque" if tags.get("religion") == "muslim" or "mosque" in name.lower() else ""
        levels = tags.get("building:levels", "")
        buildings.append({"p": pts, "s": special, "l": int(levels) if levels.isdigit() else 0})
    elif tags.get("aeroway") in ("runway", "taxiway"):
        roads.append({"ids": refs, "p": pts, "k": tags["aeroway"], "b": 0})
    elif kind and kind not in ("proposed", "construction"):
        roads.append({"ids": refs, "p": pts, "k": kind, "b": int(tags.get("bridge", "no") != "no")})
        if kind not in NOT_FOR_CARS:
            for a, b in zip(refs, refs[1:]):
                # main roads count as shorter, so the route stays on them
                d = metres(nodes[a], nodes[b]) * (1 if kind.split("_")[0] in ("trunk", "primary", "secondary") else 1.5 if kind.startswith("tertiary") else 3)
                graph.setdefault(a, []).append((b, d))
                graph.setdefault(b, []).append((a, d))  # one-way rules ignored: it is a race track
    elif len(pts) > 3 and refs[0] == refs[-1]:
        if tags.get("natural") == "water" or "water" in tags:
            areas.append({"p": pts, "k": "water"})
        elif tags.get("leisure") in ("park", "pitch", "stadium", "garden") or tags.get("landuse") in (
            "grass", "forest", "farmland", "meadow", "cemetery", "recreation_ground"):
            areas.append({"p": pts, "k": "green"})


# only use roads that are actually joined to the city centre
start_node = min(graph, key=lambda i: metres(nodes[i], STOPS[0][1:]))
joined, stack = {start_node}, [start_node]
while stack:
    for b, _ in graph[stack.pop()]:
        if b not in joined:
            joined.add(b)
            stack.append(b)


def nearest(lon, lat):
    best = min(joined, key=lambda i: metres(nodes[i], (lon, lat)))
    print(f"  stop at {lat},{lon}: nearest joined road is {metres(nodes[best], (lon, lat)):.0f} m away, "
          f"at {nodes[best][1]},{nodes[best][0]}")
    return best


def shortest(start, goal):
    best, prev, todo = {start: 0}, {}, [(0, start)]
    while todo:
        d, a = heapq.heappop(todo)
        if a == goal:
            path = [a]
            while path[-1] != start:
                path.append(prev[path[-1]])
            return path[::-1]
        if d > best[a]:
            continue
        for b, step in graph[a]:
            if d + step < best.get(b, math.inf):
                best[b], prev[b] = d + step, a
                heapq.heappush(todo, (d + step, b))
    raise SystemExit("No road connects two of the stops")


at = [nearest(lon, lat) for _, lon, lat in STOPS]
# the drive must go up and over the overhead, so that stop is taken on the bridge itself
top = {i for r in roads if r["b"] and r["k"] == "trunk" for i in r["ids"] if i in graph}
for n, (name, lon, lat) in enumerate(STOPS):
    if name.startswith("Interchange"):
        at[n] = min(top, key=lambda i: metres(nodes[i], (lon, lat)))
via = [nearest(*START)] + [i for s, i in zip(STOPS, at) if s[0] not in LABEL_ONLY]
route = [via[0]]
for a, b in zip(via, via[1:]):
    route += shortest(a, b)[1:]
length = sum(metres(nodes[a], nodes[b]) for a, b in zip(route, route[1:]))

# north of the city only the buildings you can see from the airport road are kept
near = set()
for a, b in zip(route, route[1:]):
    steps = int(metres(nodes[a], nodes[b]) // 100) + 1
    for i in range(steps + 1):
        lon = nodes[a][0] + (nodes[b][0] - nodes[a][0]) * i / steps
        lat = nodes[a][1] + (nodes[b][1] - nodes[a][1]) * i / steps
        cx, cy = int(lon * K // 150), int(lat * 111320 // 150)
        near.update((cx + dx, cy + dy) for dx in range(-2, 3) for dy in range(-2, 3))
buildings = [b for b in buildings
             if b["p"][0][1] <= NORTH or (int(b["p"][0][0] * K // 150), int(b["p"][0][1] * 111320 // 150)) in near]

out = HERE / "city.json"
out.write_text(json.dumps({
    "bbox": [min(WEST, STRIP[0]), SOUTH, EAST, STRIP[3]],
    "buildings": buildings, "areas": areas, "roads": roads,
    "route": route, "routeKm": round(length / 1000, 1),
    "stops": [{"name": s[0], "at": nodes[i]} for s, i in zip(STOPS, at)],
}, separators=(",", ":")))
print(len(buildings), "buildings,", len(roads), "roads,", sum(r["b"] for r in roads), "bridge pieces,",
      f"route {length / 1000:.1f} km, {out.stat().st_size / 1e6:.1f} MB")
