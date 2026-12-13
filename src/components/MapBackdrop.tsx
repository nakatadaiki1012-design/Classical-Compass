import React from 'react';
import { LAKES, MAP_LABELS, RIVERS_MAJOR, RIVERS_MINOR } from '../data/europeFeatures';

/**
 * 地図の背景の「川・湖・地名」。国の形（europePaths＝今の国境）の上、ピンや札の下に重ねる。
 * sc      : 線の太さの倍率（拡大しても画面の上で太さが変わらないように。親の地図と同じもの）
 * labelSc : 地名の文字の倍率（スマホでは sc より控えめにして、ピンの邪魔をしない）
 * k       : いまの拡大率。拡大するほど、細かい地名が出てくる
 */
interface Props {
  sc: number;
  k: number;
  labelSc?: number;
  /** ほかの文字（都市名など）がすでに置かれている場所。ここには地名を置かない */
  reserved?: [number, number, number, number][];
}

type Box = [number, number, number, number];
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const MapBackdropBase: React.FC<Props> = ({ sc, k, labelSc = sc, reserved }) => {
  const level = k >= 2.4 ? 3 : k >= 1.5 ? 2 : 1;

  // 文字が重ならないように、置ける名前だけを選ぶ（海 → 国名 → 川・山脈 の順に優先）
  const taken: Box[] = [...(reserved ?? [])];
  const place = (t: string, x: number, y: number, size: number, spacing: number) => {
    const w = t.length * size * (1 + spacing) * 0.5 + size * 0.4;
    const h = size * 0.62;
    const box: Box = [x - w, y - h * 1.3, x + w, y + h * 0.5];
    if (taken.some(b => overlaps(b, box))) return false;
    taken.push(box);
    return true;
  };

  const order = { s: 0, c: 1, r: 2, m: 3 } as const;
  const modern = MAP_LABELS.filter(l => l.lv <= level)
    .sort((a, b) => order[a.k] - order[b.k] || a.lv - b.lv)
    .map(l => {
      const st =
        l.k === 'c'
          ? { size: l.lv === 1 ? 13 : 10.5, fill: '#b9a78c', spacing: 0.35, weight: 700, serif: true, opacity: 0.7 }
          : l.k === 's'
            ? { size: l.lv === 1 ? 11.5 : 9.5, fill: '#6a9cc4', spacing: 0.45, weight: 500, serif: true, opacity: 0.95 }
            : l.k === 'm'
              ? { size: 8.5, fill: '#a89270', spacing: 0.15, weight: 500, serif: false, opacity: 0.85 }
              : { size: 8, fill: '#7fb0d8', spacing: 0.08, weight: 500, serif: false, opacity: 0.95 };
      return { ...l, st, size: st.size * labelSc };
    })
    .filter(l => place(l.t, l.x, l.y, l.size, l.st.spacing));

  return (
    <g className="pointer-events-none">
      <path d={RIVERS_MAJOR} fill="none" stroke="#4d86b3" strokeWidth={1.3 * labelSc} strokeLinecap="round" strokeLinejoin="round" />
      {level >= 2 && (
        <path d={RIVERS_MINOR} fill="none" stroke="#4d86b3" strokeWidth={0.9 * labelSc} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
      )}
      <path d={LAKES} fill="#0d2033" stroke="#4d86b3" strokeWidth={0.7 * labelSc} />


      {modern.map((l, i) => (
        <text
          key={`m${i}`}
          x={l.x}
          y={l.y}
          data-inv=""
          data-ax={l.x}
          data-ay={l.y}
          data-s={1}
          data-back="1"
          textAnchor="middle"
          fontSize={l.size}
          fontWeight={l.st.weight}
          letterSpacing={`${l.st.spacing}em`}
          fill={l.st.fill}
          opacity={l.st.opacity}
          style={{ fontFamily: l.st.serif ? 'var(--font-display)' : 'var(--font-sans)' }}
        >
          {l.t}
        </text>
      ))}
    </g>
  );
};

export const MapBackdrop = React.memo(MapBackdropBase);
