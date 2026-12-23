/**
 * CopyManga native source — a faithful ArkTS port of the `copymanga` extension shipped by
 * https://github.com/LittleSurvival/copymanga-copy20 (pkg eu.kanade.tachiyomi.extension.zh.copymanga,
 * source id 6696312508930833206). Android loads that extension's APK; HarmonyOS NEXT cannot, so the
 * same REST endpoints, headers, DTO mappings and filters are implemented here in pure TS
 * (unit-tested with fixtures in tools/tests/copymanga.test.ts).
 *
 * Endpoint reference: copy20 src/zh/copymanga/.../api/ApiRepo.kt and Constants.kt (fetched 2026-12-23).
 */

import { emptyManga, MANGA_STATUS_COMPLETED, MANGA_STATUS_ONGOING, MANGA_STATUS_UNKNOWN, selectFilter, sortFilter } from '../core/models';
import type { ChapterItem, MangaItem, MangaPageResult, PageInfo, SourceFilter, SourceRef } from '../core/models';
import { extractChapterNumber, parseDateLoose } from '../core/text_utils';
import { sortOrdering } from './source_api';

export const COPYMANGA_PKG = 'eu.kanade.tachiyomi.extension.zh.copymanga';
export const COPYMANGA_SOURCE_ID = '6696312508930833206';
export const COPYMANGA_NAME = '拷贝漫画';
export const COPYMANGA_LANG = 'zh';
export const COPYMANGA_EXT_VERSION = '1.6.90';
export const COPYMANGA_AUTO_MIRROR = 'https://www.copy5000.com';

export const COPY_API_DOMAINS: string[] = [
  'api.mangacopy.com',
  'mapi.copy20.com',
  'mapi.copy2000.site',
  'api.2026copy.com',
  'api.copy3000.com',
  'api.copy4000.com',
  'api.copy5000.com',
  'mapi.hotmangasd.com',
  'api.manga2025.com',
  'mapi.hotmangasf.com',
  'mapi.hotmangasg.com',
];
/** ApiDomainOption.DEFAULT = COPY8 (api.copy4000.com); WebViewDomainOption.DEFAULT = www.copy5000.com. */
export const COPY_DEFAULT_API_DOMAIN = 'api.copy4000.com';
export const COPY_DEFAULT_WEB_DOMAIN = 'www.copy5000.com';
export const COPY_DEFAULT_API = 'https://api.copy4000.com';
export const COPY_DEFAULT_WEB = 'https://www.copy5000.com';
export const COPY_RESOLUTION_OPTIONS: string[] = ['800', '1200', '1500'];
export const COPY_PAGE_SIZE = 21;
export const COPY_CHAPTER_LIMIT = 100;
/** LatestUpdateOption.LATEST_UPDATE vs NEW_BOOKS. */
export const COPY_LATEST_UPDATE = 'latest_update';
export const COPY_LATEST_NEW_BOOKS = 'new_books';

export function isHotMangaDomain(host: string): boolean {
  return host.indexOf('hotmanga') >= 0 || host.indexOf('manga2025') >= 0 || host.indexOf('elfgjfghkk') >= 0 || host.indexOf('fgjfghkk') >= 0;
}

/** Headers added to every API request (ApiHeaders + HeadersInterceptor). */
export function copyApiHeaders(apiHost: string): Record<string, string> {
  const h: Record<string, string> = {
    'Accept': 'application/json',
    'Accept-Language': 'en-US,en;q=0.9,zh-TW;q=0.8,zh;q=0.7',
    'Version': '2026.08.21',
    'Region': '0',
    'Webp': '0',
    'platform': '1',
    'sec-fetch-dest': 'document',
    'sec-fetch-mode': 'navigate',
    'sec-fetch-site': 'same-origin',
    'sec-fetch-user': '?1',
    'upgrade-insecure-requests': '1',
  };
  if (isHotMangaDomain(apiHost)) {
    h['Origin'] = 'https://m.relamanhua.org';
    h['Version'] = '2025.11.21';
    h['Webp'] = '1';
  } else {
    h['Origin'] = 'https://2025copy.com';
  }
  return h;
}

export function copyImageHeaders(): Record<string, string> {
  return {
    'Referer': 'https://www.copy5000.com/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/114.0',
  };
}

function apiBase(apiHost: string): string {
  const h = apiHost.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return 'https://' + h + '/api/v3';
}

function paging(page: number): string {
  const p = page < 1 ? 1 : page;
  return `limit=${COPY_PAGE_SIZE}&offset=${(p - 1) * COPY_PAGE_SIZE}`;
}

