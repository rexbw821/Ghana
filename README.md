# Ghana game: Tamale Race

Run `npm start` in this folder. It opens the race. You need Python, and internet for the 3D library.

- Race: http://localhost:8765/game.html
- **Central Tamale, detailed area** (mosque, VRA/NEDCo, banks, Central Market, Melcom; walk or fly): http://localhost:8765/mosque/ or `npm run mosque`
  People, vehicles and the car are put away while the buildings are being done: http://localhost:8765/mosque/?life=1 brings them back
- **KNUST campus roads** (the whole campus road network; drive, walk or fly): http://localhost:8765/knust/ or `npm run knust`
- Map you can fly around: http://localhost:8765/index.html
- Drone photo view of north Tamale: http://localhost:8765/scan.html

## Data and credit

| What | Source | Licence |
|---|---|---|
| Roads, buildings, water, airport | © OpenStreetMap contributors | ODbL: keep the credit on screen |
| Building heights and position fixes (mosque area) | Google Open Buildings 2.5D Temporal, 2023 | CC BY 4.0: keep the credit on screen |
| Satellite view | Esri World Imagery (Esri, Maxar, Earthstar Geographics) | Esri terms, not open data. Free ArcGIS account and key needed before publishing the game |
| Drone photos (scan page only) | SDI via OpenAerialMap, September 2026 | CC BY 4.0: keep the credit |

Building heights, the overhead's height, and the car are made up.

The detailed mosque area lives in `tamale-viewer/mosque/`. The mosque's shape comes from a drone video, its
position and the streets from OpenStreetMap. Melcom's front, the VRA/NEDCo gate and the Bank of Africa
branch follow photographs found online; other shop names, goods, heights and most facades are invented. All surfaces
are made in code, and three.js (MIT, `mosque/lib/LICENSE-three.txt`) is stored in the folder, so it works offline
apart from the distant satellite ground. Rebuild its map with `python tamale-viewer/mosque/build_area.py`,
and the measured heights with `python tamale-viewer/mosque/measure.py`. Many fronts and colours near the market were
read off William Haun's 2018/19 Tamale drone film (CC BY-NC, looked at only; nothing from it is in the game).

## KNUST campus roads (`tamale-viewer/knust/`)

Roads only so far; buildings and trees come later. Road positions, names, surfaces, lamps, crossings and bus stops come from
OpenStreetMap (ODbL). Hills come from the AWS/Mapzen terrain tiles (SRTM). Widths were measured on Esri satellite imagery, and
kerb colours and road paint follow the "KNUST Campus Complete Drive Tour" video by Susan Media on YouTube and photos on Wikimedia
Commons. These were looked at only; nothing from them is in the project. Press P in the page to lay the satellite photo under the
roads and check them (streamed from Esri, internet needed, never saved). Where the map gives no surface, tar or bare earth was
guessed from the satellite colour (`surface_guess.json`). Roads the map wrongly calls earth go in `tarred.json`
(OpenStreetMap way numbers). The height of the highway bridge and footbridge is an estimate.

Rebuild with `python tamale-viewer/knust/build_roads.py` (needs numpy, scipy, pillow and shapely 2.1+). To take in map changes,
save fresh OpenStreetMap downloads in `knust/osm-cache` first.

To rebuild the map after OpenStreetMap changes, delete `tamale-viewer/osm-cache` and run
`python tamale-viewer/build_city.py`.
