/**
 * 「物語がある曲の一覧」（src/data/workStoryIds.ts）を作り直す。
 * 名曲の物語を足したら `npm run gen` を実行する（npm run check が、一覧が古いと知らせる）。
 * 一覧だけを別にしておくのは、物語の本文（大きい）を最初の表示で読み込まないため。
 */
import fs from 'node:fs';
import { WORK_STORIES } from '../src/data/workStories';

const ids = Object.keys(WORK_STORIES).sort();
const body =
  '/** 名曲の物語がある作品の id。scripts/gen-work-story-ids.ts が作る（手で書き換えない） */\n' +
  `export const WORK_STORY_IDS = new Set<string>(${JSON.stringify(ids, null, 2).replace(/"/g, "'")});\n\n` +
  '/** その曲に物語があるか（本文を読み込まずに分かる） */\n' +
  'export const hasWorkStory = (workId: string) => WORK_STORY_IDS.has(workId);\n';
fs.writeFileSync('src/data/workStoryIds.ts', body);
console.log(`workStoryIds.ts: ${ids.length} 曲`);
