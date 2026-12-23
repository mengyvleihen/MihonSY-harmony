/**
 * Extension repository index parsers.
 *
 * Supported formats (both verified against live public indexes on 2026-12-23):
 *
 *  1. GZIP + protobuf v2 index (e.g. `repo/index.pb`):
 *       top:    1 name, 2 shortName, 3 fingerprint(sha256 hex), 4 contact{1 website, 2 discord},
 *               5 iconUrl, 101 Extensions{ repeated Extension extensions = 1 }
 *       ext:    1 name, 2 pkg, 3 urls{1 apkUrl, 2 iconUrl, 501 jarUrl}, 4 extLibVersion,
 *               5 code, 6 versionName, 7 nsfw(1 safe / 2 mixed / 3 18+), 8 repeated Source
 *       source: 1 id(uint64), 2 name, 3 lang, 4 baseUrl
 *     (some repositories publish only this pb index)
 *
 *  2. Classic JSON index (e.g. `repo/index.min.json`): array of
 *       { name, pkg, apk, lang, code, version, nsfw:0|1, sources:[{id, lang, name, baseUrl}] }
 *     with `apk` relative to the index file.
 */

import { gunzip, isGzip } from './inflate';
import { parseMessage, u64ToDecimal, fieldText } from './pb';
import type { PbField } from './pb';
import { NSFW_MIXED, NSFW_NSFW, NSFW_SAFE, emptyIndexMeta } from './models';
import type { ExtensionIndex, ExtensionMeta, IndexMeta, SourceRef } from './models';

interface LegacySourceJson {
  id: Object;
  lang: string;
  name: string;
  baseUrl: string;
}

interface LegacyExtensionJson {
  name: string;
  pkg: string;
  apk: string;
  lang: string;
  code: number;
  version: string;
  nsfw: number;
  sources: LegacySourceJson[];
}

function findField(fields: PbField[], no: number): PbField | undefined {
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].no === no) {
      return fields[i];
    }
  }
  return undefined;
}

function findFields(fields: PbField[], no: number): PbField[] {
  const out: PbField[] = [];
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].no === no) {
      out.push(fields[i]);
    }
  }
  return out;
}

/** Normalises a user supplied repository index URL: trims blanks, defaults to https://. */
export function normalizeRepoUrl(input: string): string {
  let u = (input === undefined || input === null ? '' : String(input)).trim();
  if (u === '') {
    return '';
  }
  if (u.indexOf('http://') !== 0 && u.indexOf('https://') !== 0) {
    if (u.indexOf('://') > 0) {
      // keep other explicit schemes untouched (they will simply fail to download)
      return u;
    }
    u = 'https://' + u;
  }
  while (u.length > 1 && u.charAt(u.length - 1) === '/') {
    u = u.substring(0, u.length - 1);
  }
  return u;
}

