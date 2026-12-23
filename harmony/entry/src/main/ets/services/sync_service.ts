/**
 * WebDAV sync service (SY end-to-end sync port).
 *
 * Wire format: a single JSON envelope `mihonsy-harmony/1` for the 13 full-sync sections plus
 * three small real-time channels (progress / history / bookmarks) that are merged with the
 * same conflict rules as `core/sync_core`.
 */
import * as db from './db';
import { httpRequest } from './http_client';
import { utf8Decode, utf8Encode } from '../core/pb';
import {
  ChannelFile,
  FILE_BOOKMARKS,
  FILE_HISTORY,
  FILE_PROGRESS,
  FILE_SYNC,
  HistoryEntryLight,
  LIGHT_CHANNEL_CAP,
  MAX_PUSH_ATTEMPTS,
  ProgressEntry,
  SYNC_FORMAT,
  SyncEvent,
  basicAuthHeader,
  bookmarkKeyOf,
  buildLedger,
  mergeBookmarks,
  mergeHistory,
  mergeProgress,
  mergeSyncSections,
  progressKey,
  pushOutcome,
  shouldRunFullSync,
  shouldRunLightSync,
  trimChannel,
  webdavFileUrl,
} from '../core/sync_core';
import {
  EnhancementPrefs,
  PageBookmark,
  SyncTriggerOptions,
  WebDavConfig,
  WebtoonPrefs,
} from '../core/models';
import {
  KEY,
  getContentPref,
  getEnhancementPrefs,
  getNumber,
  getString,
  getSyncSections,
  getSyncTriggers,
  getWebdav,
  getWebtoonPrefs,
  setContentPref,
  setEnhancementPrefs,
  setNumber,
  setString,
  setSyncSections,
  setWebtoonPrefs,
} from './prefs';

/* ------------------------------------------------------------------ */
/* Envelope types                                                      */
/* ------------------------------------------------------------------ */

export interface SyncSettings {
  enhancement: EnhancementPrefs;
  webtoon: WebtoonPrefs;
  contentPref: number;
}

export interface SyncManga {
  sourceId: string;
  url: string;
  title: string;
  author: string;
  artist: string;
  description: string;
  genre: string;
  status: number;
  thumbnailUrl: string;
  initialized: boolean;
  category: string;
  dateAdded: number;
  lastUpdate: number;
  sticky: number;
  viewerFlags: number;
  customInfo: string;
}

export interface SyncChapter {
  sourceId: string;
  mangaUrl: string;
  url: string;
  name: string;
  chapterNumber: number;
  scanlator: string;
  dateUpload: number;
  read: boolean;
  bookmark: boolean;
  lastPageRead: number;
  pageCount: number;
  sourceOrder: number;
  progressUpdatedAt: number;
}

export interface SyncHistory {
  sourceId: string;
  mangaUrl: string;
  chapterUrl: string;
  lastRead: number;
  /** Seconds when cleared (0 = live). */
  clearedAt: number;
  readDuration: number;
}

export interface SyncEnvelope {
  format: string;
  updatedAt: number;
  device: string;
  sections: Record<string, boolean>;
  library: SyncManga[];
  chapters: SyncChapter[];
  history: SyncHistory[];
  bookmarks: PageBookmark[];
  settings: SyncSettings;
}

export interface SyncOutcome {
  ok: boolean;
  /** ok | unauthorized | preconditionFailed | offline | error */
  code: string;
  message: string;
  mergedWithRemote: boolean;
  pushedFiles: string[];
}

/* ------------------------------------------------------------------ */
/* Device id                                                           */
/* ------------------------------------------------------------------ */

function deviceId(): string {
  let id = getString(KEY.syncDeviceId, '');
  if (id === '') {
    id = 'harmony-' + Math.floor(Math.random() * 0xffffffff).toString(16) + '-' + new Date().getTime().toString(16);
    setString(KEY.syncDeviceId, id);
  }
  return id;
}

function historyClearedSeconds(): number {
  const raw = getNumber(KEY.historyClearedAt, 0);
  return raw > 0 ? Math.floor(raw / 1000) : 0;
}

/** Marks "history cleared now" so the deletion wins over older remote reads. */
export function markHistoryCleared(now: number): void {
  setNumber(KEY.historyClearedAt, now);
}

/* ------------------------------------------------------------------ */
/* Collect local state                                                 */
/* ------------------------------------------------------------------ */

