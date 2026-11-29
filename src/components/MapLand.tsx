import React from 'react';
import { EUROPE_COUNTRY_PATHS } from '../data/europePaths';
import { COUNTRY_COLOR } from '../data/countryColors';
import { SVG_H, SVG_W } from '../data/mapProjection';

/**
 * 地図の「海と陸」。海の色・波の模様・海岸のさざ波、国ごとの塗り分けを描く。
 * sc       : 線の太さの倍率（拡大しても画面の上で太さが変わらないように）
 * idPrefix : 模様の id の頭につける文字（同じ画面に地図が2つあっても混ざらないように）
 * interactive : 国にマウスを乗せたとき明るくし、国名を出す
 *
 * 色はダーク画面用。ライト画面では画面全体が反転するので、淡い色の地図になる。
 */

/** 国の色（隣どうしは違う色）。暗めの落ち着いた色にして、ピンや札を目立たせる */
const PALETTE = ['#2e2619', '#252c1d', '#302321', '#28253a', '#1f2c2d'];
/** ヨーロッパの外（北アフリカ・中東）は控えめな色に */
const OUTSIDE = new Set(['Iran', 'イラク', 'シリア', 'ヨルダン', 'レバノン', 'イスラエル', 'アルジェリア', 'モロッコ', 'チュニジア']);
const OUTSIDE_FILL = '#1d1a16';

/** 海岸のさざ波用に、すべての陸の形を1本にまとめたもの */
const ALL_LAND = EUROPE_COUNTRY_PATHS.map(c => c.d).join('');

const MapLandBase: React.FC<{ sc: number; idPrefix?: string; interactive?: boolean }> = ({ sc, idPrefix = 'land', interactive = false }) => {
  const glow = `${idPrefix}-ocean-glow`;
  const waves = `${idPrefix}-waves`;
  const w = 28 * sc;
  return (
    <>
      <defs>
        <radialGradient id={glow} cx="42%" cy="62%" r="70%">
          <stop offset="0%" stopColor="#123552" />
          <stop offset="55%" stopColor="#0c243b" />
          <stop offset="100%" stopColor="#081828" />
        </radialGradient>
        {/* 古い地図のような、さざ波の模様 */}
        <pattern id={waves} width={w} height={w * 0.55} patternUnits="userSpaceOnUse">
          <path
            d={`M${w * 0.08} ${w * 0.3} q${w * 0.1} ${-w * 0.12} ${w * 0.2} 0 t${w * 0.2} 0`}
            fill="none"
            stroke="#2b5a80"
            strokeWidth={0.7 * sc}
            strokeLinecap="round"
          />
        </pattern>
      </defs>

      {/* 海（左右に広げた分も含めて塗る） */}
      <rect x={-4000} y={-4000} width={9000} height={9000} fill="#081828" />
      <rect x={-SVG_W} y={-SVG_H} width={SVG_W * 3} height={SVG_H * 3} fill={`url(#${glow})`} />
      <rect x={-SVG_W} y={-SVG_H} width={SVG_W * 3} height={SVG_H * 3} fill={`url(#${waves})`} opacity={0.35} />

      {/* 海岸のさざ波（陸のまわりに、薄い輪を何重かに） */}
      <g className="pointer-events-none" fill="none" strokeLinejoin="round">
        <path d={ALL_LAND} stroke="#1d4669" strokeWidth={22 * sc} opacity={0.18} />
        <path d={ALL_LAND} stroke="#235078" strokeWidth={12 * sc} opacity={0.28} />
        <path d={ALL_LAND} stroke="#2d6189" strokeWidth={5 * sc} opacity={0.45} />
      </g>

      {/* 国ごとの塗り分け */}
      <g id="european-countries-accurate">
        {EUROPE_COUNTRY_PATHS.map((c, i) => (
          <path
            key={i}
            d={c.d}
            fill={OUTSIDE.has(c.name) ? OUTSIDE_FILL : PALETTE[COUNTRY_COLOR[c.name] ?? 0]}
            stroke="#6b5a44"
            strokeWidth={0.9 * sc}
            strokeLinejoin="round"
            className={interactive ? 'transition-[filter] hover:brightness-125' : undefined}
          >
            {interactive && <title>{c.name}</title>}
          </path>
        ))}
      </g>
    </>
  );
};

export const MapLand = React.memo(MapLandBase);
