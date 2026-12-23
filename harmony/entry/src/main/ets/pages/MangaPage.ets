import { promptAction } from '@kit.ArkUI';
import * as db from '../services/db';
import { refreshManga, saveProgress } from '../services/library_service';
import { ChapterToDownload, downloadNow, enqueueChapters, removeDownload } from '../services/download_service';
import { NetImage } from '../components/NetImage';
import { back, paramNumber, pushReader } from '../components/nav';
import { LibraryManga } from '../core/models';
import { formatDate, formatProgress } from '../core/text_utils';
import { statusLabel } from '../core/backup_core';

@Entry
@Component
struct MangaPage {
  @State mangaId: number = 0;
  @State manga: LibraryManga | null = null;
  @State chapters: db.DbChapter[] = [];
  @State favorite: boolean = false;
  @State loading: boolean = true;
  @State busy: string = '';
  @State message: string = '';
  @State categories: db.CategoryRow[] = [];
  @State categoryId: number = 0;

  aboutToAppear(): void {
    this.mangaId = paramNumber('mangaId', 0);
    this.reload();
  }

  onPageShow(): void {
    if (this.mangaId > 0) {
      this.reload();
    }
  }

  async reload(): Promise<void> {
    try {
      const m = await db.getManga(this.mangaId);
      this.manga = m;
      if (m !== null) {
        this.favorite = await db.isFavorite(m.id);
        this.chapters = await db.listChapters(m.id);
        this.categoryId = m.categoryId;
        this.categories = await db.listCategoryRows();
        this.message = '';
      } else {
        this.message = '漫画不存在或已删除';
      }
    } catch (e) {
      this.message = '加载失败：' + (e as Error).message;
    }
    this.loading = false;
  }

