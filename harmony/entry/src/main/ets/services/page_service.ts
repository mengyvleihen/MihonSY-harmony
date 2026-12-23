/** Page loading, disk cache and offline chapter downloads. */
import { fileIo } from '@kit.CoreFileKit';
import * as db from './db';
import { httpRequest } from './http_client';
import { cacheDir, filesDir } from './app_context';
import { requireSource } from './library_service';
import { PageInfo } from '../core/models';
import { utf8Decode, utf8Encode } from '../core/pb';

const MAX_CACHE_PAGES_KEEP = 60;

export function ensureDir(path: string): void {
  if (fileIo.accessSync(path)) {
    return;
  }
  const parts = path.split('/');
  let cur = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === '') {
      continue;
    }
    cur += (i === 0 ? '' : '/') + p;
    if (cur === '') {
      continue;
    }
    try {
      if (!fileIo.accessSync(cur)) {
        fileIo.mkdirSync(cur);
      }
    } catch (e) {
      if (!fileIo.accessSync(cur)) {
        throw new Error('无法创建目录：' + cur);
      }
    }
  }
}

export function readBytes(path: string): Uint8Array {
  const stat = fileIo.statSync(path);
  const ab = new ArrayBuffer(stat.size);
  const f = fileIo.openSync(path, fileIo.OpenMode.READ_ONLY);
  try {
    fileIo.readSync(f.fd, ab);
  } finally {
    fileIo.closeSync(f);
  }
  return new Uint8Array(ab);
}

export function writeBytes(path: string, bytes: Uint8Array): void {
  const slash = path.lastIndexOf('/');
  if (slash > 0) {
    ensureDir(path.substring(0, slash));
  }
  const f = fileIo.openSync(path, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
  try {
    let ab: ArrayBuffer;
    if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
      ab = bytes.buffer as ArrayBuffer;
    } else {
      const copy = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) {
        copy[i] = bytes[i];
      }
      ab = copy.buffer;
    }
    fileIo.writeSync(f.fd, ab);
  } finally {
    fileIo.closeSync(f);
  }
}

export function readTextFile(path: string): string {
  if (!fileIo.accessSync(path)) {
    return '';
  }
  return utf8Decode(readBytes(path));
}

export function writeTextFile(path: string, text: string): void {
  writeBytes(path, utf8Encode(text));
}

export function deletePath(path: string): void {
  if (fileIo.accessSync(path)) {
    try {
      fileIo.rmdirSync(path);
    } catch (e) {
      // ignore: not a directory
    }
  }
}

/* ------------------------------------------------------------------ */
/* Paths                                                               */
/* ------------------------------------------------------------------ */

export function chapterKey(mangaId: number, chapterId: number): string {
  return String(mangaId) + '_' + String(chapterId);
}

export function chapterCacheDir(mangaId: number, chapterId: number): string {
  return cacheDir() + '/pages/' + chapterKey(mangaId, chapterId);
}

export function chapterDownloadDir(mangaId: number, chapterId: number): string {
  return filesDir() + '/downloads/' + chapterKey(mangaId, chapterId);
}

function pagesMetaPath(root: string, mangaId: number, chapterId: number): string {
  return root + '/meta_' + chapterKey(mangaId, chapterId) + '.json';
}

function pageFilePath(root: string, mangaId: number, chapterId: number, index: number): string {
  return root + '/p_' + chapterKey(mangaId, chapterId) + '_' + String(index) + '.img';
}

/* ------------------------------------------------------------------ */
/* Page lists                                                          */
/* ------------------------------------------------------------------ */

export interface PageListMeta {
  chapterUrl: string;
  pages: PageInfo[];
  fetchedAt: number;
}

/** Loads the page list of a chapter, caching it for offline reading. */
export async function getChapterPages(mangaId: number, chapterId: number, refresh: boolean): Promise<PageInfo[]> {
  const metaPath = pagesMetaPath(cacheDir() + '/pages', mangaId, chapterId);
  if (!refresh) {
    const cached = readTextFile(metaPath);
    if (cached !== '') {
      try {
        const meta = JSON.parse(cached) as PageListMeta;
        if (meta.pages !== undefined && meta.pages.length > 0) {
          return meta.pages;
        }
      } catch (e) {
        // fall through to network
      }
    }
  }
  const ch = await db.getChapter(chapterId);
  const manga = await db.getManga(mangaId);
  if (ch === null || manga === null) {
    throw new Error('章节不存在');
  }
  const source = await requireSource(manga.sourceId);
  const pages = await source.pages(ch.url);
  const meta: PageListMeta = { chapterUrl: ch.url, pages: pages, fetchedAt: new Date().getTime() };
  writeTextFile(metaPath, JSON.stringify(meta));
  return pages;
}

/* ------------------------------------------------------------------ */
/* Image bytes                                                         */
/* ------------------------------------------------------------------ */

function headersFor(pages: PageInfo[], index: number, fallback: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const keys = Object.keys(fallback);
  for (let i = 0; i < keys.length; i++) {
    out[keys[i]] = fallback[keys[i]];
  }
  if (index >= 0 && index < pages.length) {
    const h = pages[index].headers;
    if (h !== undefined && h !== null) {
      const hk = Object.keys(h);
      for (let i = 0; i < hk.length; i++) {
        out[hk[i]] = h[hk[i]];
      }
    }
  }
  return out;
}

async function fetchImage(url: string, headers: Record<string, string>): Promise<Uint8Array> {
  const resp = await httpRequest(url, { method: 'GET', headers: headers, timeoutMs: 45000 });
  if (resp.status < 200 || resp.status >= 300) {
    throw new Error('图片下载失败 HTTP ' + resp.status);
  }
  return resp.bytes;
}

