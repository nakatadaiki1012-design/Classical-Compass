import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback, useDeferredValue } from 'react';
import { yearText, yearTick } from '../utils/yearLabel';
import { COMPOSERS, getVisibleComposers } from '../data/composers';
import { EUROPEAN_CITIES } from '../data/cities';
import { ERAS, getEraById } from '../data/eras';
import { MapBackdrop } from './MapBackdrop';
import { MapLand } from './MapLand';
import { YearSlider } from './YearSlider';
import { ComposerPortrait } from './ComposerPortrait';
import { MapPersonPopup } from './MapPersonPopup';
import { useBackClose } from '../utils/backStack';
import { isJapanOnly } from '../utils/japanMode';
import { getPeriodsAt } from '../data/musicPeriods';
import { periodShortName } from '../data/glossary';
import { ComposerHoverCard, HoverCardHandle } from './ComposerHoverCard';
import { hasAudio } from '../utils/hasAudio';
import { YearEventsOverlay } from './YearEventsOverlay';
import { YearTopicsBar } from './YearTopicsBar';
import { getWhereabouts, isOffMap, Whereabouts } from '../data/itinerary';
import { getComposerEventsAround } from '../data/chronicle';
import { SVG_W, SVG_H, projectGeoToSvg } from '../data/mapProjection';
import { useAudio } from '../context/AudioContext';
import { writeUrlState } from '../utils/urlState';
import {
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  ChevronRight,
  BookOpen,
  MapPin,
  Volume2,
  Calendar,
  Filter,
  UserCheck,
  Heart,
  Flame,
  X
} from 'lucide-react';
import { Composer, Composition } from '../types';

interface EuropeMapViewProps {
  onSelectComposer: (composerId: string, year?: number) => void;
  /** アドレス（#year=…）で指定された、最初に見る年 */
  initialYear?: number;
}

/** 地図の上に出る説明の札（まとめ札・人物の説明）を、文字が読みやすいよう大きくする倍率（上限） */
const POPUP_ZOOM = 1.4;
/** まとめ札の1列の幅・1行の高さ（札の中の単位） */
const CARD_COL = 100;
const CARD_ROW = 25;
/** まとめ札の列数：人数が多いほど列を増やして、縦に長くなりすぎないようにする */
const cardCols = (n: number) => (n > 10 ? 3 : n > 5 ? 2 : 1);

