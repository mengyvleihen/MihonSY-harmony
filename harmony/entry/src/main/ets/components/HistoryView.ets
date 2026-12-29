/** Reading history list (SY style progress text, single remove, clear all with sync tombstone). */
import { promptAction } from '@kit.ArkUI';
import * as db from '../services/db';
import { markHistoryCleared, onSyncEvent } from '../services/sync_service';
import { NetImage } from './NetImage';
import { ListDataSource } from './ListDataSource';
import { pushReader } from './nav';
import { formatProgress, formatRelativeTime } from '../core/text_utils';

interface HistoryItemView {
  historyId: number;
  mangaId: number;
  chapterId: number;
  title: string;
  thumbnailUrl: string;
  chapterName: string;
  lastRead: number;
  progressText: string;
}

@Component
export struct HistoryView {
  @Prop @Watch('onTick') tick: number = 0;
  @State itemCount: number = 0;
  private items: ListDataSource<HistoryItemView> = new ListDataSource<HistoryItemView>();
  @State loading: boolean = false;
  @State message: string = '';

  aboutToAppear(): void {
    this.reload();
  }

  onTick(): void {
    this.reload();
  }

  async reload(): Promise<void> {
    this.loading = true;
    try {
      const rows = await db.listHistory(200);
      const list: HistoryItemView[] = [];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const ch = await db.getChapter(r.chapterId);
        const pct = ch === null ? '' : formatProgress(ch.lastPageRead, ch.pageCount);
        list.push({
          historyId: r.id,
          mangaId: r.mangaId,
          chapterId: r.chapterId,
          title: r.manga.title,
          thumbnailUrl: r.manga.thumbnailUrl,
          chapterName: r.chapterName === '' ? '章节' : r.chapterName,
          lastRead: r.lastRead,
          progressText: pct === '' ? '尚未记录页数' : '已读 ' + pct,
        });
      }
      this.items.replaceAll(list);
      this.itemCount = list.length;
      this.message = '';
    } catch (e) {
      this.message = '历史加载失败：' + (e as Error).message;
    }
    this.loading = false;
  }

  private async removeOne(id: number): Promise<void> {
    await db.removeHistory(id);
    this.reload();
  }

  private async clearAll(): Promise<void> {
    markHistoryCleared(new Date().getTime());
    await db.clearHistory();
    this.reload();
    onSyncEvent('manual').catch(() => {
      // sync failure is non-fatal for the local clear
    });
    promptAction.showToast({ message: '已清空历史（下次同步会把删除同步到其他设备）' });
  }

  build() {
    Column() {
      Row() {
        Text('历史').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#1A1A1A')
        Blank()
        Text('清空')
          .fontSize(13)
          .fontColor('#E5484D')
          .padding(8)
          .onClick(() => {
            this.clearAll();
          })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })

      if (this.message !== '') {
        Text(this.message).fontSize(12).fontColor('#E5484D').padding({ left: 16, bottom: 6 })
      }

      if (this.itemCount === 0 && !this.loading) {
        Column() {
          Text('暂无阅读历史').fontSize(15).fontColor('#888888')
        }
        .width('100%')
        .layoutWeight(1)
        .justifyContent(FlexAlign.Center)
      } else {
        List() {
          LazyForEach(this.items, (h: HistoryItemView) => {
            ListItem() {
              Row() {
                NetImage({ url: h.thumbnailUrl, imgWidth: 48, imgHeight: 64, imgRadius: 6 })
                Column() {
                  Text(h.title)
                    .fontSize(15)
                    .fontWeight(FontWeight.Medium)
                    .fontColor('#1A1A1A')
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                  Text(h.chapterName)
                    .fontSize(12)
                    .fontColor('#666666')
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                    .margin({ top: 2 })
                  Row() {
                    Text(h.progressText)
                      .fontSize(11)
                      .fontColor('#E5484D')
                    Text(formatRelativeTime(h.lastRead, new Date().getTime()))
                      .fontSize(11)
                      .fontColor('#AAAAAA')
                      .margin({ left: 8 })
                  }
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
                    this.removeOne(h.historyId);
                  })
              }
              .width('100%')
              .padding({ left: 16, right: 12, top: 8, bottom: 8 })
              .onClick(() => {
                pushReader(h.mangaId, h.chapterId);
              })
            }
          }, (h: HistoryItemView) => String(h.historyId) + String(h.lastRead))
        }
        .width('100%')
        .layoutWeight(1)
        .padding({ bottom: 104 })
        .divider({ strokeWidth: 1, color: '#F0F0F0' })
        .scrollBar(BarState.Off)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
