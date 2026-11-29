"""
海岸のまわりの「さざ波」の帯（陸を少し太らせた形）を作り、src/data/coastGlow.ts に書き出す。
太い線で描くと動かすたびに重いので、あらかじめ形にしておき、塗りつぶすだけにする。
使い方:  pip install shapely && python3 scripts/build-coast-glow.py
"""
import json, os, re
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
    bands[name] = to_path(land.buffer(dist, resolution=4), tol)
body = '\n'.join(f'export const {k} = {json.dumps(v)};' for k, v in bands.items())
open(os.path.join(ROOT, 'src', 'data', 'coastGlow.ts'), 'w').write(
    '/** 海岸のまわりの帯（陸を少し太らせた形）。scripts/build-coast-glow.py が作る */\n' + body + '\n')
print({k: len(v) for k, v in bands.items()})