export function copyPopularUrl(apiHost: string, page: number): string {
  return `${apiBase(apiHost)}/recs?pos=3200102&${paging(page)}`;
}

export function copyNewestUrl(apiHost: string, page: number): string {
  return `${apiBase(apiHost)}/update/newest?${paging(page)}`;
}

export function copyUpdatedUrl(apiHost: string, page: number): string {
  return `${apiBase(apiHost)}/comics?${paging(page)}&ordering=-datetime_updated`;
}

export function copySearchUrl(apiHost: string, page: number, query: string, qType: string): string {
  return `${apiBase(apiHost)}/search/comic?${paging(page)}&q=${encodeURIComponent(query)}&q_type=${encodeURIComponent(qType)}&_update=true`;
}

export function copyRankUrl(apiHost: string, page: number, rank: string, audience: string): string {
  return `${apiBase(apiHost)}/ranks?type=1&${paging(page)}&date_type=${encodeURIComponent(rank)}&audience_type=${encodeURIComponent(audience)}&_update=true`;
}

export function copyComicsUrl(apiHost: string, page: number, region: string, theme: string, freeType: string, ordering: string): string {
  let url = `${apiBase(apiHost)}/comics?${paging(page)}`;
  if (region !== '') {
    url += `&top=${encodeURIComponent(region)}`;
  }
  if (theme !== '') {
    url += `&theme=${encodeURIComponent(theme)}`;
  }
  if (freeType !== '') {
    url += `&free_type=${encodeURIComponent(freeType)}`;
  }
  return url + `&ordering=${encodeURIComponent(ordering)}&_update=true`;
}

export function copyCollectUrl(apiHost: string, page: number): string {
  return `${apiBase(apiHost)}/member/collect/comics?${paging(page)}&ordering=-datetime_modifier&_update=true`;
}

export function copyDetailUrl(apiHost: string, comicPath: string): string {
  return `${apiBase(apiHost)}/comic2/${comicPath}`;
}

export function copyChapterListUrl(apiHost: string, comicPath: string, group: string, offset: number): string {
  return `${apiBase(apiHost)}/comic/${comicPath}/group/${group}/chapters?limit=${COPY_CHAPTER_LIMIT}&offset=${offset}&_update=true`;
}

/** Chapter urls are stored as "<comicPath>/chapter/<uuid>". Content needs "chapter2" (not for HotManga). */
export function copyContentUrl(apiHost: string, chapterId: string): string {
  let path = chapterId.indexOf('/comic/') === 0 ? chapterId.substring('/comic/'.length) : chapterId;
  if (!isHotMangaDomain(apiHost)) {
    path = path.replace('/chapter/', '/chapter2/');
  }
  return `${apiBase(apiHost)}/comic/${path}`;
}

