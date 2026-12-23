/**
 * MihonSY for HarmonyOS NEXT — shared data model (pure ArkTS/TS, no @ohos imports).
 *
 * The same file is executed by ArkTS (app) and by Node (unit tests in /tools).
 * Keep it free of enums, `any` and Node/DOM globals.
 */

/* ------------------------------------------------------------------ */
/* Extension repositories                                              */
/* ------------------------------------------------------------------ */

export interface ExtensionRepoConfig {
  url: string;
  name: string;
  builtin: boolean;
}

/**
 * The two extension repositories requested by the port.
 *  - Keiyoushi publishes a gzip-compressed protobuf index (v2 format, field 101).
 *  - copymanga-copy20 (TheNano) publishes the classic `index.min.json`.
 */
export const BUILTIN_REPOS: ExtensionRepoConfig[] = [
  {
    url: 'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb',
    name: 'Keiyoushi',
    builtin: true,
  },
  {
    url: 'https://raw.githubusercontent.com/LittleSurvival/copymanga-copy20/repo/index.min.json',
    name: 'TheNano (copymanga-copy20)',
    builtin: true,
  },
];

/** Content preference levels used by the new index (field 7) and the UI. */
export const NSFW_SAFE = 1;
export const NSFW_MIXED = 2;
export const NSFW_NSFW = 3;

export interface SourceRef {
  /** Decimal string: source ids are random 64-bit values and do not fit in a double. */
  id: string;
  pkg: string;
  name: string;
  lang: string;
  baseUrl: string;
}

export interface ExtensionMeta {
  repoUrl: string;
  repoName: string;
  name: string;
  pkg: string;
  version: string;
  code: number;
  lang: string;
  /** 1 = safe, 2 = mixed, 3 = 18+. Legacy JSON nsfw=0/1 is normalised to 1/3. */
  nsfw: number;
  apkName: string;
  apkUrl: string;
  jarUrl: string;
  iconUrl: string;
  description: string;
  /** Extension API version the APK was built against (e.g. "1.6"). */
  extLibVersion: string;
  sources: SourceRef[];
}

export interface IndexMeta {
  repoName: string;
  shortName: string;
  /** SHA-256 fingerprint of the repository signing certificate (new format only). */
  fingerprint: string;
  iconUrl: string;
  website: string;
  discord: string;
}

export interface ExtensionIndex {
  meta: IndexMeta;
  extensions: ExtensionMeta[];
  /** "pb-v2" | "json-legacy" | "pb-legacy" */
  format: string;
}

export function emptyIndexMeta(repoName: string): IndexMeta {
  return { repoName: repoName, shortName: '', fingerprint: '', iconUrl: '', website: '', discord: '' };
}

/* ------------------------------------------------------------------ */
/* Sources / manga / chapters                                          */
/* ------------------------------------------------------------------ */

export const MANGA_STATUS_UNKNOWN = 0;
export const MANGA_STATUS_ONGOING = 1;
export const MANGA_STATUS_COMPLETED = 2;
export const MANGA_STATUS_LICENSED = 3;
export const MANGA_STATUS_PUBLISHING_FINISHED = 4;
export const MANGA_STATUS_CANCELLED = 5;
export const MANGA_STATUS_ON_HIATUS = 6;

export interface MangaItem {
  sourceId: string;
  /** Source relative url, e.g. "/comic/abc" — unique per source. */
  url: string;
  title: string;
  author: string;
  artist: string;
  description: string;
  genre: string;
  status: number;
  thumbnailUrl: string;
  /** false when the item comes from a listing and details still need to be fetched. */
  initialized: boolean;
}

export interface MangaPageResult {
  items: MangaItem[];
  hasNext: boolean;
}

export interface ChapterItem {
  url: string;
  name: string;
  /** -1 when unknown. */
  chapterNumber: number;
  scanlator: string;
  /** Millis. */
  dateUpload: number;
  read: boolean;
  bookmark: boolean;
  lastPageRead: number;
  pageCount: number;
  sourceOrder: number;
}

export interface PageInfo {
  index: number;
  imageUrl: string;
  /** Extra per-image headers (Referer, User-Agent...). */
  headers: Record<string, string>;
}

export function emptyManga(sourceId: string, url: string, title: string): MangaItem {
  return {
    sourceId: sourceId,
    url: url,
    title: title,
    author: '',
    artist: '',
    description: '',
    genre: '',
    status: MANGA_STATUS_UNKNOWN,
    thumbnailUrl: '',
    initialized: false,
  };
}

/* ------------------------------------------------------------------ */
/* Source filters (subset of Mihon's Filter API)                       */
/* ------------------------------------------------------------------ */

export type FilterType = 'select' | 'text' | 'checkbox' | 'tristate' | 'sort';

export interface SourceFilter {
  type: FilterType;
  name: string;
  /** select/sort: option labels. */
  values: string[];
  /** select/sort: stable keys, parallel to `values`. */
  keys: string[];
  /** select/sort: selected index. */
  selected: number;
  /** sort only. */
  ascending: boolean;
  /** checkbox / tristate. */
  checked: boolean;
  /** text. */
  text: string;
}

export function selectFilter(name: string, keys: string[], labels: string[], selected: number): SourceFilter {
  return { type: 'select', name: name, keys: keys, values: labels, selected: selected, ascending: true, checked: false, text: '' };
}

