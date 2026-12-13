import React, { Suspense, lazy } from 'react';
import { hasWorkStory } from '../data/workStoryIds';
import { Composer } from '../types';
import { getEraById } from '../data/eras';
import { ComposerPortrait } from './ComposerPortrait';
import { getComposerEvents } from '../data/chronicle';
import { KIND_LABEL } from './eventStyles';
import { getWorkTrivia, COMPOSER_TRIVIA } from '../data/trivia';
import { ComposerYearSnapshot } from './ComposerYearSnapshot';
import { useAudio } from '../context/AudioContext';
import { WorkModal } from './WorkModal';
import { useBackClose, showToast } from '../utils/backStack';
import { copyShareUrl } from '../utils/urlState';
import { hasAudio } from '../utils/hasAudio';
import { formatDuration, getRecording } from '../utils/recordings';
import { LinkedText } from './LinkedText';
import { Composition } from '../types';

// 人生の物語（地図の国境データが大きいので、開いたときに読み込む）
const loadStoryModal = () => import('./StoryModal');
const StoryModal = lazy(() => loadStoryModal().then(m => ({ default: m.StoryModal })));
/** 詳細を開いたら、物語の画面を先に読み込んでおく（「物語を読む」を押したときにすぐ開くように） */
const usePrefetchStory = () =>
  React.useEffect(() => {
    const t = window.setTimeout(loadStoryModal, 600);
    return () => window.clearTimeout(t);
  }, []);
import {
  X,
  Play,
  Pause,
  MapPin,
  Calendar,
  Sparkles,
  Award,
  BookOpen,
  Music,
  Users,
  Link2
} from 'lucide-react';

interface ComposerModalProps {
  composer: Composer | null;
  /** 年表の中心年・地図の年など、開いたときに見ていた年（なければ null） */
  year?: number | null;
  onClose: () => void;
  onSelectComposer: (composerId: string, year?: number) => void;
}

