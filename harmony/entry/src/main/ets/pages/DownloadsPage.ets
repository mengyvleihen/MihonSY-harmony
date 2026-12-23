/** 下载队列: live queue + downloaded chapters, export to the system Download folder. */
import { promptAction } from '@kit.ArkUI';
import * as db from '../services/db';
import { back, pushReader } from '../components/nav';
import { NetImage } from '../components/NetImage';
import { getString, KEY } from '../services/prefs';
import { QueueItem, QueueSnapshot } from '../core/download_queue';
import {
  clearQueueFinished,
  describeQueue,
  exportChapterToDownloads,
  exportedDirOf,
  pauseQueue,
  queueSnapshot,
  removeDownload,
  removeQueueItem,
  resumeQueue,
} from '../services/download_service';

@Entry
@Component
struct DownloadsPage {
  @State snap: QueueSnapshot = { items: [], paused: false, running: false };
  @State queueLine: string = '空闲';
  @State rows: db.DownloadedChapterRow[] = [];
  @State exportPaths: Record<string, string> = {};
  @State publicDir: string = '';
  @State message: string = '';
  @State busy: string = '';
  private timer: number = -1;
  private wasRunning: boolean = false;

  aboutToAppear(): void {
    this.reload();
    this.timer = setInterval(() => {
      this.refreshQueue();
    }, 800);
  }

  onPageShow(): void {
    this.reload();
  }

  aboutToDisappear(): void {
    if (this.timer >= 0) {
      clearInterval(this.timer);
      this.timer = -1;
    }
  }

  private refreshQueue(): void {
    const s = queueSnapshot();
    const nowRunning = s.running;
    this.snap = s;
    this.queueLine = describeQueue(s);
    if (this.wasRunning && !nowRunning) {
      this.reload();
    }
    this.wasRunning = nowRunning;
  }

  async reload(): Promise<void> {
    try {
      this.snap = queueSnapshot();
      this.queueLine = describeQueue(this.snap);
      this.rows = await db.listDownloadedChapters();
      const map: Record<string, string> = {};
      for (let i = 0; i < this.rows.length; i++) {
        map[String(this.rows[i].chapterId)] = exportedDirOf(this.rows[i].chapterId);
      }
      this.exportPaths = map;
      this.publicDir = getString(KEY.publicDownloadDir, '');
      this.message = '';
    } catch (e) {
      this.message = '加载失败：' + (e as Error).message;
    }
  }

  private togglePause(): void {
    if (this.snap.paused) {
      resumeQueue();
    } else {
      pauseQueue();
    }
    this.refreshQueue();
  }

  private statusText(it: QueueItem): string {
    if (it.status === 'queued') {
      return '排队中';
    }
    if (it.status === 'running') {
      return '下载中' + (it.progress === '' ? '…' : ' ' + it.progress);
    }
    if (it.status === 'done') {
      return it.exportedPath === '' ? '已完成（未导出到系统下载文件夹）' : '已完成 · 已保存到系统「下载」文件夹';
    }
    if (it.status === 'failed') {
      return '失败：' + it.error;
    }
    return it.status;
  }

