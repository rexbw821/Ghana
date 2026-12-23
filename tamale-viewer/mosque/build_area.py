"""Cut the streets around Tamale Central Mosque out of the saved OpenStreetMap download -> area.json.
Positions are metres from the mosque: x = east, z = south. Uses no internet."""
import json, math, xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).parent
LAT, LON = 9.4018, -0.8411
K = 111320 * math.cos(math.radians(LAT))
FAR = 900
nodes, ways, rels = {}, {}, {}
for f in sorted((HERE.parent / "osm-cache").glob("*.osm")):
    r = ET.parse(f).getroot()
    tags = lambda e: {t.get("k"): t.get("v") for t in e.findall("tag")}
    for n in r.findall("node"):
        nodes[n.get("id")] = (round((float(n.get("lon")) - LON) * K, 2), round(-(float(n.get("lat")) - LAT) * 111320, 2))
    for w in r.findall("way"):
        ways[w.get("id")] = ([x.get("ref") for x in w.findall("nd")], tags(w))
    for x in r.findall("relation"):
        rels[x.get("id")] = (tags(x), [(m.get("ref"), m.get("role")) for m in x.findall("member") if m.get("type") == "way"])


def ring(i):
    p = [nodes[a] for a in ways[i][0] if a in nodes]
    return p[:-1] if len(p) > 3 and p[0] == p[-1] else None


def inside(p, q):
    c = False
    for i in range(len(q)):
        (x1, y1), (x2, y2) = q[i - 1], q[i]
        if (y1 > p[1]) != (y2 > p[1]) and p[0] < (x2 - x1) * (p[1] - y1) / (y2 - y1) + x1:
            c = not c
    return c


area = lambda p: sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p))) / 2
buildings, seen = [], set()


def add(i, t, holes=()):
    p = ring(i)
    if not p or i in seen:
        return
    x, z = sum(a[0] for a in p) / len(p), sum(a[1] for a in p) / len(p)
    if math.hypot(x, z) > FAR or abs(area(p)) < 5:
        return
    seen.add(i)
    if area(p) < 0:
        p = p[::-1]
    lv = t.get("building:levels", "")
    b = {"id": i, "p": p}
    if lv.isdigit():
        b["l"] = int(lv)
    if t.get("name"):
        b["n"] = t["name"]
    if holes:
        b["h"] = holes
    buildings.append(b)


for t, members in rels.values():
    if "building" in t:
        inner = [h for h in (ring(m) for m, role in members if role == "inner" and m in ways) if h]
        for m, role in members:
            if role != "inner" and m in ways:
                p = ring(m)
                add(m, t, [h for h in inner if p and inside(h[0], p)])
for i, (_, t) in ways.items():
    if "building" in t:
        add(i, t)

roads = []
for i, (refs, t) in ways.items():
    if "highway" not in t or t["highway"] in ("proposed", "construction", "steps", "corridor"):
        continue
    p = [nodes[a] for a in refs if a in nodes]
    if len(p) > 1 and any(math.hypot(*q) < FAR for q in p):
        roads.append({"id": i, "k": t["highway"], "p": p, "b": int(t.get("bridge", "no") != "no"), "one": int(t.get("oneway") == "yes")})
(HERE / "area.json").write_text(json.dumps({"buildings": buildings, "roads": roads}, separators=(",", ":")))
near = [b for b in buildings if abs(b["p"][0][0]) < 170 and abs(b["p"][0][1]) < 170]
print(len(buildings), "buildings,", len(near), "near,", len(roads), "roads,", (HERE / "area.json").stat().st_size // 1024, "KB")
