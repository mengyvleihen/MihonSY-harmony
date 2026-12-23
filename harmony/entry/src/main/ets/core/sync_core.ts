/**
 * MihonSY multi-device sync core — pure logic ported from the Android SY sources
 * (data/sync/MergeRules.kt, SyncLedger.kt, SyncClock.kt, models/SyncTriggerOptions.kt,
 * SyncPreferences.encodeSyncSettings).
 *
 * Three realtime "light channels" (progress / history / page bookmarks) each own a small
 * remote file, and removals propagate as tombstones. The full sync merges 13 sections:
 * library sections by union, settings sections by this device's own choice.
 *
 * Wire format: JSON envelopes (`mihonsy-harmony/1`). The Android app serialises the same
 * concepts as protobuf inside `MihonSY_sync.proto.gz`; wire-level interoperability with an
 * Android device is tracked in harmony/docs/feature-matrix.md.
 */

import { defaultSyncSections, SYNC_LIBRARY_SECTIONS, SYNC_SECTIONS } from './models';
import type { PageBookmark, SyncTriggerOptions } from './models';

export const SYNC_FORMAT = 'mihonsy-harmony/1';
export const LIGHT_CHANNEL_CAP = 200;

/* ------------------------------------------------------------------ */
/* Clocks & ledger                                                     */
/* ------------------------------------------------------------------ */

/** Monotonic timestamp for a tombstone: strictly greater than the previous clock for that key. */
export function nextClock(previous: number, now: number): number {
  return now > previous ? now : previous + 1;
}

/** Ledger = keys this device owned at the end of the last successful sync, with the clock used. */
export function buildLedger(keys: string[], now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 0; i < keys.length; i++) {
    out[keys[i]] = now;
  }
  return out;
}

/** Keys present in the ledger but missing locally → deleted on this device since the last sync. */
export function ledgerRemoved(ledger: Record<string, number>, currentKeys: string[]): string[] {
  const present: Record<string, boolean> = {};
  for (let i = 0; i < currentKeys.length; i++) {
    present[currentKeys[i]] = true;
  }
  const out: string[] = [];
  const keys = Object.keys(ledger);
  for (let i = 0; i < keys.length; i++) {
    if (present[keys[i]] !== true) {
      out.push(keys[i]);
    }
  }
  return out;
}

export function inLedger(ledger: Record<string, number>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(ledger, key);
}

/* ------------------------------------------------------------------ */
/* Page bookmarks                                                      */
/* ------------------------------------------------------------------ */

export function bookmarkKeyOf(b: PageBookmark): string {
  return `${b.sourceId}|${b.mangaUrl}|${b.chapterUrl}|${b.page}`;
}

export function bookmarkKeyParts(sourceId: string, mangaUrl: string, chapterUrl: string, page: number): string {
  return `${sourceId}|${mangaUrl}|${chapterUrl}|${page}`;
}

export function asBookmarkTombstone(b: PageBookmark, ledger: Record<string, number>, now: number): PageBookmark {
  let deletedAt = b.deletedAt;
  if (deletedAt <= 0) {
    const prev = ledger[bookmarkKeyOf(b)];
    deletedAt = nextClock(prev === undefined ? 0 : prev, now);
  }
  return {
    sourceId: b.sourceId,
    mangaUrl: b.mangaUrl,
    chapterUrl: b.chapterUrl,
    page: b.page,
    createdAt: b.createdAt,
    deletedAt: deletedAt,
  };
}

export function isBookmarkDead(b: PageBookmark): boolean {
  return b.deletedAt > 0;
}

/**
 * Conflict rules for page bookmarks (port of MergeRules.mergeBookmarks):
 *  - live on both sides → keep local
 *  - one tombstone → later deletion wins; a bookmark created after the deletion is a new one
 *  - present on one side only: if the ledger says this device/other side owned it at the last
 *    sync, the absence means deletion → tombstone; otherwise it is just a new bookmark (union).
 */
