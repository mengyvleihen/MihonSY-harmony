import { image } from '@kit.ImageKit';
import * as db from '../services/db';
import { saveProgress, chapterAfter, chapterBefore, requireSource } from '../services/library_service';
import { getChapterPages, loadPageBytes } from '../services/page_service';
import { enhancePage, EnhancedPage } from '../services/enhance_service';
import { onSyncEvent } from '../services/sync_service';
import { getEnhancementPrefs, getWebtoonPrefs } from '../services/prefs';
import { back, paramNumber, replaceReader } from '../components/nav';
import {
  EnhancementPrefs,
  LibraryManga,
  PageInfo,
  VIEWER_PAGED_LTR,
  VIEWER_PAGED_RTL,
  VIEWER_VERTICAL,
  VIEWER_WEBTOON,
  WebtoonPrefs,
} from '../core/models';
import {
  confirmSticky,
  decideWebtoon,
  isLongStripRatio,
  planPreload,
  shouldPreloadNextChapter,
  STICKY_REJECTED,
  STICKY_WEBTOON,
  tapScrollDistance,
} from '../core/enhance_policy';

interface RenderedPage {
  pix: image.PixelMap;
  width: number;
  height: number;
  badge: string;
  skipped: boolean;
}

function isWebtoonTagged(genre: string): boolean {
  const g = genre.toLowerCase();
  if (g.indexOf('条漫') >= 0 || g.indexOf('長條') >= 0 || g.indexOf('长条') >= 0 || g.indexOf('竖屏') >= 0 || g.indexOf('豎屏') >= 0) {
    return true;
  }
  return g.indexOf('webtoon') >= 0 || g.indexOf('long strip') >= 0 || g.indexOf('longstrip') >= 0 || g.indexOf('manhwa') >= 0;
}

@Entry
@Component
struct ReaderPage {
  @State mangaId: number = 0;
  @State chapterId: number = 0;
  @State manga: LibraryManga | null = null;
  @State chapterName: string = '';
  @State pages: PageInfo[] = [];
  @State continuousMode: boolean = false;
  @State pagedRtl: boolean = false;
  @State currentIndex: number = 0;
  @State tick: number = 0;
  @State loading: boolean = true;
  @State error: string = '';
  @State bookmarked: boolean = false;
  @State badgeText: string = '';
  @State prevChapterId: number = -1;
  @State nextChapterId: number = -1;
  @State viewWidth: number = 360;
  @State viewHeight: number = 640;
  @State pageCount: number = 0;

  private rendered: Map<number, RenderedPage> = new Map();
  private decoding: Set<number> = new Set();
  private scroller: Scroller = new Scroller();
  private headers: Record<string, string> = {};
  private sticky: number = 0;
  private chapterUrl: string = '';
  private enhPrefs: EnhancementPrefs = { mode: 0, scalePercent: 200, denoiseLevel: 0, badgeEnabled: false };
  private wtPrefs: WebtoonPrefs = {
    tapScroll: 'half',
    scrollDurationMs: 200,
    ratioDetection: true,
    preloadPages: 4,
    preloadScreens: 2,
    preloadNextChapter: true,
    originalResolution: true,
  };
  private exiting: boolean = false;
  private pendingReview: boolean = false;

  aboutToAppear(): void {
    this.mangaId = paramNumber('mangaId', 0);
    this.chapterId = paramNumber('chapterId', 0);
    this.init();
  }

  aboutToDisappear(): void {
    this.saveCurrentProgress();
  }

