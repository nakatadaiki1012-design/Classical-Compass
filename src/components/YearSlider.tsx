import React from 'react';
import { posToYear, yearToPos } from '../utils/yearScale';

/** つまみの細かさ（位置を何段階に分けるか） */
const STEPS = 2000;
/** つまみの下に出す目印の年（minor はスマホでは出さない：狭くて重なるため） */
const TICKS = [
  { y: 0, minor: true },
  { y: 1000, minor: false },
  { y: 1500, minor: true },
  { y: 1700, minor: false },
  { y: 1800, minor: true },
  { y: 1900, minor: false },
  { y: 2000, minor: true }
];

/**
 * 年を選ぶつまみ。作曲家が多い時代は細かく、誰もいない時代は大きく進む。
 * showTicks を付けると、下に目印の年を小さく出す（目盛りの間隔が時代で違うことが分かるように）。
 */
export const YearSlider: React.FC<{
  year: number;
  onChange: (year: number) => void;
  className?: string;
  showTicks?: boolean;
}> = ({ year, onChange, className = '', showTicks = false }) => (
  <div className={`relative flex-1 min-w-0 ${showTicks ? 'pb-3' : ''}`}>
    <input
      type="range"
      min={0}
      max={STEPS}
      value={Math.round(yearToPos(year) * STEPS)}
      onChange={e => onChange(posToYear(parseInt(e.target.value, 10) / STEPS))}
      className={`w-full block cursor-pointer accent-[#c99738] rounded-lg ${className}`}
      aria-label="年代"
      aria-valuetext={year < 0 ? `紀元前${-year}年` : `${year}年`}
    />
    {showTicks && (
      <div className="absolute left-0 right-0 bottom-0 h-3 pointer-events-none select-none">
        {TICKS.map(({ y: t, minor }) => (
          <span
            key={t}
            className={`absolute -translate-x-1/2 text-[9px] leading-none font-mono text-[#7d7266] ${minor ? 'hidden sm:inline' : ''}`}
            style={{ left: `calc(${yearToPos(t) * 100}% + ${(0.5 - yearToPos(t)) * 16}px)` }}
          >
            {t === 0 ? '紀元' : t}
          </span>
        ))}
      </div>
    )}
  </div>
);