/** Derives a display name for a repository from its index URL. */
export function repoNameFromUrl(url: string): string {
  let rest = url.replace(/^https?:\/\//, '');
  const slash = rest.lastIndexOf('/');
  if (slash > 0) {
    rest = rest.substring(0, slash);
  }
  const parts = rest.split('/');
  if (parts.length >= 2) {
    return parts[parts.length - 2] + '/' + parts[parts.length - 1];
  }
  return rest === '' ? '自定义仓库' : rest;
}

/** Resolves `apk` relative to the index url, e.g. .../repo/index.min.json + tachiyomi-zh.x.apk. */
export function resolveRepoFile(indexUrl: string, file: string): string {
  if (file.indexOf('http://') === 0 || file.indexOf('https://') === 0) {
    return file;
  }
  const cut = indexUrl.lastIndexOf('/');
  const dir = cut >= 0 ? indexUrl.substring(0, cut + 1) : '';
  if (file.charAt(0) === '/') {
    return dir + file.substring(1);
  }
  return dir + file;
}

function mkSource(id: string, name: string, lang: string, baseUrl: string, pkg: string): SourceRef {
  return { id: id, pkg: pkg, name: name, lang: lang, baseUrl: baseUrl };
}

/** Parses the Keiyoushi v2 gzip+protobuf index. */
export function parseKeiyoushiIndex(raw: Uint8Array, repoUrl: string, repoName: string): ExtensionIndex {
  const pb = isGzip(raw) ? gunzip(raw) : raw;
  const top = parseMessage(pb);
  const meta: IndexMeta = emptyIndexMeta(repoName);
  const nameField = findField(top, 1);
  if (nameField !== undefined) {
    meta.repoName = fieldText(nameField);
  }
  meta.shortName = fieldText(findField(top, 2));
  meta.fingerprint = fieldText(findField(top, 3));
  const contact = findField(top, 4);
  if (contact !== undefined && contact.bytes !== null) {
    const cf = parseMessage(contact.bytes);
    meta.website = fieldText(findField(cf, 1));
    meta.discord = fieldText(findField(cf, 2));
  }
  meta.iconUrl = fieldText(findField(top, 5));

  // Field 101 is a wrapper message: { repeated Extension extensions = 1; }
  const wrappers = findFields(top, 101);
  const extFields: PbField[] = [];
  for (let w = 0; w < wrappers.length; w++) {
    const wf = wrappers[w];
    if (wf.bytes === null) {
      continue;
    }
    const inner = findFields(parseMessage(wf.bytes), 1);
    for (let k = 0; k < inner.length; k++) {
      extFields.push(inner[k]);
    }
  }
  const extensions: ExtensionMeta[] = [];
  for (let i = 0; i < extFields.length; i++) {
    const f = extFields[i];
    if (f.bytes === null) {
      continue;
    }
    const ef = parseMessage(f.bytes);
    const pkg = fieldText(findField(ef, 2));
    if (pkg === '') {
      continue;
    }
    const urlsField = findField(ef, 3);
    let apkUrl = '';
    let iconUrl = '';
    let jarUrl = '';
    if (urlsField !== undefined && urlsField.bytes !== null) {
      const uf = parseMessage(urlsField.bytes);
      apkUrl = fieldText(findField(uf, 1));
      iconUrl = fieldText(findField(uf, 2));
      jarUrl = fieldText(findField(uf, 501));
    }
    const nsfwField = findField(ef, 7);
    const nsfw = nsfwField === undefined ? NSFW_SAFE : nsfwField.num;

    const sources: SourceRef[] = [];
    const srcFields = findFields(ef, 8);
    for (let s = 0; s < srcFields.length; s++) {
      const sf = srcFields[s];
      if (sf.bytes === null) {
        continue;
      }
      const parts = parseMessage(sf.bytes);
      const idField = findField(parts, 1);
      const id = idField === undefined ? '' : u64ToDecimal(idField.hi, idField.lo);
      sources.push(mkSource(id, fieldText(findField(parts, 2)), fieldText(findField(parts, 3)), fieldText(findField(parts, 4)), pkg));
    }

    extensions.push({
      repoUrl: repoUrl,
      repoName: meta.repoName,
      name: fieldText(findField(ef, 1)),
      pkg: pkg,
      version: fieldText(findField(ef, 6)),
      code: findField(ef, 5) === undefined ? 0 : (findField(ef, 5) as PbField).num,
      lang: fieldText(findField(ef, 4)) === '' ? langOf(sources) : langFromPkg(pkg),
      nsfw: nsfw,
      apkName: fileNameOf(apkUrl),
      apkUrl: apkUrl,
      jarUrl: jarUrl,
      iconUrl: iconUrl,
      description: '',
      extLibVersion: fieldText(findField(ef, 4)),
      sources: sources,
    });
  }
  const idx: ExtensionIndex = { meta: meta, extensions: extensions, format: 'pb-v2' };
  return idx;
}

function langOf(sources: SourceRef[]): string {
  return sources.length > 0 ? sources[0].lang : '';
}

function langFromPkg(pkg: string): string {
  // eu.kanade.tachiyomi.extension.<lang>.<name>
  const parts = pkg.split('.');
  return parts.length >= 6 ? parts[4] : '';
}

function fileNameOf(url: string): string {
  const q = url.indexOf('?');
  const clean = q >= 0 ? url.substring(0, q) : url;
  const cut = clean.lastIndexOf('/');
  return cut >= 0 ? clean.substring(cut + 1) : clean;
}

/** Parses the classic `index.min.json` format used by many community repos. */
export function parseLegacyJsonIndex(text: string, repoUrl: string, repoName: string): ExtensionIndex {
  const meta = emptyIndexMeta(repoName);
  const list = JSON.parse(text) as LegacyExtensionJson[];
  const extensions: ExtensionMeta[] = [];
  if (!Array.isArray(list)) {
    throw new Error('index.min.json: expected an array');
  }
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const apkUrl = resolveRepoFile(repoUrl, e.apk === undefined ? '' : e.apk);
    const sources: SourceRef[] = [];
    if (Array.isArray(e.sources)) {
      for (let s = 0; s < e.sources.length; s++) {
        const src = e.sources[s];
        sources.push(mkSource(String(src.id), src.name, src.lang, src.baseUrl, e.pkg));
      }
    }
    extensions.push({
      repoUrl: repoUrl,
      repoName: repoName,
      name: e.name,
      pkg: e.pkg,
      version: e.version,
      code: e.code,
      lang: e.lang,
      // Legacy nsfw is a 0/1 flag: 1 means the extension contains adult sources.
      nsfw: e.nsfw === 1 ? NSFW_NSFW : NSFW_SAFE,
      apkName: fileNameOf(apkUrl),
      apkUrl: apkUrl,
      jarUrl: '',
      iconUrl: '',
      description: '',
      extLibVersion: '1.4',
      sources: sources,
    });
  }
  const idx: ExtensionIndex = { meta: meta, extensions: extensions, format: 'json-legacy' };
  return idx;
}

