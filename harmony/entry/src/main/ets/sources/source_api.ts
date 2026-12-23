/**
 * Online source contract implemented by every runtime (native ArkTS sources, MHSR rule runtime,
 * and — in a later phase — the embedded JVM extension host).
 */
import type { ChapterItem, MangaItem, MangaPageResult, PageInfo, SourceFilter, SourceRef } from '../core/models';

export interface OnlineSource {
  ref(): SourceRef;
  /** Filters for the search screen; re-read on every call (rule sources may refresh them). */
  filters(): SourceFilter[];
  popular(page: number): Promise<MangaPageResult>;
  latest(page: number): Promise<MangaPageResult>;
  search(page: number, query: string, filters: SourceFilter[]): Promise<MangaPageResult>;
  details(url: string): Promise<MangaItem>;
  chapters(url: string): Promise<ChapterItem[]>;
  pages(chapterUrl: string): Promise<PageInfo[]>;
  imageHeaders(): Record<string, string>;
}

/** Transport abstraction so pure mappers and source logic stay unit-testable. */
export interface HttpTransport {
  getText(url: string, headers: Record<string, string>): Promise<string>;
  postText(url: string, body: string, headers: Record<string, string>): Promise<string>;
  getBytes(url: string, headers: Record<string, string>): Promise<Uint8Array>;
}

export function filterValue(filters: SourceFilter[], name: string): string {
  for (let i = 0; i < filters.length; i++) {
    if (filters[i].name === name) {
      if (filters[i].type === 'select' || filters[i].type === 'sort') {
        const idx = filters[i].selected;
        if (idx >= 0 && idx < filters[i].keys.length) {
          return filters[i].keys[idx];
        }
      }
      if (filters[i].type === 'text') {
        return filters[i].text;
      }
      if (filters[i].type === 'checkbox') {
        return filters[i].checked ? '1' : '';
      }
    }
  }
  return '';
}

export function sortOrdering(filters: SourceFilter[], name: string, fallback: string): string {
  for (let i = 0; i < filters.length; i++) {
    if (filters[i].name === name && filters[i].type === 'sort') {
      const idx = filters[i].selected;
      if (idx >= 0 && idx < filters[i].keys.length) {
        const key = filters[i].keys[idx];
        return filters[i].ascending ? key : '-' + key;
      }
    }
  }
  return fallback;
}
