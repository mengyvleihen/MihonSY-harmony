/** Extension repository management: refresh indexes (pb/json), install/update/uninstall, runtime status. */
import { fileIo } from '@kit.CoreFileKit';
import { httpRequest } from './http_client';
import { parseExtensionIndex, extensionAllowed } from '../core/extension_index';
import { ExtensionIndex, ExtensionMeta, IndexMeta, SourceRef, emptyIndexMeta } from '../core/models';
import { normalizeRepoUrl, repoNameFromUrl } from '../core/extension_index';
import * as db from './db';
import { filesDir } from './app_context';
import { runtimeKindFor } from './source_service';
import { utf8Decode } from '../core/pb';
import { COPYMANGA_PKG, COPYMANGA_SOURCE_ID } from '../sources/copymanga';

export interface ExtensionWithState {
  meta: ExtensionMeta;
  repoName: string;
  installed: boolean;
  installedCode: number;
  installedVersion: string;
  /** Best runtime across the extension's sources: native | rule | jvm | unsupported. */
  runtime: string;
}

export function extensionsDir(): string {
  return filesDir() + '/extensions';
}

/**
 * The app bundles no repository links. On upgrade, drop rows that older builds
 * auto-registered as built-in (trusted = 1); user-added repositories are kept.
 */
export async function initRepos(): Promise<void> {
  await db.deleteAutoSeededRepos();
}

/**
 * Adds a user supplied repository index URL (index.pb / index.min.json / any JSON index),
 * refreshes it immediately and caches the parsed extensions. Rolls the row back on failure.
 */
export async function addRepo(rawUrl: string, rawName: string): Promise<ExtensionIndex> {
  const url = normalizeRepoUrl(rawUrl);
  if (url === '') {
    throw new Error('请输入仓库索引地址');
  }
  const givenName = rawName.trim();
  const name = givenName === '' ? repoNameFromUrl(url) : givenName;
  await db.upsertRepo(url, name, false);
  try {
    const idx = await refreshRepo(url, name);
    const finalName = givenName === '' && idx.meta.repoName !== '' ? idx.meta.repoName : name;
    if (finalName !== name) {
      await db.upsertRepo(url, finalName, false);
    }
    return idx;
  } catch (e) {
    await db.deleteRepo(url);
    throw e as Error;
  }
}

/** Removes a repository together with its cached index (installed extensions keep working). */
export async function removeRepo(url: string): Promise<void> {
  await db.deleteRepo(url);
}

/** Repositories with cached extension counts. */
export async function listReposWithCount(): Promise<db.RepoWithCount[]> {
  return db.listReposWithCount();
}

/**
 * Sources that run natively inside the app without any extension repository
 * (the built-in ArkTS port of CopyManga).
 */
export async function listNativeSources(): Promise<AvailableSource[]> {
  const ref: SourceRef = { id: COPYMANGA_SOURCE_ID, pkg: COPYMANGA_PKG, name: '拷贝漫画', lang: 'zh', baseUrl: '' };
  return [{ ref: ref, extName: '拷贝漫画（内置原生来源）', runtime: 'native' }];
}

/** Downloads and parses one repository index, then caches it in the database. */
export async function refreshRepo(repoUrl: string, repoName: string): Promise<ExtensionIndex> {
  const resp = await httpRequest(repoUrl, { method: 'GET', headers: { 'Accept': '*/*' }, timeoutMs: 45000 });
  if (resp.status < 200 || resp.status >= 300) {
    throw new Error('仓库索引下载失败 HTTP ' + resp.status);
  }
  const idx = parseExtensionIndex(resp.bytes, repoUrl, repoName);
  const rows: string[] = [];
  for (let i = 0; i < idx.extensions.length; i++) {
    rows.push(JSON.stringify(idx.extensions[i]));
  }
  const now = new Date().getTime();
  await db.saveRepoIndex(repoUrl, idx.meta.repoName === '' ? repoName : idx.meta.repoName, rows, now);
  await db.saveRepoMeta(repoUrl, JSON.stringify(idx.meta), now);
  return idx;
}

/** Rebuilds a cached index for a repo (null fields when never refreshed). */
export async function loadRepoIndex(repoUrl: string): Promise<ExtensionIndex | null> {
  const repos = await db.listRepos();
  let metaJson = '';
  let repoName = '';
  let updatedAt = 0;
  for (let i = 0; i < repos.length; i++) {
    if (repos[i].url === repoUrl) {
      metaJson = repos[i].indexJson;
      repoName = repos[i].name;
      updatedAt = repos[i].updatedAt;
      break;
    }
  }
  if (updatedAt === 0 && metaJson === '') {
    return null;
  }
  const rows = await db.loadCachedExtensions(repoUrl);
  let meta: IndexMeta = emptyIndexMeta(repoName);
  if (metaJson !== '') {
    try {
      meta = JSON.parse(metaJson) as IndexMeta;
    } catch (e) {
      meta = emptyIndexMeta(repoName);
    }
  }
  const exts: ExtensionMeta[] = [];
  for (let i = 0; i < rows.length; i++) {
    try {
      exts.push(JSON.parse(rows[i]) as ExtensionMeta);
    } catch (e) {
      // skip corrupted cache row
    }
  }
  return { meta: meta, extensions: exts, format: meta.fingerprint === '' ? 'json-legacy' : 'pb-v2' };
}

function bestRuntime(pkg: string, sources: SourceRef[]): string {
  let best = 'unsupported';
  for (let i = 0; i < sources.length; i++) {
    const k = runtimeKindFor(pkg, sources[i].id);
    if (k === 'native') {
      return 'native';
    }
    if (k === 'rule') {
      best = 'rule';
    }
  }
  return best;
}

