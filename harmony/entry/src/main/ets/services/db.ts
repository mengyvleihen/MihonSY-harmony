/** SQLite persistence (relationalStore) for library, chapters, history, bookmarks, repos & sync ledger. */
import { relationalStore } from '@kit.ArkData';
import { appContext } from './app_context';
import {
  ChapterItem,
  LibraryManga,
  MangaItem,
  PageBookmark,
} from '../core/models';

export interface DbChapter {
  id: number;
  mangaId: number;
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
  downloaded: boolean;
  progressUpdatedAt: number;
}

export interface HistoryRow {
  id: number;
  mangaId: number;
  chapterId: number;
  lastRead: number;
  chapterName: string;
  chapterNumber: number;
  manga: LibraryManga;
}

export interface RepoRow {
  url: string;
  name: string;
  indexJson: string;
  updatedAt: number;
  trusted: boolean;
}

export interface InstalledExtensionRow {
  pkg: string;
  repoUrl: string;
  name: string;
  version: string;
  code: number;
  lang: string;
  nsfw: number;
  apkName: string;
  apkUrl: string;
  jarUrl: string;
  iconUrl: string;
  sourcesJson: string;
  extLib: string;
  installed: boolean;
  apkPath: string;
  installedAt: number;
}

const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS manga (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    author TEXT NOT NULL DEFAULT '',
    artist TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    genre TEXT NOT NULL DEFAULT '',
    status INTEGER NOT NULL DEFAULT 0,
    thumbnail_url TEXT NOT NULL DEFAULT '',
    initialized INTEGER NOT NULL DEFAULT 0,
    favorite INTEGER NOT NULL DEFAULT 0,
    category_id INTEGER NOT NULL DEFAULT 0,
    date_added INTEGER NOT NULL DEFAULT 0,
    last_update INTEGER NOT NULL DEFAULT 0,
    viewer_flags INTEGER NOT NULL DEFAULT 0,
    sticky INTEGER NOT NULL DEFAULT 0,
    custom_info TEXT NOT NULL DEFAULT '',
    UNIQUE(source_id, url)
  )`,
  `CREATE TABLE IF NOT EXISTS chapter (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    manga_id INTEGER NOT NULL,
    url TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    chapter_number REAL NOT NULL DEFAULT -1,
    scanlator TEXT NOT NULL DEFAULT '',
    date_upload INTEGER NOT NULL DEFAULT 0,
    read INTEGER NOT NULL DEFAULT 0,
    bookmark INTEGER NOT NULL DEFAULT 0,
    last_page_read INTEGER NOT NULL DEFAULT 0,
    page_count INTEGER NOT NULL DEFAULT 0,
    source_order INTEGER NOT NULL DEFAULT 0,
    downloaded INTEGER NOT NULL DEFAULT 0,
    progress_updated_at INTEGER NOT NULL DEFAULT 0,
    UNIQUE(manga_id, url)
  )`,
  `CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    manga_id INTEGER NOT NULL,
    chapter_id INTEGER NOT NULL,
    last_read INTEGER NOT NULL DEFAULT 0,
    UNIQUE(manga_id, chapter_id)
  )`,
  `CREATE TABLE IF NOT EXISTS page_bookmark (
    source_id TEXT NOT NULL,
    manga_url TEXT NOT NULL,
    chapter_url TEXT NOT NULL,
    page INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (source_id, manga_url, chapter_url, page)
  )`,
  `CREATE TABLE IF NOT EXISTS category (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS repo (
    url TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    index_json TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL DEFAULT 0,
    trusted INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS extension (
    pkg TEXT PRIMARY KEY,
    repo_url TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    version TEXT NOT NULL DEFAULT '',
    code INTEGER NOT NULL DEFAULT 0,
    lang TEXT NOT NULL DEFAULT '',
    nsfw INTEGER NOT NULL DEFAULT 1,
    apk_name TEXT NOT NULL DEFAULT '',
    apk_url TEXT NOT NULL DEFAULT '',
    jar_url TEXT NOT NULL DEFAULT '',
    icon_url TEXT NOT NULL DEFAULT '',
    sources_json TEXT NOT NULL DEFAULT '',
    ext_lib TEXT NOT NULL DEFAULT '',
    installed INTEGER NOT NULL DEFAULT 0,
    apk_path TEXT NOT NULL DEFAULT '',
    installed_at INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS sync_ledger (
    key TEXT PRIMARY KEY,
    synced_at INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS extension_index_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    repo_url TEXT NOT NULL,
    json TEXT NOT NULL
  )`,
];

let store: relationalStore.RdbStore | null = null;

export async function initDatabase(): Promise<void> {
  if (store !== null) {
    return;
  }
  const config: relationalStore.StoreConfig = {
    name: 'mihonsy.db',
    securityLevel: relationalStore.SecurityLevel.S1,
  };
  const s = await relationalStore.getRdbStore(appContext(), config);
  for (let i = 0; i < SCHEMA.length; i++) {
    await s.executeSql(SCHEMA[i]);
  }
  // Lightweight in-place migration for databases created before progress_updated_at existed.
  try {
    await s.executeSql('ALTER TABLE chapter ADD COLUMN progress_updated_at INTEGER NOT NULL DEFAULT 0');
  } catch (e) {
    // column already exists
  }
  store = s;
}

function db(): relationalStore.RdbStore {
  if (store === null) {
    throw new Error('数据库尚未初始化');
  }
  return store;
}

function nowMs(): number {
  return new Date().getTime();
}

async function exec(sql: string, args: relationalStore.ValueType[]): Promise<void> {
  await db().executeSql(sql, args);
}

function s(rs: relationalStore.ResultSet, col: string): string {
  return rs.getString(rs.getColumnIndex(col));
}

function n(rs: relationalStore.ResultSet, col: string): number {
  return rs.getLong(rs.getColumnIndex(col));
}

function mapMangaRow(rs: relationalStore.ResultSet): LibraryManga {
  const id = n(rs, 'id');
  return {
    id: id,
    sourceId: s(rs, 'source_id'),
    url: s(rs, 'url'),
    title: s(rs, 'title'),
    author: s(rs, 'author'),
    artist: s(rs, 'artist'),
    description: s(rs, 'description'),
    genre: s(rs, 'genre'),
    status: n(rs, 'status'),
    thumbnailUrl: s(rs, 'thumbnail_url'),
    initialized: n(rs, 'initialized') !== 0,
    categoryId: n(rs, 'category_id'),
    dateAdded: n(rs, 'date_added'),
    lastUpdate: n(rs, 'last_update'),
    unreadCount: rs.getColumnIndex('unread_count') >= 0 ? n(rs, 'unread_count') : 0,
    totalChapters: rs.getColumnIndex('total_count') >= 0 ? n(rs, 'total_count') : 0,
    lastReadAt: rs.getColumnIndex('last_read_at') >= 0 ? n(rs, 'last_read_at') : 0,
    lastChapterId: 0,
    viewerFlags: n(rs, 'viewer_flags'),
  };
}

const MANGA_SELECT = `SELECT m.*,
  (SELECT COUNT(*) FROM chapter c WHERE c.manga_id = m.id AND c.read = 0) AS unread_count,
  (SELECT COUNT(*) FROM chapter c WHERE c.manga_id = m.id) AS total_count,
  COALESCE((SELECT MAX(h.last_read) FROM history h WHERE h.manga_id = m.id), 0) AS last_read_at
  FROM manga m `;

/** Library entries (favorite = 1) with optional category, filter and sort. */
export async function listLibrary(categoryId: number, filter: string, sort: string): Promise<LibraryManga[]> {
  let sql = MANGA_SELECT + 'WHERE m.favorite = 1 ';
  const args: relationalStore.ValueType[] = [];
  if (categoryId > 0) {
    sql += 'AND m.category_id = ? ';
    args.push(categoryId);
  }
  if (filter === 'unread') {
    sql += 'AND (SELECT COUNT(*) FROM chapter c WHERE c.manga_id = m.id AND c.read = 0) > 0 ';
  } else if (filter === 'completed') {
    sql += 'AND m.status = 2 ';
  } else if (filter === 'started') {
    sql += 'AND COALESCE((SELECT MAX(h.last_read) FROM history h WHERE h.manga_id = m.id), 0) > 0 ';
  }
  if (sort === 'title') {
    sql += 'ORDER BY m.title COLLATE NOCASE ASC';
  } else if (sort === 'date_added') {
    sql += 'ORDER BY m.date_added DESC';
  } else if (sort === 'latest') {
    sql += 'ORDER BY m.last_update DESC';
  } else {
    sql += 'ORDER BY last_read_at DESC, m.date_added DESC';
  }
  const rs = await db().querySql(sql, args);
  const out: LibraryManga[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push(mapMangaRow(rs));
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function getManga(id: number): Promise<LibraryManga | null> {
  const rs = await db().querySql(MANGA_SELECT + 'WHERE m.id = ?', [id]);
  try {
    if (rs.goToNextRow()) {
      return mapMangaRow(rs);
    }
    return null;
  } finally {
    rs.close();
  }
}

export async function findMangaId(sourceId: string, url: string): Promise<number> {
  const rs = await db().querySql('SELECT id FROM manga WHERE source_id = ? AND url = ? LIMIT 1', [sourceId, url]);
  try {
    if (rs.goToNextRow()) {
      return n(rs, 'id');
    }
    return -1;
  } finally {
    rs.close();
  }
}

export async function insertManga(item: MangaItem, favorite: boolean, categoryId: number): Promise<number> {
  const vb: relationalStore.ValuesBucket = {
    'source_id': item.sourceId,
    'url': item.url,
    'title': item.title,
    'author': item.author,
    'artist': item.artist,
    'description': item.description,
    'genre': item.genre,
    'status': item.status,
    'thumbnail_url': item.thumbnailUrl,
    'initialized': item.initialized ? 1 : 0,
    'favorite': favorite ? 1 : 0,
    'category_id': categoryId,
    'date_added': nowMs(),
    'last_update': 0,
    'viewer_flags': 0,
    'sticky': 0,
    'custom_info': '',
  };
  return await db().insert('manga', vb);
}

export async function updateMangaDetails(id: number, item: MangaItem): Promise<void> {
  await exec(
    'UPDATE manga SET title = ?, author = ?, artist = ?, description = ?, genre = ?, status = ?, thumbnail_url = ?, initialized = 1 WHERE id = ?',
    [item.title, item.author, item.artist, item.description, item.genre, item.status, item.thumbnailUrl, id],
  );
}

export async function setFavorite(id: number, favorite: boolean): Promise<void> {
  if (favorite) {
    await exec('UPDATE manga SET favorite = 1, date_added = ? WHERE id = ?', [nowMs(), id]);
  } else {
    await exec('UPDATE manga SET favorite = 0 WHERE id = ?', [id]);
  }
}

export async function deleteManga(id: number): Promise<void> {
  await exec('DELETE FROM chapter WHERE manga_id = ?', [id]);
  await exec('DELETE FROM history WHERE manga_id = ?', [id]);
  await exec('DELETE FROM manga WHERE id = ?', [id]);
}

export async function setSticky(id: number, sticky: number): Promise<void> {
  await exec('UPDATE manga SET sticky = ? WHERE id = ?', [sticky, id]);
}

export async function getSticky(id: number): Promise<number> {
  const rs = await db().querySql('SELECT sticky FROM manga WHERE id = ?', [id]);
  try {
    if (rs.goToNextRow()) {
      return n(rs, 'sticky');
    }
    return 0;
  } finally {
    rs.close();
  }
}

export async function setViewerFlags(id: number, flags: number): Promise<void> {
  await exec('UPDATE manga SET viewer_flags = ? WHERE id = ?', [flags, id]);
}

export async function setCustomInfo(id: number, info: string): Promise<void> {
  await exec('UPDATE manga SET custom_info = ? WHERE id = ?', [info, id]);
}

export async function setMangaCategory(id: number, categoryId: number): Promise<void> {
  await exec('UPDATE manga SET category_id = ? WHERE id = ?', [categoryId, id]);
}

export async function touchMangaUpdate(id: number, ts: number): Promise<void> {
  await exec('UPDATE manga SET last_update = ? WHERE id = ?', [ts, id]);
}

/* ------------------------------------------------------------------ */
/* Chapters                                                            */
/* ------------------------------------------------------------------ */

function mapChapterRow(rs: relationalStore.ResultSet): DbChapter {
  return {
    id: n(rs, 'id'),
    mangaId: n(rs, 'manga_id'),
    url: s(rs, 'url'),
    name: s(rs, 'name'),
    chapterNumber: rs.getDouble(rs.getColumnIndex('chapter_number')),
    scanlator: s(rs, 'scanlator'),
    dateUpload: n(rs, 'date_upload'),
    read: n(rs, 'read') !== 0,
    bookmark: n(rs, 'bookmark') !== 0,
    lastPageRead: n(rs, 'last_page_read'),
    pageCount: n(rs, 'page_count'),
    sourceOrder: n(rs, 'source_order'),
    downloaded: n(rs, 'downloaded') !== 0,
    progressUpdatedAt: n(rs, 'progress_updated_at'),
  };
}

export async function listChapters(mangaId: number): Promise<DbChapter[]> {
  const rs = await db().querySql('SELECT * FROM chapter WHERE manga_id = ? ORDER BY source_order ASC', [mangaId]);
  const out: DbChapter[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push(mapChapterRow(rs));
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function getChapter(id: number): Promise<DbChapter | null> {
  const rs = await db().querySql('SELECT * FROM chapter WHERE id = ?', [id]);
  try {
    if (rs.goToNextRow()) {
      return mapChapterRow(rs);
    }
    return null;
  } finally {
    rs.close();
  }
}

export async function findChapterByUrl(mangaId: number, url: string): Promise<DbChapter | null> {
  const rs = await db().querySql('SELECT * FROM chapter WHERE manga_id = ? AND url = ?', [mangaId, url]);
  try {
    if (rs.goToNextRow()) {
      return mapChapterRow(rs);
    }
    return null;
  } finally {
    rs.close();
  }
}

/**
 * Syncs the chapter list of a manga: existing rows keep read/bookmark/progress/download state,
 * new chapters are inserted and chapters gone from the source are removed (SY's
 * SyncChaptersWithSource behaviour without the smart-update heuristics).
 * Returns the number of newly inserted chapters.
 */
export async function replaceChapters(mangaId: number, chapters: ChapterItem[]): Promise<number> {
  const existing = await listChapters(mangaId);
  const byUrl: Record<string, DbChapter> = {};
  for (let i = 0; i < existing.length; i++) {
    byUrl[existing[i].url] = existing[i];
  }
  const seen: Record<string, boolean> = {};
  let added = 0;
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    seen[c.url] = true;
    const old = byUrl[c.url];
    if (old !== undefined) {
      await exec('UPDATE chapter SET name = ?, chapter_number = ?, date_upload = ?, source_order = ? WHERE id = ?', [
        c.name,
        c.chapterNumber,
        c.dateUpload,
        i,
        old.id,
      ]);
    } else {
      const vb: relationalStore.ValuesBucket = {
        'manga_id': mangaId,
        'url': c.url,
        'name': c.name,
        'chapter_number': c.chapterNumber,
        'scanlator': c.scanlator,
        'date_upload': c.dateUpload,
        'read': 0,
        'bookmark': 0,
        'last_page_read': 0,
        'page_count': 0,
        'source_order': i,
        'downloaded': 0,
      };
      await db().insert('chapter', vb);
      added++;
    }
  }
  for (let i = 0; i < existing.length; i++) {
    if (seen[existing[i].url] !== true) {
      await exec('DELETE FROM chapter WHERE id = ?', [existing[i].id]);
    }
  }
  return added;
}

export async function saveChapterProgress(chapterId: number, lastPageRead: number, read: boolean, pageCount: number): Promise<void> {
  const now = nowMs();
  if (pageCount > 0) {
    await exec('UPDATE chapter SET last_page_read = ?, read = ?, page_count = ?, progress_updated_at = ? WHERE id = ?', [
      lastPageRead,
      read ? 1 : 0,
      pageCount,
      now,
      chapterId,
    ]);
  } else {
    await exec('UPDATE chapter SET last_page_read = ?, read = ?, progress_updated_at = ? WHERE id = ?', [lastPageRead, read ? 1 : 0, now, chapterId]);
  }
}

export async function setChapterBookmark(chapterId: number, bookmark: boolean): Promise<void> {
  await exec('UPDATE chapter SET bookmark = ? WHERE id = ?', [bookmark ? 1 : 0, chapterId]);
}

export async function setChapterDownloaded(chapterId: number, downloaded: boolean): Promise<void> {
  await exec('UPDATE chapter SET downloaded = ? WHERE id = ?', [downloaded ? 1 : 0, chapterId]);
}

export async function markChaptersRead(mangaId: number, read: boolean): Promise<void> {
  await exec('UPDATE chapter SET read = ?, progress_updated_at = ? WHERE manga_id = ?', [read ? 1 : 0, nowMs(), mangaId]);
}

/** Next chapter to read: the first unread chapter in reading order (source_order ascending). */
export async function nextChapterToRead(mangaId: number): Promise<DbChapter | null> {
  const rs = await db().querySql('SELECT * FROM chapter WHERE manga_id = ? ORDER BY source_order ASC', [mangaId]);
  try {
    let lastRead: DbChapter | null = null;
    while (rs.goToNextRow()) {
      const c = mapChapterRow(rs);
      if (!c.read) {
        return c;
      }
      lastRead = c;
    }
    return lastRead;
  } finally {
    rs.close();
  }
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

export async function addHistory(mangaId: number, chapterId: number, ts: number): Promise<void> {
  await exec('DELETE FROM history WHERE manga_id = ? AND chapter_id = ?', [mangaId, chapterId]);
  const vb: relationalStore.ValuesBucket = { 'manga_id': mangaId, 'chapter_id': chapterId, 'last_read': ts };
  await db().insert('history', vb);
}

export async function listHistory(limit: number): Promise<HistoryRow[]> {
  const sql = MANGA_SELECT + 'WHERE m.id IN (SELECT DISTINCT manga_id FROM history) ';
  const rsManga = await db().querySql(sql);
  const mangas: Record<number, LibraryManga> = {};
  try {
    while (rsManga.goToNextRow()) {
      const m = mapMangaRow(rsManga);
      mangas[m.id] = m;
    }
  } finally {
    rsManga.close();
  }
  const rs = await db().querySql(
    'SELECT h.id AS hid, h.manga_id AS hid_manga, h.chapter_id AS hid_chapter, h.last_read AS hid_last_read, c.name AS c_name, c.chapter_number AS c_num FROM history h LEFT JOIN chapter c ON c.id = h.chapter_id ORDER BY h.last_read DESC LIMIT ?',
    [limit],
  );
  const out: HistoryRow[] = [];
  try {
    while (rs.goToNextRow()) {
      const mangaId = n(rs, 'hid_manga');
      const m = mangas[mangaId];
      if (m === undefined) {
        continue;
      }
      out.push({
        id: n(rs, 'hid'),
        mangaId: mangaId,
        chapterId: n(rs, 'hid_chapter'),
        lastRead: n(rs, 'hid_last_read'),
        chapterName: rs.isColumnNull(rs.getColumnIndex('c_name')) ? '' : s(rs, 'c_name'),
        chapterNumber: rs.isColumnNull(rs.getColumnIndex('c_num')) ? -1 : rs.getDouble(rs.getColumnIndex('c_num')),
        manga: m,
      });
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function removeHistory(id: number): Promise<void> {
  await exec('DELETE FROM history WHERE id = ?', [id]);
}

export async function clearHistory(): Promise<void> {
  await exec('DELETE FROM history', []);
}

/* ------------------------------------------------------------------ */
/* Page bookmarks                                                      */
/* ------------------------------------------------------------------ */

function mapBookmarkRow(rs: relationalStore.ResultSet): PageBookmark {
  return {
    sourceId: s(rs, 'source_id'),
    mangaUrl: s(rs, 'manga_url'),
    chapterUrl: s(rs, 'chapter_url'),
    page: n(rs, 'page'),
    createdAt: n(rs, 'created_at'),
    deletedAt: n(rs, 'deleted_at'),
  };
}

export async function listBookmarks(includeDeleted: boolean): Promise<PageBookmark[]> {
  const sql = includeDeleted
    ? 'SELECT * FROM page_bookmark ORDER BY created_at DESC'
    : 'SELECT * FROM page_bookmark WHERE deleted_at = 0 ORDER BY created_at DESC';
  const rs = await db().querySql(sql);
  const out: PageBookmark[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push(mapBookmarkRow(rs));
    }
  } finally {
    rs.close();
  }
  return out;
}

/** Inserts a bookmark, or revives (clears deleted_at) an existing tombstoned row. */
export async function addPageBookmark(b: PageBookmark): Promise<void> {
  await exec(
    'INSERT INTO page_bookmark (source_id, manga_url, chapter_url, page, created_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(source_id, manga_url, chapter_url, page) DO UPDATE SET created_at = excluded.created_at, deleted_at = 0',
    [b.sourceId, b.mangaUrl, b.chapterUrl, b.page, b.createdAt, b.deletedAt],
  );
}

export async function softDeleteBookmark(sourceId: string, mangaUrl: string, chapterUrl: string, page: number, ts: number): Promise<void> {
  await exec(
    'UPDATE page_bookmark SET deleted_at = ? WHERE source_id = ? AND manga_url = ? AND chapter_url = ? AND page = ?',
    [ts, sourceId, mangaUrl, chapterUrl, page],
  );
}

/** Applies a merged remote bookmark list (including tombstones) on top of local rows. */
export async function applyBookmarkMerge(merged: PageBookmark[]): Promise<void> {
  for (let i = 0; i < merged.length; i++) {
    const b = merged[i];
    await exec(
      'INSERT INTO page_bookmark (source_id, manga_url, chapter_url, page, created_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(source_id, manga_url, chapter_url, page) DO UPDATE SET created_at = excluded.created_at, deleted_at = excluded.deleted_at',
      [b.sourceId, b.mangaUrl, b.chapterUrl, b.page, b.createdAt, b.deletedAt],
    );
  }
}

/* ------------------------------------------------------------------ */
/* Categories / repos / extensions / ledger                            */
/* ------------------------------------------------------------------ */

export async function listCategories(): Promise<string[]> {
  const rs = await db().querySql('SELECT name FROM category ORDER BY sort_order ASC, id ASC');
  const out: string[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push(s(rs, 'name'));
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function ensureCategory(name: string): Promise<void> {
  await exec('INSERT OR IGNORE INTO category (name, sort_order) VALUES (?, 0)', [name]);
}

export async function listRepos(): Promise<RepoRow[]> {
  const rs = await db().querySql('SELECT * FROM repo ORDER BY url ASC');
  const out: RepoRow[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push({
        url: s(rs, 'url'),
        name: s(rs, 'name'),
        indexJson: s(rs, 'index_json'),
        updatedAt: n(rs, 'updated_at'),
        trusted: n(rs, 'trusted') !== 0,
      });
    }
  } finally {
    rs.close();
  }
  return out;
}

/** Incremental repo index cache: each extension is stored as one JSON row. */
export interface CachedExtension {
  pkg: string;
  repoUrl: string;
  json: string;
}

export async function saveRepoIndex(repoUrl: string, repoName: string, extensionsJson: string[], updatedAt: number): Promise<void> {
  await exec('DELETE FROM extension_index_cache WHERE repo_url = ?', [repoUrl]);
  for (let i = 0; i < extensionsJson.length; i++) {
    await exec('INSERT INTO extension_index_cache (repo_url, json) VALUES (?, ?)', [repoUrl, extensionsJson[i]]);
  }
  await exec('UPDATE repo SET name = ?, updated_at = ? WHERE url = ?', [repoName, updatedAt, repoUrl]);
}

/** Stores the repo-level metadata (name, shortName, fingerprint, icon, contact) as JSON. */
export async function saveRepoMeta(url: string, metaJson: string, updatedAt: number): Promise<void> {
  await exec('UPDATE repo SET index_json = ?, updated_at = ? WHERE url = ?', [metaJson, updatedAt, url]);
}

export async function upsertRepo(url: string, name: string, trusted: boolean): Promise<void> {
  const rs = await db().querySql('SELECT url FROM repo WHERE url = ?', [url]);
  let exists = false;
  try {
    exists = rs.goToNextRow();
  } finally {
    rs.close();
  }
  if (exists) {
    await exec('UPDATE repo SET name = ?, trusted = ? WHERE url = ?', [name, trusted ? 1 : 0, url]);
  } else {
    const vb: relationalStore.ValuesBucket = { 'url': url, 'name': name, 'index_json': '', 'updated_at': 0, 'trusted': trusted ? 1 : 0 };
    await db().insert('repo', vb);
  }
}

export async function deleteRepo(url: string): Promise<void> {
  await exec('DELETE FROM repo WHERE url = ?', [url]);
  await exec('DELETE FROM extension_index_cache WHERE repo_url = ?', [url]);
}

export async function setRepoTrusted(url: string, trusted: boolean): Promise<void> {
  await exec('UPDATE repo SET trusted = ? WHERE url = ?', [trusted ? 1 : 0, url]);
}

export async function loadCachedExtensions(repoUrl: string): Promise<string[]> {
  const rs = await db().querySql('SELECT json FROM extension_index_cache WHERE repo_url = ?', [repoUrl]);
  const out: string[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push(s(rs, 'json'));
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function listInstalledExtensions(): Promise<InstalledExtensionRow[]> {
  const rs = await db().querySql('SELECT * FROM extension WHERE installed = 1 ORDER BY name ASC');
  const out: InstalledExtensionRow[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push(mapExtensionRow(rs));
    }
  } finally {
    rs.close();
  }
  return out;
}

function mapExtensionRow(rs: relationalStore.ResultSet): InstalledExtensionRow {
  return {
    pkg: s(rs, 'pkg'),
    repoUrl: s(rs, 'repo_url'),
    name: s(rs, 'name'),
    version: s(rs, 'version'),
    code: n(rs, 'code'),
    lang: s(rs, 'lang'),
    nsfw: n(rs, 'nsfw'),
    apkName: s(rs, 'apk_name'),
    apkUrl: s(rs, 'apk_url'),
    jarUrl: s(rs, 'jar_url'),
    iconUrl: s(rs, 'icon_url'),
    sourcesJson: s(rs, 'sources_json'),
    extLib: s(rs, 'ext_lib'),
    installed: n(rs, 'installed') !== 0,
    apkPath: s(rs, 'apk_path'),
    installedAt: n(rs, 'installed_at'),
  };
}

export async function saveExtensionInstalled(row: InstalledExtensionRow): Promise<void> {
  await exec(
    `INSERT INTO extension (pkg, repo_url, name, version, code, lang, nsfw, apk_name, apk_url, jar_url, icon_url, sources_json, ext_lib, installed, apk_path, installed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(pkg) DO UPDATE SET repo_url = excluded.repo_url, name = excluded.name, version = excluded.version, code = excluded.code, lang = excluded.lang, nsfw = excluded.nsfw, apk_name = excluded.apk_name, apk_url = excluded.apk_url, jar_url = excluded.jar_url, icon_url = excluded.icon_url, sources_json = excluded.sources_json, ext_lib = excluded.ext_lib, installed = excluded.installed, apk_path = excluded.apk_path, installed_at = excluded.installed_at`,
    [
      row.pkg,
      row.repoUrl,
      row.name,
      row.version,
      row.code,
      row.lang,
      row.nsfw,
      row.apkName,
      row.apkUrl,
      row.jarUrl,
      row.iconUrl,
      row.sourcesJson,
      row.extLib,
      row.installed ? 1 : 0,
      row.apkPath,
      row.installedAt,
    ],
  );
}

export async function deleteInstalledExtension(pkg: string): Promise<void> {
  await exec('DELETE FROM extension WHERE pkg = ?', [pkg]);
}

export async function getLedger(): Promise<Record<string, number>> {
  const rs = await db().querySql('SELECT key, synced_at FROM sync_ledger');
  const out: Record<string, number> = {};
  try {
    while (rs.goToNextRow()) {
      out[s(rs, 'key')] = n(rs, 'synced_at');
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function replaceLedger(ledger: Record<string, number>): Promise<void> {
  await exec('DELETE FROM sync_ledger', []);
  const keys = Object.keys(ledger);
  for (let i = 0; i < keys.length; i++) {
    const vb: relationalStore.ValuesBucket = { 'key': keys[i], 'synced_at': ledger[keys[i]] };
    await db().insert('sync_ledger', vb);
  }
}

/* ------------------------------------------------------------------ */
/* Sync export / import helpers                                        */
/* ------------------------------------------------------------------ */

/** Library manga with the extra columns needed by the sync envelope. */
export interface SyncMangaRow {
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

export interface SyncChapterRow {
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

export interface SyncHistoryRow {
  sourceId: string;
  mangaUrl: string;
  chapterUrl: string;
  lastRead: number;
}

export async function listSyncMangas(): Promise<SyncMangaRow[]> {
  const sql = `SELECT m.*, COALESCE((SELECT c.name FROM category c WHERE c.id = m.category_id), '') AS category_name
    FROM manga m WHERE m.favorite = 1 ORDER BY m.id ASC`;
  const rs = await db().querySql(sql, []);
  const out: SyncMangaRow[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push({
        sourceId: s(rs, 'source_id'),
        url: s(rs, 'url'),
        title: s(rs, 'title'),
        author: s(rs, 'author'),
        artist: s(rs, 'artist'),
        description: s(rs, 'description'),
        genre: s(rs, 'genre'),
        status: n(rs, 'status'),
        thumbnailUrl: s(rs, 'thumbnail_url'),
        initialized: n(rs, 'initialized') !== 0,
        category: s(rs, 'category_name'),
        dateAdded: n(rs, 'date_added'),
        lastUpdate: n(rs, 'last_update'),
        sticky: n(rs, 'sticky'),
        viewerFlags: n(rs, 'viewer_flags'),
        customInfo: s(rs, 'custom_info'),
      });
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function listSyncChapters(): Promise<SyncChapterRow[]> {
  const sql = `SELECT m.source_id AS m_source, m.url AS m_url, c.* FROM chapter c JOIN manga m ON m.id = c.manga_id
    WHERE m.favorite = 1 ORDER BY c.manga_id ASC, c.source_order ASC`;
  const rs = await db().querySql(sql, []);
  const out: SyncChapterRow[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push({
        sourceId: s(rs, 'm_source'),
        mangaUrl: s(rs, 'm_url'),
        url: s(rs, 'url'),
        name: s(rs, 'name'),
        chapterNumber: rs.getDouble(rs.getColumnIndex('chapter_number')),
        scanlator: s(rs, 'scanlator'),
        dateUpload: n(rs, 'date_upload'),
        read: n(rs, 'read') !== 0,
        bookmark: n(rs, 'bookmark') !== 0,
        lastPageRead: n(rs, 'last_page_read'),
        pageCount: n(rs, 'page_count'),
        sourceOrder: n(rs, 'source_order'),
        progressUpdatedAt: n(rs, 'progress_updated_at'),
      });
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function listSyncHistory(): Promise<SyncHistoryRow[]> {
  const sql = `SELECT m.source_id AS m_source, m.url AS m_url, c.url AS c_url, h.last_read AS h_last
    FROM history h JOIN manga m ON m.id = h.manga_id LEFT JOIN chapter c ON c.id = h.chapter_id`;
  const rs = await db().querySql(sql, []);
  const out: SyncHistoryRow[] = [];
  try {
    while (rs.goToNextRow()) {
      const chapterUrl = rs.isColumnNull(rs.getColumnIndex('c_url')) ? '' : s(rs, 'c_url');
      if (chapterUrl === '') {
        continue;
      }
      out.push({
        sourceId: s(rs, 'm_source'),
        mangaUrl: s(rs, 'm_url'),
        chapterUrl: chapterUrl,
        lastRead: n(rs, 'h_last'),
      });
    }
  } finally {
    rs.close();
  }
  return out;
}

/** Inserts a synced manga (favorite = 1) or returns the existing row id. */
export async function importSyncManga(row: SyncMangaRow, categoryId: number, now: number): Promise<number> {
  const existing = await findMangaId(row.sourceId, row.url);
  if (existing >= 0) {
    await exec('UPDATE manga SET favorite = 1 WHERE id = ?', [existing]);
    return existing;
  }
  const vb: relationalStore.ValuesBucket = {
    'source_id': row.sourceId,
    'url': row.url,
    'title': row.title,
    'author': row.author,
    'artist': row.artist,
    'description': row.description,
    'genre': row.genre,
    'status': row.status,
    'thumbnail_url': row.thumbnailUrl,
    'initialized': row.initialized ? 1 : 0,
    'favorite': 1,
    'category_id': categoryId,
    'date_added': row.dateAdded > 0 ? row.dateAdded : now,
    'last_update': row.lastUpdate,
    'sticky': row.sticky,
    'viewer_flags': row.viewerFlags,
    'custom_info': row.customInfo,
  };
  return await db().insert('manga', vb);
}

/** Inserts a synced chapter or merges its read flags (OR) and progress (max) into the local row. */
export async function importSyncChapter(mangaId: number, ch: SyncChapterRow, mergeRead: boolean): Promise<void> {
  const existing = await findChapterByUrl(mangaId, ch.url);
  if (existing === null) {
    const vb: relationalStore.ValuesBucket = {
      'manga_id': mangaId,
      'url': ch.url,
      'name': ch.name,
      'chapter_number': ch.chapterNumber,
      'scanlator': ch.scanlator,
      'date_upload': ch.dateUpload,
      'read': ch.read ? 1 : 0,
      'bookmark': ch.bookmark ? 1 : 0,
      'last_page_read': ch.lastPageRead,
      'page_count': ch.pageCount,
      'source_order': ch.sourceOrder,
      'downloaded': 0,
      'progress_updated_at': ch.progressUpdatedAt,
    };
    await db().insert('chapter', vb);
    return;
  }
  if (!mergeRead) {
    return;
  }
  const read = existing.read || ch.read;
  const lastPage = Math.max(existing.lastPageRead, ch.lastPageRead);
  const count = Math.max(existing.pageCount, ch.pageCount);
  const stamp = Math.max(existing.progressUpdatedAt, ch.progressUpdatedAt);
  await exec('UPDATE chapter SET read = ?, last_page_read = ?, page_count = ?, progress_updated_at = ? WHERE id = ?', [
    read ? 1 : 0,
    lastPage,
    count,
    stamp,
    existing.id,
  ]);
}

/** Applies a merged light-channel progress entry to an existing chapter (no-op when unknown). */
export async function importSyncProgress(sourceId: string, mangaUrl: string, chapterUrl: string, lastPageRead: number, read: boolean, pageCount: number): Promise<void> {
  const mangaId = await findMangaId(sourceId, mangaUrl);
  if (mangaId < 0) {
    return;
  }
  const ch = await findChapterByUrl(mangaId, chapterUrl);
  if (ch === null) {
    return;
  }
  const count = pageCount > ch.pageCount ? pageCount : ch.pageCount;
  const stamp = Math.max(ch.progressUpdatedAt, nowMs());
  await exec('UPDATE chapter SET read = ?, last_page_read = ?, page_count = ?, progress_updated_at = ? WHERE id = ?', [
    read ? 1 : 0,
    lastPageRead,
    count,
    stamp,
    ch.id,
  ]);
}

/** Imports a live history entry (only newer than the local one wins). */
export async function importSyncHistory(sourceId: string, mangaUrl: string, chapterUrl: string, lastRead: number): Promise<void> {
  const mangaId = await findMangaId(sourceId, mangaUrl);
  if (mangaId < 0) {
    return;
  }
  const ch = await findChapterByUrl(mangaId, chapterUrl);
  if (ch === null) {
    return;
  }
  const rs = await db().querySql('SELECT last_read FROM history WHERE manga_id = ? AND chapter_id = ? LIMIT 1', [mangaId, ch.id]);
  let existing = -1;
  try {
    if (rs.goToNextRow()) {
      existing = n(rs, 'last_read');
    }
  } finally {
    rs.close();
  }
  if (existing < 0) {
    await addHistory(mangaId, ch.id, lastRead);
  } else if (lastRead > existing) {
    await exec('UPDATE history SET last_read = ? WHERE manga_id = ? AND chapter_id = ?', [lastRead, mangaId, ch.id]);
  }
}

/** Deletes one history row matched by source/manga/chapter urls (used by a remote "clear history"). */
export async function deleteHistoryByUrl(sourceId: string, mangaUrl: string, chapterUrl: string): Promise<void> {
  const mangaId = await findMangaId(sourceId, mangaUrl);
  if (mangaId < 0) {
    return;
  }
  const ch = await findChapterByUrl(mangaId, chapterUrl);
  if (ch === null) {
    return;
  }
  await exec('DELETE FROM history WHERE manga_id = ? AND chapter_id = ?', [mangaId, ch.id]);
}

/** Returns the id of a category by name, creating it when missing (0 on failure). */
export async function categoryIdOf(name: string): Promise<number> {
  if (name === '') {
    return 0;
  }
  await ensureCategory(name);
  const rs = await db().querySql('SELECT id FROM category WHERE name = ? LIMIT 1', [name]);
  try {
    if (rs.goToNextRow()) {
      return n(rs, 'id');
    }
    return 0;
  } finally {
    rs.close();
  }
}

/** Whether the manga is on the shelf (favorite flag). */
export async function isFavorite(id: number): Promise<boolean> {
  const rs = await db().querySql('SELECT favorite FROM manga WHERE id = ? LIMIT 1', [id]);
  try {
    if (rs.goToNextRow()) {
      return n(rs, 'favorite') !== 0;
    }
    return false;
  } finally {
    rs.close();
  }
}

/* ------------------------------------------------------------------ */
/* Repository cleanup, downloads, bookmarks, categories, stats         */
/* ------------------------------------------------------------------ */

export interface RepoWithCount {
  url: string;
  name: string;
  count: number;
  updatedAt: number;
  trusted: boolean;
}

/** Repositories with the number of cached extensions, for the repository manager UI. */
export async function listReposWithCount(): Promise<RepoWithCount[]> {
  const rows = await listRepos();
  const out: RepoWithCount[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rs = await db().querySql('SELECT COUNT(*) AS c FROM extension_index_cache WHERE repo_url = ?', [r.url]);
    let count = 0;
    try {
      if (rs.goToNextRow()) {
        count = n(rs, 'c');
      }
    } finally {
      rs.close();
    }
    out.push({ url: r.url, name: r.name, count: count, updatedAt: r.updatedAt, trusted: r.trusted });
  }
  return out;
}

/**
 * Removes repositories that older builds auto-registered as built-in (trusted = 1).
 * The app no longer bundles any repository links; only user-added rows survive.
 */
export async function deleteAutoSeededRepos(): Promise<number> {
  const rows = await listRepos();
  let removed = 0;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].trusted) {
      await deleteRepo(rows[i].url);
      removed++;
    }
  }
  return removed;
}

export interface DownloadedChapterRow {
  chapterId: number;
  mangaId: number;
  chapterName: string;
  mangaTitle: string;
  thumbnailUrl: string;
  sourceId: string;
  mangaUrl: string;
  pageCount: number;
}

export async function listDownloadedChapters(): Promise<DownloadedChapterRow[]> {
  const rs = await db().querySql(
    `SELECT c.id AS chapter_id, c.manga_id AS manga_id, c.name AS chapter_name, c.page_count AS page_count,
            m.title AS manga_title, m.thumbnail_url AS thumbnail_url, m.source_id AS source_id, m.url AS manga_url
       FROM chapter c JOIN manga m ON m.id = c.manga_id
      WHERE c.downloaded = 1
      ORDER BY c.manga_id ASC, c.source_order ASC`,
  );
  const out: DownloadedChapterRow[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push({
        chapterId: n(rs, 'chapter_id'),
        mangaId: n(rs, 'manga_id'),
        chapterName: s(rs, 'chapter_name'),
        mangaTitle: s(rs, 'manga_title'),
        thumbnailUrl: s(rs, 'thumbnail_url'),
        sourceId: s(rs, 'source_id'),
        mangaUrl: s(rs, 'manga_url'),
        pageCount: n(rs, 'page_count'),
      });
    }
  } finally {
    rs.close();
  }
  return out;
}

export async function listDownloadedMangaIds(): Promise<number[]> {
  const rs = await db().querySql('SELECT DISTINCT manga_id FROM chapter WHERE downloaded = 1');
  const out: number[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push(n(rs, 'manga_id'));
    }
  } finally {
    rs.close();
  }
  return out;
}

export interface BookmarkedChapterRow {
  chapterId: number;
  mangaId: number;
  chapterName: string;
  mangaTitle: string;
  thumbnailUrl: string;
}

export async function listBookmarkedChapters(): Promise<BookmarkedChapterRow[]> {
  const rs = await db().querySql(
    `SELECT c.id AS chapter_id, c.manga_id AS manga_id, c.name AS chapter_name,
            m.title AS manga_title, m.thumbnail_url AS thumbnail_url
       FROM chapter c JOIN manga m ON m.id = c.manga_id
      WHERE c.bookmark = 1
      ORDER BY c.date_upload DESC, c.id DESC
      LIMIT 500`,
  );
  const out: BookmarkedChapterRow[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push({
        chapterId: n(rs, 'chapter_id'),
        mangaId: n(rs, 'manga_id'),
        chapterName: s(rs, 'chapter_name'),
        mangaTitle: s(rs, 'manga_title'),
        thumbnailUrl: s(rs, 'thumbnail_url'),
      });
    }
  } finally {
    rs.close();
  }
  return out;
}

export interface CategoryRow {
  id: number;
  name: string;
  count: number;
}

/** Categories with the number of shelf entries assigned to each. */
export async function listCategoryRows(): Promise<CategoryRow[]> {
  const rs = await db().querySql(
    `SELECT c.id AS id, c.name AS name,
            (SELECT COUNT(*) FROM manga m WHERE m.category_id = c.id AND m.favorite = 1) AS cnt
       FROM category c ORDER BY c.sort_order ASC, c.id ASC`,
  );
  const out: CategoryRow[] = [];
  try {
    while (rs.goToNextRow()) {
      out.push({ id: n(rs, 'id'), name: s(rs, 'name'), count: n(rs, 'cnt') });
    }
  } finally {
    rs.close();
  }
  return out;
}

/** Creates a category (if needed) and returns its id; 0 when the name is blank or duplicated. */
export async function saveCategory(name: string): Promise<number> {
  const clean = name.trim();
  if (clean === '') {
    return 0;
  }
  const existing = await categoryIdOf(clean);
  return existing;
}

export async function renameCategory(id: number, name: string): Promise<void> {
  const clean = name.trim();
  if (clean === '' || id <= 0) {
    return;
  }
  await exec('UPDATE category SET name = ? WHERE id = ?', [clean, id]);
}

/** Deletes a category and moves its shelf entries back to the default category (0). */
export async function deleteCategoryRow(id: number): Promise<void> {
  if (id <= 0) {
    return;
  }
  await exec('UPDATE manga SET category_id = 0 WHERE category_id = ?', [id]);
  await exec('DELETE FROM category WHERE id = ?', [id]);
}

export interface LibraryStatsRows {
  shelfCount: number;
  chapterCount: number;
  readChapters: number;
  downloadedChapters: number;
  historyCount: number;
  bookmarkCount: number;
  categoryCount: number;
  repoCount: number;
  extensionCount: number;
}

async function countSql(sql: string, args: relationalStore.ValueType[]): Promise<number> {
  const rs = await db().querySql(sql, args);
  try {
    if (rs.goToNextRow()) {
      return n(rs, 'c');
    }
    return 0;
  } finally {
    rs.close();
  }
}

export async function getStats(): Promise<LibraryStatsRows> {
  return {
    shelfCount: await countSql('SELECT COUNT(*) AS c FROM manga WHERE favorite = 1', []),
    chapterCount: await countSql('SELECT COUNT(*) AS c FROM chapter', []),
    readChapters: await countSql('SELECT COUNT(*) AS c FROM chapter WHERE read = 1', []),
    downloadedChapters: await countSql('SELECT COUNT(*) AS c FROM chapter WHERE downloaded = 1', []),
    historyCount: await countSql('SELECT COUNT(*) AS c FROM history', []),
    bookmarkCount: await countSql('SELECT COUNT(*) AS c FROM page_bookmark WHERE deleted_at = 0', []),
    categoryCount: await countSql('SELECT COUNT(*) AS c FROM category', []),
    repoCount: await countSql('SELECT COUNT(*) AS c FROM repo', []),
    extensionCount: await countSql('SELECT COUNT(*) AS c FROM extension WHERE installed = 1', []),
  };
}
