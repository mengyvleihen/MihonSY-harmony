/** 书签 tab: chapter bookmarks (from the DB flag) and page bookmarks (reader page marks). */
import { promptAction } from '@kit.ArkUI';
import * as db from '../services/db';
import { NetImage } from './NetImage';
import { ListDataSource } from './ListDataSource';
import { pushReader } from './nav';
import { PageBookmark } from '../core/models';
import { formatDate } from '../core/text_utils';

@Component
export struct BookmarksView {
  @Prop @Watch('onTick') tick: number = 0;
  @State innerTab: number = 0;
  @State chapterCount: number = 0;
  private chapters: ListDataSource<db.BookmarkedChapterRow> = new ListDataSource<db.BookmarkedChapterRow>();
  @State pages: PageBookmark[] = [];
  @State loading: boolean = false;

  aboutToAppear(): void {
    this.reload();
  }

  onTick(): void {
    this.reload();
  }

  async reload(): Promise<void> {
    this.loading = true;
    try {
      this.chapters.replaceAll(await db.listBookmarkedChapters());
      this.chapterCount = this.chapters.totalCount();
      this.pages = await db.listBookmarks(false);
    } catch (e) {
      this.chapters.replaceAll([]);
      this.chapterCount = 0;
      this.pages = [];
    }
    this.loading = false;
  }

  private async removeChapter(b: db.BookmarkedChapterRow): Promise<void> {
    await db.setChapterBookmark(b.chapterId, false);
    promptAction.showToast({ message: '已取消章节书签' });
    this.reload();
  }

  private async openPage(b: PageBookmark): Promise<void> {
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

  private async removePage(b: PageBookmark): Promise<void> {
    await db.softDeleteBookmark(b.sourceId, b.mangaUrl, b.chapterUrl, b.page, new Date().getTime());
    this.reload();
  }

  @Builder
  headerBar() {
    Column() {
      Row() {
        Text('书签').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#1A1A1A')
        Blank()
        Text(this.loading ? '加载中…' : String(this.chapterCount) + ' 章节 · ' + String(this.pages.length) + ' 页面')
          .fontSize(12)
          .fontColor('#888888')
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })

      Row() {
        Text('章节书签 (' + String(this.chapterCount) + ')')
          .fontSize(13)
          .fontColor(this.innerTab === 0 ? '#FFFFFF' : '#555555')
          .padding({ left: 12, right: 12, top: 5, bottom: 5 })
          .backgroundColor(this.innerTab === 0 ? '#E5484D' : '#00000000')
          .borderRadius(14)
          .onClick(() => {
            this.innerTab = 0;
            this.reload();
          })
        Text('页面书签 (' + String(this.pages.length) + ')')
          .fontSize(13)
          .fontColor(this.innerTab === 1 ? '#FFFFFF' : '#555555')
          .padding({ left: 12, right: 12, top: 5, bottom: 5 })
          .backgroundColor(this.innerTab === 1 ? '#E5484D' : '#00000000')
          .borderRadius(14)
          .margin({ left: 6 })
          .onClick(() => {
            this.innerTab = 1;
            this.reload();
          })
      }
      .width('100%')
      .padding({ left: 16, right: 16, bottom: 8 })
    }
  }

  @Builder
  chapterList() {
    List() {
      LazyForEach(this.chapters, (b: db.BookmarkedChapterRow) => {
        ListItem() {
          Row() {
            NetImage({ url: b.thumbnailUrl, imgWidth: 44, imgHeight: 60, imgRadius: 6 })
            Column() {
              Text(b.mangaTitle)
                .fontSize(15)
                .fontWeight(FontWeight.Medium)
                .fontColor('#1A1A1A')
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Text(b.chapterName)
                .fontSize(12)
                .fontColor('#666666')
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .margin({ top: 2 })
              Text('点击继续阅读')
                .fontSize(11)
                .fontColor('#E5484D')
                .margin({ top: 4 })
            }
            .alignItems(HorizontalAlign.Start)
            .layoutWeight(1)
            .margin({ left: 10 })

            Text('移除')
              .fontSize(12)
              .fontColor('#999999')
              .padding(8)
              .onClick(() => {
                this.removeChapter(b);
              })
          }
          .width('100%')
          .padding({ left: 16, right: 12, top: 8, bottom: 8 })
          .onClick(() => {
            pushReader(b.mangaId, b.chapterId);
          })
        }
      }, (b: db.BookmarkedChapterRow) => String(b.chapterId) + b.chapterName)
      if (this.chapterCount === 0 && !this.loading) {
        ListItem() {
          Column() {
            Text('还没有章节书签').fontSize(15).fontColor('#888888')
            Text('在漫画详情页长按章节 → 「添加章节书签」即可收藏该话')
              .fontSize(12)
              .fontColor('#AAAAAA')
              .margin({ top: 6 })
          }
          .width('100%')
          .padding({ top: 60, bottom: 60 })
        }
      }
    }
    .width('100%')
    .layoutWeight(1)
    .padding({ bottom: 104 })
    .divider({ strokeWidth: 1, color: '#F0F0F0' })
    .scrollBar(BarState.Off)
  }

  @Builder
  pageList() {
    List() {
      ForEach(this.pages, (b: PageBookmark) => {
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
                this.removePage(b);
              })
          }
          .width('100%')
          .padding({ left: 16, right: 12, top: 12, bottom: 12 })
          .onClick(() => {
            this.openPage(b);
          })
        }
      }, (b: PageBookmark) => b.sourceId + b.mangaUrl + b.chapterUrl + String(b.page) + String(b.createdAt))
      if (this.pages.length === 0 && !this.loading) {
        ListItem() {
          Column() {
            Text('还没有页面书签').fontSize(15).fontColor('#888888')
            Text('阅读时点击书签按钮即可记录当前页')
              .fontSize(12)
              .fontColor('#AAAAAA')
              .margin({ top: 6 })
          }
          .width('100%')
          .padding({ top: 60, bottom: 60 })
        }
      }
    }
    .width('100%')
    .layoutWeight(1)
    .padding({ bottom: 104 })
    .divider({ strokeWidth: 1, color: '#F0F0F0' })
    .scrollBar(BarState.Off)
  }

  build() {
    Column() {
      this.headerBar()
      if (this.innerTab === 0) {
        this.chapterList()
      } else {
        this.pageList()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
