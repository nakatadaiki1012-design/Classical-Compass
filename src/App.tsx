/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback, useEffect, Suspense, lazy } from 'react';
import { ViewMode } from './types';
import { COMPOSERS, getComposerById } from './data/composers';
import { AudioProvider, useAudio } from './context/AudioContext';
import { Header } from './components/Header';
import { readUrlState, writeUrlState, getUrlState, onExternalUrlChange } from './utils/urlState';
import { ErrorBoundary } from './components/ErrorBoundary';

// 画面ごとにプログラムを分けて読み込む（最初に開くときの待ち時間を短くする）
const TimelineView = lazy(() => import('./components/TimelineView').then(m => ({ default: m.TimelineView })));
const EuropeMapView = lazy(() => import('./components/EuropeMapView').then(m => ({ default: m.EuropeMapView })));
const CatalogView = lazy(() => import('./components/CatalogView').then(m => ({ default: m.CatalogView })));
const PeriodsView = lazy(() => import('./components/PeriodsView').then(m => ({ default: m.PeriodsView })));

/** 画面の読み込み中に出す表示 */
const ViewLoading = () => (
  <div className="flex-1 flex items-center justify-center text-sm text-[#a3978a]">読み込み中…</div>
);

// 開いたときのアドレス（#view=map&year=1787&composer=mozart など）から、最初の場面を決める
const initialUrl = readUrlState();
import { setComposerOpener, useWikiState } from './utils/wikiStore';

// 人物の詳細と用語集は、開いたときに読み込む（最初の表示を軽くする）。
// 画面が落ち着いたら先に読み込んでおくので、タップしたときはすぐ開く。
const loadComposerModal = () => import('./components/ComposerModal');
const loadWikiPanel = () => import('./components/WikiPanel');
const ComposerModal = lazy(() => loadComposerModal().then(m => ({ default: m.ComposerModal })));
const WikiPanel = lazy(() => loadWikiPanel().then(m => ({ default: m.WikiPanel })));
const prefetchLater = () => {
  const idle = (cb: () => void) =>
    'requestIdleCallback' in window ? (window as unknown as { requestIdleCallback: (f: () => void, o?: object) => void }).requestIdleCallback(cb, { timeout: 8000 }) : setTimeout(cb, 4000);
  // 物語の画面（大きい）はここでは読まない。読むと少しの間スマホが重くなるので、人物の詳細を開いたときに先読みする
  idle(() => {
    loadComposerModal();
    loadWikiPanel();
  });
};
/** 用語集は開いているときだけ置く */
const WikiGate: React.FC = () => {
  const { open } = useWikiState();
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <WikiPanel />
    </Suspense>
  );
};
import { pushBack, useBackClose } from './utils/backStack';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { hasAudio } from './utils/hasAudio';
import { useJapanLevel } from './utils/japanMode';
import { useWorldMode } from './utils/worldMode';