  private async doRefresh(): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    this.busy = '正在刷新详情与章节…';
    try {
      const r = await refreshManga(this.mangaId);
      this.busy = '';
      promptAction.showToast({ message: r.addedChapters > 0 ? '发现 ' + String(r.addedChapters) + ' 个新章节' : '已是最新' });
      this.reload();
    } catch (e) {
      this.busy = '';
      promptAction.showToast({ message: '刷新失败：' + (e as Error).message });
    }
  }

  private async toggleFavorite(): Promise<void> {
    await db.setFavorite(this.mangaId, !this.favorite);
    this.favorite = !this.favorite;
    promptAction.showToast({ message: this.favorite ? '已加入书架' : '已移出书架' });
  }

  private async continueRead(): Promise<void> {
    const ch = await db.nextChapterToRead(this.mangaId);
    if (ch === null) {
      promptAction.showToast({ message: '还没有章节，请先刷新' });
      return;
    }
    pushReader(this.mangaId, ch.id);
  }

  private async markAll(read: boolean): Promise<void> {
    await db.markChaptersRead(this.mangaId, read);
    this.reload();
  }

  private async toggleRead(c: db.DbChapter): Promise<void> {
    const pageCount = c.pageCount > 0 ? c.pageCount : 1;
    if (c.read) {
      await saveProgress(this.mangaId, c.id, 0, false, pageCount);
    } else {
      await saveProgress(this.mangaId, c.id, pageCount, true, pageCount);
    }
    this.reload();
  }

  private async toggleBookmark(c: db.DbChapter): Promise<void> {
    await db.setChapterBookmark(c.id, !c.bookmark);
    this.reload();
  }

  private async toggleDownload(c: db.DbChapter): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    if (c.downloaded) {
      await removeDownload(this.mangaId, c.id);
      promptAction.showToast({ message: '已删除应用内离线副本（系统下载文件夹中的文件不受影响）' });
      this.reload();
      return;
    }
    this.busy = '正在下载：' + c.name;
    try {
      const out = await downloadNow(this.mangaId, c.id, (p) => {
        this.busy = '正在下载：' + c.name + ' (' + String(p.done) + '/' + String(p.total) + ')';
      });
      this.busy = '';
      let tip = '下载完成，共 ' + String(out.pages) + ' 页';
      if (out.exportedPath !== '') {
        tip += '，已保存到系统「下载」文件夹';
      } else if (out.exportError !== '') {
        tip += '（未导出到下载文件夹：' + out.exportError + '）';
      }
      promptAction.showToast({ message: tip });
      this.reload();
    } catch (e) {
      this.busy = '';
      promptAction.showToast({ message: '下载失败：' + (e as Error).message });
    }
  }

  private enqueueUnread(): void {
    const list: ChapterToDownload[] = [];
    for (let i = 0; i < this.chapters.length; i++) {
      const c = this.chapters[i];
      if (!c.downloaded && !c.read) {
        list.push({ chapterId: c.id, chapterName: c.name });
      }
    }
    if (list.length === 0) {
      promptAction.showToast({ message: '没有未读且未下载的章节' });
      return;
    }
    const title = this.manga === null ? '漫画' : this.manga.title;
    const added = enqueueChapters(this.mangaId, title, list);
    promptAction.showToast({ message: '已加入下载队列 ' + String(added) + ' 话，可在「更多 → 下载队列」查看' });
  }

  private async chooseCategory(id: number): Promise<void> {
    await db.setMangaCategory(this.mangaId, id);
    this.categoryId = id;
    promptAction.showToast({ message: id === 0 ? '已移至未分类' : '已归入分类' });
    this.reload();
  }

  @Builder
  header() {
    Row() {
      Text('‹ 返回')
        .fontSize(15)
        .fontColor('#E5484D')
        .padding({ top: 8, bottom: 8, right: 12 })
        .onClick(() => {
          back();
        })
      Blank()
      Text(this.busy === '' ? '' : this.busy)
        .fontSize(11)
        .fontColor('#888888')
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  @Builder
  infoBlock() {
    Column() {
      Row() {
        NetImage({ url: this.manga === null ? '' : this.manga.thumbnailUrl, imgWidth: 96, imgHeight: 136, imgRadius: 8 })
        Column() {
          Text(this.manga === null ? '' : this.manga.title)
            .fontSize(18)
            .fontWeight(FontWeight.Bold)
            .fontColor('#1A1A1A')
            .maxLines(2)
            .textOverflow({ overflow: TextOverflow.Ellipsis })
          Text('作者：' + (this.manga === null || this.manga.author === '' ? '未知' : this.manga.author))
            .fontSize(12)
            .fontColor('#666666')
            .margin({ top: 6 })
          Text('状态：' + statusLabel(this.manga === null ? 0 : this.manga.status))
            .fontSize(12)
            .fontColor('#666666')
            .margin({ top: 2 })
          Text('共 ' + String(this.chapters.length) + ' 话 · 未读 ' + String(this.manga === null ? 0 : this.manga.unreadCount))
            .fontSize(12)
            .fontColor('#666666')
            .margin({ top: 2 })
          if (this.manga !== null && this.manga.genre !== '') {
            Text(this.manga.genre)
              .fontSize(11)
              .fontColor('#999999')
              .maxLines(2)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .margin({ top: 4 })
          }
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)
        .margin({ left: 12 })
      }
      .width('100%')

      Row() {
        Button('继续阅读')
          .fontSize(14)
          .height(38)
          .layoutWeight(1)
          .backgroundColor('#E5484D')
          .onClick(() => {
            this.continueRead();
          })
        Button(this.favorite ? '移出书架' : '加入书架')
          .fontSize(14)
          .height(38)
          .layoutWeight(1)
          .backgroundColor('#F0F0F0')
          .fontColor('#333333')
          .margin({ left: 8 })
          .onClick(() => {
            this.toggleFavorite();
          })
        Button('刷新')
          .fontSize(14)
          .height(38)
          .backgroundColor('#F0F0F0')
          .fontColor('#333333')
          .margin({ left: 8 })
          .onClick(() => {
            this.doRefresh();
          })
      }
      .width('100%')
      .margin({ top: 12 })

      if (this.manga !== null && this.manga.description !== '') {
        Text(this.manga.description)
          .fontSize(12)
          .fontColor('#555555')
          .maxLines(4)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .width('100%')
          .margin({ top: 10 })
      }

      Scroll() {
        Row() {
          Text('未分类')
            .fontSize(12)
            .fontColor(this.categoryId === 0 ? '#FFFFFF' : '#555555')
            .backgroundColor(this.categoryId === 0 ? '#E5484D' : '#F0F0F0')
            .padding({ left: 10, right: 10, top: 4, bottom: 4 })
            .borderRadius(12)
            .margin({ right: 6 })
            .onClick(() => {
              this.chooseCategory(0);
            })
          ForEach(this.categories, (cat: db.CategoryRow) => {
            Text(cat.name)
              .fontSize(12)
              .fontColor(this.categoryId === cat.id ? '#FFFFFF' : '#555555')
              .backgroundColor(this.categoryId === cat.id ? '#E5484D' : '#F0F0F0')
              .padding({ left: 10, right: 10, top: 4, bottom: 4 })
              .borderRadius(12)
              .margin({ right: 6 })
              .onClick(() => {
                this.chooseCategory(cat.id);
              })
          }, (cat: db.CategoryRow) => String(cat.id) + cat.name)
        }
      }
      .scrollable(ScrollDirection.Horizontal)
      .scrollBar(BarState.Off)
      .width('100%')
      .margin({ top: 8 })

      Row() {
        Text('章节').fontSize(15).fontWeight(FontWeight.Medium).fontColor('#1A1A1A')
        Blank()
        Text('全部已读')
          .fontSize(12)
          .fontColor('#E5484D')
          .padding(6)
          .onClick(() => {
            this.markAll(true);
          })
        Text('全部未读')
          .fontSize(12)
          .fontColor('#888888')
          .padding(6)
          .onClick(() => {
            this.markAll(false);
          })
        Text('下载未读')
          .fontSize(12)
          .fontColor('#E5484D')
          .padding(6)
          .onClick(() => {
            this.enqueueUnread();
          })
      }
      .width('100%')
      .margin({ top: 10 })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 4, bottom: 6 })
  }

  @Builder
  chapterMenu(c: db.DbChapter) {
    Menu() {
      MenuItem({ content: c.read ? '标记为未读' : '标记为已读' })
        .onClick(() => {
          this.toggleRead(c);
          this.reload();
        })
      MenuItem({ content: c.bookmark ? '取消章节书签' : '添加章节书签' })
        .onClick(() => {
          this.toggleBookmark(c);
        })
      MenuItem({ content: c.downloaded ? '删除离线下载' : '下载该话（保存到系统下载文件夹）' })
        .onClick(() => {
          this.toggleDownload(c);
        })
    }
  }

  build() {
    Column() {
      this.header()
      if (this.message !== '') {
        Text(this.message)
          .fontSize(13)
          .fontColor('#E5484D')
          .padding(16)
      }
      if (this.manga !== null) {
        List() {
          ListItem() {
            this.infoBlock()
          }
          ForEach(this.chapters, (c: db.DbChapter) => {
            ListItem() {
              Row() {
                Column() {
                  Text(c.name)
                    .fontSize(14)
                    .fontColor(c.read ? '#AAAAAA' : '#1A1A1A')
                    .fontWeight(c.read ? FontWeight.Normal : FontWeight.Medium)
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                  Row() {
                    if (c.pageCount > 0 && c.lastPageRead > 0 && !c.read) {
                      Text('已读 ' + formatProgress(c.lastPageRead, c.pageCount))
                        .fontSize(11)
                        .fontColor('#E5484D')
                    }
                    if (c.dateUpload > 0) {
                      Text(formatDate(c.dateUpload))
                        .fontSize(11)
                        .fontColor('#AAAAAA')
                        .margin({ left: 8 })
                    }
                  }
                  .margin({ top: 2 })
                }
                .alignItems(HorizontalAlign.Start)
                .layoutWeight(1)

                if (c.bookmark) {
                  Text('书签')
                    .fontSize(11)
                    .fontColor('#E5484D')
                    .margin({ right: 6 })
                }
                if (c.downloaded) {
                  Text('离线')
                    .fontSize(11)
                    .fontColor('#2F7D4F')
                    .margin({ right: 6 })
                }
                if (c.read) {
                  Text('已读').fontSize(11).fontColor('#BBBBBB')
                }
              }
              .width('100%')
              .padding({ left: 16, right: 16, top: 10, bottom: 10 })
              .onClick(() => {
                pushReader(this.mangaId, c.id);
              })
              .bindContextMenu(this.chapterMenu(c), ResponseType.LongPress)
            }
          }, (c: db.DbChapter) => String(c.id) + (c.read ? '1' : '0') + (c.bookmark ? '1' : '0') + (c.downloaded ? '1' : '0') + String(c.lastPageRead))
          if (this.chapters.length === 0) {
            ListItem() {
              Text(this.loading ? '加载中…' : '暂无章节，点击「刷新」从来源获取')
                .fontSize(13)
                .fontColor('#999999')
                .padding(24)
            }
          }
        }
        .width('100%')
        .layoutWeight(1)
        .divider({ strokeWidth: 1, color: '#F2F2F2' })
        .scrollBar(BarState.Off)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
