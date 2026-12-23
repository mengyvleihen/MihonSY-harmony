/** Typed page navigation helpers and parameter readers. */
import { router } from '@kit.ArkUI';

export interface MangaParams {
  mangaId: number;
}

export interface ReaderParams {
  mangaId: number;
  chapterId: number;
}

export interface BrowseParams {
  pkg: string;
  sourceId: string;
  name: string;
}

export function pushManga(mangaId: number): void {
  const p: MangaParams = { mangaId: mangaId };
  router.pushUrl({ url: 'pages/MangaPage', params: p });
}

export function pushReader(mangaId: number, chapterId: number): void {
  const p: ReaderParams = { mangaId: mangaId, chapterId: chapterId };
  router.pushUrl({ url: 'pages/ReaderPage', params: p });
}

export function replaceReader(mangaId: number, chapterId: number): void {
  const p: ReaderParams = { mangaId: mangaId, chapterId: chapterId };
  router.replaceUrl({ url: 'pages/ReaderPage', params: p });
}

export function pushBrowse(pkg: string, sourceId: string, name: string): void {
  const p: BrowseParams = { pkg: pkg, sourceId: sourceId, name: name };
  router.pushUrl({ url: 'pages/BrowsePage', params: p });
}

export function openPage(url: string): void {
  router.pushUrl({ url: url });
}

export function back(): void {
  router.back();
}

function currentParams(): Record<string, Object> {
  const raw = router.getParams();
  if (raw === undefined || raw === null) {
    return {};
  }
  return raw as Record<string, Object>;
}

export function paramNumber(key: string, def: number): number {
  const p = currentParams();
  const v = p[key];
  if (typeof v === 'number') {
    return v as number;
  }
  return def;
}

export function paramString(key: string, def: string): string {
  const p = currentParams();
  const v = p[key];
  if (typeof v === 'string') {
    return v as string;
  }
  return def;
}
