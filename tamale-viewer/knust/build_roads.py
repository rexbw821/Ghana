"""Build the KNUST road network -> roads.bin + roads.json. Uses only the files saved in osm-cache/ and height-cache/.
Metres from the Administration roundabout: x = east, z = south, y = up.
Every surface is cut along the same ground triangles, so roads lie exactly on the hills with no gaps or flicker.
Needs numpy, scipy, pillow and shapely 2.1+. Run: python build_roads.py"""
import json, math, time, xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
import numpy as np
import shapely
from PIL import Image
from scipy import ndimage
from shapely import LineString, Point, Polygon, STRtree, box
from shapely.ops import linemerge, unary_union

T0 = time.time()
HERE = Path(__file__).parent
LAT, LON = 6.6751, -1.5709
KX = 111320 * math.cos(math.radians(LAT))
say = lambda *a: print(f"{time.time() - T0:5.1f}s", *a, flush=True)

# ---- what the references show (satellite picture and the "KNUST Campus Complete Drive Tour" video) ----
PAINTED = {"Duncanson Road", "University Crescent", "P.V. Obeng Avenue"}  # and every roundabout
EDGE_LINES = {"Ahemfo Avenue", "P.V. Obeng Avenue", "Ayeduase Road", "Osei Tutu II Boulevard", "Accra Road"}
WIDTH = {"trunk": 7.8, "trunk_link": 5.5, "secondary": 7.5, "tertiary": 7.2, "unclassified": 6.5, "residential": 5.2, "service": 4.6, "track": 3}
# measured on the satellite picture, where trees do not hide the road
NAMED_WIDTH = {"Ahemfo Avenue": 7.6, "Ayeduase Road": 7, "Andrews Road": 6.5, "Prempeh II Link": 5.5, "University Crescent": 7.5, "Queens Road": 6.5,
               "Kwaku Boateng Link": 7, "Otuo Siriboe II Link": 6.5, "Brunei Road": 7, "Kwabena Darko Crescent": 7, "Duncanson Road": 7.6, "P.V. Obeng Avenue": 7.6}
SPELL = {"Admistration Roundabout": "Administration Roundabout", "Old Laudry Road": "Old Laundry Road"}
TARRED = set(json.loads((HERE / "tarred.json").read_text()))  # the map says earth or nothing, the satellite picture clearly shows tar
MAIN = {"trunk", "trunk_link", "secondary", "tertiary", "unclassified"}
DRIVE = MAIN | {"residential", "service", "track"}
WALK = {"footway", "path", "pedestrian", "steps"}
EARTH = {"dirt", "ground", "unpaved", "compacted", "sand", "gravel", "grass"}
BLOCK = {"paving_stones", "sett", "paved"}

nodes, ntags, ways = {}, {}, {}
for f in sorted((HERE / "osm-cache").glob("*.osm")):
    root = ET.parse(f).getroot()
    tags = lambda e: {t.get("k"): t.get("v") for t in e.findall("tag")}
    for n in root.findall("node"):
        nodes[n.get("id")] = ((float(n.get("lon")) - LON) * KX, (LAT - float(n.get("lat"))) * 111320)
        if len(n):
            ntags[n.get("id")] = tags(n)
    for w in root.findall("way"):
        ways[w.get("id")] = ([a.get("ref") for a in w.findall("nd")], tags(w))
pts = lambda i: [nodes[a] for a in ways[i][0] if a in nodes]
campus = Polygon(pts("378466289")).buffer(0)
NEAR, CLIP = campus.buffer(60), campus.buffer(140)
shapely.prepare(NEAR); shapely.prepare(CLIP)

