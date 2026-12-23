/**
 * Source registry & runtimes.
 *
 *  - "native": ArkTS ports of extensions (CopyManga from copymanga-copy20 1.6.90).
 *  - "rule":   MHSR declarative rule packages evaluated by core/rule_engine.ts.
 *  - "jvm":    reserved for the embedded JVM extension host (Android APK compatibility);
 *              see harmony/docs/extension-compat.md. Not enabled on device yet.
 */
import * as cm from '../sources/copymanga';
import { OnlineSource } from '../sources/source_api';
import {
  mapChapters,
  mapDetails,
  mapListing,
  mapPages,
  planRequest,
  RulePackage,
  templateVars,
} from '../core/rule_engine';
import {
  ChapterItem,
  MangaItem,
  MangaPageResult,
  PageInfo,
  SourceFilter,
  SourceRef,
} from '../core/models';
import { httpGetText, httpRequest } from './http_client';
import { utf8Decode } from '../core/pb';

/* ------------------------------------------------------------------ */
/* CopyManga native source                                             */
/* ------------------------------------------------------------------ */

interface CopyGroups {
  path_word?: string;
  name?: string;
}

interface CopyDetailEnvelope {
  results?: CopyDetailResults;
}

interface CopyDetailResults {
  groups?: Record<string, CopyGroups>;
}

export class CopyMangaSource implements OnlineSource {
  private pkg: string;
  private deviceId: string;
  private readApiDomain: () => string;
  private readWebDomain: () => string;
  private readResolution: () => string;
  private readLatestMode: () => string;

  constructor(
    pkg: string,
    deviceId: string,
    readApiDomain: () => string,
    readWebDomain: () => string,
    readResolution: () => string,
    readLatestMode: () => string,
  ) {
    this.pkg = pkg;
    this.deviceId = deviceId;
    this.readApiDomain = readApiDomain;
    this.readWebDomain = readWebDomain;
    this.readResolution = readResolution;
    this.readLatestMode = readLatestMode;
  }

  ref(): SourceRef {
    return cm.copySourceRef('https://' + this.readWebDomain(), this.pkg);
  }

  filters(): SourceFilter[] {
    // Themes (/theme/comic/count) need a network round trip; the static filters are always available.
    return cm.copyFilters([], []);
  }

  imageHeaders(): Record<string, string> {
    return cm.copyImageHeaders();
  }

  private async get(url: string): Promise<string> {
    return httpGetText(url, cm.copyApiHeaders(this.readApiDomain()));
  }

  async popular(page: number): Promise<MangaPageResult> {
    const text = await this.get(cm.copyPopularUrl(this.readApiDomain(), page));
    return cm.mapCopyPopular(text, this.readResolution());
  }

  async latest(page: number): Promise<MangaPageResult> {
    const api = this.readApiDomain();
    if (this.readLatestMode() === cm.COPY_LATEST_NEW_BOOKS) {
      return cm.mapCopyNewest(await this.get(cm.copyNewestUrl(api, page)), this.readResolution());
    }
    return cm.mapCopyComics(await this.get(cm.copyUpdatedUrl(api, page)), this.readResolution());
  }

  async search(page: number, query: string, filters: SourceFilter[]): Promise<MangaPageResult> {
    const api = this.readApiDomain();
    const res = this.readResolution();
    const p = cm.copySearchParams(query, filters);
    if (query.trim() !== '') {
      return cm.mapCopySearch(await this.get(cm.copySearchUrl(api, page, query, p.type)), res);
    }
    if (p.rank !== '') {
      return cm.mapCopyRank(await this.get(cm.copyRankUrl(api, page, p.rank, p.audience)), res);
    }
    const url = cm.copyComicsUrl(api, page, p.region, p.theme, p.freeType, p.ordering);
    return cm.mapCopyComics(await this.get(url), res);
  }

