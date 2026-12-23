/**
 * Offline download manager.
 *
 *  - A sequential queue (persisted in preferences) downloads chapters into the app sandbox
 *    so they can be read without network.
 *  - Every finished chapter is also exported as numbered images into the HarmonyOS public
 *    Download folder (`Download/<bundleName>/comics/<title>/<chapter>/001.jpg ...`).
 */
import * as db from './db';
import { KEY, getString, setString } from './prefs';
import {
  deleteDownload,
  downloadChapter,
  downloadedPageCount,
  isChapterDownloaded,
  readDownloadedPage,
} from './page_service';
import { DownloadProgress } from './page_service';
import { writeBytesToDownloads } from './public_storage';
import { chapterExportRelDir, detectImageExtension, pageFileName } from '../core/download_naming';
import {
  QueueItem,
  QueueSnapshot,
  clearFinished,
  emptySnapshot,
  enqueueItem,
  findItem,
  markDone,
  markFailed,
  markProgress,
  markRunning,
  nextQueued,
  parseSnapshot,
  removeItem,
  serializeSnapshot,
  setExported,
  setPaused,
} from '../core/download_queue';

let snap: QueueSnapshot = emptySnapshot();
let loaded: boolean = false;
let pumping: boolean = false;

function ensureLoaded(): void {
  if (!loaded) {
    snap = parseSnapshot(getString(KEY.downloadQueue, ''));
    loaded = true;
  }
}

function persist(): void {
  setString(KEY.downloadQueue, serializeSnapshot(snap));
}

function setSnap(next: QueueSnapshot): void {
  snap = next;
  persist();
}

/** Current queue snapshot (never null). */
export function queueSnapshot(): QueueSnapshot {
  ensureLoaded();
  return snap;
}

export function pauseQueue(): void {
  ensureLoaded();
  setSnap(setPaused(snap, true));
}

export function resumeQueue(): void {
  ensureLoaded();
  setSnap(setPaused(snap, false));
  pumpQueue().catch(() => {
    // individual failures are recorded per item
  });
}

export function clearQueueFinished(): void {
  ensureLoaded();
  setSnap(clearFinished(snap));
}

export function removeQueueItem(chapterId: number): void {
  ensureLoaded();
  setSnap(removeItem(snap, chapterId));
}

/* ------------------------------------------------------------------ */
/* Exported path ledger (chapterId -> public Download path)            */
/* ------------------------------------------------------------------ */

function exportedMap(): Record<string, string> {
  const raw = getString(KEY.downloadsExported, '');
  if (raw === '') {
    return {};
  }
  try {
    return JSON.parse(raw) as Record<string, string>;
  } catch (e) {
    return {};
  }
}

function rememberExport(chapterId: number, path: string): void {
  const m = exportedMap();
  m[String(chapterId)] = path;
  setString(KEY.downloadsExported, JSON.stringify(m));
}

function forgetExport(chapterId: number): void {
  const m = exportedMap();
  const drop = String(chapterId);
  const out: Record<string, string> = {};
  const keys = Object.keys(m);
  let changed = false;
  for (let i = 0; i < keys.length; i++) {
    if (keys[i] === drop) {
      changed = true;
      continue;
    }
    out[keys[i]] = m[keys[i]];
  }
  if (changed) {
    setString(KEY.downloadsExported, JSON.stringify(out));
  }
}

/** Public Download path of the last exported page, '' when the chapter was never exported. */
export function exportedPathOf(chapterId: number): string {
  const m = exportedMap();
  const p = m[String(chapterId)];
  return p === undefined ? '' : p;
}

/** Folder (in the user-visible Download tree) holding the exported images of a chapter. */
export function exportedDirOf(chapterId: number): string {
  const p = exportedPathOf(chapterId);
  if (p === '') {
    return '';
  }
  const slash = p.lastIndexOf('/');
  return slash > 0 ? p.substring(0, slash) : p;
}

/* ------------------------------------------------------------------ */
/* Export to system Download folder                                    */
/* ------------------------------------------------------------------ */

/**
 * Copies every offline page of a downloaded chapter into
 * `<Download>/<bundleName>/comics/<title>/<chapter>/NNN.<ext>`.
 * Returns the full path of the last written file.
 */
export async function exportChapterToDownloads(mangaId: number, chapterId: number): Promise<string> {
  const manga = await db.getManga(mangaId);
  const ch = await db.getChapter(chapterId);
  if (manga === null || ch === null) {
    throw new Error('漫画或章节不存在');
  }
  const total = downloadedPageCount(mangaId, chapterId);
  if (total <= 0) {
    throw new Error('该章节还没有离线下载，无法导出');
  }
  const relDir = chapterExportRelDir(manga.title, ch.name);
  let last = '';
  for (let i = 0; i < total; i++) {
    const bytes = readDownloadedPage(mangaId, chapterId, i);
    const name = pageFileName(i, detectImageExtension(bytes));
    last = await writeBytesToDownloads(relDir + '/' + name, bytes);
  }
  rememberExport(chapterId, last);
  const existing = findItem(snap, chapterId);
  if (existing !== null) {
    snap = setExported(snap, chapterId, last);
    persist();
  }
  return last;
}