  private async init(): Promise<void> {
    try {
      this.enhPrefs = getEnhancementPrefs();
      this.wtPrefs = getWebtoonPrefs();
      const m = await db.getManga(this.mangaId);
      const ch = await db.getChapter(this.chapterId);
      if (m === null || ch === null) {
        this.error = '漫画或章节不存在';
        this.loading = false;
        return;
      }
      this.manga = m;
      this.chapterName = ch.name;
      this.chapterUrl = ch.url;
      this.prevChapterId = await chapterBefore(this.mangaId, this.chapterId);
      this.nextChapterId = await chapterAfter(this.mangaId, this.chapterId);
      const src = await requireSource(m.sourceId);
      this.headers = src.imageHeaders();
      this.pages = await getChapterPages(this.mangaId, this.chapterId, false);
      this.pageCount = this.pages.length;
      if (this.pages.length === 0) {
        this.error = '该章节没有可用页面';
        this.loading = false;
        return;
      }
      const start = Math.max(0, Math.min(this.pages.length - 1, ch.lastPageRead));
      this.currentIndex = start;
      this.sticky = await db.getSticky(this.mangaId);

      // Decode page 0 first to learn its ratio (auto webtoon detection).
      await this.ensureRendered(0, true);
      const first = this.rendered.get(0);
      let firstLong = false;
      if (first !== undefined) {
        firstLong = isLongStripRatio(first.width, first.height);
      }
      const tagged = isWebtoonTagged(m.genre);
      let continuous = false;
      if (m.viewerFlags === VIEWER_WEBTOON) {
        continuous = true;
      } else if (m.viewerFlags === VIEWER_VERTICAL) {
        continuous = true;
      } else if (m.viewerFlags === VIEWER_PAGED_RTL) {
        continuous = false;
        this.pagedRtl = true;
      } else if (m.viewerFlags === VIEWER_PAGED_LTR) {
        // 0 is also "source default", so auto detection still applies below.
        continuous = this.autoWebtoon(tagged, firstLong);
      } else {
        continuous = this.autoWebtoon(tagged, firstLong);
      }
      this.continuousMode = continuous;
      await this.afterModeDecided(start);
      onSyncEvent('chapterOpen').catch(() => {
        // sync failure must not block reading
      });
    } catch (e) {
      this.error = '章节加载失败：' + (e as Error).message;
    }
    this.loading = false;
  }

  private autoWebtoon(tagged: boolean, firstLong: boolean): boolean {
    const decision = decideWebtoon({
      tagged: tagged,
      firstPageLong: firstLong,
      sticky: this.sticky,
      ratioDetection: this.wtPrefs.ratioDetection,
    });
    if (decision.persistSticky === STICKY_WEBTOON) {
      this.sticky = STICKY_WEBTOON;
      db.setSticky(this.mangaId, STICKY_WEBTOON).catch(() => {
        // ignore persistence failure
      });
    }
    if (decision.needsReview) {
      this.pendingReview = true;
      this.reviewSticky();
    }
    return decision.webtoon;
  }

  /** Second-pass review for ratio-triggered webtoon: all sampled pages must stay long strips. */
  private reviewSticky(): void {
    if (!this.pendingReview) {
      return;
    }
    const ratios: number[] = [];
    const limit = Math.min(2, this.pages.length - 1);
    for (let i = 0; i <= limit; i++) {
      const rp = this.rendered.get(i);
      if (rp !== undefined && rp.width > 0) {
        ratios.push(rp.height / rp.width);
      }
    }
    const first = this.rendered.get(0);
    if (first !== undefined && first.width > 0 && ratios.length === 0) {
      ratios.push(first.height / first.width);
    }
    if (ratios.length < 2) {
      // Not enough pages to re-check yet; keep the pending sticky and verify lazily after page 1 loads.
      return;
    }
    this.pendingReview = false;
    const verdict = confirmSticky(ratios);
    if (verdict === STICKY_REJECTED) {
      this.sticky = STICKY_REJECTED;
      this.continuousMode = false;
      db.setSticky(this.mangaId, STICKY_REJECTED).catch(() => {
        // ignore
      });
    }
  }

  private async afterModeDecided(start: number): Promise<void> {
    this.ensureAround(start);
    this.saveCurrentProgress();
    this.refreshBookmarkState();
    this.tick++;
    if (this.continuousMode) {
      // Scroll to the restored page once the list is laid out.
      setTimeout(() => {
        try {
          this.scroller.scrollToIndex(start);
        } catch (e) {
          // list may not be ready yet
        }
      }, 120);
    }
  }