  async details(url: string): Promise<MangaItem> {
    const path = cm.copyComicPath(url);
    const text = await this.get(cm.copyDetailUrl(this.readApiDomain(), path));
    return cm.mapCopyDetail(text, url, this.readResolution());
  }

  async chapters(url: string): Promise<ChapterItem[]> {
    const api = this.readApiDomain();
    const path = cm.copyComicPath(url);
    const detailText = await this.get(cm.copyDetailUrl(api, path));
    let groups: Record<string, CopyGroups> = {};
    try {
      const env = JSON.parse(detailText) as CopyDetailEnvelope;
      if (env.results !== undefined && env.results !== null && env.results.groups !== undefined) {
        groups = env.results.groups as Record<string, CopyGroups>;
      }
    } catch (e) {
      groups = {};
    }
    const out: ChapterItem[] = [];
    const groupKeys = Object.keys(groups);
    for (let g = 0; g < groupKeys.length; g++) {
      const group = groups[groupKeys[g]];
      const groupPath = group.path_word === undefined ? groupKeys[g] : group.path_word;
      const groupName = group.name === undefined ? '' : group.name;
      let offset = 0;
      let total = -1;
      let guard = 0;
      while (guard < 200) {
        guard++;
        const text = await this.get(cm.copyChapterListUrl(api, path, groupPath, offset));
        const batch = cm.mapCopyChapters(text, groupName, out.length);
        if (total < 0) {
          total = cm.copyChapterTotal(text);
        }
        for (let i = 0; i < batch.length; i++) {
          out.push(batch[i]);
        }
        offset += cm.COPY_CHAPTER_LIMIT;
        if (batch.length === 0 || offset >= total) {
          break;
        }
      }
    }
    // Reading order: chapter 1 first; unknown numbers keep their source order at the end.
    out.sort((a: ChapterItem, b: ChapterItem): number => {
      const an = a.chapterNumber;
      const bn = b.chapterNumber;
      if (an < 0 && bn < 0) {
        return a.sourceOrder - b.sourceOrder;
      }
      if (an < 0) {
        return 1;
      }
      if (bn < 0) {
        return -1;
      }
      return an - bn;
    });
    for (let i = 0; i < out.length; i++) {
      out[i].sourceOrder = i;
    }
    return out;
  }

  async pages(chapterUrl: string): Promise<PageInfo[]> {
    const api = this.readApiDomain();
    const text = await this.get(cm.copyContentUrl(api, chapterUrl));
    return cm.mapCopyPages(text, this.readResolution());
  }
}

/* ------------------------------------------------------------------ */
/* MHSR rule source                                                    */
/* ------------------------------------------------------------------ */

export class RuleSource implements OnlineSource {
  private pkg: RulePackage;

  constructor(pkg: RulePackage) {
    this.pkg = pkg;
  }

  ref(): SourceRef {
    return {
      id: this.pkg.sourceId,
      pkg: this.pkg.pkg,
      name: this.pkg.name,
      lang: this.pkg.lang,
      baseUrl: this.pkg.baseUrl,
    };
  }

  filters(): SourceFilter[] {
    return [];
  }

  imageHeaders(): Record<string, string> {
    return this.pkg.headers;
  }

  private async fetchText(urlTpl: string, method: string, bodyTpl: string, page: number, query: string, url: string): Promise<string> {
    const vars = templateVars(this.pkg, page, query, url);
    const plan = planRequest(urlTpl, method, bodyTpl, vars, this.pkg.baseUrl, this.pkg.headers);
    const r = await httpRequest(plan.url, { method: plan.method, headers: plan.headers, body: plan.body === '' ? undefined : plan.body });
    if (r.status < 200 || r.status >= 300) {
      throw new Error('HTTP ' + r.status);
    }
    return utf8Decode(r.bytes);
  }

  async popular(page: number): Promise<MangaPageResult> {
    const l = this.pkg.popular;
    return mapListing(this.pkg, l, await this.fetchText(l.url, l.method, l.body, page, '', ''), this.pkg.sourceId);
  }

