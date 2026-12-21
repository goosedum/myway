"""Builds data/places/*.json from OpenStreetMap extracts by Geofabrik: customs, truck parking,
truck fuel stations, height and weight limits. One file per 5x5 degree square, so the site
loads only the squares a route passes through."""
import collections, json, math, pathlib, re, subprocess, sys
OUT = pathlib.Path(__file__).parent.parent / 'data/places'
TMP = pathlib.Path('/tmp/places'); TMP.mkdir(exist_ok=True)
COUNTRIES = '''ukraine moldova romania poland lithuania latvia estonia germany czech-republic slovakia hungary austria
slovenia croatia serbia bosnia-herzegovina montenegro macedonia albania kosovo bulgaria greece italy switzerland
france belgium netherlands luxembourg denmark sweden norway finland spain portugal great-britain
ireland-and-northern-ireland turkey'''.split()
HGV = {'yes', 'designated', 'only'}
ROADS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link'}


def metres(v):
    m = re.match(r'^(\d+(?:[.,]\d+)?)\s*(m|t)?$', (v or '').strip())
    return float(m[1].replace(',', '.')) if m else None


def kind(g):
    """Type of the place and its value, or None if it is not needed"""
    if g.get('government') == 'customs' or g.get('office') == 'customs' or g.get('amenity') == 'customs': return 'customs', None
    if g.get('barrier') == 'border_control': return 'customs', None
    if g.get('amenity') == 'parking' and (g.get('hgv') in HGV or g.get('parking') == 'truck'): return 'parking', None
    if g.get('highway') in ('services', 'rest_area') and g.get('hgv') != 'no': return 'parking', None
    if g.get('amenity') == 'fuel' and (g.get('hgv') in HGV or g.get('fuel:HGV_diesel') == 'yes'): return 'fuel', None
    if g.get('highway') in ROADS:
        h, w = metres(g.get('maxheight')), metres(g.get('maxweight'))
        if h and h < 4.8 or w and w < 44: return 'limit', [h or 0, w or 0]


def centre(g):
    c, pts = g['coordinates'], []
    def walk(x):
        if isinstance(x[0], (int, float)): pts.append(x)
        else:
            for y in x: walk(y)
    walk(c)
    if g['type'] == 'LineString': return pts[len(pts) // 2]
    return [(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in (0, 1)]


def run(*a): subprocess.run(a, check=True)


cells, failed, seen = collections.defaultdict(list), [], set()
for c in COUNTRIES:
    pbf, small, geo = TMP / 'a.pbf', TMP / 'b.pbf', TMP / 'c.geojsonseq'
    try:
        run('curl', '-sSfL', '--retry', '3', '-o', pbf, f'https://download.geofabrik.de/europe/{c}-latest.osm.pbf')
        run('osmium', 'tags-filter', '-O', '-o', small, pbf, 'nwr/government=customs', 'nwr/office=customs', 'nwr/amenity=customs,parking,fuel', 'nwr/barrier=border_control',
            'nwr/highway=services,rest_area', 'w/maxheight', 'w/maxweight')
        run('osmium', 'export', '-O', '-u', 'type_id', '-f', 'geojsonseq', '-x', 'print_record_separator=false', '-o', geo, small)
    except subprocess.CalledProcessError as e:
        failed.append(c); print('FAILED', c, e, flush=True); continue
    n = collections.Counter()
    with open(geo, encoding='utf-8') as f:
        for line in f:
            o = json.loads(line); g = o['properties']; k = kind(g)
            if not k: continue
            # an area comes out both as a line and as a polygon
            i = o['id'].lstrip('nw'); i = f'w{int(i[1:]) // 2}' if i[0] == 'a' and int(i[1:]) % 2 == 0 else o['id']
            if i in seen: continue
            seen.add(i)
            lon, lat = centre(o['geometry'])
            name = g.get('name:uk') or g.get('name') or g.get('operator') or g.get('brand') or ''
            row = [k[0][0], round(lat, 4), round(lon, 4), k[1] if k[0] == 'limit' else name[:60]]
            cells[f'{math.floor(lat / 5) * 5}_{math.floor(lon / 5) * 5}'].append(row); n[k[0]] += 1
    print(c, dict(n), flush=True)
    for p in (pbf, small, geo): p.unlink(missing_ok=True)
if len(failed) > 3: sys.exit(f'Too many failed: {failed}')
OUT.mkdir(parents=True, exist_ok=True)
for p in OUT.glob('*.json'): p.unlink()
for k, l in cells.items():
    l.sort(key=lambda r: (r[0], r[1], r[2])); (OUT / f'{k}.json').write_text(json.dumps(l, ensure_ascii=False, separators=(',', ':')))
(OUT / 'index.json').write_text(json.dumps({'cells': sorted(cells), 'failed': failed}))
print({k: len(v) for k, v in cells.items()}, failed)
