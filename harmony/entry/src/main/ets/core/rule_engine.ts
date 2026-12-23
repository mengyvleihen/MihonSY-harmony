/**
 * MHSR — "Mihon Harmony Source Rule" runtime core (declarative, pure TS).
 *
 * HarmonyOS NEXT cannot execute Android extension APKs (no ART/Dalvik). Besides native
 * ArkTS ports (see sources/copymanga.ts) the app runs *rule packages*: JSON descriptions of
 * how to request and parse a site. A rule package can be written per source and is evaluated
 * here; the HTTP layer lives in services/ (this file never touches the network).
 *
 * Value expressions:
 *   css:<selector>@<attr>     first match inside the current item (or the document); attr = text |
 *                             href | src | html | any attribute name
 *   css:^<selector>@<attr>    always query the whole document (ignores the current list item)
 *   css:@<attr>               the current list item element itself (e.g. css:@href on <a> items)
 *   json:<path>               dot path over JSON; supports [n] index and [] map-join
 *   regex:<pattern>           first capture group (or whole match) of a RegExp over raw body
 *   const:<literal>           literal value
 * Transforms appended with '|': abs, trim, num, lower, upper, first, pre:<s>, suf:<s>, default:<s>
 *
 * URL / body templates use {base} {host} {query} {page} {offset} {url} {value}.
 */

import { cleanTextOf, parseHtml, querySelector, querySelectorAll } from './html_dom';
import type { DomNode } from './html_dom';
import { extractChapterNumber, parseDateLoose, resolveUrl } from './text_utils';
import { emptyManga, MANGA_STATUS_COMPLETED, MANGA_STATUS_ONGOING, MANGA_STATUS_UNKNOWN } from './models';
import type { ChapterItem, MangaItem, MangaPageResult, PageInfo } from './models';

export interface RuleListFields {
  url: string;
  title: string;
  thumbnail: string;
  author: string;
  genre: string;
  description: string;
  status: string;
}

export interface RuleListing {
  /** Request template, e.g. "/search?q={query}&page={page}". */
  url: string;
  method: string;
  body: string;
  kind: string; // 'html' | 'json'
  /** Expression selecting the list (css selector list or json path). */
  list: string;
  fields: RuleListFields;
  /** Expression yielding a non-empty value when another page exists. */
  nextPage: string;
}

export interface RuleDetail {
  url: string;
  kind: string;
  fields: RuleListFields;
}

export interface RuleChapterFields {
  url: string;
  name: string;
  date: string;
}

export interface RuleChapters {
  url: string;
  kind: string;
  list: string;
  fields: RuleChapterFields;
}

export interface RulePages {
  url: string;
  kind: string;
  list: string;
  urlField: string;
}

export interface RulePackage {
  schema: number;
  pkg: string;
  sourceId: string;
  name: string;
  lang: string;
  baseUrl: string;
  version: number;
  headers: Record<string, string>;
  popular: RuleListing;
  latest: RuleListing;
  search: RuleListing;
  detail: RuleDetail;
  chapters: RuleChapters;
  pages: RulePages;
}

export interface EvalContext {
  raw: string;
  dom: DomNode | null;
  current: DomNode | null;
  json: Object | null;
  baseUrl: string;
}

const TRANSFORMS: string[] = ['abs', 'trim', 'num', 'lower', 'upper', 'first', 'pre:', 'suf:', 'default:'];

function splitPipeline(expr: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  while (i < expr.length) {
    if (expr.charAt(i) === '|') {
      let isTransform = false;
      for (let t = 0; t < TRANSFORMS.length; t++) {
        if (expr.substring(i + 1, i + 1 + TRANSFORMS[t].length) === TRANSFORMS[t]) {
          isTransform = true;
          break;
        }
      }
      // '|' at the very start or right after a '(' is treated as part of a regex.
      const prev = i > 0 ? expr.charAt(i - 1) : '';
      if (isTransform && prev !== '(' && prev !== '[' && start < i) {
        out.push(expr.substring(start, i));
        start = i + 1;
        i++;
        continue;
      }
    }
    i++;
  }
  out.push(expr.substring(start));
  return out;
}

function jsonChild(node: Object | null, key: string): Object | null {
  if (node === null || node === undefined) {
    return null;
  }
  if (typeof node !== 'object') {
    return null;
  }
  const rec = node as Record<string, Object>;
  const v = rec[key];
  return v === undefined || v === null ? null : v;
}