export const EuropeMapView: React.FC<EuropeMapViewProps> = ({ onSelectComposer, initialYear }) => {
  const { playTrack, currentTrack, isPlaying } = useAudio();

  const [currentYear, setCurrentYear] = useState<number>(initialYear ?? (isJapanOnly() ? 1620 : 1787)); // 最初はモーツァルトの頃（日本音楽史のみなら江戸初め）
  // 年を動かしている間、下の「できごと」欄は少し遅れて更新してよい（地図の動きを優先する）
  const slowYear = useDeferredValue(currentYear);

  // いま見ている年をアドレスに書いておく（自動再生中は書きすぎないよう、少し待ってから）
  useEffect(() => {
    const t = window.setTimeout(() => writeUrlState({ year: currentYear }), 300);
    return () => window.clearTimeout(t);
  }, [currentYear]);
  const [isPlayingTimeTravel, setIsPlayingTimeTravel] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [hoveredComposerId, setHoveredComposerId] = useState<string | null>(null);
  const [selectedComposerId, setSelectedComposerId] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const [showStories, setShowStories] = useState<boolean>(false);
  // スマホなど小さい地図では、まとめ札はたたんでおき、タップした1つだけ開く
  const [expandedCluster, setExpandedCluster] = useState<string | null>(null);
  useEffect(() => setExpandedCluster(null), [currentYear]);

  useBackClose(showStories, () => setShowStories(false));
  useBackClose(!!selectedComposerId, () => setSelectedComposerId(null));

  // Historical milestones across 700 years
  const milestones = [
    { year: 1365, title: 'マショー『ノートルダム・ミサ曲』(中世)', era: 'medieval' },
    { year: 1562, title: 'パレストリーナ『教皇マルチェルスのミサ』(ルネサンス)', era: 'renaissance' },
    { year: 1607, title: 'モンテヴェルディ歌劇『オルフェオ』(バロック)', era: 'baroque' },
    { year: 1723, title: 'バッハ ライプツィヒ就任 & ヴィヴァルディ『四季』', era: 'baroque' },
    { year: 1787, title: 'モーツァルト『ドン・ジョヴァンニ』&『アイネ・クライネ』', era: 'classical' },
    { year: 1808, title: 'ベートーヴェン『運命』ウィーン初演', era: 'classical' },
    { year: 1830, title: 'ベルリオーズ『幻想交響曲』初演', era: 'romantic' },
    { year: 1838, title: 'ショパン パリでのノクターン傑作群', era: 'romantic' },
    { year: 1876, title: 'チャイコフスキー『白鳥の湖』& ワーグナー バイロイト開場', era: 'late-romantic' },
    { year: 1896, title: 'R.シュトラウス『ツァラトゥストラ』初演', era: 'late-romantic' },
    { year: 1913, title: 'ストラヴィンスキー『春の祭典』初演', era: 'modern' },
    { year: 1943, title: 'バルトーク『管弦楽のための協奏曲』', era: 'modern' },
    { year: 1967, title: '武満徹『ノヴェンバー・ステップス』(現代)', era: 'modern' }
  ];

  // Auto time travel slideshow
  useEffect(() => {
    if (isPlayingTimeTravel) {
      timerRef.current = window.setInterval(() => {
        setCurrentYear(prev => {
          if (prev >= 2030) {
            setIsPlayingTimeTravel(false);
            return 2030;
          }
          return prev + 1;
        });
      }, 600 / playbackSpeed);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPlayingTimeTravel, playbackSpeed]);

  // Current era based on year
  const currentEra = useMemo(() => {
    const jp = isJapanOnly() ? getPeriodsAt(currentYear, true, false, true)[0] : undefined;
    if (jp) return { name: periodShortName(jp), color: jp.color };
    return ERAS.find(e => currentYear >= e.startYear && currentYear <= e.endYear) || ERAS[2];
  }, [currentYear]);

  // Active composers living in currentYear
  const activeComposers = useMemo(() => {
    return getVisibleComposers().filter(c => currentYear >= c.birthYear && currentYear <= c.deathYear);
  }, [currentYear]);

  // 地図の拡大・移動。k = 拡大率（1が全体）、(vx, vy) = 見えている範囲の左上（地図の座標）
  const [view, setView] = useState<{ k: number; vx: number; vy: number }>({ k: 1, vx: 0, vy: 0 });
  const { k, vx, vy } = view;
  const MAX_K = 6;
  const svgRef = useRef<SVGSVGElement | null>(null);
  // 地図を小さく表示しているとき、札や文字まで小さくなってボケるので、その分だけ少し大きく描く
  const [pxScale, setPxScale] = useState(1);
  // 枠の縦横比。枠が地図より横長なら、その分だけ左右に表示範囲を広げて、札を置く場所に使う
  const [boxAspect, setBoxAspect] = useState(SVG_W / SVG_H);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      // 地図は枠の中に縦横比を保って収まるので、幅と高さのうち小さいほうの比率が実際の縮尺
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      setPxScale(Math.min(r.width / SVG_W, r.height / SVG_H) || 1);
      setBoxAspect(r.width / r.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 画面の上で名前が 10px 程度以上になるようにする（スマホでは 2 倍ほど大きく描く）
  const boost = Math.min(2.6, Math.max(1, 0.85 / pxScale));
  const sc = boost / k; // 拡大しても、札や文字の大きさが画面の上で変わらないようにするための倍率

  // 主な都市の名前：重ならないように、下・上・右・左の順に置ける場所を探す（どこにも置けなければ名前は出さない）
  const { cityLabels, cityBoxes } = useMemo(() => {
    const size = 10 * sc;
    const boxes: [number, number, number, number][] = [];
    const hit = (b: [number, number, number, number]) => boxes.some(o => b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3]);
    const cities = Object.values(EUROPEAN_CITIES).map(city => {
      const [x, y] = projectGeoToSvg(city.coordinates[0], city.coordinates[1]);
      boxes.push([x - 3 * sc, y - 3 * sc, x + 3 * sc, y + 3 * sc]); // 点そのもの
      return { id: city.id, name: city.nameJa, x, y };
    });
    const labels = cities.map(c => {
      const w = c.name.length * size;
      const gap = 4 * sc;
      const tries: { x: number; y: number; anchor: 'middle' | 'start' | 'end'; box: [number, number, number, number] }[] = [
        { x: c.x, y: c.y + gap + size * 0.85, anchor: 'middle', box: [c.x - w / 2, c.y + gap, c.x + w / 2, c.y + gap + size] },
        { x: c.x, y: c.y - gap - size * 0.15, anchor: 'middle', box: [c.x - w / 2, c.y - gap - size, c.x + w / 2, c.y - gap] },
        { x: c.x + gap, y: c.y + size * 0.35, anchor: 'start', box: [c.x + gap, c.y - size / 2, c.x + gap + w, c.y + size / 2] },
        { x: c.x - gap, y: c.y + size * 0.35, anchor: 'end', box: [c.x - gap - w, c.y - size / 2, c.x - gap, c.y + size / 2] }
      ];
      const ok = tries.find(t => !hit(t.box));
      if (ok) boxes.push(ok.box);
      return { ...c, label: ok ? { x: ok.x, y: ok.y, anchor: ok.anchor } : null };
    });
    return { cityLabels: labels, cityBoxes: boxes };
  }, [sc]);
  // 都市の名前はスマホでは出さないので、そのときは地名の置き場所の邪魔にしない
  const [isWide, setIsWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const on = () => setIsWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // まとめ札・説明札の倍率。画面が小さいときは札が地図を覆ってしまうので、控えめにする
  const popupZoom = Math.min(POPUP_ZOOM, Math.max(1, 1.0 / (boost * pxScale)));
  // 地図が画面上で小さい（おおよそスマホ）ときは、まとめ札をたたむ
  const smallMap = pxScale * SVG_W < 620;
  // 枠が地図より横長なとき、左右に広げる幅（地図の単位。倍率 1 のとき）
  const EXTRA_W = Math.max(0, SVG_H * boxAspect - SVG_W);
  /** 表示範囲の左端と幅（倍率 k のとき） */
  const viewLeft = (v: { k: number; vx: number }) => v.vx - EXTRA_W / (2 * v.k);
  const viewWidth = (kk: number) => (SVG_W + EXTRA_W) / kk;
  const hoverCardRef = useRef<HoverCardHandle>(null);
  const didPanRef = useRef(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const clampView = (v: { k: number; vx: number; vy: number }) => {
    const kk = Math.min(MAX_K, Math.max(1, v.k));
    return {
      k: kk,
      vx: Math.min(SVG_W - SVG_W / kk, Math.max(0, v.vx)),
      vy: Math.min(SVG_H - SVG_H / kk, Math.max(0, v.vy))
    };
  };

  /** 端を越えた分は、ゴムのように少しだけ動く（離すと戻る） */
  const elastic = (v: { k: number; vx: number; vy: number }) => {
    const c = clampView(v);
    const rubber = (over: number, limit: number) => (limit * over) / (limit + Math.abs(over));
    const kk = v.k < 1 ? 1 - rubber(1 - v.k, 0.25) : v.k > MAX_K ? MAX_K + rubber(v.k - MAX_K, MAX_K * 0.25) : v.k;
    const cc = clampView({ ...v, k: kk });
    const lim = 60 / kk;
    return {
      k: kk,
      vx: cc.vx + rubber(v.vx - c.vx + (c.vx - cc.vx), lim),
      vy: cc.vy + rubber(v.vy - c.vy + (c.vy - cc.vy), lim)
    };
  };
  /** 動かしている間、逆向きに縮める要素の印（ax, ay = 基準の点、s = いつもの倍率、back = 基準の点のまわりで縮める形か） */
  const invAttrs = (ax: number, ay: number, s: number, back: boolean) => ({
    'data-inv': '',
    'data-ax': ax,
    'data-ay': ay,
    'data-s': s,
    'data-t': back ? (s === 1 ? '' : `translate(${ax} ${ay}) scale(${s}) translate(${-ax} ${-ay})`) : `translate(${ax} ${ay}) scale(${s})`,
    ...(back ? { 'data-back': '1' } : {})
  });

  /** その年に地図の上にいる人たちが画面に収まるよう、拡大して中央に寄せる */
  const fitToPeople = useCallback(() => {
    const pts: [number, number][] = [];
    activeComposers.forEach(c => {
      const where = getWhereabouts(c, currentYear);
      if (!where || isOffMap(where.place)) return;
      pts.push(projectGeoToSvg(where.place.lon, where.place.lat));
    });
    if (pts.length === 0) {
      glideTo({ k: 1, vx: 0, vy: 0 });
      return;
    }
    const xs = pts.map(p => p[0]);
    const ys = pts.map(p => p[1]);
    // 札（名前）の分だけ余白を広めに取る
    const PAD_X = 150;
    const PAD_Y = 110;
    const w = Math.max(...xs) - Math.min(...xs) + PAD_X * 2;
    const h = Math.max(...ys) - Math.min(...ys) + PAD_Y * 2;
    const k = Math.min(2.4, MAX_K, (SVG_W + EXTRA_W) / w, SVG_H / h);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    glideTo({ k, vx: cx - SVG_W / k / 2, vy: cy - SVG_H / k / 2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeComposers, currentYear, EXTRA_W]);

  // 最初に開いたときは、人がいるあたりに寄せて見せる
  const didInitialFit = useRef(false);
  useEffect(() => {
    if (didInitialFit.current) return;
    didInitialFit.current = true;
    fitToPeople();
  }, [fitToPeople]);

  /** 画面上の点（clientX/Y）を中心に、倍率を factor 倍にする */
  const zoomAt = (factor: number, clientX?: number, clientY?: number) => {
    const el = svgRef.current;
    // ふわっと動いている途中に押したときは、その途中の位置から続ける
    const cur = animRef.current && liveRef.current ? liveRef.current : viewRef.current;
    const nk = Math.min(MAX_K, Math.max(1, cur.k * factor));
    if (!el) {
      setView(clampView({ ...cur, k: nk }));
      return;
    }
    const rect = el.getBoundingClientRect();
    const fx = clientX === undefined ? 0.5 : (clientX - rect.left) / rect.width;
    const fy = clientY === undefined ? 0.5 : (clientY - rect.top) / rect.height;
    const wx = viewLeft(cur) + fx * viewWidth(cur.k);
    const wy = cur.vy + fy * (SVG_H / cur.k);
    glideTo({ k: nk, vx: wx - fx * viewWidth(nk) + EXTRA_W / (2 * nk), vy: wy - fy * (SVG_H / nk) }, 300);
  };

  // ---- 指やマウスで動かしている最中の「仮の表示範囲」 ----
  // 動かしている間は React の再描画（札の並べ直し）をせず、SVG の表示範囲だけを直接書き換える。
  // 指を離したときに一度だけ確定するので、ピンチや移動がカクつかない。
  type View = { k: number; vx: number; vy: number };
  const liveRef = useRef<View | null>(null);
  const rafRef = useRef(0);
  const commitTimerRef = useRef(0);
  const viewBoxOf = (v: View) => `${viewLeft(v)} ${v.vy} ${viewWidth(v.k)} ${SVG_H / v.k}`;
  const curView = () => liveRef.current ?? viewRef.current;
  const showLive = (v: View) => {
    liveRef.current = elastic(v);
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      if (liveRef.current && svgRef.current) {
        svgRef.current.setAttribute('viewBox', viewBoxOf(liveRef.current));
        applyInverse(liveRef.current);
      }
    });
  };
  const commitLive = () => {
    window.clearTimeout(commitTimerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    const v = liveRef.current;
    if (v) {
      // 端を越えて引っぱっていたときは、ふわっと戻す
      const c = clampView(v);
      if (Math.abs(c.k - v.k) > 1e-4 || Math.abs(c.vx - v.vx) > 0.5 || Math.abs(c.vy - v.vy) > 0.5) {
        glideTo(c, 280);
        return;
      }
    }
    liveRef.current = null;
    if (v) setView(clampView(v));
  };

  // ---- 動かしている最中も、写真・札・地名の大きさを画面の上で変えない ----
  // 拡大の途中は地図ごと大きくなるので、印の付いた要素（data-inv）だけを逆向きに縮める。指を離して確定したら元に戻す。
  // 対象の要素は、動かし始めに一度だけ集めておく（毎コマ探すと重い）
  const invCacheRef = useRef<{ el: SVGGraphicsElement; ax: number; ay: number; s: number; back: boolean }[] | null>(null);
  const lastInvRef = useRef(1);
  const applyInverse = (live: View) => {
    const svg = svgRef.current;
    if (!svg) return;
    const inv = viewRef.current.k / live.k;
    if (!invCacheRef.current) {
      invCacheRef.current = [...svg.querySelectorAll<SVGGraphicsElement>('[data-inv]')].map(el => ({
        el,
        ax: Number(el.dataset.ax),
        ay: Number(el.dataset.ay),
        s: Number(el.dataset.s),
        back: !!el.dataset.back
      }));
      lastInvRef.current = 1;
      // 動かしている間は、写真のまわりの光の点滅を止める（毎コマの描き直しを減らす）
      svg.classList.add('map-moving');
    }
    // 移動だけ（倍率が変わらない）なら、書き換えない
    if (Math.abs(inv - lastInvRef.current) < 1e-4) return;
    lastInvRef.current = inv;
    for (const { el, ax, ay, s, back } of invCacheRef.current) {
      const ss = s * inv;
      el.setAttribute('transform', back ? `translate(${ax} ${ay}) scale(${ss}) translate(${-ax} ${-ay})` : `translate(${ax} ${ay}) scale(${ss})`);
    }
  };
  // 確定して描き直したら、書き換えた大きさを React の値に戻す
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || liveRef.current || !invCacheRef.current) return;
    invCacheRef.current = null;
    svg.querySelectorAll<SVGGraphicsElement>('[data-inv]').forEach(el => {
      const t = el.dataset.t;
      if (t) el.setAttribute('transform', t);
      else el.removeAttribute('transform');
    });
    svg.classList.remove('map-moving');
  });

  // ---- なめらかな動き：拡大ボタン・ダブルタップ・「全体」などは、ふわっと移動する。指を離した後は惰性で少し流れる ----
  const animRef = useRef(0);
  const stopAnim = () => {
    if (animRef.current) cancelAnimationFrame(animRef.current);
    animRef.current = 0;
  };
  /** すぐに表示範囲を書き換える（React の再描画なし） */
  const applyLive = (v: View) => {
    liveRef.current = elastic(v);
    svgRef.current?.setAttribute('viewBox', viewBoxOf(liveRef.current));
    applyInverse(liveRef.current);
  };
  /** 目標の表示範囲へ、なめらかに移動・拡大する */
  const glideTo = (target: View, duration = 420) => {
    stopAnim();
    window.clearTimeout(commitTimerRef.current);
    const from = curView();
    const to = clampView(target);
    if (!svgRef.current || (Math.abs(from.k - to.k) < 1e-3 && Math.abs(from.vx - to.vx) < 0.5 && Math.abs(from.vy - to.vy) < 0.5)) {
      setView(to);
      return;
    }
    // 見えている範囲の中心を直線で、倍率は掛け算でなめらかに変える（拡大・縮小の速さが一定に見える）
    const c0 = { x: from.vx + SVG_W / (2 * from.k), y: from.vy + SVG_H / (2 * from.k) };
    const c1 = { x: to.vx + SVG_W / (2 * to.k), y: to.vy + SVG_H / (2 * to.k) };
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const e = ease(t);
      const kk = from.k * Math.pow(to.k / from.k, e);
      const cx = c0.x + (c1.x - c0.x) * e;
      const cy = c0.y + (c1.y - c0.y) * e;
      applyLive({ k: kk, vx: cx - SVG_W / (2 * kk), vy: cy - SVG_H / (2 * kk) });
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else {
        animRef.current = 0;
        liveRef.current = to;
        commitLive();
      }
    };
    animRef.current = requestAnimationFrame(step);
  };
  /** 指やマウスを離したときの速さ（画面の px／ミリ秒）で、惰性で少し流してから止める */
  const fling = (vxPx: number, vyPx: number) => {
    stopAnim();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || Math.hypot(vxPx, vyPx) < 0.15) {
      commitLive();
      return;
    }
    let vX = Math.max(-4, Math.min(4, vxPx));
    let vY = Math.max(-4, Math.min(4, vyPx));
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(40, now - last);
      last = now;
      const v = curView();
      applyLive({
        k: v.k,
        vx: v.vx - ((vX * dt) / rect.width) * viewWidth(v.k),
        vy: v.vy - ((vY * dt) / rect.height) * (SVG_H / v.k)
      });
      const decay = Math.pow(0.94, dt / 16);
      vX *= decay;
      vY *= decay;
      if (Math.hypot(vX, vY) > 0.02) animRef.current = requestAnimationFrame(step);
      else {
        animRef.current = 0;
        commitLive();
      }
    };
    animRef.current = requestAnimationFrame(step);
  };
  /** 動かしている間の速さを測る（最後の 100 ミリ秒ほど） */
  const makeTracker = () => {
    const pts: { t: number; x: number; y: number }[] = [];
    return {
      add(x: number, y: number) {
        const t = performance.now();
        pts.push({ t, x, y });
        while (pts.length > 2 && t - pts[0].t > 100) pts.shift();
      },
      velocity() {
        if (pts.length < 2) return { x: 0, y: 0 };
        const a = pts[0];
        const b = pts[pts.length - 1];
        // 止めてから離した（最後に動いてから時間がたった）ときは流さない
        if (performance.now() - b.t > 60) return { x: 0, y: 0 };
        const dt = Math.max(1, b.t - a.t);
        return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
      }
    };
  };
  /** 画面上の点（clientX/Y）が地図のどこに当たるか */
  const worldAt = (v: View, clientX: number, clientY: number) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: viewLeft(v) + ((clientX - rect.left) / rect.width) * viewWidth(v.k),
      y: v.vy + ((clientY - rect.top) / rect.height) * (SVG_H / v.k)
    };
  };
  /** 地図の点 (wx, wy) が画面上の点（clientX/Y）に来るような表示範囲（倍率 nk） */
  const viewPutting = (nk: number, wx: number, wy: number, clientX: number, clientY: number): View => {
    const rect = svgRef.current!.getBoundingClientRect();
    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;
    // ピンチの途中は端を少し越えられる（elastic で弱められ、離すと戻る）
    const kk = Math.min(MAX_K * 1.5, Math.max(0.6, nk));
    return { k: kk, vx: wx - fx * viewWidth(kk) + EXTRA_W / (2 * kk), vy: wy - fy * (SVG_H / kk) };
  };

  // マウスでドラッグして動かす（拡大しているときだけ）
  const handleMapMouseDown = (e: React.MouseEvent) => {
    if (viewRef.current.k <= 1 || !svgRef.current) return;
    stopAnim();
    const start = { x: e.clientX, y: e.clientY, ...curView() };
    const track = makeTracker();
    track.add(e.clientX, e.clientY);
    const rect = svgRef.current.getBoundingClientRect();
    didPanRef.current = false;
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!didPanRef.current && Math.hypot(dx, dy) < 4) return;
      didPanRef.current = true;
      track.add(ev.clientX, ev.clientY);
      showLive({
        k: start.k,
        vx: start.vx - (dx / rect.width) * viewWidth(start.k),
        vy: start.vy - (dy / rect.height) * (SVG_H / start.k)
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (didPanRef.current) {
        const v = track.velocity();
        fling(v.x, v.y);
      } else commitLive();
      window.setTimeout(() => (didPanRef.current = false), 0);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // 2本指のピンチで拡大縮小（2本指のまま動かせば移動も）。拡大中は1本指で移動。
  // 2回すばやく軽くたたくと、その場所を拡大する。Ctrl＋ホイール（トラックパッドのピンチ）でも拡大縮小
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    // ピンチ開始時の「指の間の距離」「倍率」「2本の指の真ん中が指していた地図の点」
    let pinch: { d0: number; k0: number; wx: number; wy: number } | null = null;
    // 1本指の移動：開始時の指の位置と、そのときの表示範囲
    let pan: { x: number; y: number; v: View } | null = null;
    let track = makeTracker();
    let lastTap = { t: 0, x: 0, y: 0 };
    let tapStart: { t: number; x: number; y: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t: TouchList) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
    const startPinch = (t: TouchList) => {
      const v = curView();
      const m = mid(t);
      const w = worldAt(v, m.x, m.y);
      pinch = { d0: Math.max(10, dist(t)), k0: v.k, wx: w.x, wy: w.y };
      pan = null;
      didPanRef.current = true;
    };
    const startPan = (t: Touch) => {
      pan = { x: t.clientX, y: t.clientY, v: curView() };
      track = makeTracker();
      track.add(t.clientX, t.clientY);
    };
    const onStart = (e: TouchEvent) => {
      window.clearTimeout(commitTimerRef.current);
      // ふわっと動いている途中なら、その場で止めて指に従う
      if (animRef.current) {
        stopAnim();
        if (liveRef.current) commitLive();
      }
      if (e.touches.length >= 2) {
        tapStart = null;
        startPinch(e.touches);
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        tapStart = { t: Date.now(), x: t.clientX, y: t.clientY };
        didPanRef.current = false;
        if (curView().k > 1) startPan(t);
      }
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length >= 2 && pinch) {
        e.preventDefault();
        const m = mid(e.touches);
        showLive(viewPutting(pinch.k0 * (dist(e.touches) / pinch.d0), pinch.wx, pinch.wy, m.x, m.y));
      } else if (e.touches.length === 1 && pan) {
        const t = e.touches[0];
        const dx = t.clientX - pan.x;
        const dy = t.clientY - pan.y;
        if (!didPanRef.current && Math.hypot(dx, dy) < 6) return;
        e.preventDefault();
        didPanRef.current = true;
        tapStart = null;
        track.add(t.clientX, t.clientY);
        const rect = el.getBoundingClientRect();
        showLive({
          k: pan.v.k,
          vx: pan.v.vx - (dx / rect.width) * viewWidth(pan.v.k),
          vy: pan.v.vy - (dy / rect.height) * (SVG_H / pan.v.k)
        });
      } else if (tapStart && e.touches.length === 1) {
        const t = e.touches[0];
        if (Math.hypot(t.clientX - tapStart.x, t.clientY - tapStart.y) > 10) tapStart = null;
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        startPinch(e.touches);
        return;
      }
      if (e.touches.length === 1) {
        // 2本指から1本指になった：残った指でそのまま移動を続ける
        pinch = null;
        if (curView().k > 1) startPan(e.touches[0]);
        else pan = null;
        return;
      }
      const wasPanning = !!pan && didPanRef.current;
      pinch = null;
      pan = null;
      if (wasPanning) {
        const v = track.velocity();
        fling(v.x, v.y);
      } else commitLive();
      // ダブルタップで拡大（人物の写真の上は除く：写真はタップで説明を開くため）
      const t = e.changedTouches[0];
      const onPerson = (e.target as Element | null)?.closest?.('foreignObject, [data-person]');
      if (tapStart && t && Date.now() - tapStart.t < 300 && !onPerson) {
        const now = Date.now();
        if (now - lastTap.t < 320 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) {
          e.preventDefault();
          const v = curView();
          const w = worldAt(v, t.clientX, t.clientY);
          glideTo(viewPutting(v.k >= MAX_K - 0.01 ? 1 : v.k * 2, w.x, w.y, t.clientX, t.clientY), 320);
          lastTap = { t: 0, x: 0, y: 0 };
        } else {
          lastTap = { t: now, x: t.clientX, y: t.clientY };
        }
      }
      tapStart = null;
      window.setTimeout(() => (didPanRef.current = false), 50);
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      stopAnim();
      const v = curView();
      const w = worldAt(v, e.clientX, e.clientY);
      showLive(viewPutting(v.k * Math.exp(-e.deltaY * 0.01), w.x, w.y, e.clientX, e.clientY));
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = window.setTimeout(commitLive, 160);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: false });
    el.addEventListener('touchcancel', onEnd, { passive: false });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(commitTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      stopAnim();
    };
    // 枠の大きさ（EXTRA_W）が変わったら作り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [EXTRA_W]);

  // 地図に出す人物。その年の居場所（滞在・旅行）に合わせて位置が動く。
  // 地図の範囲の外（アメリカ・日本など）は、「地図の外」の枠に表示する。
  // 肖像は本当の場所に置き、同じ都市の人はそのまわりに詰めて並べる（指示線は使わない）。
  const { composerMapData, offMapBox, clusters, groupLabels } = useMemo(() => {
    interface Entry {
      composer: Composer;
      where: Whereabouts;
      activeWorksInYear: Composition[];
    }
    const entries: Entry[] = [];
    activeComposers.forEach(composer => {
      const where = getWhereabouts(composer, currentYear);
      if (!where) return;
      entries.push({
        composer,
        where,
        activeWorksInYear: composer.works.filter(w => Math.abs(w.year - currentYear) <= 2)
      });
    });

    type Pin = Entry & { x: number; y: number; trueX: number; trueY: number; offMap: boolean; clusterId?: string; level: 0 | 1 | 2; compact?: boolean; size?: number };
    interface Cluster {
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      cols: number;
      trueX: number;
      trueY: number;
      placeName: string;
      members: Entry[];
      /** たたんである（場所名と人数だけ）。タップで開く */
      collapsed: boolean;
    }
    const pins: Pin[] = [];
    const clusters: Cluster[] = [];
    // 都市名と人数の札（同じ都市に何人もいて、名前を出す場所がないとき）
    const groupLabels: { x: number; y: number; text: string }[] = [];

    // 画面の上での大きさが変わらないよう、拡大しているときは地図の上での大きさを小さくして場所を探す
    const s = boost / k;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const free = (x: number, y: number, w: number, h: number) =>
      placed.every(q => Math.abs(q.x - x) >= (q.w + w) / 2 + 4 * s || Math.abs(q.y - y) >= (q.h + h) / 2 + 4 * s);
    const ANGLES = [-45, 45, -135, 135, -90, 90, 0, 180, -22, 22, -158, 158, -68, 68, -112, 112];
    // いま見えている範囲（拡大しているときは、その中に札を置く。横長の枠では左右の余白も使う）
    const minX = viewLeft({ k, vx }) + 10 * s;
    const maxX = viewLeft({ k, vx }) + viewWidth(k) - 10 * s;
    const minY = vy + 6 * s;
    const maxY = vy + SVG_H / k - 6 * s;
    // 左上の拡大・縮小ボタンの場所は、札でふさがない
    {
      const u = 1 / (pxScale * k); // 画面の 1px が地図の何単位か
      placed.push({ x: viewLeft({ k, vx }) + 30 * u, y: vy + 110 * u, w: 60 * u, h: 220 * u });
    }
    /** 本当の場所のまわりで、斜めも含めて近い順に空いている場所を探す */
    const findSpot = (tx: number, ty: number, w: number, h: number, firstRing: number, maxRing = 24): [number, number] | null => {
      // 大きな札でも置き場所を見つけられるよう、歩幅は札の大きさと画面上の約60pxの小さいほう
      const stepX = Math.min(w * 0.75, 60 * s);
      const stepY = Math.min(h * 0.9, 60 * s);
      for (let ring = firstRing; ring <= maxRing; ring++) {
        for (const deg of ANGLES) {
          const rad = (deg * Math.PI) / 180;
          const x = tx + Math.cos(rad) * ring * stepX;
          const y = ty + Math.sin(rad) * ring * stepY;
          const inside = x - w / 2 > minX && x + w / 2 < maxX && y - h / 2 > minY && y + h / 2 < maxY;
          if (inside && free(x, y, w, h)) return [x, y];
        }
      }
      return null;
    };

    const onMap = entries
      .filter(e => !isOffMap(e.where.place))
      .map(e => {
        const [tx, ty] = projectGeoToSvg(e.where.place.lon, e.where.place.lat);
        return { e, tx, ty };
      });

    // 地図の外にいる人の枠（右下）は場所をふさぐので、先に押さえておく
    {
      const offCount = entries.filter(e => isOffMap(e.where.place)).length;
      if (offCount > 0) {
        const ow = Math.max(Math.min(offCount, 3) * 124 + 24, 240);
        const oh = 34 + Math.ceil(offCount / 3) * 84;
        placed.push({ x: SVG_W - 10 - ow / 2, y: SVG_H - 10 - oh / 2, w: ow, h: oh });
      }
    }

    // 同じ都市（ほぼ同じ位置）にいる人をまとめる
    const groupsList: (typeof onMap)[] = [];
    onMap
      .slice()
      .sort((a, b) => a.e.composer.birthYear - b.e.composer.birthYear)
      .forEach(item => {
        const g = groupsList.find(list => Math.hypot(list[0].tx - item.tx, list[0].ty - item.ty) < 4 * s);
        if (g) g.push(item);
        else groupsList.push([item]);
      });

    // 肖像は「本当の場所」に置く。同じ都市に何人もいるときは、都市のまわりに蜂の巣のように詰めて並べる
    // （指示線は使わない。そのぶん肖像を小さくする）
    // 広い画面（パソコン）では余裕があるので、少し大きめにする
    const bigScreen = smallMap ? 1 : 1.25;
    const sizeFor = (n: number) => Math.round((n === 1 ? 26 : n <= 3 ? 24 : n <= 7 ? 22 : 20) * bigScreen);
    const hexOffsets = (n: number): [number, number][] => {
      const out: [number, number][] = [[0, 0]];
      for (let ring = 1; out.length < n; ring++) {
        for (let side = 0; side < 6 && out.length < n; side++) {
          for (let step = 0; step < ring && out.length < n; step++) {
            const a1 = (Math.PI / 3) * side - Math.PI / 2;
            const a2 = (Math.PI / 3) * (side + 2) - Math.PI / 2;
            out.push([
              Math.cos(a1) * ring + Math.cos(a2) * step,
              Math.sin(a1) * ring + Math.sin(a2) * step
            ]);
          }
        }
      }
      return out;
    };
    // 拡大して、まわりの都市の人と十分離れたら、そのぶん肖像を大きくする（指を広げるほど少しずつ大きく）
    // まわりとの距離の半分に収まる大きさまで。名前の札のぶんの余白も残す
    const growT = Math.min(1, Math.max(0, (k - 1.2) / 1.6));
    const ringsOf = (n: number) => (n <= 1 ? 0 : n <= 7 ? 1 : n <= 19 ? 2 : 3);
    const grownSize = (list: typeof onMap) => {
      const base = sizeFor(list.length);
      if (growT <= 0) return base;
      const cx = list[0].tx;
      const cy = list[0].ty;
      let nearest = Infinity;
      groupsList.forEach(other => {
        if (other === list) return;
        nearest = Math.min(nearest, Math.hypot(other[0].tx - cx, other[0].ty - cy));
      });
      const rings = ringsOf(list.length);
      // 画面上の距離（px）の半分から、名前の札などの余白を引いた分が使える
      const room = nearest === Infinity ? 999 : nearest / s / 2 - 22;
      const fit = (room - 2 * rings) / (rings + 0.5);
      const cap = (list.length === 1 ? 64 : list.length <= 3 ? 48 : 40) * bigScreen;
      const target = Math.max(base, Math.min(cap, fit));
      return Math.round(base + (target - base) * growT);
    };
    const avatars: { x: number; y: number; r: number }[] = [];
    const groupLayouts: { list: typeof onMap; size: number; pos: [number, number][]; cx: number; cy: number }[] = [];
    groupsList
      .sort((a, b) => b.length - a.length)
      .forEach(list => {
        const size = grownSize(list);
        const step = (size + 2) * s;
        const cx = list[0].tx;
        const cy = list[0].ty;
        const pos = hexOffsets(list.length).map(([ox, oy]) => {
          let x = cx + ox * step;
          let y = cy + oy * step;
          // ほかの都市の肖像と大きく重なるときだけ、少しだけ外側へずらす（最大で肖像1つ分）
          for (let t = 0; t < 4; t++) {
            const hit = avatars.find(a => Math.hypot(a.x - x, a.y - y) < (a.r + (size / 2) * s) * 0.75);
            if (!hit) break;
            const ang = Math.atan2(y - hit.y, x - hit.x) || -Math.PI / 2;
            x += Math.cos(ang) * (size / 4) * s;
            y += Math.sin(ang) * (size / 4) * s;
          }
          avatars.push({ x, y, r: (size / 2) * s });
          return [x, y] as [number, number];
        });
        groupLayouts.push({ list, size, pos, cx, cy });
      });
    avatars.forEach(a => placed.push({ x: a.x, y: a.y, w: a.r * 2, h: a.r * 2 }));

    // 名前の札：空いている場所があるときだけ、肖像のすぐ下に出す（ずらして置くことはしない）
    const textW = (text: string, size: number) =>
      [...text].reduce((w, ch) => w + (/[\x00-\x7F]/.test(ch) ? 0.6 : 1) * size, 0);
    const tryPlace = (x: number, y: number, w: number, h: number) => {
      const inside = x - w / 2 > minX && x + w / 2 < maxX && y - h / 2 > minY && y + h / 2 < maxY;
      if (!inside || !free(x, y, w, h)) return false;
      placed.push({ x, y, w, h });
      return true;
    };
    groupLayouts.forEach(({ list, size, pos, cx, cy }) => {
      const many = list.length >= 2;
      // 拡大して余裕があれば、1人ずつ名前を出す。だめなら都市名と人数を1つだけ出す
      const showEach = list.length <= 3 || k >= 2;
      const labelOk = list.map(({ e }, idx) => {
        if (!showEach) return false;
        const [x, y] = pos[idx];
        const topWork = e.activeWorksInYear[0];
        const w = (Math.max(textW(e.composer.shortName, 12), topWork ? textW(`♪ ${topWork.title.slice(0, 10)}`, 10) : 0) + 16) * s;
        const h = (topWork ? 32 : 20) * s;
        return tryPlace(x, y + (size / 2 + 6) * s + h / 2, w, h);
      });
      if (many && !labelOk.some(Boolean)) {
        const maxY = Math.max(...pos.map(p => p[1]));
        const text = `${list[0].e.where.place.ja} ${list.length}人`;
        const w = (textW(text, 11) + 12) * s;
        const h = 17 * s;
        const y = maxY + (size / 2 + 6) * s + h / 2;
        if (tryPlace(cx, y, w, h)) groupLabels.push({ x: cx, y, text });
      }
      list.forEach(({ e, tx, ty }, idx) => {
        const [x, y] = pos[idx];
        let level: 0 | 1 | 2 = 0;
        // 大きく拡大していて右側が空いていれば、その頃していたこと（段階1・2）も出す
        if (k >= 2 && !labelOk[idx]) {
          for (const [lv, wPx, hPx] of [[2, 224 * popupZoom, 62 * popupZoom], [1, 130 * popupZoom, 28 * popupZoom]] as const) {
            if (lv === 2 && k < 3.2) continue;
            const w = wPx * s;
            const h = hPx * s;
            if (tryPlace(x + (size / 2 + 4) * s + w / 2, y, w, h)) {
              level = lv;
              break;
            }
          }
        }
        pins.push({ ...e, x, y, trueX: tx, trueY: ty, offMap: false, level, size, compact: !labelOk[idx] });
      });
    });

    // 地図の外の枠（右下）
    const off = entries.filter(e => isOffMap(e.where.place));
    let box: { x: number; y: number; w: number; h: number } | null = null;
    if (off.length > 0) {
      const cols = Math.min(off.length, 3);
      const rows = Math.ceil(off.length / 3);
      const w = Math.max(cols * 124 + 24, 240);
      const h = 34 + rows * 84;
      box = { x: SVG_W - 10 - w, y: SVG_H - 10 - h, w, h };
      off.forEach((e, index) => {
        const colsInRow = Math.min(3, off.length - Math.floor(index / 3) * 3);
        const startX = box!.x + (w - colsInRow * 124) / 2 + 62;
        const x = startX + (index % 3) * 124;
        const y = box!.y + 34 + 30 + Math.floor(index / 3) * 84;
        pins.push({ ...e, x: Math.round(x), y: Math.round(y), trueX: x, trueY: y, offMap: true, level: 0 });
      });
    }
    return { composerMapData: pins, offMapBox: box, clusters, groupLabels };
  }, [activeComposers, currentYear, k, vx, vy, boost, popupZoom, pxScale, EXTRA_W, smallMap, expandedCluster]);

  // Active composer full story data for currentYear (生没年、生誕エピソード、最期エピソード、作曲エピソード)
  const composerLifeStories = useMemo(() => {
    return activeComposers.map(composer => {
      const currentStay = composer.cities.find(
        s => currentYear >= s.startYear && currentYear <= s.endYear
      ) || composer.cities[0];

      // Exact or nearby works
      const exactWork = composer.works.find(w => w.year === currentYear);
      const nearbyWork = composer.works.find(w => Math.abs(w.year - currentYear) <= 2);
      const fallbackWork = composer.works[0];

      const work = exactWork || nearbyWork || fallbackWork;
      const isExactYear = exactWork !== undefined;

      return {
        composer,
        work,
        cityStay: currentStay,
        cityNameJa: currentStay?.cityNameJa || work?.city || composer.country,
        isExactYear,
        ageInYear: currentYear - composer.birthYear,
        lifespan: composer.deathYear - composer.birthYear
      };
    });
  }, [activeComposers, currentYear]);

  // Filtered stories if a specific composer is selected on map
  const displayedStories = useMemo(() => {
    if (selectedComposerId) {
      const filtered = composerLifeStories.filter(s => s.composer.id === selectedComposerId);
      if (filtered.length > 0) return filtered;

      // Fallback if composer not in active list (e.g. historical jump)
      const comp = COMPOSERS.find(c => c.id === selectedComposerId);
      if (comp) {
        const currentStay = comp.cities[0];
        return [{
          composer: comp,
          work: comp.works[0],
          cityStay: currentStay,
          cityNameJa: currentStay?.cityNameJa || comp.country,
          isExactYear: comp.works.some(w => w.year === currentYear),
          ageInYear: currentYear - comp.birthYear,
          lifespan: comp.deathYear - comp.birthYear
        }];
      }
    }
    return composerLifeStories;
  }, [composerLifeStories, selectedComposerId, currentYear]);

  // 地図の表示エリアの大きさ（小・中・大）。この端末に覚えておく
  const MAP_SIZES = { s: { label: '小', vh: 38 }, m: { label: '中', vh: 58 }, l: { label: '大', vh: 80 } } as const;
  const [mapSize, setMapSize] = useState<keyof typeof MAP_SIZES>(() => {
    try {
      const v = localStorage.getItem('cc-map-size');
      return v === 's' || v === 'm' || v === 'l' ? v : 'm';
    } catch {
      return 'm';
    }
  });
  const changeMapSize = (v: keyof typeof MAP_SIZES) => {
    setMapSize(v);
    try {
      localStorage.setItem('cc-map-size', v);
    } catch {
      /* 保存できなくても動く */
    }
  };

  const handlePinClick = (composerId: string) => {
    if (didPanRef.current) return; // ドラッグで動かした直後のクリックは無視
    setSelectedComposerId(prev => (prev === composerId ? null : composerId));
  };

  // 年を動かして、選んだ作曲家がその年に存命でなくなったらポップアップを閉じる
  useEffect(() => {
    if (!selectedComposerId) return;
    const c = COMPOSERS.find(x => x.id === selectedComposerId);
    if (!c || currentYear < c.birthYear || currentYear > c.deathYear) setSelectedComposerId(null);
  }, [currentYear, selectedComposerId]);

  // ポップアップに出す人物（地図上の位置の都市名も使う）
  const popupPin = composerMapData.find(pin => pin.composer.id === selectedComposerId) || null;

  return (
    <div className="flex flex-col min-h-screen bg-[#121110] text-[#f5ebd9] select-none pb-16">
      {/* 1. Top Year Controller & Milestone Bar */}
      <div className="bg-[#191613] border-b border-[#2e2924] px-4 md:px-8 py-2 flex flex-col gap-1.5 shadow-lg sticky top-0 z-30 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {/* Year & Era badge */}
          <div className="flex items-center gap-3">
            <span className="font-classical-display font-bold text-2xl md:text-3xl text-[#f5ebd9] tracking-wider font-mono whitespace-nowrap">
              {yearText(currentYear)}
            </span>
            <div
              className="px-3 py-1 rounded-md text-xs font-bold text-white shadow-md flex items-center gap-1.5"
              style={{ backgroundColor: currentEra.color }}
            >
              <span>{currentEra.name}</span>
            </div>
            <span className="text-xs text-[#b5aa9b] hidden sm:inline">
              存命の巨匠: <strong className="text-[#f5ebd9] font-mono">{activeComposers.length}名</strong>
            </span>
          </div>

          <div className="order-last basis-full sm:order-none sm:basis-auto sm:flex-1 min-w-0 flex items-center gap-1.5">
          <span className="hidden sm:inline shrink-0 whitespace-nowrap text-[11px] font-mono text-[#a3978a]">{yearText(-600)}</span>
          <button
            onClick={() => setCurrentYear(y => Math.max(-600, Math.min(2030, y - 10)))}
            className="px-1.5 py-0.5 rounded bg-[#1e1711] hover:bg-[#2b2118] border border-[#3d3021] text-[#bdb1a1] hover:text-[#f5ebd9] text-[11px] font-mono shrink-0"
          >
            −10
          </button>
          <button
            onClick={() => setCurrentYear(y => Math.max(-600, Math.min(2030, y - 1)))}
            className="px-1.5 py-0.5 rounded bg-[#1e1711] hover:bg-[#2b2118] border border-[#3d3021] text-[#bdb1a1] hover:text-[#f5ebd9] text-[11px] font-mono shrink-0"
          >
            −1
          </button>
          <YearSlider year={currentYear} onChange={setCurrentYear} className="h-2 bg-[#2a241c]" />
          <button
            onClick={() => setCurrentYear(y => Math.max(-600, Math.min(2030, y + 1)))}
            className="px-1.5 py-0.5 rounded bg-[#1e1711] hover:bg-[#2b2118] border border-[#3d3021] text-[#bdb1a1] hover:text-[#f5ebd9] text-[11px] font-mono shrink-0"
          >
            +1
          </button>
          <button
            onClick={() => setCurrentYear(y => Math.max(-600, Math.min(2030, y + 10)))}
            className="px-1.5 py-0.5 rounded bg-[#1e1711] hover:bg-[#2b2118] border border-[#3d3021] text-[#bdb1a1] hover:text-[#f5ebd9] text-[11px] font-mono shrink-0"
          >
            +10
          </button>
          <span className="hidden sm:inline shrink-0 whitespace-nowrap text-[11px] font-mono text-[#a3978a]">2030年</span>
        </div>

          {/* 自動再生・画期ジャンプ（速度は再生中だけ表示して画面をすっきり） */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 rounded-md bg-[#241f19] border border-[#3d362e] p-0.5 text-[11px] shrink-0" title="地図の大きさ">
            <span className="px-1 text-[#a3978a] whitespace-nowrap">
              <span className="sm:hidden">大きさ</span>
              <span className="hidden sm:inline">地図の大きさ</span>
            </span>
            {(Object.keys(MAP_SIZES) as (keyof typeof MAP_SIZES)[]).map(key => (
              <button
                key={key}
                onClick={() => changeMapSize(key)}
                className={`px-2 py-0.5 rounded ${mapSize === key ? 'bg-[#c99738] text-[#161412] font-bold' : 'text-[#bdb1a1] hover:text-[#f5ebd9]'}`}
              >
                {MAP_SIZES[key].label}
              </button>
            ))}
            </div>
            <select
              value=""
              onChange={e => {
                if (e.target.value) {
                  setCurrentYear(parseInt(e.target.value, 10));
                  setSelectedComposerId(null);
                }
              }}
              className="bg-[#241f19] border border-[#3d362e] rounded-md px-1.5 py-0.5 text-[11px] text-[#e8dec8] focus:outline-none focus:border-[#c99738] cursor-pointer max-w-[110px] sm:max-w-[150px] shrink-0"
              aria-label="有名な年へジャンプ"
            >
              <option value="">有名な年へ</option>
              {milestones.map(m => (
                <option key={m.year} value={m.year} className="bg-[#1a140f]">
                  {m.year}年　{m.title}
                </option>
              ))}
            </select>

            <button
              onClick={() => setIsPlayingTimeTravel(!isPlayingTimeTravel)}
              title="年代を自動で進める" className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#2b241c] hover:bg-[#382f23] border border-[#c99738]/50 text-[#f5ebd9] text-[11px] font-bold whitespace-nowrap transition-all active:scale-95"
            >
              {isPlayingTimeTravel ? (
                <>
                  <Pause className="w-3 h-3 fill-current text-[#c99738]" />
                  <span>停止</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3 fill-current text-[#c99738]" />
                  <span>自動再生</span>
                </>
              )}
            </button>

            {isPlayingTimeTravel && (
              <div className="flex items-center bg-[#241f19] border border-[#3d362e] rounded-lg p-0.5 text-[11px]">
                {[1, 2, 4].map(spd => (
                  <button
                    key={spd}
                    onClick={() => setPlaybackSpeed(spd)}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      playbackSpeed === spd
                        ? 'bg-[#c99738] text-[#161412] font-bold'
                        : 'text-[#b5aa9b] hover:text-[#f5ebd9]'
                    }`}
                  >
                    {spd}倍
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* その年の重要なできごとを短く（くわしくは下の欄） */}
        <YearTopicsBar
          year={slowYear}
          visibleComposerIds={null}
          onJumpToYear={year => {
            setCurrentYear(year);
            setSelectedComposerId(null);
          }}
          onOpenComposer={onSelectComposer}
        />
      </div>

      {/* 2. Main SVG Europe Map Canvas (地図のほう: 生没年＆その年の作曲を表示) */}
      <div className="relative bg-[#0a0908] border-b border-[#2e2924] flex items-center justify-center p-2 md:p-4 overflow-hidden">
        <div className="w-full max-w-6xl 3xl:max-w-[1600px] relative">
          <svg
            ref={svgRef}
            viewBox={viewBoxOf(curView())}
            className={`w-full h-auto object-contain select-none ${k > 1 ? 'cursor-grab' : ''}`}
            style={{
              maxHeight: `max(220px, ${MAP_SIZES[mapSize].vh}vh)`,
              // 拡大中は指の操作をすべて地図が受け取る。全体表示のときは縦横のスクロールだけ画面に任せる（ピンチは地図で受け取る）
              touchAction: k > 1 ? 'none' : 'pan-x pan-y'
            }}
            onMouseDown={handleMapMouseDown}
            textRendering="geometricPrecision"
          >
            <defs>

              <marker id="moveArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#e6b95c" />
              </marker>

              <filter id="pinShadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#000" floodOpacity="0.8" />
              </filter>
            </defs>

            {/* 海と陸（国ごとの塗り分け） */}
            <MapLand sc={sc} idPrefix="main" interactive />

            {/* 緯度・経度の目盛り線（5度ごとの緯度線、10度ごとの経度線。古い地図のように陸の上にも薄く） */}
            {[40, 45, 50, 55, 60].map(lat => {
              const y = projectGeoToSvg(0, lat)[1];
              return <line key={`lat-${lat}`} x1="0" y1={y} x2={SVG_W} y2={y} stroke="#3a6a90" strokeWidth={0.7 * sc} strokeDasharray={`${3 * sc} ${5 * sc}`} opacity={0.3} className="pointer-events-none" />;
            })}
            {[-10, 0, 10, 20, 30, 40].map(lon => {
              const x = projectGeoToSvg(lon, 0)[0];
              return <line key={`lon-${lon}`} x1={x} y1="0" x2={x} y2={SVG_H} stroke="#3a6a90" strokeWidth={0.7 * sc} strokeDasharray={`${3 * sc} ${5 * sc}`} opacity={0.3} className="pointer-events-none" />;
            })}

            {/* 川・湖・山脈・国や海の名前 */}
            <MapBackdrop sc={sc} labelSc={Math.min(boost, 1.5) / k} k={k} reserved={isWide ? cityBoxes : undefined} />

            {/* 主な都市の点と名前（名前どうしが重ならない位置に置き、置けなければ点だけ） */}
            {cityLabels.map(c => (
              <g key={c.id} className="opacity-80 pointer-events-none max-md:hidden" {...invAttrs(c.x, c.y, 1, true)}>
                <circle cx={c.x} cy={c.y} r={2.5 * sc} fill="#9c8e7d" />
                {c.label && (
                  <text
                    x={c.label.x}
                    y={c.label.y}
                    textAnchor={c.label.anchor}
                    fontSize={10 * sc}
                    fill="#b8aa98"
                    style={{ fontFamily: 'var(--font-sans)' }}
                    fontWeight="500"
                  >
                    {c.name}
                  </text>
                )}
              </g>
            ))}

            {/* 引っ越し・旅立ちの年は、前の滞在先からの点線の矢印で「移動」を見せる */}
            {composerMapData
              .filter(
                p =>
                  p.where.movedFrom &&
                  !p.offMap &&
                  !p.clusterId &&
                  !isOffMap(p.where.movedFrom) &&
                  (p.composer.id === selectedComposerId || p.composer.id === hoveredComposerId)
              )
              .map(p => {
                const [fx, fy] = projectGeoToSvg(p.where.movedFrom!.lon, p.where.movedFrom!.lat);
                return (
                  <g key={`move-${p.composer.id}`} className="pointer-events-none">
                    <line
                      x1={fx}
                      y1={fy}
                      x2={p.x}
                      y2={p.y}
                      stroke="#e6b95c"
                      strokeWidth={2 * sc}
                      strokeDasharray={`${7 * sc} ${6 * sc}`}
                      opacity="0.85"
                      markerEnd="url(#moveArrow)"
                    />
                    <circle cx={fx} cy={fy} r={4 * sc} fill="#e6b95c" opacity="0.85" />
                  </g>
                );
              })}

            {/* 人が集中している都市：都市を指す線と人数の丸 */}
            {clusters.map(c => (
              <g
                key={`cl-line-${c.id}`}
                className={smallMap ? 'cursor-pointer' : 'pointer-events-none'}
                onClick={() => smallMap && setExpandedCluster(c.collapsed ? c.id : null)}
              >
                <line x1={c.trueX} y1={c.trueY} x2={c.x} y2={c.y} stroke="#e6b95c" strokeWidth={1.6 * sc} opacity="0.85" />
                <circle cx={c.trueX} cy={c.trueY} r={9 * sc} fill="#e6b95c" stroke="#14110e" strokeWidth={1.5 * sc} />
                <text x={c.trueX} y={c.trueY + 4 * sc} textAnchor="middle" fontSize={11 * sc} fontWeight="bold" fill="#14110e">
                  {c.members.length}
                </text>
              </g>
            ))}

            {/* 地図の外（アメリカ・日本など）にいる人の枠 */}
            {offMapBox && (
              <g className="pointer-events-none" transform={`translate(${vx} ${vy}) scale(${sc})`}>
                <rect
                  x={offMapBox.x}
                  y={offMapBox.y}
                  width={offMapBox.w}
                  height={offMapBox.h}
                  rx="12"
                  fill="#14110e"
                  stroke="#c99738"
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                  opacity="0.92"
                />
                <text x={offMapBox.x + 14} y={offMapBox.y + 22} fontSize="12" fontWeight="bold" fill="#e6b95c">
                  地図の外にいる人（遠方）
                </text>
              </g>
            )}

            {/* MAP COMPOSER PINS WITH LIFESPAN & COMPOSITION (生没年＆作曲を地図上に明記) */}
            {composerMapData.filter(pin => !pin.clusterId).map(pin => {
              const { composer, where, x, y, offMap, activeWorksInYear, level, compact } = pin;
              // 肖像の直径（地図の上では本当の場所に置くので、人が多い都市ほど小さくなる）
              const D = offMap ? 30 : pin.size ?? 26;
              const R = D / 2;
              const era = getEraById(composer.era);
              const isSelected = selectedComposerId === composer.id;
              const isHovered = hoveredComposerId === composer.id;
              const topWork = activeWorksInYear[0];

              return (
                <g
                  key={composer.id}
                  transform={offMap ? `translate(${vx} ${vy}) scale(${sc})` : `translate(${x} ${y}) scale(${sc}) translate(${-x} ${-y})`}
                  {...(offMap ? {} : invAttrs(x, y, sc, true))}
                  onClick={() => handlePinClick(composer.id)}
                  onMouseEnter={e => {
                    setHoveredComposerId(composer.id);
                    hoverCardRef.current?.show(composer.id, currentYear, e.clientX, e.clientY);
                  }}
                  onMouseMove={e => hoverCardRef.current?.move(e.clientX, e.clientY)}
                  onMouseLeave={() => {
                    setHoveredComposerId(null);
                    hoverCardRef.current?.hide();
                  }}
                  className="cursor-pointer group"
                >
                  {/* Pulsating Era Glow Circle */}
                  <circle
                    cx={x}
                    cy={y}
                    r={R + (topWork ? 9 : isSelected ? 6 : 3)}
                    fill={era.color}
                    opacity={topWork ? 0.45 : isSelected ? 0.4 : isHovered ? 0.3 : 0.15}
                    className="animate-pulse transition-all duration-300"
                  />

                  {/* 記録がなく、近い年の居場所から推定しているときは点線の輪 */}
                  {where.isEstimated && (
                    <circle cx={x} cy={y} r={R + 4} fill="none" stroke="#d6cdbd" strokeWidth="1.2" strokeDasharray="3 3" />
                  )}

                  {/* Portrait Avatar Marker */}
                  <foreignObject
                    x={x - (isSelected ? R + 3 : R)}
                    y={y - (isSelected ? R + 3 : R)}
                    width={isSelected ? D + 6 : D}
                    height={isSelected ? D + 6 : D}
                    className="overflow-visible"
                  >
                    <div
                      className={`w-full h-full rounded-full transition-all duration-300 flex items-center justify-center shadow-xl ${
                        isSelected
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#121110] scale-110 z-30'
                          : isHovered
                          ? 'ring-2 ring-[#c99738] scale-105 z-20'
                          : 'ring-1 ring-[#c99738]/60 hover:ring-[#c99738]'
                      }`}
                      style={{ backgroundColor: era.color }}
                    >
                      <ComposerPortrait
                        composer={composer}
                        size="sm"
                        showOrnateBorder={false}
                        className="w-full h-full"
                      />
                    </div>
                  </foreignObject>

                  {/* 長期の旅行・遠征・留学中は「旅」のバッジ */}
                  {where.isTrip && (
                    <g>
                      <circle cx={x + R * 0.8} cy={y - R * 0.8} r="7" fill="#c99738" stroke="#14110e" strokeWidth="1.2" />
                      <text x={x + R * 0.8} y={y - R * 0.8 + 3} textAnchor="middle" fontSize="8" fontWeight="bold" fill="#14110e">
                        旅
                      </text>
                    </g>
                  )}

                  {/* ON-MAP LABEL: name on line 1, composition (or years) on line 2, box sized to fit */}
                  {/* 拡大して余裕があるとき：肖像画の隣に名前（段階1）、その頃していたこと・作曲したもの（段階2） */}
                  {level >= 1 && (() => {
                    const ev = getComposerEventsAround(composer.id, currentYear, 3).find(
                      e => e.kind === 'work' || e.kind === 'episode'
                    );
                    const doing = topWork
                      ? `♪ ${topWork.title}`
                      : ev
                      ? `${ev.year}年 ${ev.title}`
                      : where.note;
                    const chars = [...doing];
                    const lines = [chars.slice(0, 19).join(''), chars.slice(19, 38).join('') + (chars.length > 38 ? '…' : '')].filter(Boolean);
                    const boxW = level === 2 ? 224 : 130;
                    const boxH = level === 2 ? 20 + lines.length * 13 + 16 : 28;
                    return (
                      <g transform={`translate(${x + R + 4}, ${y - (boxH * popupZoom) / 2}) scale(${popupZoom})`} className="pointer-events-none">
                        <rect width={boxW} height={boxH} rx="8" fill="#14110e" stroke={isSelected ? '#ffffff' : topWork ? '#c99738' : era.color} strokeWidth="1.1" opacity="0.94" />
                        <text x="12" y="17" fontSize="13" fontWeight="bold" fill="#ffffff">
                          {composer.shortName}
                          <tspan fontSize="10" fontWeight="600" fill="#c9bfb0" dx="6">
                            {currentYear - composer.birthYear}歳
                          </tspan>
                        </text>
                        {level === 2 && (
                          <>
                            <text x="12" y="32" fontSize="9.5" fill="#a89a88">
                              📍 {where.place.ja}{where.isTrip ? '・旅行中' : ''}
                            </text>
                            {lines.map((ln, i) => (
                              <text key={i} x="12" y={46 + i * 13} fontSize="10.5" fontWeight="600" fill={topWork ? '#e6b95c' : '#e8dec8'}>
                                {ln}
                              </text>
                            ))}
                          </>
                        )}
                      </g>
                    );
                  })()}

                  {level === 0 && !(compact && !isSelected) && (() => {
                    const line1 = composer.shortName;
                    const workTitle = topWork
                      ? topWork.title.length > 10 ? topWork.title.substring(0, 9) + '…' : topWork.title
                      : '';
                    // 作品の行は、その年に作曲した曲があるときだけ（地図をすっきりさせる）
                    const crowded = !offMap && !topWork;
                    const line2 = topWork
                      ? `♪ ${workTitle}`
                      : offMap
                      ? where.place.ja
                      : where.isTrip
                      ? `${where.place.ja}・旅行中`
                      : `${composer.birthYear}〜${composer.deathYear}`;
                    // CJK glyphs are ~1em wide, digits/latin ~0.6em
                    const textWidth = (text: string, size: number) =>
                      [...text].reduce((w, ch) => w + (/[\x00-\x7F]/.test(ch) ? 0.6 : 1) * size, 0);
                    const boxWidth = crowded ? textWidth(line1, 12) + 16 : Math.max(textWidth(line1, 12), textWidth(line2, 10)) + 18;
                    return (
                      <g transform={`translate(${x}, ${y + R + 6})`}>
                        <rect
                          x={-boxWidth / 2}
                          y="0"
                          width={boxWidth}
                          height={crowded ? 20 : 32}
                          rx="7"
                          fill="#14110e"
                          stroke={isSelected ? '#ffffff' : topWork ? '#c99738' : era.color}
                          strokeWidth={isSelected ? 1.6 : 1.1}
                          opacity="0.94"
                        />
                        <text x="0" y="14" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#ffffff">
                          {line1}
                        </text>
                        {!crowded && (
                        <text
                          x="0"
                          y="27"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="600"
                          fill={topWork ? '#e6b95c' : '#c9bfb0'}
                        >
                          {line2}
                        </text>
                        )}
                      </g>
                    );
                  })()}
                </g>
              );
            })}

            {/* 同じ都市に何人もいて、名前を出す場所がないとき：都市名と人数（名前は写真をタップ） */}
            {groupLabels.map(g => (
              <g key={`gl-${g.text}-${g.x}`} transform={`translate(${g.x} ${g.y}) scale(${sc})`} {...invAttrs(g.x, g.y, sc, false)} className="pointer-events-none">
                <rect
                  x={-(([...g.text].reduce((w, ch) => w + (/[\x00-\x7F]/.test(ch) ? 0.6 : 1) * 11, 0)) + 12) / 2}
                  y={-8.5}
                  width={[...g.text].reduce((w, ch) => w + (/[\x00-\x7F]/.test(ch) ? 0.6 : 1) * 11, 0) + 12}
                  height={17}
                  rx={8.5}
                  fill="#14110e"
                  stroke="#e6b95c"
                  strokeWidth="1"
                  opacity="0.92"
                />
                <text x="0" y="4" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#e6b95c">
                  {g.text}
                </text>
              </g>
            ))}

            {/* 人が集中している都市の「まとめ札」：中の名前をタップするとその人の説明が開く */}
            {clusters.map(c => {
              const rows = Math.ceil(c.members.length / c.cols);
              const W = (c.w * k) / (popupZoom * boost);
              const H = (c.h * k) / (popupZoom * boost);
              if (c.collapsed) {
                // たたんだ札：タップすると中の人たちが開く
                return (
                  <g
                    key={`cl-card-${c.id}`}
                    transform={`translate(${c.x} ${c.y}) scale(${sc * popupZoom})`}
                    {...invAttrs(c.x, c.y, sc * popupZoom, false)}
                    className="cursor-pointer"
                    onClick={() => setExpandedCluster(c.id)}
                  >
                    <rect filter="url(#pinShadow)" x={-W / 2} y={-H / 2} width={W} height={H} rx="12" fill="#14110e" stroke="#e6b95c" strokeWidth="1.4" opacity="0.96" />
                    <text x={-W / 2 + 10} y={-H / 2 + 16.5} fontSize="12" fontWeight="bold" fill="#e6b95c">
                      {c.placeName}　{c.members.length}人
                      <tspan fill="#f5ebd9" dx="6">
                        ▾
                      </tspan>
                    </text>
                  </g>
                );
              }
              return (
                <g key={`cl-card-${c.id}`} transform={`translate(${c.x} ${c.y}) scale(${sc * popupZoom})`} {...invAttrs(c.x, c.y, sc * popupZoom, false)}>
                  <rect filter="url(#pinShadow)" x={-W / 2} y={-H / 2} width={W} height={H} rx="10" fill="#14110e" stroke="#e6b95c" strokeWidth="1.4" opacity="0.96" />
                  {/* 見出し（小さい地図では、タップするとたたむ） */}
                  <g className={smallMap ? 'cursor-pointer' : undefined} onClick={() => smallMap && setExpandedCluster(null)}>
                    <rect x={-W / 2} y={-H / 2} width={W} height="24" rx="10" fill="transparent" />
                    <text x={-W / 2 + 10} y={-H / 2 + 17} fontSize="12" fontWeight="bold" fill="#e6b95c">
                      {c.placeName}　{c.members.length}人
                      {smallMap && (
                        <tspan fill="#f5ebd9" dx="6">
                          ▴
                        </tspan>
                      )}
                    </text>
                  </g>
                  {c.members.map((m, i) => {
                    const col = Math.floor(i / rows);
                    const row = i % rows;
                    const mx = -W / 2 + 10 + col * CARD_COL;
                    const my = -H / 2 + 26 + row * CARD_ROW;
                    const era = getEraById(m.composer.era);
                    const selected = selectedComposerId === m.composer.id;
                    return (
                      <g
                        key={m.composer.id}
                        className="cursor-pointer"
                        onClick={() => handlePinClick(m.composer.id)}
                        onMouseEnter={e => {
                          setHoveredComposerId(m.composer.id);
                          hoverCardRef.current?.show(m.composer.id, currentYear, e.clientX, e.clientY);
                        }}
                        onMouseMove={e => hoverCardRef.current?.move(e.clientX, e.clientY)}
                        onMouseLeave={() => {
                          setHoveredComposerId(null);
                          hoverCardRef.current?.hide();
                        }}
                      >
                        <rect
                          x={mx - 4}
                          y={my}
                          width={CARD_COL - 4}
                          height={CARD_ROW - 1}
                          rx="6"
                          fill={selected ? '#3a2d1c' : hoveredComposerId === m.composer.id ? '#2a2118' : 'transparent'}
                          stroke={selected ? '#ffffff' : 'none'}
                        />
                        <foreignObject x={mx} y={my + 2} width="21" height="21">
                          <ComposerPortrait composer={m.composer} size="xs" showOrnateBorder={false} className="!w-[21px] !h-[21px]" />
                        </foreignObject>
                        <circle cx={mx + 19} cy={my + 20} r="3" fill={era.color} stroke="#14110e" strokeWidth="1" />
                        <text x={mx + 26} y={my + 16} fontSize="10.5" fontWeight="bold" fill="#ffffff">
                          {m.composer.shortName.length > 6 ? m.composer.shortName.slice(0, 6) + '…' : m.composer.shortName}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>

          <ComposerHoverCard ref={hoverCardRef} />


          {/* 拡大・縮小のボタン */}
          <div className="absolute left-2 top-2 flex flex-col gap-1 z-10">
            <button
              onClick={() => zoomAt(1.5)}
              className="w-8 h-8 rounded bg-[#241f19]/90 border border-[#3d362e] text-[#f5ebd9] text-lg font-bold hover:bg-[#382f23]"
              aria-label="地図を拡大"
            >
              ＋
            </button>
            <button
              onClick={() => zoomAt(1 / 1.5)}
              className="w-8 h-8 rounded bg-[#241f19]/90 border border-[#3d362e] text-[#f5ebd9] text-lg font-bold hover:bg-[#382f23]"
              aria-label="地図を縮小"
            >
              −
            </button>
            <button
              onClick={fitToPeople}
              className="w-8 py-1 rounded bg-[#241f19]/90 border border-[#3d362e] text-[#e6b95c] text-[9px] leading-tight font-bold hover:bg-[#382f23]"
              aria-label="その年の人たちが収まるように拡大する"
              title="その年の人たちが収まるように拡大する"
            >
              人に
              <br />
              合わせる
            </button>
            {k > 1 && (
              <button
                onClick={() => glideTo({ k: 1, vx: 0, vy: 0 })}
                className="w-8 h-8 rounded bg-[#241f19]/90 border border-[#3d362e] text-[#bdb1a1] text-[10px] font-bold hover:bg-[#382f23]"
                aria-label="全体に戻す"
              >
                全体
              </button>
            )}
          </div>

          {/* 印の意味（凡例） */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-[#a3978a]">
            <span className="flex items-center gap-1">
              <span className="inline-block w-3 h-3 rounded-full bg-[#c99738] border border-[#14110e]" />
              写真＝その年にいた都市の位置（同じ都市の人はまわりに並ぶ）
            </span>
            <span className="flex items-center gap-1">
              <span className="px-1.5 rounded-full border border-[#e6b95c] text-[#e6b95c] text-[10px] font-bold leading-4">ウィーン 5人</span>
              名前は写真をタップ・拡大で表示
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block w-4 border-t-2 border-dashed border-[#e6b95c]" />
              引っ越し・旅の道すじ（人物を選ぶと表示）
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block w-3 h-3 rounded-full border border-dashed border-[#d6cdbd]" />
              点線の輪＝近い年の記録からの推定
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#c99738] text-[#14110e] text-[9px] font-bold">旅</span>
              旅行・遠征中
            </span>
          </div>

          {/* 人物ポップアップ: 広い画面では地図の右上に重ねて、狭い画面では地図の下に表示 */}
          {popupPin && (
            <MapPersonPopup
              composer={popupPin.composer}
              year={currentYear}
              where={popupPin.where}
              onClose={() => setSelectedComposerId(null)}
              onOpenProfile={id => onSelectComposer(id, currentYear)}
            />
          )}
        </div>
      </div>

      {/* 3-a. その年の作曲と大きな出来事（音楽・世界） */}
      <div className="max-w-6xl mx-auto w-full px-4 md:px-8 pt-6">
        <YearEventsOverlay
          inline
          year={slowYear}
          visibleComposerIds={null}
          onSelectComposer={onSelectComposer}
          onOpenWork={(_work, composer) => onSelectComposer(composer.id, currentYear)}
          onJumpToYear={year => {
            setCurrentYear(year);
            setSelectedComposerId(null);
          }}
        />
      </div>

      {/* 3-b. 地図の下: この年に活動した人の一覧。くわしい物語は別画面で見る */}
      <div className="max-w-6xl mx-auto w-full px-4 md:px-8 pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base md:text-lg font-classical-display font-bold text-[#f5ebd9]">
            {currentYear}年に活動していた作曲家
            <span className="ml-2 text-xs font-mono font-normal text-[#bdb1a1] bg-[#241f19] px-2.5 py-0.5 rounded-full border border-[#382f25]">
              {activeComposers.length}名
            </span>
          </h2>
          <button
            onClick={() => {
              setSelectedComposerId(null);
              setShowStories(true);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#241e18] hover:bg-[#332b22] border border-[#c99738]/60 text-[#e8dec8] text-xs font-bold transition-colors"
          >
            <BookOpen className="w-4 h-4 text-[#c99738]" />
            <span>生い立ち・最期・作曲の物語を別画面で見る</span>
            <ChevronRight className="w-4 h-4 text-[#c99738]" />
          </button>
        </div>

        {activeComposers.length === 0 ? (
          <p className="text-sm text-[#bdb1a1]">この年に活動していた登録済みの作曲家はいません。年を動かしてみてください。</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {activeComposers.map(c => (
              <button
                key={c.id}
                onClick={() => setSelectedComposerId(prev => (prev === c.id ? null : c.id))}
                className={`flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full border text-xs transition-colors ${
                  selectedComposerId === c.id
                    ? 'bg-[#c99738]/20 border-[#c99738] text-[#f5ebd9]'
                    : 'bg-[#1c1712] border-[#33291c] text-[#e8dec8] hover:border-[#c99738]/60'
                }`}
              >
                <ComposerPortrait composer={c} size="xs" />
                <span className="font-semibold">{c.shortName}</span>
                <span className="text-[#a3978a]">{currentYear - c.birthYear}歳</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 別画面: この年の物語（生い立ち・最期・作曲のエピソード） */}
      {showStories && (
        <div className="fixed inset-0 z-50 bg-[#121110] overflow-y-auto">
          <div className="sticky top-0 z-10 bg-[#191613]/95 backdrop-blur-md border-b border-[#2e2924] px-4 md:px-8 py-3 flex items-center justify-between gap-3">
            <span className="font-classical-display font-bold text-lg text-[#f5ebd9]">
              {currentYear}年の物語
            </span>
            <button
              onClick={() => setShowStories(false)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#241e18] hover:bg-[#332b22] border border-[#3d362e] text-[#e8dec8] text-xs font-bold"
            >
              <X className="w-4 h-4" />
              <span>地図にもどる</span>
            </button>
          </div>
          <div className="max-w-6xl mx-auto w-full px-4 md:px-8 py-6 pb-24 space-y-6">
        {/* Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2e2820] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#c99738] uppercase tracking-widest">
              <Sparkles className="w-4 h-4" />
              <span>{currentYear}年 巨匠たちの生没年・生涯の物語 & 作曲背景</span>
            </div>
            <h2 className="text-xl md:text-2xl font-classical-display font-bold text-[#f5ebd9] mt-1 flex items-center gap-2">
              <span>生誕・最期のエピソード & 代表曲</span>
              <span className="text-xs font-mono font-normal text-[#b5aa9b] bg-[#241f19] px-2.5 py-0.5 rounded-full border border-[#382f25]">
                {displayedStories.length}名の物語
              </span>
            </h2>
          </div>

          {/* Filter Status Reset Button */}
          {selectedComposerId && (
            <button
              onClick={() => setSelectedComposerId(null)}
              className="px-3 py-1.5 rounded-lg bg-[#29221b] hover:bg-[#382e24] border border-[#c99738]/50 text-[#c99738] text-xs font-bold transition-all flex items-center gap-1.5"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>すべての作曲家のエピソードを表示</span>
            </button>
          )}
        </div>

        {/* Composer Life & Composition Story Cards Grid */}
        {displayedStories.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {displayedStories.map(({ composer, work, cityStay, cityNameJa, isExactYear, ageInYear, lifespan }) => {
              const era = getEraById(composer.era);
              const isCurrentPlaying = work ? (isPlaying && currentTrack?.work.id === work.id) : false;

              return (
                <div
                  key={composer.id}
                  className="bg-[#181512] border border-[#332b22] hover:border-[#c99738]/80 rounded-2xl p-5 shadow-2xl transition-all flex flex-col justify-between space-y-5 group"
                >
                  {/* Card Header: Composer Portrait, Name, Lifespan Badge */}
                  <div className="flex items-start justify-between gap-3 border-b border-[#29221b] pb-3.5">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ComposerPortrait
                        composer={composer}
                        size="md"
                        showOrnateBorder={true}
                        className="shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base emoji">{composer.flag}</span>
                          <span className="text-sm font-bold text-[#f5ebd9] truncate font-classical-display">
                            {composer.name}
                          </span>
                        </div>

                        {/* 生没年 (Birth - Death Years) & Current Year Age */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs">
                          <span className="bg-[#292117] text-[#c99738] border border-[#c99738]/40 px-2 py-0.5 rounded font-mono font-bold text-[11px]">
                            生没年: {composer.birthYear}年 〜 {composer.deathYear}年（享年{lifespan}歳）
                          </span>
                          <span className="bg-[#1f1a14] text-[#bdb1a1] px-2 py-0.5 rounded font-mono text-[11px]">
                            {currentYear}年当時は{ageInYear}歳
                          </span>
                        </div>

                        {/* Birthplace & Deathplace */}
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-[#b5aa9b]">
                          {composer.birthPlace && (
                            <span>誕生地: <strong className="text-[#d1c6b6]">{composer.birthPlace}</strong></span>
                          )}
                          {composer.deathPlace && (
                            <span>· 没地: <strong className="text-[#d1c6b6]">{composer.deathPlace}</strong></span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Audio Play Button (if work available) */}
                    {work && hasAudio(work) && (
                      <button
                        onClick={() => playTrack(work, composer)}
                        className={`w-10 h-10 rounded-full flex items-center justify-center font-bold shadow-lg transition-all shrink-0 ${
                          isCurrentPlaying
                            ? 'bg-white text-black scale-105 ring-2 ring-[#c99738]'
                            : 'bg-[#c99738] text-black hover:bg-[#dbaa44] hover:scale-105'
                        }`}
                        title={isCurrentPlaying ? '一時停止' : '録音を聴く'}
                      >
                        {isCurrentPlaying ? (
                          <Pause className="w-5 h-5 fill-current" />
                        ) : (
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* 1. 生誕・生い立ちのエピソード (どのように生まれたか) */}
                  <div className="bg-[#13110e] border border-[#2d251c] rounded-xl p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#86efac]">
                      <span>🌱</span>
                      <span>生誕・生い立ちのエピソード（どのように生まれたか）</span>
                    </div>
                    <p className="text-xs text-[#d1c6b6] leading-relaxed">
                      {composer.birthEpisode || `${composer.birthYear}年、${composer.birthPlace || composer.country}にて誕生。幼少期より類稀なる音楽的才能を開花させた。`}
                    </p>
                  </div>

                  {/* 2. 最期・逝去のエピソード (どのように亡くなったか) */}
                  <div className="bg-[#13110e] border border-[#2d251c] rounded-xl p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#fbcfe8]">
                      <span>🕯️</span>
                      <span>最期・逝去のエピソード（どのように亡くなったか）</span>
                    </div>
                    <p className="text-xs text-[#d1c6b6] leading-relaxed">
                      {composer.deathEpisode || `${composer.deathYear}年、${composer.deathPlace || composer.country}にて${lifespan}歳で永眠。その音楽的遺産は後世に大きな影響を与え続けている。`}
                    </p>
                  </div>

                  {/* 3. 作曲・滞在エピソード ({currentYear}年) */}
                  {work && (
                    <div className="bg-[#15120e] border border-[#382d20] rounded-xl p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#c99738] flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>当時の作曲・活動エピソード</span>
                        </span>
                        <span className="text-[11px] font-mono text-[#c99738] bg-[#292015] px-2 py-0.5 rounded">
                          {work.year}年 作曲 · 📍 {cityNameJa}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white mt-1">
                        『{work.title}』
                      </h4>
                      <p className="text-xs text-[#d1c6b6] leading-relaxed">
                        {work.description}
                      </p>
                      {cityStay?.notableEvent && (
                        <p className="text-[11px] text-[#b5aa9b] border-t border-[#261f17] pt-1.5 mt-1 italic">
                          💡 当時の滞在背景: {cityStay.notableEvent}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Card Bottom: 作曲者の紹介は別ボタンで飛ぶようにして */}
                  <div className="pt-2 border-t border-[#29221b] flex items-center justify-end">
                    <button
                      onClick={() => onSelectComposer(composer.id, currentYear)}
                      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#241e18] hover:bg-[#332b22] border border-[#c99738]/60 text-[#c99738] hover:text-[#f5ebd9] text-xs font-bold transition-all shadow-md group/btn"
                    >
                      <UserCheck className="w-4 h-4 text-[#c99738]" />
                      <span>作曲家「{composer.shortName}」の全プロフィール・名鑑を見る</span>
                      <ChevronRight className="w-4 h-4 text-[#c99738] group-hover/btn:translate-x-0.5 transition-transform" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-[#181512] border border-[#2e2820] rounded-2xl p-12 text-center space-y-3">
            <p className="text-sm text-[#b5aa9b]">
              {currentYear}年において存命の対象作曲家は登録されていません。
            </p>
            <button
              onClick={() => setSelectedComposerId(null)}
              className="px-4 py-2 rounded-lg bg-[#c99738] text-black font-bold text-xs"
            >
              すべての作品エピソードを表示
            </button>
          </div>
        )}
          </div>
        </div>
      )}
    </div>
  );
};