  async latest(page: number): Promise<MangaPageResult> {
    const l = this.pkg.latest;
    return mapListing(this.pkg, l, await this.fetchText(l.url, l.method, l.body, page, '', ''), this.pkg.sourceId);
  }

  async search(page: number, query: string, filters: SourceFilter[]): Promise<MangaPageResult> {
    const l = this.pkg.search;
    return mapListing(this.pkg, l, await this.fetchText(l.url, l.method, l.body, page, query, ''), this.pkg.sourceId);
  }

  async details(url: string): Promise<MangaItem> {
    const raw = await this.fetchText(this.pkg.detail.url, 'GET', '', 1, '', url);
    return mapDetails(this.pkg, raw, this.pkg.sourceId, url);
  }

  async chapters(url: string): Promise<ChapterItem[]> {
    const raw = await this.fetchText(this.pkg.chapters.url, 'GET', '', 1, '', url);
    return mapChapters(this.pkg, raw, this.pkg.sourceId);
  }

  async pages(chapterUrl: string): Promise<PageInfo[]> {
    const raw = await this.fetchText(this.pkg.pages.url, 'GET', '', 1, '', chapterUrl);
    return mapPages(this.pkg, raw, this.pkg.headers);
  }
}

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

const rulePackages: RulePackage[] = [];

export function registerRulePackage(pkg: RulePackage): void {
  for (let i = 0; i < rulePackages.length; i++) {
    if (rulePackages[i].pkg === pkg.pkg && rulePackages[i].sourceId === pkg.sourceId) {
      rulePackages[i] = pkg;
      return;
    }
  }
  rulePackages.push(pkg);
}

export function listRulePackages(): RulePackage[] {
  return rulePackages.slice();
}

/** Which runtime would execute a source: "native" | "rule" | "jvm" | "unsupported". */
export function runtimeKindFor(pkg: string, sourceId: string): string {
  if (pkg === cm.COPYMANGA_PKG && sourceId === cm.COPYMANGA_SOURCE_ID) {
    return 'native';
  }
  for (let i = 0; i < rulePackages.length; i++) {
    if (rulePackages[i].pkg === pkg && rulePackages[i].sourceId === sourceId) {
      return 'rule';
    }
  }
  return 'unsupported';
}

export interface CopySettings {
  apiDomain: () => string;
  webDomain: () => string;
  resolution: () => string;
  latestMode: () => string;
}

let copySettings: CopySettings | null = null;

export function configureCopySource(settings: CopySettings): void {
  copySettings = settings;
}

/** Builds (or returns null) the runtime for a source. */
export function getSource(pkg: string, sourceId: string): OnlineSource | null {
  if (pkg === cm.COPYMANGA_PKG && sourceId === cm.COPYMANGA_SOURCE_ID) {
    const st = copySettings;
    if (st === null) {
      return null;
    }
    return new CopyMangaSource(pkg, sourceId, st.apiDomain, st.webDomain, st.resolution, st.latestMode);
  }
  for (let i = 0; i < rulePackages.length; i++) {
    const r = rulePackages[i];
    if (r.pkg === pkg && r.sourceId === sourceId) {
      return new RuleSource(r);
    }
  }
  return null;
}

export function runtimeLabel(kind: string): string {
  if (kind === 'native') {
    return '原生运行时';
  }
  if (kind === 'rule') {
    return '规则运行时';
  }
  if (kind === 'jvm') {
    return 'JVM 扩展宿主';
  }
  return '暂不可运行';
}

/** Renders a plan preview string (used by the rule debug UI). */
export function previewRuleRequest(pkg: RulePackage, page: number, query: string, url: string): string {
  const l = pkg.popular;
  const plan = planRequest(l.url, l.method, l.body, templateVars(pkg, page, query, url), pkg.baseUrl, pkg.headers);
  return plan.url;
}
