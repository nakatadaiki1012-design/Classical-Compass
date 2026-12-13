import { COMPOSERS } from '../data/composers';

/**
 * 年のつまみ（スライダー）の「目盛りの伸び縮み」。
 * 作曲家がたくさん生きていた時代はゆっくり、誰もいない時代は速く進むようにする。
 * つまみの位置 0〜1 と年を、行き来できるように変換する。
 */
export const YEAR_MIN = -600;
export const YEAR_MAX = 2030;

/** 誰もいない時代でも、少しは進む幅を残す（0 にすると、その時代へ行けなくなる） */
const BASE = 0.3;
/** 年ごとの重みを前後この年数でならす（急に速さが変わらないように） */
const SMOOTH = 15;

const cdf: number[] = (() => {
  const n = YEAR_MAX - YEAR_MIN + 1;
  const alive = new Array<number>(n).fill(0);
  for (const c of COMPOSERS) {
    for (let y = Math.max(YEAR_MIN, c.birthYear); y <= Math.min(YEAR_MAX, c.deathYear); y++) alive[y - YEAR_MIN]++;
  }
  // 人数そのままだと 20 世紀だけが極端に広くなるので、平方根で穏やかに
  const raw = alive.map(a => Math.sqrt(a));
  const w = raw.map((_, i) => {
    let s = 0;
    let m = 0;
    for (let j = Math.max(0, i - SMOOTH); j <= Math.min(n - 1, i + SMOOTH); j++) {
      s += raw[j];
      m++;
    }
    return BASE + s / m;
  });
  const total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  // cdf[i] = 年 YEAR_MIN+i の「始まり」の位置（0〜1）。最後に 1 を足しておく
  const out = [0];
  for (const x of w) {
    acc += x;
    out.push(acc / total);
  }
  return out;
})();

/** 年 → つまみの位置（0〜1） */
export const yearToPos = (year: number): number => {
  const y = Math.max(YEAR_MIN, Math.min(YEAR_MAX, year));
  const i = Math.floor(y - YEAR_MIN);
  // その年の幅の真ん中に置く
  return (cdf[i] + cdf[i + 1]) / 2;
};

/** つまみの位置（0〜1） → 年 */
export const posToYear = (pos: number): number => {
  const p = Math.max(0, Math.min(1, pos));
  let lo = 0;
  let hi = cdf.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] <= p) lo = mid;
    else hi = mid;
  }
  return Math.min(YEAR_MAX, YEAR_MIN + lo);
};
