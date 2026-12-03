# Buduje public/mapa/data/linia108.geojson z public/mapa/data/rail.geojson (OSM).
# Użycie: python3 scripts/linia108-data.py public/mapa/data/rail.geojson public/mapa/data/linia108.geojson
# Krosno: pozycje z kilometrażu decyzji lokalizacyjnej (km 69+700 – 72+100), kotwica: stacja Krosno ≈ km 68,15 – orientacyjnie.
import json, math, sys, heapq
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
def dist(a, b):
    dx = (b[0]-a[0])*111320*math.cos(math.radians((a[1]+b[1])/2)); dy = (b[1]-a[1])*110540
    return math.hypot(dx, dy)
K = lambda c: (round(c[0], 4), round(c[1], 4))
adj = {}
def edge(a, b, w):
    adj.setdefault(a, []).append((b, w)); adj.setdefault(b, []).append((a, w))
ends = []
def add(l):
    for i in range(1, len(l)):
        a, b = K(l[i-1]), K(l[i])
        if a != b: edge(a, b, dist(a, b))
    ends.extend([K(l[0]), K(l[-1])])
for f in d['features']:
    g = f['geometry']
    for l in ([g['coordinates']] if g['type'] == 'LineString' else g['coordinates']): add(l)
# łatanie dziur między końcami odcinków (do 1 km, kara x3, żeby wolał prawdziwe tory)
ends = list(set(ends))
for i, a in enumerate(ends):
    for b in ends[i+1:]:
        dd = dist(a, b)
        if 0 < dd < 1000: edge(a, b, dd * 3)
def nearest(p): return min(adj, key=lambda n: dist(n, p))
def path(p, q):
    s, t = nearest(p), nearest(q)
    D = {s: 0}; prev = {}; h = [(0, s)]
    while h:
        w, n = heapq.heappop(h)
        if n == t: break
        if w > D[n]: continue
        for m, ww in adj[n]:
            nw = w + ww
            if nw < D.get(m, 1e18): D[m] = nw; prev[m] = n; heapq.heappush(h, (nw, m))
    r = [t]
    while r[-1] != s: r.append(prev[r[-1]])
    return [list(x) for x in r[::-1]]
def L(l): return sum(dist(l[i-1], l[i]) for i in range(1, len(l)))
P = {
  'zachod': (21.2846, 49.7464), 'jaslo': (21.4743, 49.7397), 'krosno': (21.7483, 49.6939),
  'zagorz': (22.2569, 49.5223), 'granica': (22.7122, 49.4794),
  'rzeszow': (22.0, 50.043), 'lupkow': (22.04, 49.243),
}
l108 = path(P['zachod'], P['granica'])
l106 = path(P['rzeszow'], P['jaslo'])
l107 = [f['geometry']['coordinates'] for f in d['features'] if f['properties']['ref']=='107'][0]
for n, l in [('108', l108), ('106', l106), ('107', l107)]: print(n, len(l), round(L(l)/1000, 1), l[0], l[-1])
l638 = None
for f in d['features']:
    if f['properties']['ref'] == '638': l638 = f['geometry']['coordinates']
F = lambda c, **p: {'type': 'Feature', 'properties': p, 'geometry': {'type': 'LineString', 'coordinates': c}}
from functools import reduce
json.dump({'type': 'FeatureCollection', 'features': [F(l108, id='l108'), F(l108, id='mod'), F(l106, id='l106'), F(l107, id='l107'), F(l638, id='l638')]}, open(out, 'w'))
# ---- Krosno: odcinek obniżony, tunele, peron (pozycje z kilometrażu, kotwica: oś stacji Krosno ≈ km 68,15) ----
def locate(line, p):
    best = (1e18, 0)
    acc = 0
    for i in range(1, len(line)):
        a, b = line[i-1], line[i]; seg = dist(a, b)
        for k in range(0, 21):
            t = k / 20; q = [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t]
            dd = dist(q, p)
            if dd < best[0]: best = (dd, acc + seg*t)
        acc += seg
    return best[1]
def along(line, s):
    acc = 0
    for i in range(1, len(line)):
        a, b = line[i-1], line[i]; seg = dist(a, b)
        if acc + seg >= s:
            t = (s - acc) / seg; return [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t]
        acc += seg
    return line[-1]
def slice_(line, s0, s1):
    pts = [along(line, s0)]; acc = 0
    for i in range(1, len(line)):
        acc += dist(line[i-1], line[i])
        if s0 < acc < s1: pts.append(line[i])
    pts.append(along(line, s1)); return pts
mod = slice_(l108, locate(l108, P['jaslo']), locate(l108, P['zagorz']))
print('mod km', round(L(mod)/1000,1))
fc0 = json.load(open(out)); fc0['features'][1]['geometry']['coordinates'] = mod; json.dump(fc0, open(out,'w'))
S0 = locate(l108, (21.7483, 49.6939))
KM0 = 68.15
km = lambda k: S0 + (k - KM0) * 1000
feats = [
  F(slice_(l108, km(69.70), km(69.88)), id='grodzka'),
  F(slice_(l108, km(69.88), km(72.10)), id='obnizenie'),
  F(slice_(l108, km(70.20), km(70.45)), id='tunel250'),
  F(slice_(l108, km(70.50), km(70.75)), id='peron'),
  F(slice_(l108, km(70.766), km(70.85)), id='tunel84'),
]
P_ = lambda c, **p: {'type': 'Feature', 'properties': p, 'geometry': {'type': 'Point', 'coordinates': c}}
pts = [
  P_(along(l108, km(69.79)), id='grodzka', name='ul. Grodzka'),
  P_(along(l108, km(70.26)), id='piastowska', name='ul. Piastowska'),
  P_(along(l108, km(70.625)), id='krosnoMiasto', name='Krosno Miasto'),
  P_(along(l108, km(70.81)), id='hallera', name='Lwowska / Hallera / Westerplatte'),
  P_([21.7483, 49.6939], id='krosnoSt', name='Krosno (stacja)'),
]
fc = json.load(open(out)); fc['features'] += feats + pts
json.dump(fc, open(out, 'w'))
for f in pts: print(f['properties']['id'], [round(x,5) for x in f['geometry']['coordinates']])
print('S0', S0)
# ---- trasy pociągu Rzeszów → Krosno: dziś (przez Jasło, zmiana kierunku) i po łącznicy ----
n638, s638 = l638[0], l638[-1]
a106 = locate(l106, n638)
stara_106 = slice_(l106, a106, L(l106))
sJ, s6, sK = locate(l108, P['jaslo']), locate(l108, s638), locate(l108, (21.7483, 49.6939))
stara = stara_106 + slice_(l108, sJ, sK)[1:]
nowa = slice_(l106, a106 - 1, a106)[:1] + list(l638) + slice_(l108, s6, sK)[1:]
print('stara km', round(L(stara)/1000, 2), 'nowa km', round(L(nowa)/1000, 2), 'zawrot po km', round(L(stara_106)/1000, 2))
fc = json.load(open(out)); fc['features'] += [F(stara, id='stara', zawrot=L(stara_106)/L(stara)), F(nowa, id='nowa')]
json.dump(fc, open(out, 'w'))