function toText(v: Object | null): string {
  if (v === null || v === undefined) {
    return '';
  }
  const t = typeof v;
  if (t === 'string') {
    return v as string;
  }
  if (t === 'number' || t === 'boolean') {
    return String(v);
  }
  return '';
}

/** Navigates a dot/bracket path over parsed JSON and returns text (arrays joined with '、'). */
export function navigateJson(root: Object | null, path: string): string {
  if (path === '') {
    return toText(root);
  }
  const segs: string[] = [];
  const rawSegs = path.split('.');
  for (let i = 0; i < rawSegs.length; i++) {
    const s = rawSegs[i];
    if (s !== '') {
      segs.push(s);
    }
  }
  return navigateSegs(root, segs, 0);
}

function navigateSegs(node: Object | null, segs: string[], idx: number): string {
  let cur: Object | null = node;
  let i = idx;
  while (i < segs.length) {
    let seg = segs[i];
    let mapJoin = false;
    if (seg.length >= 2 && seg.substring(seg.length - 2) === '[]') {
      mapJoin = true;
      seg = seg.substring(0, seg.length - 2);
    }
    let index = -1;
    const br = seg.indexOf('[');
    if (br >= 0 && seg.charAt(seg.length - 1) === ']') {
      index = parseInt(seg.substring(br + 1, seg.length - 1), 10);
      seg = seg.substring(0, br);
    }
    if (seg !== '') {
      cur = jsonChild(cur, seg);
    }
    if (cur === null) {
      return '';
    }
    if (mapJoin) {
      if (!Array.isArray(cur)) {
        return '';
      }
      const arr = cur as Object[];
      const rest = segs.slice(i + 1);
      const parts: string[] = [];
      for (let k = 0; k < arr.length; k++) {
        const v = rest.length === 0 ? toText(arr[k]) : navigateSegs(arr[k], rest, 0);
        if (v !== '') {
          parts.push(v);
        }
      }
      return parts.join('、');
    }
    if (index >= 0) {
      if (!Array.isArray(cur)) {
        return '';
      }
      const arr = cur as Object[];
      if (index >= arr.length) {
        return '';
      }
      cur = arr[index];
    }
    i++;
  }
  return toText(cur);
}

function evalExtractor(expr: string, ctx: EvalContext): string {
  if (expr.indexOf('css:') === 0) {
    const body = expr.substring(4);
    const at = body.lastIndexOf('@');
    const selector = (at >= 0 ? body.substring(0, at) : body).trim();
    const attr = at >= 0 ? body.substring(at + 1) : 'text';
    let el: DomNode | null = null;
    if (selector === '') {
      // "css:@href" → the current list item element itself.
      el = ctx.current;
    } else if (selector.indexOf('^') === 0) {
      // "css:^meta[...]@content" → always query the whole document, even inside a list item.
      el = ctx.dom === null ? null : querySelector(ctx.dom, selector.substring(1).trim());
    } else {
      const root: DomNode | null = ctx.current !== null ? ctx.current : ctx.dom;
      el = root === null ? null : querySelector(root, selector);
    }
    if (el === null) {
      return '';
    }
    if (attr === 'text') {
      return cleanTextOf(el);
    }
    if (attr === 'html') {
      return el.attrs['data-raw-html'] !== undefined ? el.attrs['data-raw-html'] : cleanTextOf(el);
    }
    const v = el.attrs[attr];
    return v === undefined ? '' : v;
  }
  if (expr.indexOf('json:') === 0) {
    return navigateJson(ctx.json, expr.substring(5));
  }
  if (expr.indexOf('regex:') === 0) {
    const pattern = expr.substring(6);
    try {
      const re = new RegExp(pattern);
      const m = re.exec(ctx.raw);
      if (m === null) {
        return '';
      }
      if (m.length > 1 && m[1] !== undefined) {
        return m[1];
      }
      return m[0];
    } catch (e) {
      return '';
    }
  }
  if (expr.indexOf('const:') === 0) {
    return expr.substring(6);
  }
  // Bare expression → treat as css selector.
  return evalExtractor('css:' + expr, ctx);
}