export function mergeBookmarks(
  local: PageBookmark[],
  remote: PageBookmark[],
  localSyncs: boolean,
  remoteSyncs: boolean,
  ledger: Record<string, number>,
  now: number,
): PageBookmark[] {
  const localMap: Record<string, PageBookmark> = {};
  const remoteMap: Record<string, PageBookmark> = {};
  const keys: string[] = [];
  for (let i = 0; i < local.length; i++) {
    const k = bookmarkKeyOf(local[i]);
    localMap[k] = local[i];
    keys.push(k);
  }
  for (let i = 0; i < remote.length; i++) {
    const k = bookmarkKeyOf(remote[i]);
    remoteMap[k] = remote[i];
    if (localMap[k] === undefined) {
      keys.push(k);
    }
  }
  const out: PageBookmark[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const l = localMap[key];
    const r = remoteMap[key];
    if (l !== undefined && r !== undefined) {
      if (Math.max(l.deletedAt, r.deletedAt) <= 0) {
        out.push(l);
      } else {
        const tombstone = l.deletedAt > 0 ? l : r;
        const live = l.deletedAt > 0 ? r : l;
        if (live.deletedAt > 0) {
          out.push(l.deletedAt >= r.deletedAt ? asBookmarkTombstone(l, ledger, now) : r);
        } else if (Math.floor(live.createdAt / 1000) > tombstone.deletedAt) {
          out.push(live);
        } else {
          out.push(asBookmarkTombstone(tombstone, ledger, now));
        }
      }
    } else if (l !== undefined) {
      if (remoteSyncs && inLedger(ledger, key)) {
        out.push(asBookmarkTombstone(l, ledger, now));
      } else {
        out.push(l);
      }
    } else if (r !== undefined) {
      if (localSyncs && inLedger(ledger, key)) {
        out.push(asBookmarkTombstone(r, ledger, now));
      } else {
        out.push(r);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Light channels: progress & history                                  */
/* ------------------------------------------------------------------ */

export interface ProgressEntry {
  /** `${sourceId}|${mangaUrl}|${chapterUrl}` */
  key: string;
  sourceId: string;
  mangaUrl: string;
  chapterUrl: string;
  lastPageRead: number;
  pageCount: number;
  read: boolean;
  /** Millis, last writer wins. */
  updatedAt: number;
}

export interface HistoryEntryLight {
  key: string;
  sourceId: string;
  mangaUrl: string;
  chapterUrl: string;
  /** Millis of the last read. */
  lastRead: number;
  /** Seconds when the user cleared it (0 = live). */
  clearedAt: number;
  /** Reading duration in millis (tie breaker). */
  readDuration: number;
}

export interface ChannelFile<T> {
  format: string;
  updatedAt: number;
  entries: T[];
}

export function progressKey(sourceId: string, mangaUrl: string, chapterUrl: string): string {
  return `${sourceId}|${mangaUrl}|${chapterUrl}`;
}

/** Newest write wins; on a tie a finished chapter wins, then the larger page. */
export function mergeProgressEntry(local: ProgressEntry, remote: ProgressEntry): ProgressEntry {
  if (remote.updatedAt > local.updatedAt) {
    return remote;
  }
  if (remote.updatedAt < local.updatedAt) {
    return local;
  }
  if (remote.read !== local.read) {
    return remote.read ? remote : local;
  }
  return remote.lastPageRead > local.lastPageRead ? remote : local;
}

export function mergeProgress(local: ProgressEntry[], remote: ProgressEntry[]): ProgressEntry[] {
  const map: Record<string, ProgressEntry> = {};
  for (let i = 0; i < local.length; i++) {
    map[local[i].key] = local[i];
  }
  for (let i = 0; i < remote.length; i++) {
    const r = remote[i];
    const l = map[r.key];
    map[r.key] = l === undefined ? r : mergeProgressEntry(l, r);
  }
  return Object.keys(map).map((k: string): ProgressEntry => map[k]);
}

/** Trims a channel to its most recent `cap` entries (most recent first on the wire). */
export function trimChannel<T>(entries: T[], cap: number, timeOf: (e: T) => number): T[] {
  const copy = entries.slice();
  copy.sort((a: T, b: T): number => timeOf(b) - timeOf(a));
  return copy.length > cap ? copy.slice(0, cap) : copy;
}

/**
 * History conflict rule (port of MergeRules "a clearer wins over a reader"):
 * reading times are millis, clearing times are seconds; compare a cleared side by its
 * clearing time against a live side's last read.
 */
export function mergeHistoryEntry(local: HistoryEntryLight, remote: HistoryEntryLight): HistoryEntryLight {
  const lCleared = local.clearedAt > 0;
  const rCleared = remote.clearedAt > 0;
  if (!lCleared && !rCleared) {
    if (remote.lastRead !== local.lastRead) {
      return remote.lastRead > local.lastRead ? remote : local;
    }
    return remote.readDuration > local.readDuration ? remote : local;
  }
  if (lCleared && rCleared) {
    return remote.clearedAt > local.clearedAt ? remote : local;
  }
  if (lCleared) {
    return local.clearedAt * 1000 >= remote.lastRead ? local : remote;
  }
  return remote.clearedAt * 1000 >= local.lastRead ? remote : local;
}

export function mergeHistory(local: HistoryEntryLight[], remote: HistoryEntryLight[]): HistoryEntryLight[] {
  const map: Record<string, HistoryEntryLight> = {};
  for (let i = 0; i < local.length; i++) {
    map[local[i].key] = local[i];
  }
  for (let i = 0; i < remote.length; i++) {
    const r = remote[i];
    const l = map[r.key];
    map[r.key] = l === undefined ? r : mergeHistoryEntry(l, r);
  }
  return Object.keys(map).map((k: string): HistoryEntryLight => map[k]);
}

/* ------------------------------------------------------------------ */
/* Full sync sections                                                  */
/* ------------------------------------------------------------------ */

/** Fixed-width flag string in SYNC_SECTIONS order, e.g. "1,1,1,0,...". */
export function encodeSyncSections(map: Record<string, boolean>): string {
  const parts: string[] = [];
  for (let i = 0; i < SYNC_SECTIONS.length; i++) {
    parts.push(map[SYNC_SECTIONS[i]] === true ? '1' : '0');
  }
  return parts.join(',');
}

/** Decodes a flag string; missing tail flags fall back to defaults (forward compatible). */
export function decodeSyncSections(value: string): Record<string, boolean> {
  const out = defaultSyncSections();
  if (value.trim() === '') {
    return out;
  }
  const flags = value.split(',');
  for (let i = 0; i < SYNC_SECTIONS.length; i++) {
    if (i < flags.length) {
      out[SYNC_SECTIONS[i]] = flags[i].trim() === '1';
    }
  }
  return out;
}

/**
 * Library sections are unioned (a device that missed a checkbox must not drop data the others
 * keep); settings sections follow this device's own selection.
 */
export function mergeSyncSections(local: Record<string, boolean>, remote: Record<string, boolean>): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (let i = 0; i < SYNC_SECTIONS.length; i++) {
    const name = SYNC_SECTIONS[i];
    const isLibrary = SYNC_LIBRARY_SECTIONS.indexOf(name) >= 0;
    out[name] = isLibrary ? (local[name] === true || remote[name] === true) : local[name] === true;
  }
  return out;
}

/** True when the remote device selection differs from ours (reported to the user, never applied). */
export function selectionsDiffer(local: Record<string, boolean>, remote: Record<string, boolean>): boolean {
  for (let i = 0; i < SYNC_SECTIONS.length; i++) {
    const name = SYNC_SECTIONS[i];
    if ((local[name] === true) !== (remote[name] === true)) {
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Triggers                                                            */
/* ------------------------------------------------------------------ */

export type SyncEvent = 'chapterOpen' | 'chapterExit' | 'libraryOpen' | 'appStart' | 'appResume' | 'manual';

/** Light channels trigger (progress / history / bookmarks small files). */
export function shouldRunLightSync(opts: SyncTriggerOptions, event: SyncEvent): boolean {
  if (event === 'manual') {
    return true;
  }
  if (event === 'chapterOpen') {
    return opts.syncOnChapterOpen;
  }
  if (event === 'chapterExit') {
    return opts.syncOnChapterRead;
  }
  if (event === 'libraryOpen') {
    return opts.syncOnLibrary;
  }
  if (event === 'appStart') {
    return opts.syncOnAppStart && !opts.fullSyncOnAppStart;
  }
  if (event === 'appResume') {
    return opts.syncOnAppResume && !opts.fullSyncOnAppResume;
  }
  return false;
}

/** Full sync trigger. A ticked full sync always runs; it is not throttled by sync interval. */
export function shouldRunFullSync(opts: SyncTriggerOptions, event: SyncEvent): boolean {
  if (event === 'manual') {
    return true;
  }
  if (event === 'appStart') {
    return opts.syncOnAppStart && opts.fullSyncOnAppStart;
  }
  if (event === 'appResume') {
    return opts.syncOnAppResume && opts.fullSyncOnAppResume;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* WebDAV helpers                                                      */
/* ------------------------------------------------------------------ */

export const FILE_SYNC = 'MihonSY_sync.json';
export const FILE_PROGRESS = 'MihonSY_progress.json';
export const FILE_HISTORY = 'MihonSY_history.json';
export const FILE_BOOKMARKS = 'MihonSY_bookmarks.json';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** base64 for UTF-8 strings (Basic auth). */
export function base64Encode(text: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const lo = text.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : -1;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : -1;
    out += B64.charAt(b0 >> 2);
    out += B64.charAt(((b0 & 3) << 4) | (b1 >= 0 ? b1 >> 4 : 0));
    out += b1 >= 0 ? B64.charAt(((b1 & 15) << 2) | (b2 >= 0 ? b2 >> 6 : 0)) : '=';
    out += b2 >= 0 ? B64.charAt(b2 & 63) : '=';
  }
  return out;
}

export function basicAuthHeader(username: string, password: string): string {
  if (username === '' && password === '') {
    return '';
  }
  return 'Basic ' + base64Encode(`${username}:${password}`);
}

/** Joins a WebDAV base url and a file name without doubling slashes. */
export function webdavFileUrl(baseUrl: string, fileName: string): string {
  let b = baseUrl.trim();
  while (b.length > 0 && b.charAt(b.length - 1) === '/') {
    b = b.substring(0, b.length - 1);
  }
  return b + '/' + fileName;
}

/** Optimistic-lock decision after a conditional PUT. */
export function pushOutcome(status: number): string {
  if (status >= 200 && status < 300) {
    return 'ok';
  }
  if (status === 412) {
    return 'preconditionFailed';
  }
  if (status === 401 || status === 403) {
    return 'unauthorized';
  }
  if (status === 409) {
    return 'parentMissing';
  }
  return 'error';
}

export const MAX_PUSH_ATTEMPTS = 3;

/** Only the newest progress write for a chapter is kept in the light channel. */
export function upsertProgress(list: ProgressEntry[], incoming: ProgressEntry, cap: number): ProgressEntry[] {
  let found = false;
  const out: ProgressEntry[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].key === incoming.key) {
      out.push(mergeProgressEntry(list[i], incoming));
      found = true;
    } else {
      out.push(list[i]);
    }
  }
  if (!found) {
    out.push(incoming);
  }
  return trimChannel(out, cap, (e: ProgressEntry): number => e.updatedAt);
}
