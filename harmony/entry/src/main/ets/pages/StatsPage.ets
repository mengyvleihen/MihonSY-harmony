/** 统计: library / reading / storage statistics. */
import * as db from '../services/db';
import { back } from '../components/nav';
import { downloadedBytesOnDisk } from '../services/page_service';
import { formatBytes } from '../core/text_utils';

interface StatLine {
  label: string;
  value: string;
}

@Entry
@Component
struct StatsPage {
  @State stats: db.LibraryStatsRows = {
    shelfCount: 0,
    chapterCount: 0,
    readChapters: 0,
    downloadedChapters: 0,
    historyCount: 0,
    bookmarkCount: 0,
    categoryCount: 0,
    repoCount: 0,
    extensionCount: 0,
  };
  @State offlineBytes: number = 0;
  @State message: string = '';

  aboutToAppear(): void {
    this.reload();
  }

  onPageShow(): void {
    this.reload();
  }

  private async reload(): Promise<void> {
    try {
      this.stats = await db.getStats();
      this.offlineBytes = downloadedBytesOnDisk();
      this.message = '';
    } catch (e) {
      this.message = '统计失败：' + (e as Error).message;
    }
  }

  private lines(): StatLine[] {
    const s = this.stats;
    const out: StatLine[] = [];
    out.push({ label: '书架作品', value: String(s.shelfCount) + ' 部' });
    out.push({ label: '章节总数', value: String(s.chapterCount) + ' 话' });
    out.push({ label: '已读章节', value: String(s.readChapters) + ' 话' });
    out.push({ label: '未读章节', value: String(Math.max(0, s.chapterCount - s.readChapters)) + ' 话' });
    out.push({ label: '已下载章节', value: String(s.downloadedChapters) + ' 话' });
    out.push({ label: '离线副本占用', value: formatBytes(this.offlineBytes) });
    out.push({ label: '阅读历史', value: String(s.historyCount) + ' 条' });
    out.push({ label: '页面书签', value: String(s.bookmarkCount) + ' 个' });
    out.push({ label: '书架分类', value: String(s.categoryCount) + ' 个' });
    out.push({ label: '自定义仓库', value: String(s.repoCount) + ' 个' });
    out.push({ label: '已安装扩展', value: String(s.extensionCount) + ' 个' });
    return out;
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
      Text('统计')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .layoutWeight(1)
      Text('刷新')
        .fontSize(13)
        .fontColor('#E5484D')
        .padding(8)
        .onClick(() => {
          this.reload();
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  build() {
    Column() {
      this.topBar()
      if (this.message !== '') {
        Text(this.message).fontSize(12).fontColor('#E5484D').padding({ left: 16, bottom: 6 })
      }
      List() {
        ForEach(this.lines(), (l: StatLine) => {
          ListItem() {
            Row() {
              Text(l.label).fontSize(14).fontColor('#333333').layoutWeight(1)
              Text(l.value).fontSize(14).fontWeight(FontWeight.Medium).fontColor('#1A1A1A')
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 12 })
          }
        }, (l: StatLine) => l.label)
        ListItem() {
          Text('统计基于应用本地数据库与沙箱离线副本计算；系统「下载」文件夹中导出的图片另存于公共目录，不计入离线副本占用。')
            .fontSize(11)
            .fontColor('#999999')
            .padding({ left: 16, right: 16, top: 12, bottom: 24 })
        }
      }
      .width('100%')
      .layoutWeight(1)
      .divider({ strokeWidth: 1, color: '#F0F0F0' })
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