export async function collectLocal(now: number): Promise<SyncEnvelope> {
  const mangaRows = await db.listSyncMangas();
  const library: SyncManga[] = [];
  for (let i = 0; i < mangaRows.length; i++) {
    const m = mangaRows[i];
    library.push({
      sourceId: m.sourceId,
      url: m.url,
      title: m.title,
      author: m.author,
      artist: m.artist,
      description: m.description,
      genre: m.genre,
      status: m.status,
      thumbnailUrl: m.thumbnailUrl,
      initialized: m.initialized,
      category: m.category,
      dateAdded: m.dateAdded,
      lastUpdate: m.lastUpdate,
      sticky: m.sticky,
      viewerFlags: m.viewerFlags,
      customInfo: m.customInfo,
    });
  }

  const chapRows = await db.listSyncChapters();
  const chapters: SyncChapter[] = [];
  for (let i = 0; i < chapRows.length; i++) {
    const c = chapRows[i];
    chapters.push({
      sourceId: c.sourceId,
      mangaUrl: c.mangaUrl,
      url: c.url,
      name: c.name,
      chapterNumber: c.chapterNumber,
      scanlator: c.scanlator,
      dateUpload: c.dateUpload,
      read: c.read,
      bookmark: c.bookmark,
      lastPageRead: c.lastPageRead,
      pageCount: c.pageCount,
      sourceOrder: c.sourceOrder,
      progressUpdatedAt: c.progressUpdatedAt,
    });
  }

  const cleared = historyClearedSeconds();
  const histRows = await db.listSyncHistory();
  const history: SyncHistory[] = [];
  for (let i = 0; i < histRows.length; i++) {
    const h = histRows[i];
    const clearedAt = cleared > 0 && h.lastRead <= cleared * 1000 ? cleared : 0;
    history.push({
      sourceId: h.sourceId,
      mangaUrl: h.mangaUrl,
      chapterUrl: h.chapterUrl,
      lastRead: h.lastRead,
      clearedAt: clearedAt,
      readDuration: 0,
    });
  }

  const bookmarks = await db.listBookmarks(true);
  const settings: SyncSettings = {
    enhancement: getEnhancementPrefs(),
    webtoon: getWebtoonPrefs(),
    contentPref: getContentPref(),
  };
  return {
    format: SYNC_FORMAT,
    updatedAt: now,
    device: deviceId(),
    sections: getSyncSections(),
    library: library,
    chapters: chapters,
    history: history,
    bookmarks: bookmarks,
    settings: settings,
  };
}

/* ------------------------------------------------------------------ */
/* Parse / validation                                                  */
/* ------------------------------------------------------------------ */

function emptyEnvelope(now: number): SyncEnvelope {
  return {
    format: SYNC_FORMAT,
    updatedAt: now,
    device: '',
    sections: {},
    library: [],
    chapters: [],
    history: [],
    bookmarks: [],
    settings: { enhancement: getEnhancementPrefs(), webtoon: getWebtoonPrefs(), contentPref: getContentPref() },
  };
}

function asArray<T>(value: T[] | undefined): T[] {
  return value === undefined || value === null ? [] : value;
}

/** Parses a remote envelope; returns null for garbage or incompatible formats. */
export function parseEnvelope(text: string): SyncEnvelope | null {
  if (text.trim() === '') {
    return null;
  }
  let raw: SyncEnvelope;
  try {
    raw = JSON.parse(text) as SyncEnvelope;
  } catch (e) {
    return null;
  }
  if (raw === null || raw === undefined || raw.format !== SYNC_FORMAT) {
    return null;
  }
  const now = new Date().getTime();
  const base = emptyEnvelope(now);
  const sections: Record<string, boolean> = {};
  if (raw.sections !== undefined && raw.sections !== null) {
    const keys = Object.keys(raw.sections);
    for (let i = 0; i < keys.length; i++) {
      sections[keys[i]] = raw.sections[keys[i]] === true;
    }
  }
  const remote = raw.settings;
  if (remote !== undefined && remote !== null) {
    base.settings = {
      enhancement: remote.enhancement === undefined ? base.settings.enhancement : remote.enhancement,
      webtoon: remote.webtoon === undefined ? base.settings.webtoon : remote.webtoon,
      contentPref: remote.contentPref === undefined ? base.settings.contentPref : remote.contentPref,
    };
  }
  return {
    format: SYNC_FORMAT,
    updatedAt: raw.updatedAt === undefined ? 0 : raw.updatedAt,
    device: raw.device === undefined ? '' : raw.device,
    sections: sections,
    library: asArray<SyncManga>(raw.library),
    chapters: asArray<SyncChapter>(raw.chapters),
    history: asArray<SyncHistory>(raw.history),
    bookmarks: asArray<PageBookmark>(raw.bookmarks),
    settings: base.settings,
  };
}

