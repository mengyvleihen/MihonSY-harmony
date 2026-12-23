/** Library grid with categories, filter/sort and the page-bookmark tab. */
import { promptAction } from '@kit.ArkUI';
import * as db from '../services/db';
import { onSyncEvent } from '../services/sync_service';
import { getString, KEY, onlyDownloaded } from '../services/prefs';
import { NetImage } from './NetImage';
import { pushManga, pushReader } from './nav';
import { LibraryManga, PageBookmark } from '../core/models';
import { formatDate } from '../core/text_utils';

const FILTERS: string[] = ['全部', '未读', '已读完', '已开始'];
const FILTER_KEYS: string[] = ['all', 'unread', 'completed', 'started'];
const SORTS: string[] = ['最近阅读', '标题', '加入时间', '最近更新'];
const SORT_KEYS: string[] = ['last_read', 'title', 'date_added', 'latest'];

@Component
export struct LibraryView {
  @Prop @Watch('onTick') tick: number = 0;
  @State items: LibraryManga[] = [];
  @State categories: string[] = [];
  @State categoryId: number = 0;
  @State filterIdx: number = 0;
  @State sortIdx: number = 0;
  @State innerTab: number = 0;
  @State bookmarks: PageBookmark[] = [];
  @State loading: boolean = false;
  @State message: string = '';
  showBookmarksTab: boolean = true;

  aboutToAppear(): void {
    this.showBookmarksTab = getString(KEY.showBookmarksTab, '1') !== '0';
    this.reload();
  }

  onTick(): void {
    this.reload();
  }

  async reload(): Promise<void> {
    this.loading = true;
    try {
      this.categories = await db.listCategories();
      let items: LibraryManga[] = await db.listLibrary(this.categoryId, FILTER_KEYS[this.filterIdx], SORT_KEYS[this.sortIdx]);
      if (onlyDownloaded()) {
        const ids = await db.listDownloadedMangaIds();
        const allow: Record<string, boolean> = {};
        for (let i = 0; i < ids.length; i++) {
          allow[String(ids[i])] = true;
        }
        const filtered: LibraryManga[] = [];
        for (let i = 0; i < items.length; i++) {
          if (allow[String(items[i].id)] === true) {
            filtered.push(items[i]);
          }
        }
        items = filtered;
      }
      this.items = items;
      this.bookmarks = await db.listBookmarks(false);
      this.message = '';
    } catch (e) {
      this.message = '书架加载失败：' + (e as Error).message;
    }
    this.loading = false;
  }

  private async continueRead(m: LibraryManga): Promise<void> {
    const ch = await db.nextChapterToRead(m.id);
    if (ch === null) {
      pushManga(m.id);
      return;
    }
    pushReader(m.id, ch.id);
  }

  private async openBookmark(b: PageBookmark): Promise<void> {
    const mangaId = await db.findMangaId(b.sourceId, b.mangaUrl);
    if (mangaId < 0) {
      promptAction.showToast({ message: '该书不在本地数据库中' });
      return;
    }
    const ch = await db.findChapterByUrl(mangaId, b.chapterUrl);
    if (ch === null) {
      promptAction.showToast({ message: '章节已不存在，请先刷新漫画' });
      return;
    }
    pushReader(mangaId, ch.id);
  }

  private async removeBookmark(b: PageBookmark): Promise<void> {
    await db.softDeleteBookmark(b.sourceId, b.mangaUrl, b.chapterUrl, b.page, new Date().getTime());
    this.bookmarks = await db.listBookmarks(false);
  }

  private async removeManga(m: LibraryManga): Promise<void> {
    await db.setFavorite(m.id, false);
    this.reload();
  }