  private async ensureRendered(idx: number, visible: boolean): Promise<void> {
    if (idx < 0 || idx >= this.pages.length) {
      return;
    }
    if (this.rendered.has(idx) || this.decoding.has(idx)) {
      return;
    }
    this.decoding.add(idx);
    try {
      const bytes = await loadPageBytes(this.mangaId, this.chapterId, this.pages, idx, this.headers);
      const ep: EnhancedPage = await enhancePage(
        bytes,
        { width: 0, height: 0, visible: visible, bursting: false },
        this.enhPrefs,
      );
      const rp: RenderedPage = {
        pix: ep.pixelMap,
        width: ep.width,
        height: ep.height,
        badge: ep.badge,
        skipped: ep.skipped,
      };
      this.rendered.set(idx, rp);
      if (idx === this.currentIndex) {
        this.badgeText = ep.badge;
      }
      // Lazy sticky review once the second page is available.
      if (this.pendingReview && idx === 1 && this.pages.length > 1) {
        this.reviewSticky();
      }
      this.tick++;
    } catch (e) {
      // Leave the entry unrendered so the placeholder stays and a later attempt can retry.
    } finally {
      this.decoding.delete(idx);
    }
  }

  private ensureAround(idx: number): void {
    const prefs = this.wtPrefs;
    const plan = planPreload(idx, this.pages.length, this.continuousMode, prefs.preloadPages, prefs.preloadScreens);
    for (let i = 0; i < plan.pageIndices.length; i++) {
      this.ensureRendered(plan.pageIndices[i], false);
    }
    if (prefs.preloadNextChapter && shouldPreloadNextChapter(idx, this.pages.length, this.continuousMode, prefs.preloadPages, prefs.preloadScreens)) {
      this.preloadNextChapter();
    }
  }

  private async preloadNextChapter(): Promise<void> {
    const nid = this.nextChapterId;
    if (nid <= 0) {
      return;
    }
    try {
      const nps = await getChapterPages(this.mangaId, nid, false);
      if (nps.length > 0) {
        await loadPageBytes(this.mangaId, nid, nps, 0, this.headers);
      }
    } catch (e) {
      // preload is best effort
    }
  }

  private evictFarPages(): void {
    if (!this.continuousMode) {
      return;
    }
    const keep = Math.max(4, this.wtPrefs.preloadScreens + 3);
    const remove: number[] = [];
    this.rendered.forEach((value: RenderedPage, key: number) => {
      if (Math.abs(key - this.currentIndex) > keep) {
        remove.push(key);
      }
    });
    for (let i = 0; i < remove.length; i++) {
      this.rendered.delete(remove[i]);
    }
  }

  private saveCurrentProgress(): void {
    const total = this.pages.length;
    if (total <= 0) {
      return;
    }
    const idx = Math.max(0, Math.min(total - 1, this.currentIndex));
    const read = idx >= total - 1;
    saveProgress(this.mangaId, this.chapterId, idx, read, total).catch(() => {
      // progress save failure is non-fatal
    });
  }