/* ------------------------------------------------------------------ */
/* Merge & apply                                                       */
/* ------------------------------------------------------------------ */

interface HistoryChannel {
  merged: HistoryEntryLight[];
  applyDeletes: HistoryEntryLight[];
  applyReads: HistoryEntryLight[];
}

function toLight(h: SyncHistory): HistoryEntryLight {
  return {
    key: progressKey(h.sourceId, h.mangaUrl, h.chapterUrl),
    sourceId: h.sourceId,
    mangaUrl: h.mangaUrl,
    chapterUrl: h.chapterUrl,
    lastRead: h.lastRead,
    clearedAt: h.clearedAt > 0 ? h.clearedAt : 0,
    readDuration: h.readDuration > 0 ? h.readDuration : 0,
  };
}

/** Merges the history lists (clearer wins over reader) and decides which entries to apply locally. */
export function mergeHistoryLists(local: SyncHistory[], remote: SyncHistory[]): HistoryChannel {
  const l: HistoryEntryLight[] = [];
  for (let i = 0; i < local.length; i++) {
    l.push(toLight(local[i]));
  }
  const r: HistoryEntryLight[] = [];
  for (let i = 0; i < remote.length; i++) {
    r.push(toLight(remote[i]));
  }
  const merged = mergeHistory(l, r);
  const applyDeletes: HistoryEntryLight[] = [];
  const applyReads: HistoryEntryLight[] = [];
  for (let i = 0; i < merged.length; i++) {
    const e = merged[i];
    if (e.clearedAt > 0) {
      applyDeletes.push(e);
    } else {
      applyReads.push(e);
    }
  }
  return { merged: merged, applyDeletes: applyDeletes, applyReads: applyReads };
}

function historyFromLight(list: HistoryEntryLight[]): SyncHistory[] {
  const out: SyncHistory[] = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    out.push({
      sourceId: e.sourceId,
      mangaUrl: e.mangaUrl,
      chapterUrl: e.chapterUrl,
      lastRead: e.lastRead,
      clearedAt: e.clearedAt,
      readDuration: e.readDuration,
    });
  }
  return out;
}

export interface ApplyResult {
  /** Envelope to push (local state after the remote was merged in). */
  envelope: SyncEnvelope;
  /** Ledger that becomes valid once the push succeeds. */
  ledger: Record<string, number>;
  appliedLibrary: number;
  appliedChapters: number;
  appliedHistory: number;
  appliedBookmarks: number;
}

/**
 * Applies a remote envelope on top of local data and returns the merged envelope to push.
 * Every section is guarded by the merged section selection (union of both devices).
 */
