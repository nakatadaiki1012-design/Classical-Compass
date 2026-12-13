"""
海岸のまわりの「さざ波」の帯（陸を少し太らせた形）を作り、src/data/coastGlow.ts に書き出す。
太い線で描くと動かすたびに重いので、あらかじめ形にしておき、塗りつぶすだけにする。
あわせて、地図の国境データ（経度 -12〜43度）より外の陸地（ロシア東部・中央アジアなど）を1つの形にして EXTRA_LAND に入れる。
横長の画面で地図の右端に、陸地がまっすぐ切れて見えないようにするため。
使い方:  pip install shapely && python3 scripts/build-coast-glow.py <Natural Earth の ne_50m_admin_0_countries.geojson>
"""
import json, math, os, re, sys
import shapely
import numpy as np
from shapely.geometry import shape, box
from shapely.geometry import Polygon, MultiPolygon
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'src', 'data', 'europePaths.ts')).read()
polys = []
for d in re.findall(r'"d":"([^"]+)"', src):
    for ring in re.findall(r'M([^MZ]+)Z?', d):
        pts = [tuple(map(float, p.split())) for p in ring.split('L') if p.strip()]
        if len(pts) >= 3:
            g = Polygon(pts)
            polys.append(g if g.is_valid else g.buffer(0))
land = unary_union(polys)

# 国境データの外（東）の陸地
SCALE, TX, TY = 1000.0717878647097, 209.45454545454544, 1370.6467849023627
proj = lambda c: np.array([(SCALE * math.radians(x) + TX, TY - SCALE * math.log(math.tan(math.pi / 4 + math.radians(y) / 2))) for x, y in c])
ne = json.load(open(sys.argv[1]))['features']
EAST = box(42.9, 28, 80, 70)
pieces = []  # (国名, 形)。国名は europePaths.ts と同じ書き方（地図の国と同じ色にするため）
for f in ne:
    if not f['geometry']:
        continue
    g = shape(f['geometry']).buffer(0).intersection(EAST)
    if g.is_empty:
        continue
    name = f['properties'].get('NAME_JA') or f['properties']['NAME']
    name = {'Iran': 'Iran'}.get(f['properties']['NAME'], name)
    pieces.append((name, shapely.transform(g, proj).buffer(0)))
extra = unary_union([g for _, g in pieces])
land_all = unary_union([land, extra])


def fmt(v):
    s = f'{v:.1f}'
    return s[:-2] if s.endswith('.0') else s


def to_path(g, tol):
    g = g.simplify(tol)
    parts = g.geoms if isinstance(g, MultiPolygon) else [g]
    out = ''
    for p in parts:
        if p.area < 4:
            continue
        for r in [p.exterior, *p.interiors]:
            cs = list(r.coords)[:-1]
            if len(cs) >= 3:
                out += 'M' + 'L'.join(f'{fmt(x)} {fmt(y)}' for x, y in cs) + 'Z'
    return out


bands = {}
for name, dist, tol in (('COAST_GLOW_OUTER', 11, 1.2), ('COAST_GLOW_INNER', 5.5, 0.8)):
    bands[name] = to_path(land_all.buffer(dist, resolution=4), tol)
body = '\n'.join(f'export const {k} = {json.dumps(v)};' for k, v in bands.items())
extra_list = [{'name': n, 'd': to_path(g, 0.8)} for n, g in pieces]
body += '\n/** 国境データの外（東）の陸地。国ごと（name は europePaths.ts と同じ書き方） */\n'
body += 'export const EXTRA_LAND: { name: string; d: string }[] = ' + json.dumps([e for e in extra_list if e['d']], ensure_ascii=False) + ';'
open(os.path.join(ROOT, 'src', 'data', 'coastGlow.ts'), 'w').write(
    '/** 海岸のまわりの帯（陸を少し太らせた形）と、国境データの外の陸地。scripts/build-coast-glow.py が作る */\n' + body + '\n')
print({k: len(v) for k, v in bands.items()})