  private refreshBookmarkState(): void {
    const manga = this.manga;
    if (manga === null) {
      return;
    }
    const srcId = manga.sourceId;
    const mangaUrl = manga.url;
    const chapterUrl = this.chapterUrl;
    const page = this.currentIndex;
    db.listBookmarks(false)
      .then((list) => {
        let hit = false;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (b.sourceId === srcId && b.mangaUrl === mangaUrl && b.chapterUrl === chapterUrl && b.page === page) {
            hit = true;
            break;
          }
        }
        this.bookmarked = hit;
      })
      .catch(() => {
        // ignore
      });
  }

  private async toggleBookmark(): Promise<void> {
    const manga = this.manga;
    if (manga === null || this.pages.length === 0) {
      return;
    }
    const now = new Date().getTime();
    if (this.bookmarked) {
      await db.softDeleteBookmark(manga.sourceId, manga.url, this.chapterUrl, this.currentIndex, now);
      this.bookmarked = false;
    } else {
      await db.addPageBookmark({
        sourceId: manga.sourceId,
        mangaUrl: manga.url,
        chapterUrl: this.chapterUrl,
        page: this.currentIndex,
        createdAt: now,
        deletedAt: 0,
      });
      this.bookmarked = true;
    }
    onSyncEvent('manual').catch(() => {
      // bookmark channel sync is best effort
    });
  }

  private showPage(idx: number): void {
    const total = this.pages.length;
    if (total === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(total - 1, idx));
    this.currentIndex = clamped;
    const rp = this.rendered.get(clamped);
    this.badgeText = rp === undefined ? '' : rp.badge;
    this.tick++;
    this.ensureRendered(clamped, true);
    this.ensureAround(clamped);
    this.evictFarPages();
    this.saveCurrentProgress();
    this.refreshBookmarkState();
  }

  private nextPage(): void {
    if (this.currentIndex >= this.pages.length - 1) {
      // Reached the last page: mark as read (already done by saveCurrentProgress) and offer next chapter.
      return;
    }
    this.showPage(this.currentIndex + 1);
  }

  private prevPage(): void {
    if (this.currentIndex <= 0) {
      return;
    }
    this.showPage(this.currentIndex - 1);
  }

  private onWebtoonScroll(start: number, end: number): void {
    if (start !== this.currentIndex) {
      this.currentIndex = start;
      const rp = this.rendered.get(start);
      this.badgeText = rp === undefined ? '' : rp.badge;
      this.saveCurrentProgress();
      this.ensureAround(start);
      this.evictFarPages();
      this.refreshBookmarkState();
    }
    for (let i = start; i <= end; i++) {
      this.ensureRendered(i, true);
    }
    this.tick++;
  }

  private tapScroll(localY: number, itemHeight: number): void {
    const dist = tapScrollDistance(this.viewHeight, this.wtPrefs.tapScroll);
    const up = localY < itemHeight * 0.35;
    this.scroller.scrollBy(0, up ? -dist : dist);
  }

  private leave(): void {
    if (this.exiting) {
      return;
    }
    this.exiting = true;
    this.saveCurrentProgress();
    onSyncEvent('chapterExit').catch(() => {
      // ignore
    });
    back();
  }

  private goChapter(id: number): void {
    if (id <= 0) {
      return;
    }
    this.saveCurrentProgress();
    onSyncEvent('chapterExit').catch(() => {
      // ignore
    });
    replaceReader(this.mangaId, id);
  }

  private pageHeight(idx: number): number {
    const rp = this.rendered.get(idx);
    const w = this.viewWidth > 0 ? this.viewWidth : 360;
    if (rp !== undefined && rp.width > 0) {
      return Math.max(1, Math.round(w * rp.height / rp.width));
    }
    return Math.round(w * 1.4);
  }

  @Builder
  topBar() {
    Row() {
      Text('‹ 返回')
        .fontSize(14)
        .fontColor('#FFFFFF')
        .padding({ left: 12, right: 10, top: 6, bottom: 6 })
        .onClick(() => {
          this.leave();
        })
      Column() {
        Text(this.manga === null ? '' : this.manga.title)
          .fontSize(13)
          .fontColor('#FFFFFF')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
        Text(this.chapterName)
          .fontSize(10)
          .fontColor('#CCFFFFFF')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)

      if (this.prevChapterId > 0) {
        Text('上一话')
          .fontSize(12)
          .fontColor('#FFFFFF')
          .padding({ left: 8, right: 8, top: 6, bottom: 6 })
          .onClick(() => {
            this.goChapter(this.prevChapterId);
          })
      }
      if (this.nextChapterId > 0) {
        Text('下一话')
          .fontSize(12)
          .fontColor('#FFFFFF')
          .padding({ left: 8, right: 8, top: 6, bottom: 6 })
          .onClick(() => {
            this.goChapter(this.nextChapterId);
          })
      }
      Text(this.bookmarked ? '★ 书签' : '☆ 书签')
        .fontSize(12)
        .fontColor(this.bookmarked ? '#FFD24D' : '#FFFFFF')
        .padding({ left: 8, right: 12, top: 6, bottom: 6 })
        .onClick(() => {
          this.toggleBookmark();
        })
    }
    .width('100%')
    .backgroundColor('#99000000')
    .position({ x: 0, y: 0 })
    .zIndex(10)
  }

  @Builder
  statusLine() {
    Column() {
      if (this.badgeText !== '') {
        Text(this.badgeText)
          .fontSize(10)
          .fontColor('#FFFFFF')
          .backgroundColor('#88000000')
          .padding({ left: 6, right: 6, top: 2, bottom: 2 })
          .borderRadius(4)
      }
      Text(String(this.currentIndex + 1) + ' / ' + String(this.pageCount))
        .fontSize(11)
        .fontColor('#FFFFFF')
        .backgroundColor('#88000000')
        .padding({ left: 8, right: 8, top: 2, bottom: 2 })
        .borderRadius(8)
        .margin({ top: 4 })
    }
    .alignItems(HorizontalAlign.Start)
    .position({ x: 10, y: this.viewHeight - 70 })
    .zIndex(9)
  }

  @Builder
  pagedView() {
    Stack() {
      if (this.rendered.get(this.currentIndex) !== undefined) {
        Image((this.rendered.get(this.currentIndex) as RenderedPage).pix)
          .width('100%')
          .height('100%')
          .objectFit(ImageFit.Contain)
      } else {
        Column() {
          Text('加载中…').fontSize(13).fontColor('#CCCCCC')
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
      }

      Row() {
        Row()
          .layoutWeight(1)
          .height('100%')
          .onClick(() => {
            if (this.pagedRtl) {
              this.nextPage();
            } else {
              this.prevPage();
            }
          })
        Row()
          .layoutWeight(1)
          .height('100%')
        Row()
          .layoutWeight(1)
          .height('100%')
          .onClick(() => {
            if (this.pagedRtl) {
              this.prevPage();
            } else {
              this.nextPage();
            }
          })
      }
      .width('100%')
      .height('100%')
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#000000')
  }

  @Builder
  webtoonPage(idx: number) {
    Stack({ alignContent: Alignment.BottomStart }) {
      if (this.rendered.get(idx) !== undefined) {
        Image((this.rendered.get(idx) as RenderedPage).pix)
          .width('100%')
          .height('100%')
          .objectFit(ImageFit.Fill)
        if ((this.rendered.get(idx) as RenderedPage).badge !== '') {
          Text((this.rendered.get(idx) as RenderedPage).badge)
            .fontSize(10)
            .fontColor('#FFFFFF')
            .backgroundColor('#99000000')
            .padding({ left: 6, right: 6, top: 2, bottom: 2 })
            .borderRadius(4)
            .margin({ left: 8, bottom: 8 })
        }
      } else {
        Column() {
          Text('加载中…').fontSize(12).fontColor('#888888')
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor('#1A1A1A')
      }
    }
    .width('100%')
    .height('100%')
    .onClick((event: ClickEvent) => {
      this.tapScroll(event.y, this.pageHeight(idx));
    })
  }

  @Builder
  continuousView() {
    List({ scroller: this.scroller, space: 0 }) {
      ForEach(this.pages, (p: PageInfo, idx: number) => {
        ListItem() {
          this.webtoonPage(idx)
        }
        .width('100%')
        .height(this.pageHeight(idx))
      }, (p: PageInfo, idx: number) => String(idx) + '/' + String(this.rendered.has(idx) ? 1 : 0) + '/' + String(Math.round(this.pageHeight(idx))))
    }
    .width('100%')
    .height('100%')
    .cachedCount(2)
    .scrollBar(BarState.Off)
    .onScrollIndex((start: number, end: number) => {
      this.onWebtoonScroll(start, end);
    })
  }

  build() {
    Stack() {
      Column() {
        if (this.loading) {
          Text('正在载入章节…')
            .fontSize(14)
            .fontColor('#CCCCCC')
            .width('100%')
            .height('100%')
            .textAlign(TextAlign.Center)
        } else if (this.error !== '') {
          Column() {
            Text(this.error).fontSize(14).fontColor('#FF8A8A')
            Button('返回')
              .fontSize(13)
              .height(34)
              .backgroundColor('#333333')
              .fontColor('#FFFFFF')
              .margin({ top: 12 })
              .onClick(() => {
                back();
              })
          }
          .width('100%')
          .height('100%')
          .justifyContent(FlexAlign.Center)
        } else if (this.continuousMode) {
          this.continuousView()
        } else {
          this.pagedView()
        }
      }
      .width('100%')
      .height('100%')
      .backgroundColor('#000000')

      if (!this.loading && this.error === '') {
        this.topBar()
        this.statusLine()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#000000')
    .onAreaChange((oldValue: Area, newValue: Area) => {
      const nw = Number(newValue.width);
      const nh = Number(newValue.height);
      if (nw > 0 && Math.abs(nw - this.viewWidth) > 1) {
        this.viewWidth = nw;
      }
      if (nh > 0 && Math.abs(nh - this.viewHeight) > 1) {
        this.viewHeight = nh;
      }
    })
  }
}