export async function applyEnvelope(local: SyncEnvelope, remote: SyncEnvelope | null, now: number): Promise<ApplyResult> {
  const localSections = local.sections;
  const remoteSections = remote === null ? localSections : remote.sections;
  const sections = mergeSyncSections(localSections, remoteSections);
  let appliedLibrary = 0;
  let appliedChapters = 0;
  let appliedHistory = 0;
  let appliedBookmarks = 0;
  let mergedHistory: SyncHistory[] = local.history;
  let mergedBookmarks: PageBookmark[] = local.bookmarks;

  if (remote !== null) {
    const onLibrary = sections['library'] === true;
    const onCategories = sections['categories'] === true;
    const onChapters = sections['chapters'] === true;
    const onReadStatus = sections['readStatus'] === true;

    if (onCategories) {
      for (let i = 0; i < remote.library.length; i++) {
        const cat = remote.library[i].category;
        if (cat !== '') {
          await db.ensureCategory(cat);
        }
      }
    }
    if (onLibrary) {
      for (let i = 0; i < remote.library.length; i++) {
        const m = remote.library[i];
        let catId = 0;
        if (m.category !== '' && onCategories) {
          catId = await db.categoryIdOf(m.category);
        }
        const before = await db.findMangaId(m.sourceId, m.url);
        await db.importSyncManga(
          {
            sourceId: m.sourceId,
            url: m.url,
            title: m.title,
            author: m.author,
            artist: m.artist,
            description: m.description,
            genre: m.genre,
            status: m.status,
            thumbnailUrl: m.thumbnailUrl,
            initialized: m.initialized,
            category: m.category,
            dateAdded: m.dateAdded,
            lastUpdate: m.lastUpdate,
            sticky: m.sticky,
            viewerFlags: m.viewerFlags,
            customInfo: m.customInfo,
          },
          catId,
          now,
        );
        if (before < 0) {
          appliedLibrary++;
        }
      }
    }
    if (onChapters || onReadStatus) {
      for (let i = 0; i < remote.chapters.length; i++) {
        const ch = remote.chapters[i];
        const mangaId = await db.findMangaId(ch.sourceId, ch.mangaUrl);
        if (mangaId < 0) {
          continue;
        }
        const existed = await db.findChapterByUrl(mangaId, ch.url);
        await db.importSyncChapter(
          mangaId,
          {
            sourceId: ch.sourceId,
            mangaUrl: ch.mangaUrl,
            url: ch.url,
            name: ch.name,
            chapterNumber: ch.chapterNumber,
            scanlator: ch.scanlator,
            dateUpload: ch.dateUpload,
            read: ch.read,
            bookmark: ch.bookmark,
            lastPageRead: ch.lastPageRead,
            pageCount: ch.pageCount,
            sourceOrder: ch.sourceOrder,
            progressUpdatedAt: ch.progressUpdatedAt,
          },
          onReadStatus,
        );
        if (existed === null) {
          appliedChapters++;
        }
      }
    }
    if (sections['history'] === true) {
      const hc = mergeHistoryLists(local.history, remote.history);
      for (let i = 0; i < hc.applyDeletes.length; i++) {
        const e = hc.applyDeletes[i];
        await db.deleteHistoryByUrl(e.sourceId, e.mangaUrl, e.chapterUrl);
        appliedHistory++;
      }
      for (let i = 0; i < hc.applyReads.length; i++) {
        const e = hc.applyReads[i];
        await db.importSyncHistory(e.sourceId, e.mangaUrl, e.chapterUrl, e.lastRead);
      }
      mergedHistory = historyFromLight(hc.merged);
    }
    if (sections['bookmarks'] === true) {
      const ledger = await db.getLedger();
      const localSyncs = localSections['bookmarks'] !== false;
      const remoteSyncs = remoteSections['bookmarks'] !== false;
      const merged = mergeBookmarks(local.bookmarks, remote.bookmarks, localSyncs, remoteSyncs, ledger, now);
      await db.applyBookmarkMerge(merged);
      const liveBefore: Record<string, boolean> = {};
      for (let i = 0; i < local.bookmarks.length; i++) {
        if (local.bookmarks[i].deletedAt <= 0) {
          liveBefore[bookmarkKeyOf(local.bookmarks[i])] = true;
        }
      }
      for (let i = 0; i < merged.length; i++) {
        if (merged[i].deletedAt <= 0 && liveBefore[bookmarkKeyOf(merged[i])] !== true) {
          appliedBookmarks++;
        }
      }
      mergedBookmarks = merged;
    }
    // Non-library sections follow this device's own choice: import only when ticked locally.
    const localSectionsOwn = localSections;
    if (localSectionsOwn['readerSettings'] === true) {
      setEnhancementPrefs(remote.settings.enhancement);
      setWebtoonPrefs(remote.settings.webtoon);
    }
    if (localSectionsOwn['appSettings'] === true) {
      setContentPref(remote.settings.contentPref);
    }
  }

  setSyncSections(sections);
  const fresh = await collectLocal(now);
  const envelope: SyncEnvelope = {
    format: SYNC_FORMAT,
    updatedAt: now,
    device: deviceId(),
    sections: sections,
    library: fresh.library,
    chapters: fresh.chapters,
    history: mergedHistory,
    bookmarks: mergedBookmarks,
    settings: fresh.settings,
  };
  const ledger = buildLedger(
    mergedBookmarks.map((b: PageBookmark): string => bookmarkKeyOf(b)),
    now,
  );
  return {
    envelope: envelope,
    ledger: ledger,
    appliedLibrary: appliedLibrary,
    appliedChapters: appliedChapters,
    appliedHistory: appliedHistory,
    appliedBookmarks: appliedBookmarks,
  };
}