function ClassicalAppContent() {
  useEffect(prefetchLater, []);
  const [currentView, setCurrentView] = useState<ViewMode>(initialUrl.view ?? 'timeline');
  const [selectedComposerId, setSelectedComposerId] = useState<string | null>(
    initialUrl.composer && getComposerById(initialUrl.composer) ? initialUrl.composer : null
  );
  // 人物詳細を開いたときの「いま見ていた年」（年表の中心年・地図の年）。なければ null
  const [modalYear, setModalYear] = useState<number | null>(initialUrl.year ?? null);
  // 年表⇄地図を切り替えたとき、見ていた年を引き継ぐ（年はアドレスに書いてあるので、そこから読む）
  const [viewYear, setViewYear] = useState<number | undefined>(initialUrl.year);
  // 同じタブで別のリンクを開いたときに画面を作り直すための番号
  const [navSeq, setNavSeq] = useState(0);
  const { playTrack } = useAudio();
  // 「日本音楽史」オプションを切り替えたら、画面を作り直して表示を入れ替える
  const japanMode = useJapanLevel();
  const worldMode = useWorldMode();
  const modeKey = `${japanMode}-${worldMode}-${navSeq}`;

  const handleSelectComposer = useCallback((composerId: string, year?: number) => {
    setSelectedComposerId(composerId);
    setModalYear(year ?? null);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedComposerId(null);
  }, []);
  useBackClose(!!selectedComposerId, handleCloseModal);

  // 画面（年表・地図・名鑑・音楽史）を切り替えたら、スマホの戻るボタンで前の画面に戻れるようにする
  const handleViewChange = useCallback(
    (v: ViewMode) => {
      if (v === currentView) return;
      const prev = currentView;
      setViewYear(getUrlState().year);
      setCurrentView(v);
      pushBack(() => setCurrentView(prev));
    },
    [currentView]
  );

  // Pick a random masterpiece across all composers
  const handleRandomPlay = useCallback(() => {
    const allWorks: { work: (typeof COMPOSERS)[0]['works'][0]; composer: (typeof COMPOSERS)[0] }[] = [];
    COMPOSERS.forEach(composer => {
      composer.works.forEach(work => {
        if (hasAudio(work)) allWorks.push({ work, composer });
      });
    });

    if (allWorks.length > 0) {
      const randomIndex = Math.floor(Math.random() * allWorks.length);
      const chosen = allWorks[randomIndex];
      playTrack(chosen.work, chosen.composer);
    }
  }, [playTrack]);

  useEffect(() => {
    setComposerOpener(id => handleSelectComposer(id));
  }, [handleSelectComposer]);

  // いま見ている画面と人物をアドレスに書いておく（コピーして送れば同じ場面が開く）
  useEffect(() => {
    writeUrlState({ view: currentView, composer: selectedComposerId ?? undefined });
  }, [currentView, selectedComposerId]);

  // 同じタブで別のリンク（#view=map&year=…）を開いたら、その場面に切り替える
  useEffect(
    () =>
      onExternalUrlChange(s => {
        setViewYear(s.year);
        setNavSeq(n => n + 1);
        if (s.view) setCurrentView(s.view);
        if (s.composer && getComposerById(s.composer)) {
          setSelectedComposerId(s.composer);
          setModalYear(s.year ?? null);
        } else {
          setSelectedComposerId(null);
        }
      }),
    []
  );

  const selectedComposer = selectedComposerId ? getComposerById(selectedComposerId) || null : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#121110] text-[#f4eee4] selection:bg-[#c99738]/30 selection:text-[#fbf7ee]">
      {/* Top Bar Header */}
      <Header
        currentView={currentView}
        onViewChange={handleViewChange}
        onRandomPlay={handleRandomPlay}
      />

      {/* Main View Area */}
      <main className="flex-1 flex flex-col overflow-hidden relative">
        <ErrorBoundary key={`eb-${currentView}-${modeKey}`}>
        <Suspense fallback={<ViewLoading />}>
          {currentView === 'timeline' && (
            <TimelineView key={`tl-${modeKey}`} onSelectComposer={handleSelectComposer} initialYear={viewYear} />
          )}

          {currentView === 'map' && (
            <EuropeMapView key={`map-${modeKey}`} onSelectComposer={handleSelectComposer} initialYear={viewYear} />
          )}

          {currentView === 'history' && (
            <PeriodsView key={`hist-${modeKey}`} onSelectComposer={handleSelectComposer} />
          )}

          {currentView === 'catalog' && (
            <CatalogView key={`cat-${modeKey}`} onSelectComposer={handleSelectComposer} />
          )}
        </Suspense>
        </ErrorBoundary>
      </main>

      {/* 用語・作曲家・時代のウィキ風ページ（行ったり来たりできる） */}
      <WikiGate />

      {/* 再生プレーヤー（曲を再生したときだけ、画面の下に出る） */}
      <AudioPlayerBar onOpenComposer={id => handleSelectComposer(id)} />

      {/* Composer Full Profile Modal */}
      {selectedComposer && (
        <Suspense fallback={null}>
          <ComposerModal
            composer={selectedComposer}
            year={modalYear}
            onClose={handleCloseModal}
            onSelectComposer={handleSelectComposer}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AudioProvider>
      <ClassicalAppContent />
    </AudioProvider>
  );
}