  @Builder
  headerBar() {
    Row() {
      Text('书架').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#1A1A1A')
      Blank()
      if (this.showBookmarksTab) {
        Row() {
          Text('书架')
            .fontSize(14)
            .fontColor(this.innerTab === 0 ? '#FFFFFF' : '#555555')
            .padding({ left: 12, right: 12, top: 4, bottom: 4 })
            .backgroundColor(this.innerTab === 0 ? '#E5484D' : '#00000000')
            .borderRadius(12)
            .onClick(() => {
              this.innerTab = 0;
              this.reload();
            })
          Text('书签(' + String(this.bookmarks.length) + ')')
            .fontSize(14)
            .fontColor(this.innerTab === 1 ? '#FFFFFF' : '#555555')
            .padding({ left: 12, right: 12, top: 4, bottom: 4 })
            .backgroundColor(this.innerTab === 1 ? '#E5484D' : '#00000000')
            .borderRadius(12)
            .onClick(() => {
              this.innerTab = 1;
            })
        }
        .backgroundColor('#F0F0F0')
        .borderRadius(14)
      }
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 8, bottom: 8 })
  }

  @Builder
  filterRow() {
    Row() {
      Select(FILTERS.map((v: string): SelectOption => {
        return { value: v };
      }))
        .selected(this.filterIdx)
        .value(FILTERS[this.filterIdx])
        .font({ size: 13 })
        .onSelect((index: number) => {
          this.filterIdx = index;
          this.reload();
        })
      Select(SORTS.map((v: string): SelectOption => {
        return { value: v };
      }))
        .selected(this.sortIdx)
        .value(SORTS[this.sortIdx])
        .font({ size: 13 })
        .onSelect((index: number) => {
          this.sortIdx = index;
          this.reload();
        })
      Blank()
      Text(this.loading ? '加载中…' : '共 ' + String(this.items.length) + ' 部')
        .fontSize(12)
        .fontColor('#888888')
    }
    .width('100%')
    .padding({ left: 16, right: 16, bottom: 6 })
  }

  @Builder
  categoryRow() {
    Scroll() {
      Row() {
        Text('全部')
          .fontSize(13)
          .fontColor(this.categoryId === 0 ? '#FFFFFF' : '#444444')
          .padding({ left: 12, right: 12, top: 5, bottom: 5 })
          .backgroundColor(this.categoryId === 0 ? '#E5484D' : '#F0F0F0')
          .borderRadius(14)
          .margin({ right: 8 })
          .onClick(() => {
            this.categoryId = 0;
            this.reload();
          })
        ForEach(this.categories, (name: string, idx: number) => {
          Text(name)
            .fontSize(13)
            .fontColor(this.categoryId === idx + 1 ? '#FFFFFF' : '#444444')
            .padding({ left: 12, right: 12, top: 5, bottom: 5 })
            .backgroundColor(this.categoryId === idx + 1 ? '#E5484D' : '#F0F0F0')
            .borderRadius(14)
            .margin({ right: 8 })
            .onClick(() => {
              this.categoryId = idx + 1;
              this.reload();
            })
        }, (name: string) => name)
      }
    }
    .scrollable(ScrollDirection.Horizontal)
    .scrollBar(BarState.Off)
    .width('100%')
    .padding({ left: 16, right: 16, bottom: 8 })
  }

  @Builder
  mangaGrid() {
    Grid() {
      ForEach(this.items, (m: LibraryManga) => {
        GridItem() {
          Column() {
            Stack({ alignContent: Alignment.TopEnd }) {
              NetImage({ url: m.thumbnailUrl, imgWidth: '100%', imgHeight: 150, imgRadius: 8 })
              if (m.unreadCount > 0) {
                Text(String(m.unreadCount))
                  .fontSize(11)
                  .fontColor('#FFFFFF')
                  .backgroundColor('#E5484D')
                  .borderRadius(9)
                  .padding({ left: 6, right: 6, top: 1, bottom: 1 })
                  .margin(4)
              }
            }
            .width('100%')
            .height(150)

            Text(m.title)
              .fontSize(13)
              .fontColor('#1A1A1A')
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .margin({ top: 4 })
              .width('100%')
            Text(m.unreadCount > 0 ? String(m.unreadCount) + ' 话未读' : '已读完')
              .fontSize(11)
              .fontColor(m.unreadCount > 0 ? '#E5484D' : '#888888')
              .width('100%')
          }
          .alignItems(HorizontalAlign.Start)
          .onClick(() => {
            pushManga(m.id);
          })
          .bindContextMenu(this.mangaMenu(m), ResponseType.LongPress)
        }
      }, (m: LibraryManga) => String(m.id) + '_' + String(m.unreadCount))
    }
    .columnsTemplate('1fr 1fr 1fr')
    .columnsGap(10)
    .rowsGap(12)
    .padding({ left: 16, right: 16, bottom: 108 })
    .width('100%')
    .layoutWeight(1)
    .scrollBar(BarState.Off)
  }

  @Builder
  mangaMenu(m: LibraryManga) {
    Menu() {
      MenuItem({ content: '继续阅读' })
        .onClick(() => {
          this.continueRead(m);
        })
      MenuItem({ content: '查看详情' })
        .onClick(() => {
          pushManga(m.id);
        })
      MenuItem({ content: '移出书架' })
        .onClick(() => {
          this.removeManga(m);
        })
    }
  }

  @Builder
  bookmarkList() {
    List() {
      ForEach(this.bookmarks, (b: PageBookmark) => {
        ListItem() {
          Row() {
            Column() {
              Text('第 ' + String(b.page + 1) + ' 页')
                .fontSize(15)
                .fontWeight(FontWeight.Medium)
                .fontColor('#1A1A1A')
              Text(b.chapterUrl)
                .fontSize(11)
                .fontColor('#888888')
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Text(formatDate(b.createdAt))
                .fontSize(11)
                .fontColor('#AAAAAA')
            }
            .alignItems(HorizontalAlign.Start)
            .layoutWeight(1)

            Text('删除')
              .fontSize(13)
              .fontColor('#E5484D')
              .padding(8)
              .onClick(() => {
                this.removeBookmark(b);
              })
          }
          .width('100%')
          .padding(12)
          .onClick(() => {
            this.openBookmark(b);
          })
        }
      }, (b: PageBookmark) => b.sourceId + b.mangaUrl + b.chapterUrl + String(b.page) + String(b.createdAt))
      if (this.bookmarks.length === 0) {
        ListItem() {
          Text('还没有书签：阅读时点击书签按钮即可记录当前页')
            .fontSize(13)
            .fontColor('#999999')
            .padding(24)
        }
      }
    }
    .width('100%')
    .layoutWeight(1)
    .padding({ bottom: 104 })
    .divider({ strokeWidth: 1, color: '#EEEEEE' })
  }

  build() {
    Column() {
      this.headerBar()
      if (this.message !== '') {
        Text(this.message).fontSize(12).fontColor('#E5484D').padding({ left: 16, right: 16, bottom: 6 })
      }
      if (this.innerTab === 0) {
        this.filterRow()
        this.categoryRow()
        if (this.items.length === 0 && !this.loading) {
          Column() {
            Text('书架还是空的').fontSize(15).fontColor('#888888')
            Text('到「浏览」里找一个来源，把喜欢的作品加入书架吧')
              .fontSize(12)
              .fontColor('#AAAAAA')
              .margin({ top: 6 })
          }
          .width('100%')
          .layoutWeight(1)
          .justifyContent(FlexAlign.Center)
        } else {
          this.mangaGrid()
        }
      } else {
        this.bookmarkList()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