function applyTransform(value: string, tr: string, baseUrl: string): string {
  if (tr === 'abs') {
    return resolveUrl(baseUrl, value);
  }
  if (tr === 'trim') {
    return value.trim();
  }
  if (tr === 'lower') {
    return value.toLowerCase();
  }
  if (tr === 'upper') {
    return value.toUpperCase();
  }
  if (tr === 'first') {
    const parts = value.split(/[\n,、]/);
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].trim() !== '') {
        return parts[i].trim();
      }
    }
    return '';
  }
  if (tr === 'num') {
    const m = /-?[0-9]+(?:\.[0-9]+)?/.exec(value);
    return m === null ? '' : m[0];
  }
  if (tr.indexOf('pre:') === 0) {
    return tr.substring(4) + value;
  }
  if (tr.indexOf('suf:') === 0) {
    return value + tr.substring(4);
  }
  if (tr.indexOf('default:') === 0) {
    return value === '' ? tr.substring(8) : value;
  }
  return value;
}

/** Evaluates one value expression against a context. */
export function evalExpr(expr: string, ctx: EvalContext): string {
  const pipeline = splitPipeline(expr.trim());
  let value = evalExtractor(pipeline[0], ctx);
  for (let i = 1; i < pipeline.length; i++) {
    value = applyTransform(value, pipeline[i], ctx.baseUrl);
  }
  return value;
}

/** Evaluates a list expression; returns DomNode[] for css selectors and Object[] for json:. */
export function evalListItems(expr: string, ctx: EvalContext): Object[] {
  const e = expr.trim();
  let isJson = e.indexOf('json:') === 0;
  // Inside a JSON document a bare path ("data.list") is a JSON path, not a CSS selector.
  if (!isJson && e.indexOf('css:') !== 0 && ctx.dom === null && ctx.json !== null) {
    isJson = true;
  }
  if (isJson) {
    const path = e.indexOf('json:') === 0 ? e.substring(5) : e;
    let node: Object | null = ctx.json;
    const segs = path.split('.');
    for (let i = 0; i < segs.length; i++) {
      if (segs[i] === '') {
        continue;
      }
      let seg = segs[i];
      if (seg.length >= 2 && seg.substring(seg.length - 2) === '[]') {
        seg = seg.substring(0, seg.length - 2);
      }
      node = jsonChild(node, seg);
      if (node === null) {
        return [];
      }
    }
    if (Array.isArray(node)) {
      return (node as Object[]).slice();
    }
    return node === null ? [] : [node];
  }
  // css: prefix is optional for list selectors.
  let body = e.indexOf('css:') === 0 ? e.substring(4).trim() : e;
  let fromDocument = false;
  if (body.indexOf('^') === 0) {
    fromDocument = true;
    body = body.substring(1).trim();
  }
  const root: DomNode | null = fromDocument ? ctx.dom : (ctx.current !== null ? ctx.current : ctx.dom);
  if (root === null) {
    return [];
  }
  const nodes = querySelectorAll(root, body);
  const out: Object[] = [];
  for (let i = 0; i < nodes.length; i++) {
    out.push(nodes[i] as Object);
  }
  return out;
}

function canParseJson(raw: string): boolean {
  const t = raw.trim();
  return t.length > 0 && (t.charAt(0) === '{' || t.charAt(0) === '[');
}

function tryParseJson(raw: string): Object | null {
  if (!canParseJson(raw)) {
    return null;
  }
  try {
    return JSON.parse(raw) as Object;
  } catch (e) {
    return null;
  }
}

export function makeContext(kind: string, raw: string, baseUrl: string): EvalContext {
  const isJson = kind === 'json';
  return {
    raw: raw,
    dom: isJson ? null : parseHtml(raw),
    current: null,
    json: isJson ? tryParseJson(raw) : null,
    baseUrl: baseUrl,
  };
}

function mapStatus(text: string): number {
  const t = text.toLowerCase();
  if (t.indexOf('连载') >= 0 || t.indexOf('連載') >= 0 || t.indexOf('ongoing') >= 0) {
    return MANGA_STATUS_ONGOING;
  }
  if (t.indexOf('完结') >= 0 || t.indexOf('完結') >= 0 || t.indexOf('completed') >= 0 || t.indexOf('已完') >= 0) {
    return MANGA_STATUS_COMPLETED;
  }
  return MANGA_STATUS_UNKNOWN;
}

/** Converts an absolute url on the source host back to a relative path+query (stable for storage). */
export function toSourcePath(baseUrl: string, absUrl: string): string {
  if (absUrl === '') {
    return '';
  }
  const base = originOfLoose(baseUrl);
  if (base !== '' && absUrl.indexOf(base + '/') === 0) {
    const rest = absUrl.substring(base.length);
    return rest === '' ? '/' : rest;
  }
  return absUrl;
}

