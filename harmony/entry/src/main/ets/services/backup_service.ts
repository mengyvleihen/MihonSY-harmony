/** Backup / restore service: builds the JSON envelope from the local database and restores it. */
import { fileIo } from '@kit.CoreFileKit';
import * as db from './db';
import { filesDir } from './app_context';
import { KEY, getString, setString } from './prefs';
import { saveTextToDownloads } from './public_storage';
import { configExportRelDir } from '../core/download_naming';
import { utf8Decode } from '../core/pb';
import {
  BackupChapter,
  BackupData,
  BackupEnvelope,
  BackupHistoryRow,
  BackupManga,
  BackupSummary,
  createBackup,
  libraryToCsv,
  parseBackup,
  summarizeBackup,
} from '../core/backup_core';
import { PageBookmark } from '../core/models';

const SETTING_KEYS: string[] = [
  KEY.theme,
  KEY.contentPref,
  KEY.enhanceMode,
  KEY.enhanceScale,
  KEY.denoiseLevel,
  KEY.badgeEnabled,
  KEY.wtTap,
  KEY.wtDuration,
  KEY.wtRatio,
  KEY.preloadPages,
  KEY.preloadScreens,
  KEY.preloadNext,
  KEY.wtOriginal,
  KEY.showBookmarksTab,
  KEY.defaultViewer,
  KEY.copyApiDomain,
  KEY.copyWebDomain,
  KEY.copyResolution,
  KEY.copyLatestMode,
  KEY.onlyDownloaded,
  KEY.incognito,
  KEY.smartGrip,
];

/** Result of an export: always a sandbox copy, plus the public Download copy when granted. */
export interface SavedFileResult {
  sandboxPath: string;
  /** Path under the system Download folder (`Download/<bundleName>/config/...`), '' when export failed. */
  downloadPath: string;
  downloadError: string;
}

export function backupDir(): string {
  return filesDir() + '/backups';
}

function pad2(v: number): string {
  return v < 10 ? '0' + v : '' + v;
}

export function backupFileName(now: number): string {
  const d = new Date(now);
  return 'mihonsy-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds()) + '.json';
}

/** Collects the whole local state into a backup payload. */
export async function buildBackupData(): Promise<BackupData> {
  const mangas = await db.listSyncMangas();
  const chapters = await db.listSyncChapters();
  const historyRows = await db.listSyncHistory();
  const bookmarks: PageBookmark[] = await db.listBookmarks(false);
  const categories = await db.listCategories();

  const chaptersByManga: Record<string, BackupChapter[]> = {};
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    const k = c.sourceId + '|' + c.mangaUrl;
    let list = chaptersByManga[k];
    if (list === undefined) {
      list = [];
      chaptersByManga[k] = list;
    }
    list.push({
      url: c.url,
      name: c.name,
      chapterNumber: c.chapterNumber,
      read: c.read,
      bookmark: c.bookmark,
      lastPageRead: c.lastPageRead,
      dateUpload: c.dateUpload,
    });
  }

  const library: BackupManga[] = [];
  for (let i = 0; i < mangas.length; i++) {
    const m = mangas[i];
    const k = m.sourceId + '|' + m.url;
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
      dateAdded: m.dateAdded,
      categories: m.category === '' ? [] : [m.category],
      viewerFlags: m.viewerFlags,
      customInfo: m.customInfo,
      chapters: chaptersByManga[k] === undefined ? [] : chaptersByManga[k],
    });
  }

  const history: BackupHistoryRow[] = [];
  for (let i = 0; i < historyRows.length; i++) {
    const h = historyRows[i];
    history.push({
      sourceId: h.sourceId,
      mangaUrl: h.mangaUrl,
      chapterUrl: h.chapterUrl,
      lastRead: h.lastRead,
      readDuration: 0,
    });
  }

  const settings: Record<string, string> = {};
  for (let i = 0; i < SETTING_KEYS.length; i++) {
    const k = SETTING_KEYS[i];
    const v = getString(k, '');
    if (v !== '') {
      settings[k] = v;
    }
  }

  return {
    library: library,
    categories: categories,
    history: history,
    bookmarks: bookmarks,
    settings: settings,
    savedSearches: [],
  };
}