# ---- choose the roads ----
surfaces = json.loads((HERE / "surface_guess.json").read_text()) if (HERE / "surface_guess.json").exists() else {}
roads, walks, foot_bridges = [], [], []
for i, (refs, t) in ways.items():
    k = t.get("highway")
    if k not in DRIVE | WALK:
        continue
    p = pts(i)
    if len(p) < 2:
        continue
    line = LineString(p)
    if not NEAR.intersects(line):
        continue
    s, name = t.get("surface"), t.get("name", "")
    r = {"id": i, "k": k, "n": name, "l": line, "refs": refs, "t": t, "s": s, "bridge": t.get("bridge", "no") != "no"}
    if k in WALK:
        if t.get("footway") == "crossing":
            continue
        if name == "KNUST Footbridge":
            foot_bridges.append(r); continue
        side = t.get("footway") == "sidewalk"
        r["kind"] = "dirt" if s in EARTH or (k == "path" and not s) else "block" if s in BLOCK or side else "slab"
        r["w"] = 2.2 if side else 1.3 if r["kind"] == "dirt" else 2.0
        walks.append(r); continue
    round_ = t.get("junction") in ("roundabout", "circular")
    r["round"], r["one"] = round_, t.get("oneway") == "yes"
    w = NAMED_WIDTH.get(name) or WIDTH[k]
    if r["one"] and k != "trunk" and not round_:
        w = min(w, 5.0)
    if round_:
        w = min(7 if k != "service" else 4.6, line.length / 2 / math.pi * 1.2)   # small ones need room for their island
    r["w"], r["guess"] = w, False
    if i in TARRED: r["kind"] = "tar" if k != "service" else "lot"
    elif s in EARTH: r["kind"] = "dirt"
    elif s in BLOCK: r["kind"] = "block"
    elif s and s.startswith("concrete"): r["kind"] = "slab"
    elif s: r["kind"] = "tar" if k != "service" else "lot"
    else:
        g = surfaces.get(i)
        r["guess"] = True
        r["kind"] = "dirt" if k == "track" or g == "dirt" else "tar" if k != "service" else "lot"
    roads.append(r)
say(len(roads), "roads,", len(walks), "paths")

# ---- ground heights ----
G = 10.0
x0, z0, x1, z1 = CLIP.bounds
X0, Z0 = math.floor(x0 / G - 12) * G, math.floor(z0 / G - 12) * G
NX, NZ = int((x1 - X0) / G) + 14, int((z1 - Z0) / G) + 14
gx, gz = X0 + np.arange(NX) * G, Z0 + np.arange(NZ) * G
tiles = {tuple(map(int, f.stem.split("_"))): np.asarray(Image.open(f).convert("RGB")).astype("f8") for f in (HERE / "height-cache").glob("*.png")}
tx, ty = [sorted({k[a] for k in tiles}) for a in (0, 1)]
dem = np.block([[tiles[a, b] @ [256, 1, 1 / 256] - 32768 for a in tx] for b in ty])
n14 = 2 ** 14 * 256
lon, lat = LON + gx / KX, LAT - gz / 111320
px = (lon + 180) / 360 * n14 - tx[0] * 256 - .5
py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n14 - ty[0] * 256 - .5
PY, PX = np.meshgrid(py, px, indexing="ij")
raw = ndimage.map_coordinates(dem, [PY, PX], order=1, mode="nearest")
# the radar saw tree tops and roofs: keep the lowest ground nearby, then smooth
H = ndimage.gaussian_filter(ndimage.grey_opening(raw, 9), 4.5)
base = H[int(-Z0 / G), int(-X0 / G)]
H -= base
XX, ZZ = np.meshgrid(gx, gz)
P = shapely.points(XX.ravel(), ZZ.ravel())
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

# the highway goes over the campus entrance road
trunk = [r for r in roads if r["k"] == "trunk"]
over = [r for r in trunk if r["bridge"]]
middle = unary_union([r["l"] for r in over]).centroid
under = [r for r in roads if r["k"] != "trunk" and any(r["l"].intersects(b["l"]) for b in over)]
say("highway bridge over", [(r["id"], r["n"]) for r in under], "at", middle)
TL = unary_union([r["l"] for r in trunk if r["l"].distance(middle) < 400])
# follow the entrance road on both sides of the bridge, not only the piece beneath it
ends = unary_union([r["l"] for r in under])
UL = unary_union([r["l"] for r in roads if r["k"] == "tertiary" and r["l"].distance(ends) < 1 and r["l"].distance(middle) < 60]).intersection(middle.buffer(70))
RISE = 5.9
lift = lambda p: RISE * (1 - smooth(45, 240, shapely.distance(p, middle)))
bump = lift(P) * (1 - smooth(13, 31, shapely.distance(P, TL)))
HD = H + lift(P).reshape(H.shape)                       # level of the bridge deck
H = H + (bump * smooth(8, 23, shapely.distance(P, UL))).reshape(H.shape)


