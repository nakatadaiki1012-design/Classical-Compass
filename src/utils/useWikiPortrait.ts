import { useEffect, useState } from 'react';
import { Composer } from '../types';

/**
 * 肖像画の画像ファイルを持っていない作曲家のために、ウィキペディアの
 * 記事の代表画像（多くは著作権切れの肖像画）を、表示するときに取ってくる。
 * 一度取れたものは端末に覚えておくので、2回目以降は通信しない。
 */
const CACHE_KEY = 'cc-wiki-portraits-v2';
const memory = new Map<string, string>(); // 値が '' なら「画像なし」
const pending = new Map<string, Promise<string>>();

// 端末に覚えた結果は、最初に一度だけ読んで手元に置く（写真ごとに毎回読み直すと重い）
let storeCache: Record<string, string> | null = null;
const loadStore = (): Record<string, string> => {
  if (storeCache) return storeCache;
  try {
    storeCache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    storeCache = {};
  }
  return storeCache!;
};

const saveStore = (key: string, url: string) => {
  const store = loadStore();
  store[key] = url;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(store));
  } catch {
    /* 保存できなくても表示には影響しない */
  }
};

/** ウィキペディア（言語ごと）で、記事の代表画像（サムネイル）のURLを探す */
const lookup = async (lang: 'en' | 'ja', title: string): Promise<string> => {
  const api =
    `https://${lang}.wikipedia.org/w/api.php?action=query&prop=pageimages&piprop=thumbnail&pithumbsize=400` +
    `&redirects=1&format=json&origin=*&titles=${encodeURIComponent(title)}`;
  try {
    const r = await fetch(api);
    if (!r.ok) return '';
    const j = await r.json();
    const pages = Object.values(j?.query?.pages || {}) as { thumbnail?: { source?: string } }[];
    return pages.find(p => p.thumbnail?.source)?.thumbnail?.source || '';
  } catch {
    return '';
  }
};

/** 英語版 → 日本語版の順に探す（日本の作曲家などは日本語版に画像があることが多い） */
const fetchPortrait = (key: string): Promise<string> => {
  const found = pending.get(key);
  if (found) return found;
  const [en, ja] = key.split('|');
  const p = (async () => {
    let url = en ? await lookup('en', en) : '';
    if (!url && ja) url = await lookup('ja', ja);
    memory.set(key, url);
    if (url) saveStore(key, url);
    return url;
  })();
  pending.set(key, p);
  return p;
};

/** ウィキペディアの記事（英語名|日本語名）の代表画像のURL（まだ・取れない場合は ''） */
export function useWikiImage(key: string): string {
  const [url, setUrl] = useState<string>(() => (key ? memory.get(key) ?? loadStore()[key] ?? '' : ''));

  useEffect(() => {
    if (!key) {
      setUrl('');
      return;
    }
    let alive = true;
    const known = memory.get(key) ?? loadStore()[key];
    if (known) {
      setUrl(known);
      return;
    }
    fetchPortrait(key).then(u => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [key]);

  return url;
}

/** 画像ファイルがない作曲家の肖像画のURL */
export function useWikiPortrait(composer: Composer): string {
  return useWikiImage(composer.portraitUrl ? '' : `${composer.originalName}|${composer.name.replace(/\s/g, '')}`);
}