  private async exportOne(row: db.DownloadedChapterRow): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    this.busy = '正在导出：' + row.chapterName;
    try {
      const path = await exportChapterToDownloads(row.mangaId, row.chapterId);
      this.busy = '';
      promptAction.showToast({ message: '已保存到系统「下载」文件夹' });
      this.message = '已保存：' + path;
      this.reload();
    } catch (e) {
      this.busy = '';
      promptAction.showToast({ message: '导出失败：' + (e as Error).message });
    }
  }

  private async exportAll(): Promise<void> {
    if (this.busy !== '' || this.rows.length === 0) {
      return;
    }
    let ok = 0;
    let fail = 0;
    for (let i = 0; i < this.rows.length; i++) {
      const row = this.rows[i];
      this.busy = '正在导出 ' + String(i + 1) + '/' + String(this.rows.length) + '：' + row.chapterName;
      try {
        await exportChapterToDownloads(row.mangaId, row.chapterId);
        ok++;
      } catch (e) {
        fail++;
      }
    }
    this.busy = '';
    this.message = '导出完成：成功 ' + String(ok) + ' 话' + (fail > 0 ? '，失败 ' + String(fail) + ' 话' : '');
    promptAction.showToast({ message: this.message });
    this.reload();
  }

  private async deleteOne(row: db.DownloadedChapterRow): Promise<void> {
    await removeDownload(row.mangaId, row.chapterId);
    promptAction.showToast({ message: '已删除应用内离线副本（系统下载文件夹中的文件不受影响）' });
    this.reload();
  }

  @Builder
  topBar() {
    Row() {
      Text('‹ 返回')
        .fontSize(15)
        .fontColor('#E5484D')
        .padding({ top: 8, bottom: 8, right: 12 })
        .onClick(() => {
          back();
        })
      Text('下载队列')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .layoutWeight(1)
      Text(this.snap.paused ? '继续' : '暂停')
        .fontSize(13)
        .fontColor('#E5484D')
        .padding({ left: 8, top: 6, bottom: 6 })
        .onClick(() => {
          this.togglePause();
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  @Builder
  queueBlock() {
    Column() {
      Row() {
        Text('队列状态：' + this.queueLine)
          .fontSize(13)
          .fontColor('#333333')
          .layoutWeight(1)
        Text('清除已完成')
          .fontSize(12)
          .fontColor('#888888')
          .padding(6)
          .onClick(() => {
            clearQueueFinished();
            this.refreshQueue();
          })
      }
      .width('100%')

      if (this.snap.items.length === 0) {
        Text('队列为空。在漫画详情页长按章节选择「下载该话」（保存到系统下载文件夹），或点击「下载未读」批量入队。')
          .fontSize(11)
          .fontColor('#999999')
          .width('100%')
          .margin({ top: 4 })
      }

      ForEach(this.snap.items, (it: QueueItem) => {
        Row() {
          Column() {
            Text(it.title + ' · ' + it.chapterName)
              .fontSize(13)
              .fontColor('#1A1A1A')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            Text(this.statusText(it))
              .fontSize(11)
              .fontColor(it.status === 'failed' ? '#E5484D' : it.status === 'done' ? '#2F7D4F' : '#888888')
              .margin({ top: 2 })
          }
          .alignItems(HorizontalAlign.Start)
          .layoutWeight(1)
          Text('移除')
            .fontSize(12)
            .fontColor('#999999')
            .padding({ left: 8, right: 2, top: 6, bottom: 6 })
            .onClick(() => {
              removeQueueItem(it.chapterId);
              this.refreshQueue();
            })
        }
        .width('100%')
        .padding({ top: 8, bottom: 8 })
        .border({ width: { bottom: 1 }, color: '#F2F2F2' })
      }, (it: QueueItem) => String(it.chapterId) + it.status + it.progress + it.exportedPath)
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 10 })
  }

  @Builder
  downloadedBlock() {
    Column() {
      Row() {
        Text('已下载章节 (' + String(this.rows.length) + ')')
          .fontSize(14)
          .fontWeight(FontWeight.Medium)
          .fontColor('#1A1A1A')
          .layoutWeight(1)
        Text(this.busy !== '' ? this.busy : '全部导出到系统下载文件夹')
          .fontSize(12)
          .fontColor(this.busy !== '' ? '#888888' : '#E5484D')
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
          .onClick(() => {
            this.exportAll();
          })
      }
      .width('100%')
      .padding({ top: 4, bottom: 6 })

      ForEach(this.rows, (r: db.DownloadedChapterRow) => {
        Row() {
          NetImage({ url: r.thumbnailUrl, imgWidth: 40, imgHeight: 54, imgRadius: 6 })
          Column() {
            Text(r.mangaTitle)
              .fontSize(13)
              .fontWeight(FontWeight.Medium)
              .fontColor('#1A1A1A')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
            Text(r.chapterName)
              .fontSize(11)
              .fontColor('#666666')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .margin({ top: 2 })
            Text(this.exportPaths[String(r.chapterId)] === undefined || this.exportPaths[String(r.chapterId)] === '' ? '尚未导出到系统下载文件夹' : '已在系统下载文件夹：' + this.exportPaths[String(r.chapterId)])
              .fontSize(10)
              .fontColor(this.exportPaths[String(r.chapterId)] === undefined || this.exportPaths[String(r.chapterId)] === '' ? '#B7791F' : '#2F7D4F')
              .maxLines(1)
              .textOverflow({ overflow: TextOverflow.Ellipsis })
              .margin({ top: 2 })
          }
          .alignItems(HorizontalAlign.Start)
          .layoutWeight(1)
          .margin({ left: 10 })

          Column() {
            Text(this.busy !== '' ? '…' : '导出')
              .fontSize(11)
              .fontColor('#E5484D')
              .padding({ top: 4, bottom: 4 })
              .onClick(() => {
                this.exportOne(r);
              })
            Text('删除')
              .fontSize(11)
              .fontColor('#999999')
              .padding({ top: 4, bottom: 4 })
              .margin({ top: 4 })
              .onClick(() => {
                this.deleteOne(r);
              })
          }
          .margin({ left: 6 })
        }
        .width('100%')
        .padding({ top: 8, bottom: 8 })
        .border({ width: { bottom: 1 }, color: '#F2F2F2' })
        .onClick(() => {
          pushReader(r.mangaId, r.chapterId);
        })
      }, (r: db.DownloadedChapterRow) => String(r.chapterId) + (this.exportPaths[String(r.chapterId)] === undefined ? '' : this.exportPaths[String(r.chapterId)]))

      if (this.rows.length === 0) {
        Text('还没有已下载的章节')
          .fontSize(12)
          .fontColor('#999999')
          .width('100%')
          .padding({ top: 12, bottom: 12 })
      }
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 4, bottom: 24 })
  }

  build() {
    Column() {
      this.topBar()
      if (this.message !== '') {
        Text(this.message)
          .fontSize(11)
          .fontColor('#666666')
          .width('100%')
          .padding({ left: 16, right: 16, bottom: 6 })
          .maxLines(2)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
      List() {
        ListItem() {
          Text('下载的漫画图片与配置文件保存在系统「下载」文件夹内的应用目录（Download/应用包名/：comics/ 为漫画，config/ 为备份与配置）。' + (this.publicDir === '' ? '首次下载或导出时会自动创建。' : '当前目录：' + this.publicDir))
            .fontSize(11)
            .fontColor('#888888')
            .width('100%')
            .padding({ left: 16, right: 16, top: 4, bottom: 8 })
        }
        ListItem() {
          this.queueBlock()
        }
        ListItem() {
          this.downloadedBlock()
        }
      }
      .width('100%')
      .layoutWeight(1)
      .divider({ strokeWidth: 1, color: '#EEEEEE' })
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