def height(x, z, h=None):
    """Height on the ground triangles (each square is cut from its low corner to its high corner)."""
    h = H if h is None else h
    fx, fz = (np.asarray(x) - X0) / G, (np.asarray(z) - Z0) / G
    i, j = np.clip(fx.astype(int), 0, NX - 2), np.clip(fz.astype(int), 0, NZ - 2)
    u, v = fx - i, fz - j
    a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
    return np.where(u >= v, a + (b - a) * u + (d - b) * v, a + (d - c) * u + (c - a) * v)


# ---- shapes of the surfaces ----
polys = lambda g: [p for p in shapely.get_parts(shapely.get_parts(g) if g.geom_type == "GeometryCollection" else g) if p.geom_type == "Polygon" and p.area > .05]
flat = lambda g: unary_union(polys(g)) if polys(g) else Polygon()
deck_zone = UL.buffer(26, cap_style="flat").buffer(.01) if not UL.is_empty else Polygon()
deck_zone = deck_zone.intersection(middle.buffer(60))
deck = flat(unary_union([r["l"].buffer(r["w"] / 2) for r in trunk]).intersection(deck_zone))
lines = {k: [r for r in roads if r["kind"] == k] for k in ("tar", "lot", "block", "slab", "dirt")}
body = lambda rs: unary_union([r["l"].buffer(r["w"] / 2, quad_segs=6) for r in rs]) if rs else Polygon()

# rounded corners where roads meet
joins = defaultdict(set)
for r in roads:
    for a in r["refs"]:
        joins[a].add(r["id"])
corner = {k: [] for k in lines}
kind_of = {r["id"]: r for r in roads}
for a, ids in joins.items():
    if len(ids) > 1 and a in nodes:
        rs = [kind_of[i] for i in ids]
        ks = {r["k"] for r in rs}
        if len(ids) == 2 and all(a in (r["refs"][0], r["refs"][-1]) for r in rs) and not any(r["round"] for r in rs):
            continue  # one road simply cut in two on the map
        big = bool(ks & MAIN)
        top = next(k for k in ("tar", "lot", "slab", "block", "dirt") if any(r["kind"] == k for r in rs))
        corner[top].append((Point(nodes[a]), 5.0 if big else 3.0))
shape = {}
# painted islands: the little triangles where a road splits before a roundabout (hatched on the satellite picture)
rounds = [r for r in roads if r["round"]]
discs = unary_union([Polygon(r["l"].coords) for r in rounds if len(r["l"].coords) > 3])
hatch = []
for p in polys(body(lines["tar"])):
    for ring in p.interiors:
        h = Polygon(ring); c = h.centroid
        if 12 < h.area < 260 and not discs.contains(c) and any(r["l"].distance(c) < 32 and r["k"] != "service" for r in rounds): hatch.append(h)
# Conti and the main gate roundabout have hatching on every approach; the map leaves some of it out
widen = []
for r in rounds:
    c, gate_ = r["l"].centroid, r["l"].centroid.distance(Point((-1.57054 - LON) * KX, (LAT - 6.68498) * 111320)) < 25
    if not (r["n"] == "Conti Roundabout" or gate_): continue
    R0, ways_in = r["l"].length / 2 / math.pi + 3.6, []
    for q in roads:
        if q["round"] or q["k"] not in MAIN or q["l"].distance(c) > 45: continue
        hit = q["l"].intersection(c.buffer(R0 + 9).exterior)
        if hit.is_empty: continue
        m = hit.centroid; u = np.array([m.x - c.x, m.y - c.y]) / m.distance(c)
        for g_ in ways_in:                                  # two halves of a split road are one approach
            if g_[0] @ u > .55: g_[0] = (g_[0] + u) / np.hypot(*(g_[0] + u)); g_[1] += 1; break
        else: ways_in.append([u, 1, q["w"]])
    for u, n, w in ways_in:
        v = (-u[1], u[0]); at = lambda a, b: (c.x + u[0] * a + v[0] * b, c.y + u[1] * a + v[1] * b)
        if any(h.distance(Point(at(R0 + 6, 0))) < 5 for h in hatch): continue
        hatch.append(Polygon([at(R0 + .8, -3.2), at(R0 + .8, 3.2), at(R0 + 13, 0)]))
        if n == 1 or not gate_: widen.append(Polygon([at(R0 - 3, -9.5), at(R0 - 3, 9.5), at(R0 + 4, 6.8), at(R0 + 12, 4.6), at(R0 + 20, w / 2), at(R0 + 20, -w / 2), at(R0 + 12, -4.6), at(R0 + 4, -6.8)]))