/** Extracts the comic path_word from a stored url ("/comic/<path>" or a full url containing /comic/). */
export function copyComicPath(url: string): string {
  let p = url;
  const c2 = p.lastIndexOf('/comic2/');
  const c1 = p.lastIndexOf('/comic/');
  if (c2 >= 0) {
    p = p.substring(c2 + '/comic2/'.length);
  } else if (c1 >= 0) {
    p = p.substring(c1 + '/comic/'.length);
  }
  const cut = p.search(/[/?#]/);
  return cut >= 0 ? p.substring(0, cut) : p;
}

/** Replaces the trailing "NNNx.jpg/webp" resolution segment, like ApiRepo.imageUrl. */
export function copyImageUrl(imageUrl: string, resolution: string): string {
  return imageUrl.replace(/\d+(?=x\.(?:jpg|webp)$)/, resolution);
}

export function copyResolutionValue(optionKey: string): string {
  if (optionKey === '800' || optionKey === '1200' || optionKey === '1500') {
    return optionKey;
  }
  return '1500';
}

/* ------------------------------------------------------------------ */
/* Response DTOs (only the fields used)                                */
/* ------------------------------------------------------------------ */

interface ApiEnvelope {
  code: number;
  message: string;
  results: ResultsPayload;
}

interface ResultsPayload {
  list?: ListEntry[];
  total?: number;
  limit?: number;
  offset?: number;
  comic?: DetailComic;
  chapter?: ChapterContent;
  info?: CollectInfo;
}

interface ChapterJson {
  index?: number;
  uuid?: string;
  name?: string;
  comic_id?: string;
  comic_path_word?: string;
  group_path_word?: string;
  datetime_created?: string;
}

interface ChapterListPayload {
  total?: number;
  limit?: number;
  offset?: number;
  list?: ChapterJson[];
  code?: number;
  message?: string;
}

interface ListEntry {
  name?: string;
  path_word?: string;
  cover?: string;
  author?: AuthorJson[];
  theme?: NameJson[];
  popular?: number;
  datetime_created?: string;
  datetime_updated?: string;
  last_chapter_name?: string;
  comic?: ListEntry;
}

interface AuthorJson {
  name?: string;
  path_word?: string;
}

interface NameJson {
  name?: string;
  path_word?: string;
}

interface DetailComic {
  uuid?: string;
  name?: string;
  path_word?: string;
  cover?: string;
  brief?: string;
  author?: AuthorJson[];
  theme?: NameJson[];
  region?: DisplayValue;
  status?: DisplayValue;
}

interface DisplayValue {
  value?: number;
  display?: string;
}

interface ChapterContent {
  uuid?: string;
  contents?: ContentItem[];
  words?: number[];
}

interface ContentItem {
  url?: string;
}

interface CollectInfo {
  comic?: ListEntry;
}

function parseEnvelope(text: string): ResultsPayload {
  let env: ApiEnvelope;
  try {
    env = JSON.parse(text) as ApiEnvelope;
  } catch (e) {
    throw new Error('拷贝漫画接口返回异常（非 JSON）');
  }
  if (env === null || env === undefined || env.results === undefined || env.results === null) {
    const msg = env !== null && env !== undefined && env.message !== undefined ? env.message : '';
    throw new Error('拷贝漫画接口错误' + (msg !== '' ? '：' + msg : ''));
  }
  return env.results;
}

function authorNames(list: AuthorJson[] | undefined): string {
  if (list === undefined || list === null) {
    return '';
  }
  const parts: string[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].name !== undefined && list[i].name !== '') {
      parts.push(list[i].name as string);
    }
  }
  return parts.join('、');
}

function genreNames(list: NameJson[] | undefined): string {
  if (list === undefined || list === null) {
    return '';
  }
  const parts: string[] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i].name !== undefined && list[i].name !== '') {
      parts.push(list[i].name as string);
    }
  }
  return parts.join('、');
}

function statusFromValue(v: number): number {
  if (v === 0) {
    return MANGA_STATUS_ONGOING;
  }
  if (v === 1 || v === 2) {
    return MANGA_STATUS_COMPLETED;
  }
  return MANGA_STATUS_UNKNOWN;
}

function listManga(e: ListEntry, resolution: string): MangaItem {
  const path = e.path_word === undefined ? '' : e.path_word;
  const m = emptyManga(COPYMANGA_SOURCE_ID, '/comic/' + path, e.name === undefined ? '' : e.name);
  m.author = authorNames(e.author);
  m.genre = genreNames(e.theme);
  m.thumbnailUrl = e.cover === undefined ? '' : copyImageUrl(e.cover, resolution);
  return m;
}

function resultHasNext(r: ResultsPayload, strict: boolean): boolean {
  const list = r.list === undefined ? [] : r.list;
  const total = r.total === undefined ? 0 : r.total;
  const limit = r.limit === undefined ? COPY_PAGE_SIZE : r.limit;
  const offset = r.offset === undefined ? 0 : r.offset;
  if (list.length === 0) {
    return false;
  }
  // /comics can still return one book at offset == total (ComicsListResult.hasNext), others use <.
  return strict ? offset + limit < total : offset + limit <= total;
}

function mapSimpleList(text: string, resolution: string, strict: boolean): MangaPageResult {
  const r = parseEnvelope(text);
  const list = r.list === undefined ? [] : r.list;
  const items: MangaItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    // /comics items and /update/newest items differ slightly (/update/newest has .comic).
    const target = entry.comic !== undefined && entry.comic !== null ? entry.comic : entry;
    if (target.path_word !== undefined && target.path_word !== '') {
      items.push(listManga(target, resolution));
    }
  }
  return { items: items, hasNext: resultHasNext(r, strict) };
}

/** /recs (popular) */
export function mapCopyPopular(text: string, resolution: string): MangaPageResult {
  return mapSimpleList(text, resolution, true);
}

/** /update/newest (new books) — hasNext uses "<". */
export function mapCopyNewest(text: string, resolution: string): MangaPageResult {
  return mapSimpleList(text, resolution, true);
}

/** /comics (updated / filtered listing) — hasNext uses "<=". */
export function mapCopyComics(text: string, resolution: string): MangaPageResult {
  return mapSimpleList(text, resolution, false);
}

