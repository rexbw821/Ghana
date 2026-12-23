"""Download the OpenStreetMap buildings and roads for the imaged area into data.json."""
import json
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

BBOX = (-0.8578, 9.4443, -0.8349, 9.4601)  # west, south, east, north
URL = "https://api.openstreetmap.org/api/0.6/map?bbox=%s,%s,%s,%s" % BBOX

req = urllib.request.Request(URL, headers={"User-Agent": "map-viewer"})
root = ET.fromstring(urllib.request.urlopen(req, timeout=180).read())
nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in root.findall("node")}

buildings, roads = [], []
for way in root.findall("way"):
    tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
    pts = [nodes[r.get("ref")] for r in way.findall("nd") if r.get("ref") in nodes]
    if "building" in tags and len(pts) > 3:
        buildings.append(pts)
    elif "highway" in tags and len(pts) > 1:
        roads.append(pts)

out = Path(__file__).with_name("data.json")
out.write_text(json.dumps({"bbox": BBOX, "buildings": buildings, "roads": roads}))
print(len(buildings), "buildings,", len(roads), "roads")