/** Writes the backup JSON to the sandbox AND to the system Download folder. */
export async function createBackupFile(now: number): Promise<SavedFileResult> {
  const data = await buildBackupData();
  const text = createBackup(data, now);
  const dir = backupDir();
  if (!fileIo.accessSync(dir)) {
    fileIo.mkdirSync(dir);
  }
  const name = backupFileName(now);
  const path = dir + '/' + name;
  const f = fileIo.openSync(path, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
  fileIo.writeSync(f.fd, text);
  fileIo.closeSync(f);
  const pub = await saveTextToDownloads(configExportRelDir() + '/' + name, text);
  return { sandboxPath: path, downloadPath: pub.path, downloadError: pub.error };
}

/** Writes the library CSV export to the sandbox AND to the system Download folder. */
export async function createLibraryCsvFile(now: number): Promise<SavedFileResult> {
  const data = await buildBackupData();
  const csv = libraryToCsv(data.library);
  const dir = backupDir();
  if (!fileIo.accessSync(dir)) {
    fileIo.mkdirSync(dir);
  }
  const name = 'library-' + backupFileName(now).replace('.json', '.csv');
  const path = dir + '/' + name;
  const f = fileIo.openSync(path, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
  fileIo.writeSync(f.fd, csv);
  fileIo.closeSync(f);
  const pub = await saveTextToDownloads(configExportRelDir() + '/' + name, csv);
  return { sandboxPath: path, downloadPath: pub.path, downloadError: pub.error };
}

/** Reads and parses a backup JSON picked from the system file manager (content URI) or a plain path. */
export function readBackupFromUri(uri: string): BackupEnvelope {
  const f = fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY);
  try {
    const stat = fileIo.statSync(f.fd);
    const ab = new ArrayBuffer(stat.size);
    const len = fileIo.readSync(f.fd, ab);
    const full = new Uint8Array(ab);
    const text = utf8Decode(full.subarray(0, len));
    return parseBackup(text);
  } finally {
    fileIo.closeSync(f);
  }
}

export function readBackupFile(path: string): BackupEnvelope {
  const text = fileIo.readTextSync(path);
  return parseBackup(text);
}

export interface RestoreResult {
  mangas: number;
  chapters: number;
  history: number;
  bookmarks: number;
  summary: BackupSummary;
}

/** Restores a parsed backup: library union, chapter state merge, history, live bookmarks, settings. */
export async function restoreBackup(env: BackupEnvelope): Promise<RestoreResult> {
  const now = new Date().getTime();
  const data = env.data;
  let mangas = 0;
  let chapterCount = 0;

  for (let i = 0; i < data.categories.length; i++) {
    await db.ensureCategory(data.categories[i]);
  }
  for (let i = 0; i < data.library.length; i++) {
    const m = data.library[i];
    const catName = m.categories.length > 0 ? m.categories[0] : '';
    const catId = catName === '' ? 0 : await db.categoryIdOf(catName);
    const before = await db.findMangaId(m.sourceId, m.url);
    const mangaId = await db.importSyncManga(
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
        initialized: true,
        category: catName,
        dateAdded: m.dateAdded,
        lastUpdate: 0,
        sticky: 0,
        viewerFlags: m.viewerFlags,
        customInfo: m.customInfo,
      },
      catId,
      now,
    );
    if (before < 0) {
      mangas++;
    }
    for (let c = 0; c < m.chapters.length; c++) {
      const ch = m.chapters[c];
      const existed = await db.findChapterByUrl(mangaId, ch.url);
      await db.importSyncChapter(
        mangaId,
        {
          sourceId: m.sourceId,
          mangaUrl: m.url,
          url: ch.url,
          name: ch.name,
          chapterNumber: ch.chapterNumber,
          scanlator: '',
          dateUpload: ch.dateUpload,
          read: ch.read,
          bookmark: ch.bookmark,
          lastPageRead: ch.lastPageRead,
          pageCount: 0,
          sourceOrder: m.chapters.length - 1 - c,
          progressUpdatedAt: 0,
        },
        true,
      );
      if (existed === null) {
        chapterCount++;
      }
    }
  }

  for (let i = 0; i < data.history.length; i++) {
    const h = data.history[i];
    await db.importSyncHistory(h.sourceId, h.mangaUrl, h.chapterUrl, h.lastRead);
  }

  let bookmarkCount = 0;
  const localBookmarks: PageBookmark[] = await db.listBookmarks(true);
  const known: Record<string, boolean> = {};
  for (let i = 0; i < localBookmarks.length; i++) {
    const b = localBookmarks[i];
    known[b.sourceId + '|' + b.mangaUrl + '|' + b.chapterUrl + '|' + String(b.page)] = b.deletedAt <= 0;
  }
  for (let i = 0; i < data.bookmarks.length; i++) {
    const b = data.bookmarks[i];
    if (b.deletedAt > 0) {
      continue;
    }
    if (known[b.sourceId + '|' + b.mangaUrl + '|' + b.chapterUrl + '|' + String(b.page)] !== true) {
      await db.addPageBookmark(b);
      bookmarkCount++;
    }
  }

  const settingKeys = Object.keys(data.settings);
  for (let i = 0; i < settingKeys.length; i++) {
    setString(settingKeys[i], data.settings[settingKeys[i]]);
  }

  return {
    mangas: mangas,
    chapters: chapterCount,
    history: data.history.length,
    bookmarks: bookmarkCount,
    summary: summarizeBackup(env),
  };
}