export function sortFilter(name: string, keys: string[], labels: string[], selected: number, ascending: boolean): SourceFilter {
  return { type: 'sort', name: name, keys: keys, values: labels, selected: selected, ascending: ascending, checked: false, text: '' };
}

export function textFilter(name: string, value: string): SourceFilter {
  return { type: 'text', name: name, keys: [], values: [], selected: 0, ascending: true, checked: false, text: value };
}

export function checkboxFilter(name: string, value: boolean): SourceFilter {
  return { type: 'checkbox', name: name, keys: [], values: [], selected: 0, ascending: true, checked: value, text: '' };
}

export function tristateFilter(name: string, state: number): SourceFilter {
  return { type: 'tristate', name: name, keys: [], values: [], selected: state, ascending: true, checked: false, text: '' };
}

/* ------------------------------------------------------------------ */
/* Library / history / bookmarks                                       */
/* ------------------------------------------------------------------ */

export interface Category {
  id: number;
  name: string;
  order: number;
}

export interface LibraryManga extends MangaItem {
  id: number;
  categoryId: number;
  dateAdded: number;
  lastUpdate: number;
  unreadCount: number;
  totalChapters: number;
  lastReadAt: number;
  /** Cached "continue reading" target. */
  lastChapterId: number;
  /** Per-manga viewer override, 0 = source default. */
  viewerFlags: number;
}

export interface HistoryEntry {
  id: number;
  mangaId: number;
  chapterId: number;
  lastRead: number;
}

export interface PageBookmark {
  sourceId: string;
  mangaUrl: string;
  chapterUrl: string;
  page: number;
  createdAt: number;
  deletedAt: number;
}

/* ------------------------------------------------------------------ */
/* Sync                                                                */
/* ------------------------------------------------------------------ */

/** The 13 selectable sync sections, in ledger order. */
export const SYNC_SECTIONS: string[] = [
  'library',
  'categories',
  'chapters',
  'readStatus',
  'tracking',
  'history',
  'bookmarks',
  'customInfo',
  'savedSearches',
  'appSettings',
  'sourceSettings',
  'extensionStoreSettings',
  'readerSettings',
];

/** Sections merged by union across devices; the rest follow this device's own choice. */
export const SYNC_LIBRARY_SECTIONS: string[] = ['library', 'categories', 'chapters', 'readStatus', 'history', 'bookmarks'];

export function defaultSyncSections(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (let i = 0; i < SYNC_SECTIONS.length; i++) {
    out[SYNC_SECTIONS[i]] = true;
  }
  return out;
}

export interface SyncTriggerOptions {
  syncOnChapterRead: boolean;
  syncOnChapterOpen: boolean;
  syncOnLibrary: boolean;
  syncOnAppStart: boolean;
  syncOnAppResume: boolean;
  /** true = full sync on start/resume, false = light channels only. */
  fullSyncOnAppStart: boolean;
  fullSyncOnAppResume: boolean;
}

export function defaultTriggerOptions(): SyncTriggerOptions {
  return {
    syncOnChapterRead: true,
    syncOnChapterOpen: true,
    syncOnLibrary: true,
    syncOnAppStart: true,
    syncOnAppResume: true,
    fullSyncOnAppStart: false,
    fullSyncOnAppResume: false,
  };
}

export interface WebDavConfig {
  url: string;
  username: string;
  password: string;
  trustAllCerts: boolean;
}

/* ------------------------------------------------------------------ */
/* Reader preferences (subset that influences the SY enhancements)     */
/* ------------------------------------------------------------------ */

export interface EnhancementPrefs {
  /** 0 off, 2 Lanczos3, 3 Catmull-Rom, 5 AI super resolution. */
  mode: number;
  /** 150 / 200 / 250 / 300 (percent) for CPU modes. */
  scalePercent: number;
  /** 0 off, 1 on (guided filter). */
  denoiseLevel: number;
  /** 0 off, 1 on. */
  badgeEnabled: boolean;
}

export interface WebtoonPrefs {
  /** 'half' | 'threeQuarter' | 'full' */
  tapScroll: string;
  /** 0..1000 ms, 0 = instant. */
  scrollDurationMs: number;
  /** Auto webtoon detection by first page ratio. */
  ratioDetection: boolean;
  /** Pages to preload ahead for paged mode. */
  preloadPages: number;
  /** Screens to preload ahead for webtoon mode. */
  preloadScreens: number;
  /** Preload the first screen of the next chapter near the end. */
  preloadNextChapter: boolean;
  /** Render webtoon at 1:1 original pixels. */
  originalResolution: boolean;
}

export function defaultEnhancementPrefs(): EnhancementPrefs {
  return { mode: 0, scalePercent: 200, denoiseLevel: 0, badgeEnabled: false };
}

export function defaultWebtoonPrefs(): WebtoonPrefs {
  return {
    tapScroll: 'half',
    scrollDurationMs: 200,
    ratioDetection: true,
    preloadPages: 4,
    preloadScreens: 2,
    preloadNextChapter: true,
    originalResolution: true,
  };
}

export const VIEWER_PAGED_LTR = 0;
export const VIEWER_PAGED_RTL = 1;
export const VIEWER_VERTICAL = 2;
export const VIEWER_WEBTOON = 3;