/* ------------------------------------------------------------------ */
/* WebDAV transport                                                    */
/* ------------------------------------------------------------------ */

interface DavResponse {
  status: number;
  text: string;
  etag: string;
}

function davHeaders(cfg: WebDavConfig, extra: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {};
  const auth = basicAuthHeader(cfg.username, cfg.password);
  if (auth !== '') {
    headers['Authorization'] = auth;
  }
  const keys = Object.keys(extra);
  for (let i = 0; i < keys.length; i++) {
    headers[keys[i]] = extra[keys[i]];
  }
  return headers;
}

async function davGet(url: string, cfg: WebDavConfig): Promise<DavResponse> {
  try {
    const resp = await httpRequest(url, { method: 'GET', headers: davHeaders(cfg, {}), timeoutMs: 30000 });
    return { status: resp.status, text: utf8Decode(resp.bytes), etag: resp.etag };
  } catch (e) {
    return { status: 0, text: '', etag: '' };
  }
}

async function davPut(url: string, cfg: WebDavConfig, body: string, etag: string, create: boolean): Promise<number> {
  const extra: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8' };
  if (etag !== '') {
    extra['If-Match'] = etag;
  } else if (create) {
    extra['If-None-Match'] = '*';
  }
  try {
    const resp = await httpRequest(url, { method: 'PUT', headers: davHeaders(cfg, extra), body: utf8Encode(body), timeoutMs: 30000 });
    return resp.status;
  } catch (e) {
    return 0;
  }
}

function resultOfCode(code: string, merged: boolean, files: string[]): SyncOutcome {
  if (code === 'ok') {
    return { ok: true, code: code, message: '同步完成', mergedWithRemote: merged, pushedFiles: files };
  }
  if (code === 'unauthorized') {
    return { ok: false, code: code, message: 'WebDAV 认证失败，请检查账号密码', mergedWithRemote: merged, pushedFiles: files };
  }
  if (code === 'preconditionFailed') {
    return { ok: false, code: code, message: '远端文件在合并期间被其他设备修改，请重试', mergedWithRemote: merged, pushedFiles: files };
  }
  if (code === 'parentMissing') {
    return { ok: false, code: code, message: 'WebDAV 目标目录不存在', mergedWithRemote: merged, pushedFiles: files };
  }
  if (code === 'offline') {
    return { ok: false, code: code, message: '网络不可用或 WebDAV 无法连接', mergedWithRemote: merged, pushedFiles: files };
  }
  if (code === 'config') {
    return { ok: false, code: code, message: 'WebDAV 尚未配置', mergedWithRemote: merged, pushedFiles: files };
  }
  return { ok: false, code: code, message: '同步失败（' + code + '）', mergedWithRemote: merged, pushedFiles: files };
}

function configReady(cfg: WebDavConfig): string {
  if (cfg.url.trim() === '') {
    return '尚未配置 WebDAV 地址';
  }
  if (cfg.url.indexOf('http://') !== 0 && cfg.url.indexOf('https://') !== 0) {
    return 'WebDAV 地址必须以 http:// 或 https:// 开头';
  }
  return '';
}

/* ------------------------------------------------------------------ */
/* Full sync                                                           */
/* ------------------------------------------------------------------ */

/** Full envelope sync with optimistic-lock retries (412 → re-read, re-merge, re-push). */
export async function fullSync(): Promise<SyncOutcome> {
  const cfg = getWebdav();
  const bad = configReady(cfg);
  if (bad !== '') {
    return { ok: false, code: 'config', message: bad, mergedWithRemote: false, pushedFiles: [] };
  }
  const url = webdavFileUrl(cfg.url, FILE_SYNC);
  let merged = false;
  for (let attempt = 0; attempt < MAX_PUSH_ATTEMPTS; attempt++) {
    const now = new Date().getTime();
    const got = await davGet(url, cfg);
    if (got.status === 0) {
      return resultOfCode('offline', merged, []);
    }
    if (got.status !== 200 && got.status !== 404) {
      return resultOfCode(pushOutcome(got.status), merged, []);
    }
    const remote = got.status === 200 ? parseEnvelope(got.text) : null;
    const local = await collectLocal(now);
    const applied = await applyEnvelope(local, remote, now);
    merged = remote !== null;
    const status = await davPut(url, cfg, JSON.stringify(applied.envelope), got.status === 200 ? got.etag : '', got.status === 404);
    if (status === 0) {
      return resultOfCode('offline', merged, []);
    }
    const code = pushOutcome(status);
    if (code === 'ok') {
      await db.replaceLedger(applied.ledger);
      setNumber(KEY.syncLastFull, now);
      return resultOfCode('ok', merged, [FILE_SYNC]);
    }
    if (code !== 'preconditionFailed') {
      return resultOfCode(code, merged, []);
    }
  }
  return resultOfCode('preconditionFailed', merged, []);
}