/** /search/comic and /ranks */
export function mapCopySearch(text: string, resolution: string): MangaPageResult {
  return mapSimpleList(text, resolution, true);
}

export function mapCopyRank(text: string, resolution: string): MangaPageResult {
  return mapSimpleList(text, resolution, true);
}

/** /member/collect/comics: results.list + optional results.info.comic on page 1. */
export function mapCopyCollect(text: string, resolution: string, includeInfo: boolean): MangaPageResult {
  const r = parseEnvelope(text);
  const items: MangaItem[] = [];
  if (includeInfo && r.info !== undefined && r.info !== null && r.info.comic !== undefined && r.info.comic !== null) {
    const c = r.info.comic;
    if (c.path_word !== undefined && c.path_word !== '') {
      items.push(listManga(c, resolution));
    }
  }
  const list = r.list === undefined ? [] : r.list;
  for (let i = 0; i < list.length; i++) {
    const t = list[i].comic !== undefined && list[i].comic !== null ? (list[i].comic as ListEntry) : list[i];
    if (t.path_word !== undefined && t.path_word !== '') {
      items.push(listManga(t, resolution));
    }
  }
  return { items: items, hasNext: resultHasNext(r, false) };
}

/** /comic2/{path} detail. */
export function mapCopyDetail(text: string, url: string, resolution: string): MangaItem {
  const r = parseEnvelope(text);
  const c = r.comic;
  if (c === undefined || c === null) {
    throw new Error('拷贝漫画详情为空');
  }
  const path = c.path_word === undefined || c.path_word === '' ? copyComicPath(url) : c.path_word;
  const m = emptyManga(COPYMANGA_SOURCE_ID, '/comic/' + path, c.name === undefined ? '' : c.name);
  m.author = authorNames(c.author);
  m.description = c.brief === undefined ? '' : c.brief;
  const region = c.region !== undefined && c.region !== null && c.region.display !== undefined ? c.region.display : '';
  const themes = genreNames(c.theme);
  m.genre = region !== '' && themes !== '' ? region + ', ' + themes : region + themes;
  const st = c.status !== undefined && c.status !== null && c.status.value !== undefined ? c.status.value : -1;
  m.status = statusFromValue(st);
  m.thumbnailUrl = c.cover === undefined ? '' : copyImageUrl(c.cover, resolution);
  m.initialized = true;
  return m;
}

/** One page of /comic/{path}/group/{group}/chapters. */
export function mapCopyChapters(text: string, groupName: string, sourceOrderBase: number): ChapterItem[] {
  let env: ChapterListPayload;
  try {
    env = JSON.parse(text) as ChapterListPayload;
  } catch (e) {
    throw new Error('拷贝漫画章节接口返回异常（非 JSON）');
  }
  const list = env.list === undefined ? [] : env.list;
  const out: ChapterItem[] = [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const uuid = c.uuid === undefined ? '' : c.uuid;
    const comicPath = c.comic_path_word === undefined ? '' : c.comic_path_word;
    if (uuid === '' || comicPath === '') {
      continue;
    }
    const rawName = c.name === undefined ? '' : c.name;
    const group = c.group_path_word === undefined ? '' : c.group_path_word;
    const prefix = group === '' || group === 'default' || groupName === '' ? '' : groupName + '：';
    const name = prefix + rawName;
    // SChapter.url = "<comicPath>/chapter/<uuid>"; date_upload = parsed date + sorted index
    const date = parseDateLoose(c.datetime_created === undefined ? '' : c.datetime_created);
    out.push({
      url: `${comicPath}/chapter/${uuid}`,
      name: name,
      chapterNumber: extractChapterNumber(rawName),
      scanlator: '',
      dateUpload: date > 0 ? date + sourceOrderBase + i : 0,
      read: false,
      bookmark: false,
      lastPageRead: 0,
      pageCount: 0,
      sourceOrder: sourceOrderBase + i,
    });
  }
  return out;
}

/** Chapter list pagination total (/comic/{path}/group/{group}/chapters envelope {total, limit, offset, list}). */
export function copyChapterTotal(text: string): number {
  let env: ChapterListPayload;
  try {
    env = JSON.parse(text) as ChapterListPayload;
  } catch (e) {
    return 0;
  }
  return env.total === undefined ? 0 : env.total;
}

/**
 * /comic/{path}/chapter2/{uuid} content. `words` (when present) re-orders the pages:
 * contents.zip(words).sortedBy { second }.
 */