function originOfLoose(url: string): string {
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]+)/.exec(url);
  return m === null ? '' : m[1];
}

function itemContext(base: EvalContext, item: Object, kind: string): EvalContext {
  if (kind === 'json') {
    return { raw: base.raw, dom: base.dom, current: null, json: item, baseUrl: base.baseUrl };
  }
  return { raw: base.raw, dom: base.dom, current: item as DomNode, json: base.json, baseUrl: base.baseUrl };
}

function fillManga(target: MangaItem, f: RuleListFields, ctx: EvalContext, sourceId: string): MangaItem {
  if (f.url !== '') {
    target.url = toSourcePath(ctx.baseUrl, resolveUrl(ctx.baseUrl, evalExpr(f.url, ctx)));
  }
  if (f.title !== '') {
    const t = evalExpr(f.title, ctx);
    target.title = t === '' ? target.title : t;
  }
  if (f.thumbnail !== '') {
    target.thumbnailUrl = resolveUrl(ctx.baseUrl, evalExpr(f.thumbnail, ctx));
  }
  if (f.author !== '') {
    target.author = evalExpr(f.author, ctx);
  }
  if (f.genre !== '') {
    target.genre = evalExpr(f.genre, ctx);
  }
  if (f.description !== '') {
    target.description = evalExpr(f.description, ctx);
  }
  if (f.status !== '') {
    target.status = mapStatus(evalExpr(f.status, ctx));
  }
  target.sourceId = sourceId;
  return target;
}

export function mapListing(pkg: RulePackage, listing: RuleListing, raw: string, sourceId: string): MangaPageResult {
  const base = makeContext(listing.kind, raw, pkg.baseUrl);
  const items = evalListItems(listing.list, base);
  const mangas: MangaItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const ctx = itemContext(base, items[i], listing.kind);
    const m = fillManga(emptyManga(sourceId, '', ''), listing.fields, ctx, sourceId);
    if (m.url !== '') {
      mangas.push(m);
    }
  }
  let hasNext = false;
  if (listing.nextPage !== '') {
    const v = evalExpr(listing.nextPage, base);
    hasNext = v !== '' && v !== 'false' && v !== '0';
  }
  return { items: mangas, hasNext: hasNext };
}

export function mapDetails(pkg: RulePackage, raw: string, sourceId: string, url: string): MangaItem {
  const base = makeContext(pkg.detail.kind, raw, pkg.baseUrl);
  const m = fillManga(emptyManga(sourceId, url, ''), pkg.detail.fields, base, sourceId);
  m.url = url;
  m.initialized = true;
  return m;
}

export function mapChapters(pkg: RulePackage, raw: string, sourceId: string): ChapterItem[] {
  const base = makeContext(pkg.chapters.kind, raw, pkg.baseUrl);
  const items = evalListItems(pkg.chapters.list, base);
  const out: ChapterItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const ctx = itemContext(base, items[i], pkg.chapters.kind);
    const f = pkg.chapters.fields;
    const urlRaw = evalExpr(f.url, ctx);
    const name = evalExpr(f.name, ctx);
    if (urlRaw === '' || name === '') {
      continue;
    }
    const date = f.date === '' ? 0 : parseDateLoose(evalExpr(f.date, ctx));
    out.push({
      url: toSourcePath(pkg.baseUrl, resolveUrl(pkg.baseUrl, urlRaw)),
      name: name,
      chapterNumber: extractChapterNumber(name),
      scanlator: '',
      dateUpload: date,
      read: false,
      bookmark: false,
      lastPageRead: 0,
      pageCount: 0,
      sourceOrder: i,
    });
  }
  return out;
}

export function mapPages(pkg: RulePackage, raw: string, headers: Record<string, string>): PageInfo[] {
  const base = makeContext(pkg.pages.kind, raw, pkg.baseUrl);
  const out: PageInfo[] = [];
  if (pkg.pages.kind === 'json') {
    const items = evalListItems(pkg.pages.list, base);
    for (let i = 0; i < items.length; i++) {
      const ctx = itemContext(base, items[i], 'json');
      const u = pkg.pages.urlField === '' ? toText(items[i]) : evalExpr(pkg.pages.urlField, ctx);
      const abs = resolveUrl(pkg.baseUrl, u);
      if (abs !== '') {
        out.push({ index: i, imageUrl: abs, headers: headers });
      }
    }
    return out;
  }
  const items = evalListItems(pkg.pages.list, base);
  for (let i = 0; i < items.length; i++) {
    const ctx = itemContext(base, items[i], 'html');
    const u = evalExpr(pkg.pages.urlField === '' ? 'const:' : pkg.pages.urlField, ctx);
    const abs = resolveUrl(pkg.baseUrl, u);
    if (abs !== '') {
      out.push({ index: i, imageUrl: abs, headers: headers });
    }
  }
  return out;
}