/** Detects the index format from its bytes and parses it. `repoName` is used when the index has no name. */
export function parseExtensionIndex(raw: Uint8Array, repoUrl: string, repoName: string): ExtensionIndex {
  if (raw.length === 0) {
    throw new Error('扩展仓库索引为空');
  }
  // Skip UTF-8 BOM and whitespace to detect JSON.
  let p = 0;
  if (raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) {
    p = 3;
  }
  while (p < raw.length && (raw[p] === 0x20 || raw[p] === 0x0a || raw[p] === 0x0d || raw[p] === 0x09)) {
    p++;
  }
  if (p < raw.length && (raw[p] === 0x5b || raw[p] === 0x7b)) {
    return parseLegacyJsonIndex(decodeUtf8Json(raw, p), repoUrl, repoName);
  }
  if (isGzip(raw) || raw.length > 4) {
    return parseKeiyoushiIndex(raw, repoUrl, repoName);
  }
  throw new Error('无法识别的扩展仓库索引格式');
}

function decodeUtf8Json(raw: Uint8Array, start: number): string {
  let out = '';
  let i = start;
  const n = raw.length;
  while (i < n) {
    const c = raw[i];
    if (c < 0x80) {
      out += String.fromCharCode(c);
      i += 1;
    } else if ((c & 0xe0) === 0xc0 && i + 1 < n) {
      out += String.fromCharCode(((c & 0x1f) << 6) | (raw[i + 1] & 0x3f));
      i += 2;
    } else if ((c & 0xf0) === 0xe0 && i + 2 < n) {
      out += String.fromCharCode(((c & 0x0f) << 12) | ((raw[i + 1] & 0x3f) << 6) | (raw[i + 2] & 0x3f));
      i += 3;
    } else if ((c & 0xf8) === 0xf0 && i + 3 < n) {
      let cp = ((c & 0x07) << 18) | ((raw[i + 1] & 0x3f) << 12) | ((raw[i + 2] & 0x3f) << 6) | (raw[i + 3] & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      i += 4;
    } else {
      out += '\uFFFD';
      i += 1;
    }
  }
  return out;
}

/**
 * Content preference filter (Mihon's Safe / Mixed / 18+ model).
 *   pref 1: only safe (level 1)
 *   pref 2: safe + mixed (level 1..2)
 *   pref 3: everything
 */
export function extensionAllowed(ext: ExtensionMeta, contentPref: number): boolean {
  if (contentPref >= NSFW_NSFW) {
    return true;
  }
  if (contentPref === NSFW_MIXED) {
    return ext.nsfw <= NSFW_MIXED;
  }
  return ext.nsfw <= NSFW_SAFE;
}

export interface ExtensionQuery {
  lang: string;
  text: string;
  contentPref: number;
}

/** Filters and sorts extensions for display (language "all" + selected language first). */
export function queryExtensions(list: ExtensionMeta[], q: ExtensionQuery): ExtensionMeta[] {
  const needle = q.text.trim().toLowerCase();
  const out: ExtensionMeta[] = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!extensionAllowed(e, q.contentPref)) {
      continue;
    }
    if (q.lang !== '' && q.lang !== 'all' && e.lang !== q.lang && e.lang !== 'all') {
      continue;
    }
    if (needle !== '') {
      let hit = e.name.toLowerCase().indexOf(needle) >= 0 || e.pkg.toLowerCase().indexOf(needle) >= 0;
      if (!hit) {
        for (let s = 0; s < e.sources.length; s++) {
          if (e.sources[s].name.toLowerCase().indexOf(needle) >= 0) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        continue;
      }
    }
    out.push(e);
  }
  out.sort((a: ExtensionMeta, b: ExtensionMeta): number => {
    return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0;
  });
  return out;
}

/** Collects the distinct languages present in an index ("all" excluded), sorted. */
export function indexLanguages(list: ExtensionMeta[]): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const l = list[i].lang;
    if (l !== '' && l !== 'all' && seen[l] !== true) {
      seen[l] = true;
      out.push(l);
    }
  }
  out.sort();
  return out;
}