export function mapCopyPages(text: string, resolution: string): PageInfo[] {
  const r = parseEnvelope(text);
  const ch = r.chapter;
  if (ch === undefined || ch === null || ch.contents === undefined || ch.contents.length === 0) {
    throw new Error('章节内容获取失败，该章节可能已被拷贝隐藏或删除');
  }
  const contents = ch.contents;
  let ordered: ContentItem[] = contents;
  if (ch.words !== undefined && ch.words !== null && ch.words.length > 0) {
    const pairs: ContentItem[] = [];
    const idx: number[] = [];
    for (let i = 0; i < contents.length && i < ch.words.length; i++) {
      pairs.push(contents[i]);
      idx.push(ch.words[i]);
    }
    // simple insertion sort by word index (stable, page count is small)
    for (let i = 1; i < pairs.length; i++) {
      const p = pairs[i];
      const key = idx[i];
      let j = i - 1;
      while (j >= 0 && idx[j] > key) {
        pairs[j + 1] = pairs[j];
        idx[j + 1] = idx[j];
        j--;
      }
      pairs[j + 1] = p;
      idx[j + 1] = key;
    }
    ordered = pairs;
  }
  const pages: PageInfo[] = [];
  const headers = copyImageHeaders();
  for (let i = 0; i < ordered.length; i++) {
    const u = ordered[i].url;
    if (u === undefined || u === null || u === '') {
      throw new Error('章节缺少图片网址');
    }
    pages.push({ index: pages.length, imageUrl: copyImageUrl(u, resolution), headers: headers });
  }
  return pages;
}

/* ------------------------------------------------------------------ */
/* Filters (port of Filter.kt)                                         */
/* ------------------------------------------------------------------ */

export const COPY_THEME_FILTER = '題材';

export function copyFilters(themes: string[], themeKeys: string[]): SourceFilter[] {
  const out: SourceFilter[] = [
    selectFilter('搜尋類型', ['', 'name', 'author', 'local'], ['全部', '名称', '作者', '汉化组'], 0),
    selectFilter('排行榜', ['', 'day', 'week', 'month', 'total'], ['不查看', '日榜(上升最快)', '周榜(最近7天)', '月榜(最近30天)', '总榜单(即热门排序)'], 0),
    selectFilter('受众类型 (仅限拷贝)', ['male', 'male', 'female'], ['默認(男頻)', '男频', '女频'], 0),
    sortFilter('排序方式', ['popular', 'datetime_updated'], ['热门', '更新时间'], 1, false),
    selectFilter('地區/狀態 (仅限拷贝)', ['', 'japan', 'korea', 'west', 'finish'], ['全部', '日本', '韩国', '欧美', '已完结'], 0),
    selectFilter('免费类型', ['', '1', '2'], ['全部', '免费', '付费'], 0),
  ];
  if (themes.length > 0) {
    out.push(selectFilter(COPY_THEME_FILTER, themeKeys, themes, 0));
  }
  return out;
}

export interface CopySearchParams {
  query: string;
  type: string;
  rank: string;
  audience: string;
  region: string;
  theme: string;
  freeType: string;
  ordering: string;
}

export function copySearchParams(query: string, filters: SourceFilter[]): CopySearchParams {
  const type = filterKey(filters, '搜尋類型', '');
  const rank = filterKey(filters, '排行榜', '');
  const audienceRaw = filterKey(filters, '受众类型 (仅限拷贝)', 'male');
  // AudienceFilter labels: index 0 (default) maps to "male" in source, index 1 male, index 2 female.
  const audience = audienceRaw === '' ? 'male' : audienceRaw;
  return {
    query: query,
    type: type,
    rank: rank,
    audience: audience,
    region: filterKey(filters, '地區/狀態 (仅限拷贝)', ''),
    theme: filterKey(filters, COPY_THEME_FILTER, ''),
    freeType: filterKey(filters, '免费类型', ''),
    ordering: sortOrdering(filters, '排序方式', '-datetime_updated'),
  };
}

function filterKey(filters: SourceFilter[], name: string, fallback: string): string {
  for (let i = 0; i < filters.length; i++) {
    const f = filters[i];
    if (f.name === name && (f.type === 'select' || f.type === 'sort')) {
      if (f.selected >= 0 && f.selected < f.keys.length) {
        return f.keys[f.selected];
      }
    }
  }
  return fallback;
}

export function copySourceRef(webBaseUrl: string, pkg: string): SourceRef {
  return { id: COPYMANGA_SOURCE_ID, pkg: pkg, name: COPYMANGA_NAME, lang: COPYMANGA_LANG, baseUrl: webBaseUrl };
}
