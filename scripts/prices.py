"""Updates data/live.json: EU diesel prices (Weekly Oil Bulletin) and the NBU rates of the euro and the dollar."""
import datetime as dt, io, json, pathlib, re, urllib.request
import openpyxl
F = pathlib.Path(__file__).parent.parent / 'data/live.json'
PAGE = 'https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en'
CC = dict(Austria='AT', Belgium='BE', Bulgaria='BG', Croatia='HR', Czechia='CZ', Estonia='EE', France='FR', Germany='DE', Hungary='HU', Italy='IT', Latvia='LV', Lithuania='LT', Luxembourg='LU', Netherlands='NL', Poland='PL', Romania='RO', Slovakia='SK', Slovenia='SI', Spain='ES', Denmark='DK', Finland='FI', Greece='GR', Ireland='IE', Portugal='PT', Sweden='SE')
def get(u):
    r = urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (price updater)'})
    return urllib.request.urlopen(r, timeout=60).read()
def as_day(c):
    if isinstance(c, dt.datetime): return c
    if isinstance(c, str) and re.fullmatch(r'\d{4}-\d\d-\d\d', c.strip()): return dt.datetime.fromisoformat(c.strip())
d = json.loads(F.read_text())
errors = []
try:
    eur, usd = (json.loads(get(f'https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode={c}&json'))[0] for c in ('EUR', 'USD'))
    assert 20 < eur['rate'] < 200 and 20 < usd['rate'] < 200
    d['eur'], d['usd'], d['eurDate'] = round(eur['rate'], 4), round(usd['rate'], 4), eur['exchangedate']
except Exception as e: errors.append(f'NBU: {e!r}')
try:
    html = get(PAGE).decode('utf-8', 'replace')
    links = [l.replace('&amp;', '&') for l in re.findall(r'href="([^"]*download[^"]*)"', html)]
    link = next(l for l in links if re.search(r'with taxes', urllib.request.unquote(l), re.I) and 'hist' not in l.lower())
    wb = openpyxl.load_workbook(io.BytesIO(get(urllib.request.urljoin(PAGE, link))), data_only=True)
    rows = [r for r in wb.worksheets[0].iter_rows(values_only=True)]
    col = next(i for r in rows for i, c in enumerate(r) if isinstance(c, str) and re.search('gas ?oil|diesel', c, re.I) and re.search('auto|diesel', c, re.I))
    out = {}
    for r in rows:
        n = next((c.strip() for c in r if isinstance(c, str) and c.strip() in CC), None)
        if n:
            v = float(str(r[col]).replace(',', '')) / 1000
            assert .5 < v < 5, (n, v)
            out[CC[n]] = round(v, 3)
    assert len(out) > 15, out
    day = next(x for x in (as_day(c) for r in rows[:14] for c in r) if x)
    d['diesel'], d['week'] = out, day.strftime('%d.%m.%Y')
except Exception as e: errors.append(f'EC: {e!r}')
F.write_text(json.dumps(d, ensure_ascii=False, indent=1) + '\n')
print(d, errors)
if errors: raise SystemExit('; '.join(errors))
