"""Builds data/places/*.json from OpenStreetMap extracts by Geofabrik: customs, truck parking,
truck fuel stations, height and weight limits. One file per 5x5 degree square, so the site
loads only the squares a route passes through.

places.py collect <name> <country>...   writes the rows of these countries to parts/<name>.json
places.py merge                         joins parts/*.json into data/places
places.py add                           adds parts/*.json to the places already there"""
import collections, datetime, json, math, pathlib, re, subprocess, sys
OUT = pathlib.Path(__file__).parent.parent / 'data/places'
TMP = pathlib.Path('/tmp/places'); TMP.mkdir(exist_ok=True)
PARTS = pathlib.Path('parts')
HGV = {'yes', 'designated', 'only'}
# Truck fuel stations are rarely marked here, so ordinary ones are taken too, and the site shows them with a warning
ORDINARY = {'italy', 'spain', 'portugal'}
ROADS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link', 'primary_link', 'secondary_link'}


def metres(v):
    m = re.match(r'^(\d+(?:[.,]\d+)?)\s*(m|t)?$', (v or '').strip())
    return float(m[1].replace(',', '.')) if m else None


def kind(g, country=''):
    """Type of the place and its value, or None if it is not needed"""
    if g.get('government') == 'customs' or g.get('office') == 'customs' or g.get('amenity') == 'customs': return 'customs', None
    if g.get('barrier') == 'border_control': return 'customs', None
    if g.get('amenity') == 'parking' and (g.get('hgv') in HGV or g.get('parking') == 'truck'): return 'parking', None
    if g.get('highway') in ('services', 'rest_area') and g.get('hgv') != 'no': return 'parking', None
    if g.get('amenity') == 'fuel' and (g.get('hgv') in HGV or g.get('fuel:HGV_diesel') == 'yes'): return 'fuel', None
    if country in ORDINARY and g.get('amenity') == 'fuel' and g.get('hgv') != 'no' and g.get('fuel:diesel') != 'no' and g.get('access') not in ('private', 'no'): return 'general', None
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


def download(country, to):
    # The latest file can be missing for a while when the server replaces it, so older ones are tried too
    names = ['latest'] + [f'{datetime.date.today() - datetime.timedelta(days=d):%y%m%d}' for d in (1, 2, 3)]
    for n in names:
        try: return run('curl', '-sSfL', '--retry', '4', '--retry-delay', '20', '--retry-connrefused', '-o', to, f'https://download.geofabrik.de/europe/{country}-{n}.osm.pbf')
        except subprocess.CalledProcessError as e:
            if n == names[-1]: raise


def collect(name, countries):
    rows, failed = {}, []
    for c in countries:
        pbf, small, geo = TMP / 'a.pbf', TMP / 'b.pbf', TMP / 'c.geojsonseq'
        try:
            download(c, pbf)
            run('osmium', 'tags-filter', '-O', '-o', small, pbf, 'nwr/government=customs', 'nwr/office=customs', 'nwr/amenity=customs,parking,fuel', 'nwr/barrier=border_control',
                'nwr/highway=services,rest_area', 'w/maxheight', 'w/maxweight')
            run('osmium', 'export', '-O', '-u', 'type_id', '-f', 'geojsonseq', '-x', 'print_record_separator=false', '-o', geo, small)
        except subprocess.CalledProcessError as e:
            failed.append(c); print('FAILED', c, e, flush=True); continue
        n = collections.Counter()
        with open(geo, encoding='utf-8') as f:
            for line in f:
                o = json.loads(line); g = o['properties']; k = kind(g, c)
                if not k: continue
                # an area comes out both as a line and as a polygon
                i = o['id'].lstrip('nw'); i = f'w{int(i[1:]) // 2}' if i[0] == 'a' and int(i[1:]) % 2 == 0 else o['id']
                if i in rows: continue
                lon, lat = centre(o['geometry'])
                label = g.get('name:uk') or g.get('name') or g.get('operator') or g.get('brand') or ''
                rows[i] = [k[0][0], round(lat, 4), round(lon, 4), k[1] if k[0] == 'limit' else label[:60]]; n[k[0]] += 1
        print(c, dict(n), flush=True)
        for p in (pbf, small, geo): p.unlink(missing_ok=True)
    PARTS.mkdir(exist_ok=True)
    (PARTS / f'{name}.json').write_text(json.dumps({'rows': rows, 'failed': failed}, ensure_ascii=False, separators=(',', ':')))


def merge():
    cells, seen, failed = collections.defaultdict(list), {}, []
    for p in sorted(PARTS.glob('*.json')): j = json.loads(p.read_text()); seen.update(j['rows']); failed += j['failed']
    old = OUT / 'index.json'
    if old.exists() and len(failed) > len(json.loads(old.read_text())['failed']):
        print(f'Not collected: {failed}. The previous places stay'); return
    if len(seen) < 1000: sys.exit(f'Too few places: {len(seen)}')
    for r in seen.values(): cells[cell(r)].append(r)
    save(cells, failed)


def add():
    cells, failed = collections.defaultdict(list), []
    for p in OUT.glob('*_*.json'): cells[p.stem] = json.loads(p.read_text())
    have, n = {tuple(r[:3]) for l in cells.values() for r in l}, 0
    for p in sorted(PARTS.glob('*.json')):
        j = json.loads(p.read_text()); failed += j['failed']
        for r in j['rows'].values():
            if tuple(r[:3]) not in have: have.add(tuple(r[:3])); cells[cell(r)].append(r); n += 1
    if failed: sys.exit(f'Not collected: {failed}')
    print('added', n); save(cells, json.loads((OUT / 'index.json').read_text())['failed'])


def cell(r): return f'{math.floor(r[1] / 5) * 5}_{math.floor(r[2] / 5) * 5}'


def save(cells, failed):
    OUT.mkdir(parents=True, exist_ok=True)
    for p in OUT.glob('*.json'): p.unlink()
    for k, l in cells.items():
        l.sort(key=lambda r: (r[0], r[1], r[2], str(r[3]))); (OUT / f'{k}.json').write_text(json.dumps(l, ensure_ascii=False, separators=(',', ':')))
    (OUT / 'index.json').write_text(json.dumps({'cells': sorted(cells), 'failed': failed}))
    print({k: len(v) for k, v in cells.items()})


if sys.argv[1] == 'merge': merge()
elif sys.argv[1] == 'add': add()
else: collect(sys.argv[2], sys.argv[3:])