/** Variable table for template rendering. */
export function templateVars(pkg: RulePackage, page: number, query: string, url: string): Record<string, string> {
  return {
    base: pkg.baseUrl,
    host: originOfLoose(pkg.baseUrl),
    query: encodeURIComponent(query),
    rawQuery: query,
    page: String(page),
    offset: String((page - 1) * 20),
    url: url,
  };
}

/** Replaces {name} placeholders; unknown placeholders are left untouched. */
export function renderTemplate(tpl: string, vars: Record<string, string>): string {
  let out = '';
  let i = 0;
  while (i < tpl.length) {
    const open = tpl.indexOf('{', i);
    if (open < 0) {
      out += tpl.substring(i);
      break;
    }
    const close = tpl.indexOf('}', open);
    if (close < 0) {
      out += tpl.substring(i);
      break;
    }
    out += tpl.substring(i, open);
    const key = tpl.substring(open + 1, close);
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      out += vars[key];
    } else {
      out += tpl.substring(open, close + 1);
    }
    i = close + 1;
  }
  return out;
}

export interface PlannedRequest {
  url: string;
  method: string;
  body: string;
  headers: Record<string, string>;
}

/** Builds the concrete HTTP request for a rule template. */
export function planRequest(
  urlTpl: string,
  method: string,
  bodyTpl: string,
  vars: Record<string, string>,
  baseUrl: string,
  headers: Record<string, string>,
): PlannedRequest {
  const url = resolveUrl(baseUrl, renderTemplate(urlTpl, vars));
  const body = bodyTpl === '' ? '' : renderTemplate(bodyTpl, vars);
  const h: Record<string, string> = {};
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i++) {
    h[keys[i]] = renderTemplate(headers[keys[i]], vars);
  }
  return { url: url, method: method === '' ? 'GET' : method, body: body, headers: h };
}

/** Validates an imported rule package; returns a list of human readable problems (empty = ok). */
export function validateRulePackage(value: Object): string[] {
  const errors: string[] = [];
  const pkg = value as RulePackage;
  if (pkg === null || pkg === undefined || typeof pkg !== 'object') {
    errors.push('规则包必须是一个 JSON 对象');
    return errors;
  }
  if (pkg.schema !== 1) {
    errors.push('schema 必须为 1');
  }
  if (pkg.pkg === undefined || pkg.pkg === '') {
    errors.push('缺少 pkg');
  }
  if (pkg.name === undefined || pkg.name === '') {
    errors.push('缺少 name');
  }
  if (pkg.baseUrl === undefined || pkg.baseUrl.indexOf('http') !== 0) {
    errors.push('baseUrl 必须是 http(s) 地址');
  }
  const lists: string[] = ['popular', 'latest', 'search'];
  const listDefs: (RuleListing | undefined)[] = [pkg.popular, pkg.latest, pkg.search];
  for (let i = 0; i < lists.length; i++) {
    const l = listDefs[i];
    if (l === undefined || l === null) {
      errors.push('缺少 ' + lists[i] + ' 列表定义');
      continue;
    }
    if (l.url === undefined || l.url === '') {
      errors.push(lists[i] + '.url 不能为空');
    }
    if (l.list === undefined || l.list === '') {
      errors.push(lists[i] + '.list 不能为空');
    }
    if (l.fields === undefined || l.fields.url === undefined || l.fields.title === undefined) {
      errors.push(lists[i] + '.fields 需要 url 与 title');
    }
  }
  if (pkg.detail === undefined || pkg.detail.fields === undefined) {
    errors.push('缺少 detail.fields');
  }
  if (pkg.chapters === undefined || pkg.chapters.fields === undefined) {
    errors.push('缺少 chapters.fields');
  }
  if (pkg.pages === undefined || pkg.pages.list === undefined) {
    errors.push('缺少 pages.list');
  }
  return errors;
}
