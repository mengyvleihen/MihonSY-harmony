/** Library operations bridging UI, source runtimes and the database. */
import * as db from './db';
import { getSource } from './source_service';
import { OnlineSource } from '../sources/source_api';
import { COPYMANGA_PKG, COPYMANGA_SOURCE_ID } from '../sources/copymanga';
import { isIncognito } from './prefs';
import { ChapterItem, LibraryManga, MangaItem, SourceRef } from '../core/models';

/** Finds the extension package that owns a source id (needed to build the runtime). */
export async function resolveSourceRef(sourceId: string): Promise<SourceRef | null> {
  const installed = await db.listInstalledExtensions();
  for (let i = 0; i < installed.length; i++) {
    let sources: SourceRef[] = [];
    try {
      sources = JSON.parse(installed[i].sourcesJson) as SourceRef[];
    } catch (e) {
      sources = [];
    }
    for (let s = 0; s < sources.length; s++) {
      if (sources[s].id === sourceId) {
        return sources[s];
      }
    }
  }
  if (sourceId === COPYMANGA_SOURCE_ID) {
    return { id: COPYMANGA_SOURCE_ID, pkg: COPYMANGA_PKG, name: '拷贝漫画', lang: 'zh', baseUrl: '' };
  }
  return null;
}

export async function sourceFor(sourceId: string): Promise<OnlineSource | null> {
  const ref = await resolveSourceRef(sourceId);
  if (ref === null) {
    return null;
  }
  return getSource(ref.pkg, ref.id);
}

export async function requireSource(sourceId: string): Promise<OnlineSource> {
  const s = await sourceFor(sourceId);
  if (s === null) {
    throw new Error('该来源的运行时不可用（' + sourceId + '）');
  }
  return s;
}

export interface OpenedManga {
  mangaId: number;
  manga: LibraryManga;
}

/**
 * Opens a manga from a listing: ensures the DB row, fetches details + chapters when missing
 * or when `force` is set. When `favorite` is true the entry is added to the library.
 */
export async function openManga(item: MangaItem, favorite: boolean, force: boolean): Promise<OpenedManga> {
  let id = await db.findMangaId(item.sourceId, item.url);
  if (id < 0) {
    id = await db.insertManga(item, favorite, 0);
  } else if (favorite) {
    await db.setFavorite(id, true);
  }
  const existing = await db.getManga(id);
  if (existing !== null && favorite && !existing.initialized) {
    await refreshManga(id);
  } else if (existing !== null && force) {
    await refreshManga(id);
  } else if (existing !== null && favorite) {
    const chapters = await db.listChapters(id);
    if (chapters.length === 0) {
      await refreshManga(id);
    }
  }
  const manga = await db.getManga(id);
  if (manga === null) {
    throw new Error('漫画记录写入失败');
  }
  return { mangaId: id, manga: manga };
}

/** Adds a listing item to the library, fetching details and chapters immediately. */
export async function addToLibrary(item: MangaItem): Promise<number> {
  const opened = await openManga(item, true, true);
  return opened.mangaId;
}

export interface RefreshResult {
  addedChapters: number;
  title: string;
}

/** Re-fetches details and chapters for a stored manga. */
export async function refreshManga(mangaId: number): Promise<RefreshResult> {
  const manga = await db.getManga(mangaId);
  if (manga === null) {
    throw new Error('漫画不存在');
  }
  const src = await requireSource(manga.sourceId);
  const details = await src.details(manga.url);
  // keep local title fallback when the source returns an empty title
  if (details.title === '') {
    details.title = manga.title;
  }
  await db.updateMangaDetails(mangaId, details);
  const chapters = await src.chapters(manga.url);
  const added = await db.replaceChapters(mangaId, chapters);
  if (added > 0) {
    await db.touchMangaUpdate(mangaId, new Date().getTime());
  }
  return { addedChapters: added, title: details.title };
}

export interface LibraryUpdateSummary {
  checked: number;
  failed: number;
  newChapters: number;
}

/** Updates every library entry (used by the Updates tab pull-to-refresh and app start). */
export async function updateLibrary(onOne?: (title: string, added: number) => void): Promise<LibraryUpdateSummary> {
  const library = await db.listLibrary(0, '', 'latest');
  const summary: LibraryUpdateSummary = { checked: 0, failed: 0, newChapters: 0 };
  for (let i = 0; i < library.length; i++) {
    try {
      const r = await refreshManga(library[i].id);
      summary.checked++;
      summary.newChapters += r.addedChapters;
      if (onOne !== undefined) {
        onOne(r.title, r.addedChapters);
      }
    } catch (e) {
      summary.failed++;
      summary.checked++;
    }
  }
  return summary;
}

/** Chapters that currently have the "bookmarked" flag (used by the manga page filter). */
export function isChapterRead(c: ChapterItem): boolean {
  return c.read;
}

/** Saves reading progress for a chapter and records it in history. */
export async function saveProgress(mangaId: number, chapterId: number, lastPageRead: number, read: boolean, pageCount: number): Promise<void> {
  await db.saveChapterProgress(chapterId, lastPageRead, read, pageCount);
  if (!isIncognito()) {
    await db.addHistory(mangaId, chapterId, new Date().getTime());
  }
  const m = await db.getManga(mangaId);
  if (m !== null && !m.initialized) {
    // history rows show the cover/title from manga; nothing else to do
  }
}

/** Next chapter id to read after the given one (by source order); -1 when at the end. */
export async function chapterAfter(mangaId: number, currentChapterId: number): Promise<number> {
  const chapters = await db.listChapters(mangaId);
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].id === currentChapterId) {
      return i + 1 < chapters.length ? chapters[i + 1].id : -1;
    }
  }
  return -1;
}

/** Previous chapter id; -1 when at the beginning. */
export async function chapterBefore(mangaId: number, currentChapterId: number): Promise<number> {
  const chapters = await db.listChapters(mangaId);
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i].id === currentChapterId) {
      return i > 0 ? chapters[i - 1].id : -1;
    }
  }
  return -1;
}

/** Removes a manga from the library but keeps chapters/history (re-adding restores state). */
export async function removeFromLibrary(mangaId: number): Promise<void> {
  await db.setFavorite(mangaId, false);
}

/** Continue-reading target: first unread chapter, else the last chapter. */
export async function continueTarget(mangaId: number): Promise<db.DbChapter | null> {
  const chapters = await db.listChapters(mangaId);
  if (chapters.length === 0) {
    return null;
  }
  let lastRead: db.DbChapter | null = null;
  for (let i = 0; i < chapters.length; i++) {
    if (!chapters[i].read) {
      return chapters[i];
    }
    lastRead = chapters[i];
  }
  return lastRead;
}
