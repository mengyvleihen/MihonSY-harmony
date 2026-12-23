/**
 * Backup / restore core: JSON backup envelope + library CSV export.
 * (Mihon's `.tachibk` protobuf backups are produced by the Android app; importing them is tracked
 * as a separate migration task — see harmony/docs/feature-matrix.md.)
 */
import type { PageBookmark } from './models';

export const BACKUP_FORMAT = 'mihonsy-harmony.backup';
export const BACKUP_VERSION = 1;

export interface BackupChapter {
  url: string;
  name: string;
  chapterNumber: number;
  read: boolean;
  bookmark: boolean;
  lastPageRead: number;
  dateUpload: number;
}

export interface BackupManga {
  sourceId: string;
  url: string;
  title: string;
  author: string;
  artist: string;
  description: string;
  genre: string;
  status: number;
  thumbnailUrl: string;
  dateAdded: number;
  categories: string[];
  viewerFlags: number;
  customInfo: string;
  chapters: BackupChapter[];
}

export interface BackupHistoryRow {
  sourceId: string;
  mangaUrl: string;
  chapterUrl: string;
  lastRead: number;
  readDuration: number;
}

export interface BackupData {
  library: BackupManga[];
  categories: string[];
  history: BackupHistoryRow[];
  bookmarks: PageBookmark[];
  /** key → value for app/source/extension-store/reader settings. */
  settings: Record<string, string>;
  savedSearches: string[];
}

export interface BackupEnvelope {
  format: string;
  version: number;
  createdAt: number;
  data: BackupData;
}

export function createBackup(data: BackupData, now: number): string {
  const env: BackupEnvelope = { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: now, data: data };
  return JSON.stringify(env);
}

/** Parses and validates a backup string. Throws Error with a readable message on mismatch. */
export function parseBackup(text: string): BackupEnvelope {
  let env: BackupEnvelope;
  try {
    env = JSON.parse(text) as BackupEnvelope;
  } catch (e) {
    throw new Error('备份文件不是有效的 JSON');
  }
  if (env === null || env === undefined || env.format !== BACKUP_FORMAT) {
    throw new Error('不是 MihonSY Harmony 备份文件（.tachibk 请先在 Android 端导出为 CSV/JSON）');
  }
  if (env.version !== BACKUP_VERSION) {
    throw new Error('不支持的备份版本：' + String(env.version));
  }
  if (env.data === undefined || env.data === null || !Array.isArray(env.data.library)) {
    throw new Error('备份内容缺少书架数据');
  }
  return env;
}

/** RFC 4180 CSV cell escaping. */
export function csvEscape(value: string): string {
  if (value.indexOf('"') >= 0 || value.indexOf(',') >= 0 || value.indexOf('\n') >= 0 || value.indexOf('\r') >= 0) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}

export function statusLabel(status: number): string {
  if (status === 1) {
    return '连载中';
  }
  if (status === 2) {
    return '已完结';
  }
  if (status === 3) {
    return '已授权';
  }
  if (status === 4) {
    return '已停更';
  }
  if (status === 5) {
    return '已取消';
  }
  if (status === 6) {
    return '休刊';
  }
  return '未知';
}

/** Library export: title, author, artist, status, genre, sourceId, url, categories. */
export function libraryToCsv(rows: BackupManga[]): string {
  const lines: string[] = ['title,author,artist,status,genre,sourceId,url,categories'];
  for (let i = 0; i < rows.length; i++) {
    const m = rows[i];
    lines.push(
      [
        csvEscape(m.title),
        csvEscape(m.author),
        csvEscape(m.artist),
        csvEscape(statusLabel(m.status)),
        csvEscape(m.genre),
        csvEscape(m.sourceId),
        csvEscape(m.url),
        csvEscape(m.categories.join(';')),
      ].join(','),
    );
  }
  return lines.join('\n') + '\n';
}

export interface BackupSummary {
  mangaCount: number;
  chapterCount: number;
  bookmarkCount: number;
  historyCount: number;
  categoryCount: number;
}

export function summarizeBackup(env: BackupEnvelope): BackupSummary {
  let chapters = 0;
  for (let i = 0; i < env.data.library.length; i++) {
    const c = env.data.library[i].chapters;
    chapters += Array.isArray(c) ? c.length : 0;
  }
  return {
    mangaCount: env.data.library.length,
    chapterCount: chapters,
    bookmarkCount: Array.isArray(env.data.bookmarks) ? env.data.bookmarks.length : 0,
    historyCount: Array.isArray(env.data.history) ? env.data.history.length : 0,
    categoryCount: Array.isArray(env.data.categories) ? env.data.categories.length : 0,
  };
}