/** All extensions across all configured repositories, with install state and runtime availability. */
export async function listAllExtensions(): Promise<ExtensionWithState[]> {
  const repos = await db.listRepos();
  const installed = await db.listInstalledExtensions();
  const out: ExtensionWithState[] = [];
  for (let r = 0; r < repos.length; r++) {
    const idx = await loadRepoIndex(repos[r].url);
    if (idx === null) {
      continue;
    }
    for (let i = 0; i < idx.extensions.length; i++) {
      const m = idx.extensions[i];
      let isInstalled = false;
      let installedCode = 0;
      let installedVersion = '';
      for (let k = 0; k < installed.length; k++) {
        if (installed[k].pkg === m.pkg) {
          isInstalled = true;
          installedCode = installed[k].code;
          installedVersion = installed[k].version;
          break;
        }
      }
      out.push({
        meta: m,
        repoName: repos[r].name,
        installed: isInstalled,
        installedCode: installedCode,
        installedVersion: installedVersion,
        runtime: bestRuntime(m.pkg, m.sources),
      });
    }
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    copy[i] = bytes[i];
  }
  return copy.buffer;
}

function ensureDir(path: string): void {
  try {
    if (!fileIo.accessSync(path)) {
      fileIo.mkdirSync(path);
    }
  } catch (e) {
    try {
      fileIo.mkdirSync(path);
    } catch (e2) {
      // already exists
    }
  }
}

/** Downloads the extension APK into the sandbox and records it as installed. */
export async function installExtension(meta: ExtensionMeta): Promise<db.InstalledExtensionRow> {
  if (meta.apkUrl === '') {
    throw new Error('该扩展没有可下载的 APK 地址');
  }
  ensureDir(extensionsDir());
  const resp = await httpRequest(meta.apkUrl, { method: 'GET', timeoutMs: 120000 });
  if (resp.status < 200 || resp.status >= 300) {
    throw new Error('扩展下载失败 HTTP ' + resp.status);
  }
  const safeName = meta.pkg + '-' + meta.version + '.apk';
  const path = extensionsDir() + '/' + safeName;
  const file = fileIo.openSync(path, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
  try {
    fileIo.writeSync(file.fd, toArrayBuffer(resp.bytes));
  } finally {
    fileIo.closeSync(file);
  }
  const row: db.InstalledExtensionRow = {
    pkg: meta.pkg,
    repoUrl: meta.repoUrl,
    name: meta.name,
    version: meta.version,
    code: meta.code,
    lang: meta.lang,
    nsfw: meta.nsfw,
    apkName: meta.apkName,
    apkUrl: meta.apkUrl,
    jarUrl: meta.jarUrl,
    iconUrl: meta.iconUrl,
    sourcesJson: JSON.stringify(meta.sources),
    extLib: meta.extLibVersion,
    installed: true,
    apkPath: path,
    installedAt: new Date().getTime(),
  };
  await db.saveExtensionInstalled(row);
  return row;
}

export async function uninstallExtension(row: db.InstalledExtensionRow): Promise<void> {
  try {
    if (row.apkPath !== '' && fileIo.accessSync(row.apkPath)) {
      fileIo.unlinkSync(row.apkPath);
    }
  } catch (e) {
    // file already gone
  }
  await db.deleteInstalledExtension(row.pkg);
}

/** Installed sources whose runtime is available, for the Browse tab. */
export interface AvailableSource {
  ref: SourceRef;
  extName: string;
  runtime: string;
}
export async function listAvailableSources(): Promise<AvailableSource[]> {
  const installed = await db.listInstalledExtensions();
  const out: AvailableSource[] = [];
  for (let i = 0; i < installed.length; i++) {
    const ext = installed[i];
    let sources: SourceRef[] = [];
    try {
      sources = JSON.parse(ext.sourcesJson) as SourceRef[];
    } catch (e) {
      sources = [];
    }
    for (let s = 0; s < sources.length; s++) {
      const kind = runtimeKindFor(ext.pkg, sources[s].id);
      if (kind !== 'unsupported') {
        out.push({ ref: sources[s], extName: ext.name, runtime: kind });
      }
    }
  }
  return out;
}

export function extensionInstallPath(row: db.InstalledExtensionRow): string {
  return row.apkPath;
}

export function describeIndex(idx: ExtensionIndex): string {
  return `${idx.meta.repoName} · ${idx.extensions.length} 个扩展 · ${idx.format}`;
}

/** Allowed extensions for a content preference (safe / mixed / 18+) — convenience for UI filters. */
export function filterByContent(list: ExtensionWithState[], contentPref: number): ExtensionWithState[] {
  const out: ExtensionWithState[] = [];
  for (let i = 0; i < list.length; i++) {
    if (extensionAllowed(list[i].meta, contentPref)) {
      out.push(list[i]);
    }
  }
  return out;
}

export function decodeIndexText(bytes: Uint8Array): string {
  return utf8Decode(bytes);
}

/** All sources the Browse tab can open: built-in native runtimes plus installed extensions. */
export async function listBrowseSources(): Promise<AvailableSource[]> {
  const out: AvailableSource[] = await listNativeSources();
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < out.length; i++) {
    seen[out[i].ref.id] = true;
  }
  const installed = await listAvailableSources();
  for (let i = 0; i < installed.length; i++) {
    if (seen[installed[i].ref.id] !== true) {
      out.push(installed[i]);
      seen[installed[i].ref.id] = true;
    }
  }
  return out;
}