/**
 * Returns the encoded bytes of one page. Resolution order:
 * offline download → disk cache → network (written back to the cache).
 */
export async function loadPageBytes(mangaId: number, chapterId: number, pages: PageInfo[], index: number, sourceHeaders: Record<string, string>): Promise<Uint8Array> {
  if (index < 0 || index >= pages.length) {
    throw new Error('页码超出范围');
  }
  const offline = pageFilePath(chapterDownloadDir(mangaId, chapterId), mangaId, chapterId, index);
  if (fileIo.accessSync(offline)) {
    return readBytes(offline);
  }
  const cacheRoot = chapterCacheDir(mangaId, chapterId);
  const cached = pageFilePath(cacheRoot, mangaId, chapterId, index);
  if (fileIo.accessSync(cached)) {
    try {
      return readBytes(cached);
    } catch (e) {
      // corrupted cache entry: re-download below
    }
  }
  const bytes = await fetchImage(pages[index].imageUrl, headersFor(pages, index, sourceHeaders));
  try {
    writeBytes(cached, bytes);
  } catch (e) {
    // cache write failure must not break reading
  }
  return bytes;
}

/** Fetches a page into the memory cache used by the reader's preload logic. */
export async function prefetchPage(
  mangaId: number,
  chapterId: number,
  pages: PageInfo[],
  index: number,
  sourceHeaders: Record<string, string>,
): Promise<Uint8Array | null> {
  try {
    return await loadPageBytes(mangaId, chapterId, pages, index, sourceHeaders);
  } catch (e) {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Offline downloads                                                   */
/* ------------------------------------------------------------------ */

export interface DownloadProgress {
  done: number;
  total: number;
}

/** Downloads all pages of a chapter into filesDir/downloads and marks the chapter offline. */
export async function downloadChapter(
  mangaId: number,
  chapterId: number,
  onProgress?: (p: DownloadProgress) => void,
): Promise<number> {
  const pages = await getChapterPages(mangaId, chapterId, false);
  const manga = await db.getManga(mangaId);
  if (manga === null) {
    throw new Error('漫画不存在');
  }
  const source = await requireSource(manga.sourceId);
  const baseHeaders = source.imageHeaders();
  const dir = chapterDownloadDir(mangaId, chapterId);
  ensureDir(dir);
  for (let i = 0; i < pages.length; i++) {
    const target = pageFilePath(dir, mangaId, chapterId, i);
    if (!fileIo.accessSync(target)) {
      const bytes = await fetchImage(pages[i].imageUrl, headersFor(pages, i, baseHeaders));
      writeBytes(target, bytes);
    }
    if (onProgress !== undefined) {
      onProgress({ done: i + 1, total: pages.length });
    }
  }
  writeTextFile(pagesMetaPath(dir, mangaId, chapterId), JSON.stringify({ chapterUrl: '', pages: pages, fetchedAt: new Date().getTime() } as PageListMeta));
  await db.setChapterDownloaded(chapterId, true);
  return pages.length;
}

export function isChapterDownloaded(mangaId: number, chapterId: number): boolean {
  const dir = chapterDownloadDir(mangaId, chapterId);
  const meta = readTextFile(pagesMetaPath(dir, mangaId, chapterId));
  if (meta === '') {
    return false;
  }
  return fileIo.accessSync(pageFilePath(dir, mangaId, chapterId, 0));
}

/** Number of pages stored offline for a downloaded chapter (0 when missing). */
export function downloadedPageCount(mangaId: number, chapterId: number): number {
  const dir = chapterDownloadDir(mangaId, chapterId);
  const meta = readTextFile(pagesMetaPath(dir, mangaId, chapterId));
  if (meta === '') {
    return 0;
  }
  try {
    const parsed = JSON.parse(meta) as PageListMeta;
    return parsed.pages === undefined ? 0 : parsed.pages.length;
  } catch (e) {
    return 0;
  }
}

/** Reads one offline page image from the sandbox download folder. */
export function readDownloadedPage(mangaId: number, chapterId: number, index: number): Uint8Array {
  return readBytes(pageFilePath(chapterDownloadDir(mangaId, chapterId), mangaId, chapterId, index));
}

/** Total bytes used by offline chapter downloads in the app sandbox. */
export function downloadedBytesOnDisk(): number {
  const root = filesDir() + '/downloads';
  let total = 0;
  try {
    if (!fileIo.accessSync(root)) {
      return 0;
    }
    const chapters = fileIo.listFileSync(root);
    for (let i = 0; i < chapters.length; i++) {
      const dir = root + '/' + chapters[i];
      try {
        const files = fileIo.listFileSync(dir);
        for (let k = 0; k < files.length; k++) {
          try {
            total += fileIo.statSync(dir + '/' + files[k]).size;
          } catch (e) {
            // skip vanished file
          }
        }
      } catch (e) {
        // not a directory: ignore
      }
    }
  } catch (e) {
    return total;
  }
  return total;
}

/** Removes the offline files of a chapter and clears its downloaded flag. */
export async function deleteDownload(mangaId: number, chapterId: number): Promise<void> {
  const dir = chapterDownloadDir(mangaId, chapterId);
  try {
    if (fileIo.accessSync(dir)) {
      fileIo.rmdirSync(dir);
    }
  } catch (e) {
    // ignore
  }
  await db.setChapterDownloaded(chapterId, false);
}

/** Drops cached page images for a chapter (cache is best-effort). */
export function clearChapterCache(mangaId: number, chapterId: number): void {
  const dir = chapterCacheDir(mangaId, chapterId);
  try {
    if (fileIo.accessSync(dir)) {
      fileIo.rmdirSync(dir);
    }
  } catch (e) {
    // ignore
  }
}

export const PAGE_CACHE_MAX_CHAPTERS = MAX_CACHE_PAGES_KEEP;