/* ------------------------------------------------------------------ */
/* Light channels                                                      */
/* ------------------------------------------------------------------ */

function parseChannel<T>(text: string): ChannelFile<T> | null {
  if (text.trim() === '') {
    return null;
  }
  try {
    const parsed = JSON.parse(text) as ChannelFile<T>;
    if (parsed === null || parsed === undefined || parsed.format !== SYNC_FORMAT) {
      return null;
    }
    if (parsed.entries === undefined || parsed.entries === null) {
      return null;
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

function channelBody<T>(entries: T[], now: number): string {
  const file: ChannelFile<T> = { format: SYNC_FORMAT, updatedAt: now, entries: entries };
  return JSON.stringify(file);
}

/**
 * Generic light-channel push: read remote, merge with local, conditionally PUT the merged
 * result, retry on 412. Returns the merged entries for the caller to apply locally.
 */
async function pushChannel<T>(
  fileName: string,
  cfg: WebDavConfig,
  local: T[],
  merge: (local: T[], remote: T[]) => T[],
): Promise<ChannelPushResult<T>> {
  const url = webdavFileUrl(cfg.url, fileName);
  for (let attempt = 0; attempt < MAX_PUSH_ATTEMPTS; attempt++) {
    const now = new Date().getTime();
    const got = await davGet(url, cfg);
    if (got.status === 0) {
      return { code: 'offline', merged: local, hadRemote: false };
    }
    if (got.status !== 200 && got.status !== 404) {
      return { code: pushOutcome(got.status), merged: local, hadRemote: false };
    }
    const remoteFile = got.status === 200 ? parseChannel<T>(got.text) : null;
    const remoteEntries = remoteFile === null ? [] : remoteFile.entries;
    const merged = merge(local, remoteEntries);
    const status = await davPut(url, cfg, channelBody<T>(merged, now), got.status === 200 ? got.etag : '', got.status === 404);
    if (status === 0) {
      return { code: 'offline', merged: merged, hadRemote: remoteFile !== null };
    }
    const code = pushOutcome(status);
    if (code === 'ok') {
      return { code: 'ok', merged: merged, hadRemote: remoteFile !== null };
    }
    if (code !== 'preconditionFailed') {
      return { code: code, merged: merged, hadRemote: remoteFile !== null };
    }
  }
  return { code: 'preconditionFailed', merged: local, hadRemote: false };
}

interface ChannelPushResult<T> {
  code: string;
  merged: T[];
  hadRemote: boolean;
}

/** Local progress channel: one entry per chapter that has any progress or read flag. */
export async function localProgressEntries(): Promise<ProgressEntry[]> {
  const rows = await db.listSyncChapters();
  const out: ProgressEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i];
    if (!c.read && c.lastPageRead <= 0 && c.pageCount <= 0) {
      continue;
    }
    out.push({
      key: progressKey(c.sourceId, c.mangaUrl, c.url),
      sourceId: c.sourceId,
      mangaUrl: c.mangaUrl,
      chapterUrl: c.url,
      lastPageRead: c.lastPageRead,
      pageCount: c.pageCount,
      read: c.read,
      updatedAt: c.progressUpdatedAt,
    });
  }
  return out;
}

function mergeProgressLists(local: ProgressEntry[], remote: ProgressEntry[]): ProgressEntry[] {
  const merged = mergeProgress(local, remote);
  return trimChannel(merged, LIGHT_CHANNEL_CAP, (e: ProgressEntry): number => e.updatedAt);
}

export async function syncProgressChannel(cfg: WebDavConfig, local: ProgressEntry[]): Promise<ChannelPushResult<ProgressEntry>> {
  const res = await pushChannel<ProgressEntry>(FILE_PROGRESS, cfg, local, mergeProgressLists);
  if (res.code === 'ok') {
    for (let i = 0; i < res.merged.length; i++) {
      const e = res.merged[i];
      await db.importSyncProgress(e.sourceId, e.mangaUrl, e.chapterUrl, e.lastPageRead, e.read, e.pageCount);
    }
  }
  return res;
}

export async function syncHistoryChannel(cfg: WebDavConfig, local: SyncHistory[]): Promise<ChannelPushResult<SyncHistory>> {
  const res = await pushChannel<SyncHistory>(FILE_HISTORY, cfg, local, (l: SyncHistory[], r: SyncHistory[]): SyncHistory[] => {
    const hc = mergeHistoryLists(l, r);
    const out = historyFromLight(hc.merged);
    return trimChannel(out, LIGHT_CHANNEL_CAP, (e: SyncHistory): number => Math.max(e.lastRead, e.clearedAt * 1000));
  });
  if (res.code === 'ok') {
    for (let i = 0; i < res.merged.length; i++) {
      const e = res.merged[i];
      if (e.clearedAt > 0) {
        await db.deleteHistoryByUrl(e.sourceId, e.mangaUrl, e.chapterUrl);
      } else {
        await db.importSyncHistory(e.sourceId, e.mangaUrl, e.chapterUrl, e.lastRead);
      }
    }
  }
  return res;
}

export async function syncBookmarksChannel(cfg: WebDavConfig, local: PageBookmark[]): Promise<ChannelPushResult<PageBookmark>> {
  const ledger = await db.getLedger();
  const res = await pushChannel<PageBookmark>(FILE_BOOKMARKS, cfg, local, (l: PageBookmark[], r: PageBookmark[]): PageBookmark[] => {
    return mergeBookmarks(l, r, true, true, ledger, new Date().getTime());
  });
  if (res.code === 'ok') {
    await db.applyBookmarkMerge(res.merged);
    const now = new Date().getTime();
    await db.replaceLedger(buildLedger(res.merged.map((b: PageBookmark): string => bookmarkKeyOf(b)), now));
  }
  return res;
}

/** Runs the three real-time channels. Returns the first failure, or ok. */
export async function lightSync(): Promise<SyncOutcome> {
  const cfg = getWebdav();
  const bad = configReady(cfg);
  if (bad !== '') {
    return { ok: false, code: 'config', message: bad, mergedWithRemote: false, pushedFiles: [] };
  }
  const now = new Date().getTime();
  const local = await collectLocal(now);
  const files: string[] = [];
  const progress = await syncProgressChannel(cfg, await localProgressEntries());
  if (progress.code !== 'ok') {
    return resultOfCode(progress.code, progress.hadRemote, files);
  }
  files.push(FILE_PROGRESS);
  const history = await syncHistoryChannel(cfg, local.history);
  if (history.code !== 'ok') {
    return resultOfCode(history.code, history.hadRemote, files);
  }
  files.push(FILE_HISTORY);
  const bookmarks = await syncBookmarksChannel(cfg, local.bookmarks);
  if (bookmarks.code !== 'ok') {
    return resultOfCode(bookmarks.code, bookmarks.hadRemote, files);
  }
  files.push(FILE_BOOKMARKS);
  return resultOfCode('ok', true, files);
}

/* ------------------------------------------------------------------ */
/* Trigger dispatch                                                    */
/* ------------------------------------------------------------------ */

/** Dispatches a lifecycle event according to the configured trigger switches. */
export async function onSyncEvent(event: SyncEvent): Promise<SyncOutcome | null> {
  const cfg = getWebdav();
  if (configReady(cfg) !== '') {
    return null;
  }
  const opts: SyncTriggerOptions = getSyncTriggers();
  if (shouldRunFullSync(opts, event)) {
    return await fullSync();
  }
  if (shouldRunLightSync(opts, event)) {
    return await lightSync();
  }
  return null;
}

/** App-start sync guard so the event only fires once per process start. */
export async function onAppStart(): Promise<SyncOutcome | null> {
  return await onSyncEvent('appStart');
}

export function describeSyncState(): string {
  const last = getNumber(KEY.syncLastFull, 0);
  const cfg = getWebdav();
  if (cfg.url.trim() === '') {
    return '未配置 WebDAV';
  }
  if (last <= 0) {
    return '尚未完成过全量同步';
  }
  const d = new Date(last);
  const pad = (v: number): string => (v < 10 ? '0' + v : '' + v);
  return '上次全量同步：' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