for k in lines:
    s = unary_union([body(lines[k])] + (hatch + widen if k == "tar" else []))
    allr = body([r for r in roads if r["k"] != "trunk" or k == "tar"])
    for rad in (5.0, 3.0):
        c = [p.buffer(rad * 2.6) for p, q in corner[k] if q == rad]
        if c:
            zone = unary_union(c)
            local = allr.intersection(zone.buffer(rad * 3))
            s = unary_union([s, local.buffer(rad, quad_segs=5).buffer(-rad, quad_segs=5).intersection(zone).difference(allr)])
    shape[k] = s
say("corners rounded")

shape["tar"] = unary_union([Polygon(p.exterior, [q for q in p.interiors if Polygon(q).area > 6]) for p in polys(shape["tar"])])
# rounding must not swallow the islands of the small roundabouts
islands = unary_union([Polygon(r["l"].coords).buffer(-r["w"] / 2) for r in rounds if len(r["l"].coords) > 3 and r["l"].is_ring])
shape = {k: s.difference(islands) for k, s in shape.items()}
for i, (refs, t) in ways.items():
    if t.get("amenity") == "parking" and len(refs) > 3 and refs[0] == refs[-1]:
        p = Polygon(pts(i)).buffer(0)
        if campus.buffer(20).intersects(p) and t.get("parking") != "underground":
            k = "block" if t.get("surface") in BLOCK else "lot"
            shape[k] = unary_union([shape[k], p])
for k in ("dirt", "block", "slab"):
    w = [r["l"].buffer(r["w"] / 2, cap_style="round") for r in walks if r["kind"] == k]
    shape[f"w_{k}"] = unary_union(w) if w else Polygon()
shape["block"] = unary_union([shape["block"], shape.pop("w_block")])
shape["slab"] = unary_union([shape["slab"], shape.pop("w_slab")])
shape["dirt"] = unary_union([shape["dirt"], shape.pop("w_dirt")])
water = []
for i, (refs, t) in ways.items():
    p = pts(i)
    if t.get("waterway") in ("stream", "drain") and len(p) > 1 and t.get("tunnel", "no") == "no":
        water.append(LineString(p).buffer(1.6 if t["waterway"] == "stream" else .7))
    elif t.get("natural") == "water" and len(p) > 3 and refs[0] == refs[-1]:
        water.append(Polygon(p).buffer(0))
shape["water"] = unary_union(water)
# open concrete drain beside Ayeduase Road outside the gate (street photo)
gate = Point((-1.5638 - LON) * KX, (LAT - 6.67567) * 111320)
aye = [r["l"] for r in roads if r["n"] == "Ayeduase Road" and r["l"].centroid.x > gate.x - 5]
A = unary_union(aye) if aye else Polygon()
drain = A.buffer(3.5 + 1.15, cap_style="flat").difference(A.buffer(3.5 + .5, cap_style="flat")) if aye else Polygon()