export const ComposerModal: React.FC<ComposerModalProps> = ({
  composer,
  year = null,
  onClose,
  onSelectComposer
}) => {
  const { playTrack, currentTrack, isPlaying, togglePlay } = useAudio();
  const [openWork, setOpenWork] = React.useState<Composition | null>(null);
  const [storyOpen, setStoryOpen] = React.useState(false);
  useBackClose(!!composer, onClose);
  usePrefetchStory();

  if (!composer) return null;

  const era = getEraById(composer.era);
  const age = composer.deathYear - composer.birthYear;
  const lifeEvents = getComposerEvents(composer.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      style={{ paddingBottom: 'calc(var(--player-h, 0px) + 0.75rem)' }}
    >
      <div
        className="relative w-full max-w-4xl max-h-[90vh] bg-[#161412] border border-[#383127] rounded-xl shadow-2xl overflow-hidden flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Top Header / Close */}
        <div className="px-6 py-4 bg-[#1f1a15] border-b border-[#30281f] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: era.color }}
            />
            <span className="text-xs font-semibold" style={{ color: era.accentColor }}>
              {era.name} ({era.startYear}〜{era.endYear})
            </span>
          </div>

          <div className="flex items-center gap-1">
            {/* この人物のページを開けるアドレスをコピーする（共有用） */}
            <button
              onClick={async () => {
                const ok = await copyShareUrl();
                showToast(ok ? 'この人物へのリンクをコピーしました' : 'コピーできませんでした');
              }}
              className="px-2 py-1.5 flex items-center gap-1 text-xs text-[#b5aa9b] hover:text-[#f5ebd9] hover:bg-[#2b241c] rounded-lg transition-colors"
              title="この人物へのリンクをコピー"
            >
              <Link2 className="w-4 h-4" />
              <span className="hidden sm:inline">リンクをコピー</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-[#b5aa9b] hover:text-[#f5ebd9] hover:bg-[#2b241c] rounded-lg transition-colors"
              title="閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Content */}
        <div className="overflow-y-auto p-6 md:p-8 space-y-8">
          {/* Hero Section: Portrait & Identity */}
          <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-center md:items-start pb-6 border-b border-[#29221a]">
            {/* Portrait with classical ornate medallion */}
            <div className="shrink-0 flex flex-col items-center">
              <ComposerPortrait
                composer={composer}
                size="xl"
                showOrnateBorder={true}
                className="shadow-2xl ring-4 ring-[#c99738]/40"
              />
            </div>

            {/* Name, Bio highlights */}
            <div className="flex-1 text-center md:text-left min-w-0">
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
                <span className="text-xl emoji">{composer.flag}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-[#241f19] text-[#c99738] font-mono">
                  {composer.country}
                </span>
                <span className="text-xs text-[#b5aa9b] font-mono tabular-nums">
                  {composer.birthYear}年 - {composer.deathYear}年（享年{age}歳）
                </span>
              </div>

              <h2
                className="text-2xl md:text-3xl font-classical-display font-bold text-[#f5ebd9] mt-2"
                style={{ wordBreak: 'keep-all', overflowWrap: 'anywhere' }}
              >
                {composer.name.split('・').map((part, i, arr) => (
                  <React.Fragment key={i}>
                    {part}
                    {i < arr.length - 1 && (
                      <>
                        ・<wbr />
                      </>
                    )}
                  </React.Fragment>
                ))}
              </h2>
              <p className="text-sm font-serif italic text-[#c99738] tracking-wider mt-0.5">
                {composer.originalName}
              </p>

              {/* 人生の物語：章ごとに人生を語り、地図で足どりを追う */}
              <button
                onClick={() => setStoryOpen(true)}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-gradient-to-r from-[#c99738] to-[#e6b95c] text-[#161412] font-bold text-sm shadow-lg hover:brightness-110 active:scale-95"
              >
                <BookOpen className="w-4 h-4" />
                人生を物語で読む
                <span className="text-[10px] font-normal opacity-80">地図・読み上げつき</span>
              </button>

              {composer.historicalQuote && (
                <blockquote className="mt-4 p-3 rounded bg-[#1f1a15] border-l-2 border-[#c99738] text-xs md:text-sm font-serif italic text-[#d6cdbd] leading-relaxed text-left">
                  {composer.historicalQuote}
                </blockquote>
              )}

              {/* Key Traits Badges */}
              <div className="mt-4 flex flex-wrap gap-2 justify-center md:justify-start">
                {composer.keyFeatures.map((feat, idx) => (
                  <span
                    key={idx}
                    className="text-xs px-2.5 py-1 rounded bg-[#241f19] border border-[#383025] text-[#e8dec8] flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3 h-3 text-[#c99738]" />
                    <span><LinkedText text={feat} exclude={[`composer:${composer.id}`]} /></span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Section: 開いたときに見ていた年の様子（どこで何をしていたか） */}
          {year !== null && (
            <div className="rounded-xl bg-[#1b1611] border border-[#c99738]/50 p-4 space-y-3">
              <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#c99738]" />
                <span>{year}年の{composer.shortName}</span>
                {year >= composer.birthYear && year <= composer.deathYear && (
                  <span className="text-xs font-normal text-[#a3978a]">（{year - composer.birthYear}歳）</span>
                )}
              </h3>
              {year < composer.birthYear ? (
                <p className="text-sm text-[#d6cdbd]">
                  この年は、まだ生まれていません（誕生は{composer.birthYear}年）。
                </p>
              ) : year > composer.deathYear ? (
                <p className="text-sm text-[#d6cdbd]">
                  この年には、すでに亡くなっています（没年は{composer.deathYear}年）。
                </p>
              ) : (
                <ComposerYearSnapshot composer={composer} year={year} />
              )}
            </div>
          )}

          {/* Section: Representative Works & Interactive Player */}
          <div className="space-y-4">
            <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
              <Music className="w-4 h-4 text-[#c99738]" />
              <span>代表曲・主要作品</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {composer.works.map(work => {
                const isCurrent = currentTrack?.work.id === work.id;
                return (
                  <div
                    key={work.id}
                    onClick={() => setOpenWork(work)}
                    className={`p-4 rounded-lg border transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-[#241f19] border-[#c99738] ring-1 ring-[#c99738]'
                        : 'bg-[#1b1713] border-[#2e261e] hover:border-[#473c2f]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded bg-[#141210] text-[#c99738] font-semibold">
                          {work.genreJa} · {work.year}年
                        </span>
                        {hasWorkStory(work.id) && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[#c99738] text-[#161412] font-bold">📖 物語あり</span>
                        )}
                        <h4 className="text-[15px] font-classical-display font-bold text-[#f5ebd9] mt-1.5 leading-snug">
                          {work.title}
                        </h4>
                        <p className="text-[11px] font-serif italic text-[#a3978a] truncate">
                          {work.originalTitle}
                        </p>
                      </div>

                      {/* 録音があれば「聴く」ボタン、なければ作曲年 */}
                      {hasAudio(work) ? (
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            playTrack(work, composer);
                          }}
                          className={`shrink-0 flex items-center gap-1.5 pl-2 pr-2.5 py-1.5 rounded-full text-xs font-bold shadow ${
                            isCurrent && isPlaying
                              ? 'bg-white text-black ring-2 ring-[#c99738]'
                              : 'bg-[#c99738] text-black hover:bg-[#dbaa44]'
                          }`}
                          aria-label={isCurrent && isPlaying ? `${work.title}を一時停止` : `${work.title}を聴く`}
                        >
                          {isCurrent && isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                          <span className="font-mono">{formatDuration(getRecording(work.id)!.dur)}</span>
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded bg-[#241e19] border border-[#c99738]/40 text-[#c99738] font-mono font-bold text-xs shrink-0">
                          {work.year}年 作曲
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#a39888] mt-3 leading-relaxed">
                      <LinkedText text={work.description} exclude={[`composer:${composer.id}`]} />
                    </p>
                    {getWorkTrivia(composer.id, work) && (
                      <p className="mt-2 rounded bg-[#241e17] border border-[#3a2f20] px-2.5 py-2 text-[12px] leading-relaxed text-[#d9cfbd]">
                        <span className="font-bold text-[#e6b95c] mr-1">蘊蓄</span>
                        {getWorkTrivia(composer.id, work)}
                      </p>
                    )}

                    <button
                      onClick={e => {
                        e.stopPropagation();
                        setOpenWork(work);
                      }}
                      className="mt-3 w-full py-1.5 rounded bg-[#241e17] hover:bg-[#2f261c] border border-[#c99738]/40 text-[12px] font-bold text-[#e6b95c]"
                    >
                      解説・聴きどころを見る
                    </button>
                    <div className="mt-3 pt-2 border-t border-[#262019] flex items-center justify-between text-[11px] text-[#a3978a]">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#c99738]" />
                        <span>作曲地: {work.city}</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#c99738]">
                        ジャンル: {work.genreJa}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section: 蘊蓄 */}
          {COMPOSER_TRIVIA[composer.id] && (
            <div className="space-y-3">
              <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
                <span className="text-[#c99738]">✦</span>
                <span>もっと知る（蘊蓄）</span>
              </h3>
              <ul className="space-y-2">
                {COMPOSER_TRIVIA[composer.id].map(t => (
                  <li key={t} className="rounded-lg bg-[#1b1713] border border-[#2e261e] px-3 py-2 text-[13px] leading-relaxed text-[#d9cfbd]">
                    <LinkedText text={t} exclude={[`composer:${composer.id}`]} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Section: 年ごとの主要作品とエピソード */}
          <div className="space-y-4">
            <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#c99738]" />
              <span>年ごとの作品とエピソード</span>
              <span className="text-xs font-normal text-[#a3978a]">（{lifeEvents.length}件）</span>
            </h3>
            <ol className="relative ml-2 border-l border-[#3a2f20] space-y-4">
              {lifeEvents.map(ev => {
                const badge = KIND_LABEL[ev.kind];
                return (
                  <li key={ev.id} className="relative pl-5">
                    <span className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#c99738] ring-4 ring-[#161412]" />
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-[#e6b95c]">{ev.year}年</span>
                      {ev.kind !== 'birth' && (
                        <span className="text-[#a3978a]">{ev.year - composer.birthYear}歳</span>
                      )}
                      <span className={`px-1.5 py-0.5 rounded border text-[11px] font-bold whitespace-nowrap ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#f5ebd9] mt-1 leading-snug">{ev.title}</div>
                    {ev.text && <p className="text-xs text-[#b5aa9b] mt-0.5 leading-relaxed"><LinkedText text={ev.text} exclude={[`composer:${composer.id}`]} /></p>}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Section: Detailed Biography (経歴) */}
          <div className="space-y-3">
            <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#c99738]" />
              <span>生涯と経歴</span>
            </h3>
            <p className="font-reading text-[15px] text-[#ddd4c6] whitespace-pre-line p-4 md:p-5 rounded-lg bg-[#191612] border border-[#2b241c]">
              <LinkedText text={composer.biography} exclude={[`composer:${composer.id}`]} />
            </p>
          </div>

          {/* Section: Musical Style & Innovation (音楽的特徴) */}
          <div className="space-y-3">
            <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#c99738]" />
              <span>音楽的特徴と革新性</span>
            </h3>
            <div className="p-4 rounded-lg bg-[#191612] border border-[#2b241c]">
              <p className="text-sm text-[#d4cbbe] leading-relaxed">
                <LinkedText text={composer.musicalStyle} exclude={[`composer:${composer.id}`]} />
              </p>
            </div>
          </div>

          {/* Section: European Journey & City Stays (活動拠点と都市) */}
          <div className="space-y-3">
            <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#c99738]" />
              <span>主な活動拠点と都市（ヨーロッパ音楽史）</span>
            </h3>
            <div className="space-y-2">
              {composer.cities.map((city, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-[#191612] border border-[#2b241c] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <span className="text-xs font-bold text-[#f5ebd9] flex items-center gap-1.5">
                      <span className="text-[#c99738]">{city.cityNameJa}</span>
                      <span className="text-[#b5aa9b] font-normal">({city.country})</span>
                      <span className="text-[11px] font-mono text-[#a3978a]">
                        {city.startYear}〜{city.endYear}年
                      </span>
                    </span>
                    <p className="text-xs text-[#a39888] mt-1">{city.notableEvent}</p>
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded bg-[#241f19] text-[#c99738] self-start sm:self-auto shrink-0 font-medium">
                    {city.role}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Section: Contemporaries (同時代の音楽家たち) */}
          {composer.contemporaries.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-classical-display font-bold text-[#f5ebd9] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#c99738]" />
                <span>同時代の作曲家・交流</span>
              </h3>
              <div className="flex flex-wrap gap-2">
                {composer.contemporaries.map((name, idx) => {
                  return (
                    <span
                      key={idx}
                      className="px-3 py-1.5 rounded-full bg-[#221c17] border border-[#332a20] text-xs text-[#e8dec8]"
                    >
                      {name}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
      {openWork && <WorkModal work={openWork} composer={composer} onClose={() => setOpenWork(null)} />}
      {storyOpen && (
        <Suspense fallback={null}>
          <StoryModal composer={composer} onClose={() => setStoryOpen(false)} />
        </Suspense>
      )}
    </div>
  );
};