/* ------------------------------------------------------------------ */
/* Downloads                                                           */
/* ------------------------------------------------------------------ */

export interface DownloadOutcome {
  pages: number;
  exportedPath: string;
  exportError: string;
}

/** Downloads one chapter now (sandbox + system Download folder). */
export async function downloadNow(
  mangaId: number,
  chapterId: number,
  onProgress?: (p: DownloadProgress) => void,
): Promise<DownloadOutcome> {
  let pages = 0;
  if (isChapterDownloaded(mangaId, chapterId)) {
    pages = downloadedPageCount(mangaId, chapterId);
  } else {
    pages = await downloadChapter(mangaId, chapterId, onProgress);
  }
  let exportedPath = '';
  let exportError = '';
  try {
    exportedPath = await exportChapterToDownloads(mangaId, chapterId);
  } catch (e) {
    exportError = (e as Error).message;
  }
  return { pages: pages, exportedPath: exportedPath, exportError: exportError };
}

export interface ChapterToDownload {
  chapterId: number;
  chapterName: string;
}

/** Adds chapters to the persistent queue and starts downloading; returns how many were queued. */
export function enqueueChapters(mangaId: number, title: string, list: ChapterToDownload[]): number {
  ensureLoaded();
  let added = 0;
  for (let i = 0; i < list.length; i++) {
    const it: QueueItem = {
      chapterId: list[i].chapterId,
      mangaId: mangaId,
      title: title,
      chapterName: list[i].chapterName,
      status: 'queued',
      progress: '',
      error: '',
      exportedPath: exportedPathOf(list[i].chapterId),
    };
    const next = enqueueItem(snap, it);
    if (next !== snap) {
      added++;
      snap = next;
    }
  }
  setSnap(setPaused(snap, false));
  pumpQueue().catch(() => {
    // individual failures are recorded per item
  });
  return added;
}

/** Sequentially processes queued chapters until the queue is empty or paused. */
export async function pumpQueue(): Promise<void> {
  ensureLoaded();
  if (pumping) {
    return;
  }
  pumping = true;
  try {
    while (!snap.paused) {
      const next = nextQueued(snap);
      if (next === null) {
        break;
      }
      const chapterId = next.chapterId;
      const mangaId = next.mangaId;
      snap = markRunning(snap, chapterId);
      persist();
      try {
        if (!isChapterDownloaded(mangaId, chapterId)) {
          await downloadChapter(mangaId, chapterId, (p: DownloadProgress) => {
            snap = markProgress(snap, chapterId, String(p.done) + '/' + String(p.total));
          });
        }
        let exported = exportedPathOf(chapterId);
        if (exported === '') {
          try {
            exported = await exportChapterToDownloads(mangaId, chapterId);
          } catch (e) {
            exported = '';
          }
        }
        snap = markDone(snap, chapterId, exported);
        persist();
      } catch (e) {
        snap = markFailed(snap, chapterId, (e as Error).message);
        persist();
      }
    }
  } finally {
    snap = { items: snap.items, paused: snap.paused, running: false };
    pumping = false;
    persist();
  }
}

/** Removes the sandbox copy of a downloaded chapter (exported files in Download stay untouched). */
export async function removeDownload(mangaId: number, chapterId: number): Promise<void> {
  await deleteDownload(mangaId, chapterId);
  forgetExport(chapterId);
  ensureLoaded();
  const hasItem = findItem(snap, chapterId) !== null;
  if (hasItem) {
    setSnap(removeItem(snap, chapterId));
  }
}

/** Human readable status line for the "下载队列" entry on the More page. */
export function describeQueue(snapshot: QueueSnapshot): string {
  let queued = 0;
  let running = 0;
  let runningText = '';
  let done = 0;
  let failed = 0;
  for (let i = 0; i < snapshot.items.length; i++) {
    const it = snapshot.items[i];
    if (it.status === 'queued') {
      queued++;
    } else if (it.status === 'running') {
      running++;
      runningText = it.progress;
    } else if (it.status === 'done') {
      done++;
    } else if (it.status === 'failed') {
      failed++;
    }
  }
  const left = queued + running;
  if (running > 0) {
    return '正在下载' + (runningText === '' ? '' : ' ' + runningText) + ' · 剩余 ' + String(left) + ' 章';
  }
  if (queued > 0) {
    return (snapshot.paused ? '已暂停' : '等待中') + ' · 剩余 ' + String(queued) + ' 章';
  }
  if (failed > 0) {
    return '已完成 ' + String(done) + ' 章 · 失败 ' + String(failed) + ' 章';
  }
  if (done > 0) {
    return '已完成 ' + String(done) + ' 章';
  }
  return '空闲';
}