def chop(geom, size=120):
    """Cut into square tiles, big ones first, so no step handles a huge shape."""
    parts = np.array(polys(geom), dtype=object)
    for step in (size * 16, size * 4, size):
        if not len(parts): break
        b = np.floor(shapely.bounds(parts) / step).astype(int)
        n, m = b[:, 2] - b[:, 0] + 1, b[:, 3] - b[:, 1] + 1
        one = n * m == 1
        who = np.repeat(np.arange(len(parts)), np.where(one, 0, n * m))
        k = np.concatenate([np.arange(c) for c in np.where(one, 0, n * m)]) if len(who) else np.array([], int)
        x, z = (b[who, 0] + k % n[who]) * step, (b[who, 1] + k // n[who]) * step
        cut = shapely.get_parts(shapely.intersection(shapely.box(x, z, x + step, z + step), parts[who])) if len(who) else np.array([], dtype=object)
        cut = shapely.get_parts(cut)
        parts = np.concatenate([parts[one], cut[(shapely.get_type_id(cut) == 3) & (shapely.area(cut) > 1e-4)]])
    return parts


ORDER = ["tar", "lot", "block", "slab", "dirt", "drain", "water"]
shape["drain"] = drain
used = deck_done = Polygon()
final = {}
for k in ORDER:
    s = flat(shape[k].intersection(CLIP))
    if k == "tar":
        s = flat(s.difference(deck.difference(body([r for r in roads if r["k"] != "trunk" and r["kind"] == "tar" and r["l"].distance(middle) < 90]))))
    s = shapely.set_precision(s, .001)
    if not used.is_empty and not s.is_empty:
        own = chop(s, 200); ut = chop(used, 200); tr = STRtree(ut)
        s = unary_union([p.difference(unary_union(ut[tr.query(p)])) for p in own])
    s = unary_union([p for p in polys(s) if p.area > .4]) if polys(s) else Polygon()
    final[k] = s
    used = unary_union([used, s])
    say("  separated", k)
say({k: round(final[k].area) for k in ORDER}, "m2")

# ---- cut everything along the ground triangles ----
J, I = np.meshgrid(np.arange(NZ - 1), np.arange(NX - 1), indexing="ij")
cx, cz = X0 + I.ravel() * G, Z0 + J.ravel() * G
def tris_for(idx, low):
    x, z = cx[idx], cz[idx]
    c = [(x, z), (x + G, z), (x + G, z + G)] if low else [(x, z), (x + G, z + G), (x, z + G)]
    return shapely.polygons(np.stack([np.stack(q, -1) for q in c + c[:1]], 1))
def mesh(pieces):
    """Triangles from many small flat pieces -> corner list [n, 3, 2]."""
    pieces = shapely.get_parts(pieces)
    pieces = pieces[(shapely.get_type_id(pieces) == 3)]
    pieces = pieces[shapely.area(pieces) > 1e-4]
    if not len(pieces): return np.zeros((0, 3, 2))
    simple = (shapely.get_num_coordinates(pieces) == 4)
    rest = shapely.get_parts(shapely.constrained_delaunay_triangles(pieces[~simple]))
    t = np.concatenate([pieces[simple], rest])
    c = shapely.get_coordinates(t).reshape(-1, 4, 2)[:, :3]
    area = (c[:, 1, 0] - c[:, 0, 0]) * (c[:, 2, 1] - c[:, 0, 1]) - (c[:, 2, 0] - c[:, 0, 0]) * (c[:, 1, 1] - c[:, 0, 1])
    c[area > 0] = c[area > 0][:, ::-1]     # face up when z points south
    return c[np.abs(area) > 2e-5]
def drape(geom):
    parts = chop(geom)
    if not len(parts): return np.zeros((0, 3, 2)), np.array([], int)
    tree, out, hit = STRtree(parts), [], []
    b = shapely.bounds(parts)
    want = np.zeros((NZ - 1, NX - 1), bool)
    for a, c, d, e in b:
        want[max(0, int((c - Z0) / G)):int((e - Z0) / G) + 1, max(0, int((a - X0) / G)):int((d - X0) / G) + 1] = True
    idx = np.flatnonzero(want.ravel())
    for low in (True, False):
        t = tris_for(idx, low)
        a, q = tree.query(t, predicate="intersects")
        out.append(mesh(shapely.intersection(t[a], parts[q]))); hit.append(idx[a])
    return np.concatenate(out), np.unique(np.concatenate(hit))


bin_, info = [], {}
def put(name, c, h=None, dy=0.0):
    y = height(c[..., 0], c[..., 1], h) + dy
    v = np.stack([c[..., 0], y, c[..., 1]], -1).astype("<f4").reshape(-1, 3)
    u, inv = np.unique(np.round(v, 3), axis=0, return_inverse=True)
    add(name, u, inv.ravel())
def add(name, v, idx=None):
    info[name] = {"v": [sum(len(b) for b in bin_), int(v.size)]}
    bin_.append(v.astype("<f4").tobytes())
    if idx is not None:
        info[name]["i"] = [sum(len(b) for b in bin_), int(idx.size)]
        bin_.append(idx.astype("<u4").tobytes())


touched = []
for k in ORDER:
    c, hit = drape(final[k])
    touched.append(hit); put(k, c)
    say("laid", k, len(c), "triangles")
touched = np.unique(np.concatenate(touched))
rest = chop(used, 30)
tree = STRtree(rest)
gr = []
for low in (True, False):
    t = tris_for(touched, low)
    a, q = tree.query(t, predicate="intersects")
    cut = t.copy()
    order = np.argsort(a, kind="stable"); a, q = a[order], q[order]
    starts = np.flatnonzero(np.r_[True, a[1:] != a[:-1]]) if len(a) else []
    stop = np.r_[starts[1:], len(a)]
    one = np.asarray(stop - starts == 1)
    cut[a[starts[one]]] = shapely.difference(t[a[starts[one]]], rest[q[starts[one]]])
    for s, e in zip(starts[~one], stop[~one]):
        cut[a[s]] = t[a[s]].difference(unary_union(rest[q[s:e]]))
    gr.append(mesh(cut))
put("verge", np.concatenate(gr))
say("ground cut around the roads", sum(map(len, gr)), "triangles")
grid = {"x0": X0, "z0": Z0, "g": G, "nx": NX, "nz": NZ}
add("heights", H.ravel())
hole = np.zeros((NZ - 1) * (NX - 1), "f4"); hole[touched] = 1
add("cut", hole)
c, _ = drape(deck); put("deck", c, HD)

# ---- paint ----
paint = []
tar = final["tar"]; whole = unary_union([tar, deck])
shapely.prepare(tar)
edge_roads = unary_union([r["l"].buffer(r["w"] / 2 + 1) for r in roads if r["n"] in EDGE_LINES and not r["round"]])
others = unary_union([r["l"].buffer(r["w"] / 2 + 1.2) for r in roads if r["n"] not in EDGE_LINES or r["round"]] + [p.buffer(9) for p, q in corner["tar"]])
band = whole.buffer(-.25).difference(whole.buffer(-.38))
paint += polys(band.intersection(edge_roads).difference(others))
for r in trunk:                                        # lane dashes: two lanes each way
    s = 0
    while s < r["l"].length - 3:
        a, b = r["l"].interpolate(s), r["l"].interpolate(s + 3); s += 9
        if a.distance(b) > 1 and NEAR.contains(a): paint.append(LineString([a, b]).buffer(.07, cap_style="flat"))
for h in hatch:                                        # diagonal bars inside each split
    core = h.buffer(-.1); a, b, c, d = h.bounds
    paint += polys(h.buffer(.05).difference(h.buffer(-.12)))
    for s in np.arange(a - (d - b), c, 1.7):
        paint += polys(LineString([(s, b), (s + d - b, d)]).buffer(.24, cap_style="flat").intersection(core))
zebra, bumps = [], []
index = STRtree([r["l"] for r in roads])
def on_road(p):
    j = index.nearest(p); r = roads[j]; s = r["l"].project(p)
    a, b = r["l"].interpolate(max(0, s - 1)), r["l"].interpolate(min(r["l"].length, s + 1)); L = a.distance(b) or 1
    return r, r["l"].interpolate(s), ((b.x - a.x) / L, (b.y - a.y) / L), r["l"].distance(p)
for a, t in ntags.items():
    p = Point(nodes[a])
    if not CLIP.contains(p): continue
    if t.get("highway") == "crossing" or "crossing" in t:
        r, q, (dx, dz), d = on_road(p)
        if d > 1 or r["kind"] != "tar" or r["k"] == "trunk" or t.get("crossing") in ("unmarked", "informal"): continue
        n = int((r["w"] - .5) / 1.0); zebra.append((q.x, q.y))
        for m in range(n):
            o = (m - (n - 1) / 2) * 1.0; x, z = q.x - dz * o, q.y + dx * o
            paint.append(LineString([(x - dx * 1.5, z - dz * 1.5), (x + dx * 1.5, z + dz * 1.5)]).buffer(.26, cap_style="flat").intersection(whole))
    if "traffic_calming" in t:
        r, q, (dx, dz), d = on_road(p)
        if d < 2: bumps.append([round(q.x, 2), round(q.y, 2), round(math.atan2(dz, dx), 4), r["w"]])
P_ = unary_union([p for p in paint if not p.is_empty])
c, _ = drape(P_.difference(deck)); put("paint", c)
c, _ = drape(P_.intersection(deck)); put("deckpaint", c, HD)
say("paint:", len(hatch), "hatched islands,", len(zebra), "zebra crossings,", len(bumps), "speed bumps")

# ---- kerbs: walk round the edge of the tar ----
open_ = unary_union([final["lot"], final["block"].intersection(body([r for r in lines["block"] if r["k"] not in MAIN]).buffer(.1)), final["slab"].intersection(body(lines["slab"]).buffer(.1)), final["dirt"], CLIP.exterior.buffer(1), deck.buffer(1)])
walk_in = unary_union([r["l"].buffer(r["w"] / 2) for r in walks if r["t"].get("footway") != "sidewalk"] or [Polygon()])
open_ = unary_union([open_, walk_in]); shapely.prepare(open_)
paint_zone = unary_union([r["l"].buffer(r["w"] / 2 + 2) for r in roads if r["n"] in PAINTED or r["round"]]); shapely.prepare(paint_zone)
kerbed = unary_union([r["l"].buffer(r["w"] / 2 + 7) for r in roads if (r["k"] in MAIN or (r["kind"] == "tar" and r["n"])) and r["k"] != "trunk"]); shapely.prepare(kerbed)
kerb = []; length = [0, 0]
gate_block = final["block"].intersection(unary_union([r["l"].buffer(r["w"] / 2 + .2) for r in roads if r["kind"] == "block" and r["k"] in MAIN] or [Polygon()]))
for p in polys(unary_union([tar, gate_block]).buffer(.02).buffer(-.02)):
    p = shapely.geometry.polygon.orient(p.simplify(.04), 1)
    for ring in [p.exterior, *p.interiors]:
        c = shapely.get_coordinates(shapely.segmentize(ring, 2.0))
        a, b = c[:-1], c[1:]; d = b - a; L = np.hypot(*d.T); ok = L > 1e-3
        a, b, d, L = a[ok], b[ok], d[ok], L[ok]
        n = np.stack([d[:, 1], -d[:, 0]], -1) / L[:, None]            # points away from the tar
        m = shapely.points((a + b) / 2 + n * .7)
        good = ~shapely.contains(open_, m) & shapely.contains(kerbed, m)
        pw = shapely.contains(paint_zone, m); run = np.r_[0, np.cumsum(L)[:-1]]
        # neighbouring pieces share one corner direction, so the kerb has no notches
        prev, nxt = np.roll(n, 1, 0), np.roll(n, -1, 0)
        na, nb = n + prev, n + nxt
        na /= np.maximum(np.hypot(*na.T), .5)[:, None]; nb /= np.maximum(np.hypot(*nb.T), .5)[:, None]
        rows = np.column_stack([a[:, 0], height(a[:, 0], a[:, 1]), a[:, 1], na, b[:, 0], height(b[:, 0], b[:, 1]), b[:, 1], nb, run, L, pw])[good]
        kerb.append(rows); length[0] += L[good].sum(); length[1] += L[good & pw].sum()
kerb = np.concatenate(kerb); add("kerb", kerb)
say(f"kerbs {length[0] / 1000:.1f} km, painted {length[1] / 1000:.1f} km")

# ---- bridge edges, lamps, stops, names ----
def ribbon(line, side, h=None, step=3):
    l = line.offset_curve(side) if side else line
    c = shapely.get_coordinates(shapely.segmentize(l, step))
    return [[round(float(x), 2), round(float(y), 2), round(float(z), 2)] for x, y, z in zip(c[:, 0], height(c[:, 0], c[:, 1], h), c[:, 1])]
deck_sides, piers = [], []
for r in over + [r for r in trunk if not r["bridge"]]:
    cut = r["l"].intersection(deck_zone)
    for l in shapely.get_parts(cut):
        if l.geom_type == "LineString" and l.length > 1: deck_sides.append({"w": r["w"], "p": ribbon(l, 0, HD, 2)})
for r in trunk:
    for ring in shapely.get_parts(r["l"].intersection(UL.buffer(11.5, cap_style="flat").boundary)):
        if ring.geom_type == "Point" and ring.distance(middle) < 60:
            piers.append([round(ring.x, 2), round(float(height(ring.x, ring.y)), 2), round(ring.y, 2), round(float(height(ring.x, ring.y, HD)), 2)])
rails = []
for r in roads + walks:
    if r["bridge"] and r["k"] != "trunk" and CLIP.contains(r["l"]):
        for s in (-1, 1): rails.append(ribbon(r["l"], s * (r["w"] / 2 + (.35 if r in roads else -.05)), None, 2))
lamps, stops = [], []
for a, t in ntags.items():
    p = Point(nodes[a])
    if not CLIP.contains(p): continue
    if t.get("highway") == "street_lamp":
        r, q, _, d = on_road(p)
        lamps.append([round(p.x, 2), round(float(height(p.x, p.y)), 2), round(p.y, 2), round(math.atan2(-(q.y - p.y), q.x - p.x) if d > .3 else 0, 3), int(t.get("lamp_type") == "solar" or "solar" in str(t).lower())])
    elif t.get("highway") == "bus_stop":
        r, q, _, d = on_road(p)
        off = r["w"] / 2 + 1.4; L = max(d, .01); ux, uz = ((p.x - q.x) / L, (p.y - q.y) / L) if d > .3 else (0, 1)
        x, z = (q.x + ux * off, q.y + uz * off) if d < off else (p.x, p.y)
        stops.append([round(x, 2), round(float(height(x, z)), 2), round(z, 2), round(math.atan2(-(q.y - z), q.x - x), 3), t.get("name", "")])
labels = []
byname = defaultdict(list)
for r in roads:
    if r["n"]: byname[r["n"]].append(r["l"].intersection(NEAR))
for n, ls in byname.items():
    m = unary_union(ls); m = linemerge(m) if m.geom_type == "MultiLineString" else m
    big = sorted([l for l in shapely.get_parts(m) if l.geom_type == "LineString"], key=lambda l: -l.length)
    spots = []
    for l in big:
        k = max(1, round(l.length / 380))
        for q in range(k):
            p = l.interpolate((q + .5) / k, normalized=True)
            if all(p.distance(o) > 220 for o in spots): spots.append(p)
    labels += [[SPELL.get(n, n), round(p.x, 1), round(float(height(p.x, p.y)), 1), round(p.y, 1), int(any(r["n"] == n and r["k"] in MAIN for r in roads))] for p in spots]
centre = [{"k": r["k"], "n": SPELL.get(r["n"], r["n"]), "w": r["w"], "s": r["kind"], "p": [[round(x, 1), round(z, 1)] for x, z in shapely.get_coordinates(r["l"].intersection(CLIP).simplify(.3))]}
          for r in roads if r["l"].intersection(CLIP).geom_type == "LineString"]
prints = []
for i, (refs, t) in ways.items():
    if "building" in t and len(refs) > 3 and refs[0] == refs[-1]:
        p = pts(i)
        if NEAR.contains(Point(p[0])): prints.append([[round(x, 1), round(z, 1)] for x, z in p[:-1]])
fb = [ribbon(r["l"], 0, None, 4) for r in foot_bridges]
km = sum(r["l"].intersection(campus.buffer(25)).length for r in roads) / 1000
kmw = sum(r["l"].intersection(campus.buffer(25)).length for r in walks) / 1000
guess = sum(r["l"].intersection(campus.buffer(25)).length for r in roads if r["guess"]) / 1000
stats = {"roadsKm": round(km, 1), "pathsKm": round(kmw, 1), "guessKm": round(guess, 1), "lamps": len(lamps), "stops": len(stops), "zebra": len(zebra), "bumps": len(bumps), "names": len(byname)}
if __import__("sys").argv[1:]: __import__("pickle").dump({"final": final, "deck": deck, "paint": P_, "hatch": hatch, "roads": [(r["l"], r["kind"], r["guess"], r["n"]) for r in roads]}, open(__import__("sys").argv[1], "wb"))
(HERE / "roads.bin").write_bytes(b"".join(bin_))
(HERE / "roads.json").write_text(json.dumps({"origin": [LAT, LON], "grid": grid, "parts": info, "stats": stats, "bumps": bumps, "lamps": lamps, "stops": stops, "labels": labels, "deck": deck_sides, "piers": piers,
    "rails": rails, "footbridge": fb, "centre": centre, "buildings": prints, "campus": [[round(x), round(z)] for x, z in campus.exterior.coords], "baseHeight": round(float(base), 1)}, separators=(",", ":")), encoding="utf8")
say(stats, f"{(HERE / 'roads.bin').stat().st_size / 1e6:.1f} MB")
