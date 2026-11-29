"""
国ごとの塗り分け（隣どうしが同じ色にならないように 5 色で塗る）を作り、src/data/countryColors.ts に書き出す。
europePaths.ts の国の形から、となり合う国を調べて色を決める。国境のデータを変えたら作り直す。
使い方:  pip install shapely && python3 scripts/build-country-colors.py
"""
import json, os, re
from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'src', 'data', 'europePaths.ts')).read()
geo = {}
for name, d in re.findall(r'\{"name":"([^"]+)","d":"([^"]+)"\}', src):
    polys = []
    for ring in re.findall(r'M([^MZ]+)Z?', d):
        pts = [tuple(map(float, p.split())) for p in ring.split('L') if p.strip()]
        if len(pts) >= 3:
            g = Polygon(pts)
            polys.append(g if g.is_valid else g.buffer(0))
    geo[name] = unary_union(polys)

names = list(geo)
adj = {n: set() for n in names}
for i, a in enumerate(names):
    for b in names[i + 1:]:
        if geo[a].buffer(0.8).intersects(geo[b]):
            adj[a].add(b)
            adj[b].add(a)

# となりの多い国から順に、となりと違う色を選ぶ（大きい国ほど目立つ色が偏らないよう、面積の大きい国を先に）
order = sorted(names, key=lambda n: (-len(adj[n]), -geo[n].area))
color = {}
for n in order:
    used = {color[m] for m in adj[n] if m in color}
    color[n] = next(c for c in range(5) if c not in used)

body = ',\n'.join(f'  {json.dumps(n, ensure_ascii=False)}: {c}' for n, c in sorted(color.items()))
open(os.path.join(ROOT, 'src', 'data', 'countryColors.ts'), 'w').write(
    '/** 国ごとの色の番号（0〜4）。となりの国とは違う番号。scripts/build-country-colors.py が作る */\n'
    f'export const COUNTRY_COLOR: Record<string, number> = {{\n{body}\n}};\n')
print(len(color), 'countries')
