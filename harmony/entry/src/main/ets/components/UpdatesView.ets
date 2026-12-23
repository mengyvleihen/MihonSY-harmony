/** Library update checker (SY "更新" tab): refreshes every shelf entry and lists new chapters. */
import * as db from '../services/db';
import { updateLibrary } from '../services/library_service';
import { setNumber, KEY } from '../services/prefs';
import { formatRelativeTime } from '../core/text_utils';

interface UpdateLine {
  title: string;
  added: number;
}

@Component
export struct UpdatesView {
  @Prop @Watch('onTick') tick: number = 0;
  @State running: boolean = false;
  @State progress: string = '';
  @State lines: UpdateLine[] = [];
  @State summary: string = '';
  @State lastAt: number = 0;
  @State shelfCount: number = 0;

  aboutToAppear(): void {
    this.lastAt = 0;
    this.refreshShelfCount();
  }

  onTick(): void {
    this.refreshShelfCount();
  }

  private async refreshShelfCount(): Promise<void> {
    try {
      const items = await db.listLibrary(0, '', 'last_read');
      let unread = 0;
      for (let i = 0; i < items.length; i++) {
        unread += items[i].unreadCount;
      }
      this.shelfCount = unread;
    } catch (e) {
      this.shelfCount = 0;
    }
  }

  private async checkUpdates(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lines = [];
    this.summary = '';
    this.progress = '正在检查更新…';
    try {
      let done = 0;
      const res = await updateLibrary((title: string, added: number) => {
        done++;
        const next = this.lines.slice();
        next.push({ title: title, added: added });
        this.lines = next;
        this.progress = '已检查 ' + String(done) + ' 部：' + title;
      });
      this.progress = '';
      this.summary = '检查 ' + String(res.checked) + ' 部 · 新章节 ' + String(res.newChapters) + ' 话 · 失败 ' + String(res.failed) + ' 部';
      this.lastAt = new Date().getTime();
      setNumber(KEY.libraryUpdateAt, this.lastAt);
      this.refreshShelfCount();
    } catch (e) {
      this.progress = '';
      this.summary = '更新失败：' + (e as Error).message;
    }
    this.running = false;
  }

  build() {
    Column() {
      Row() {
        Text('更新').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#1A1A1A')
        Blank()
        Button(this.running ? '检查中…' : '检查更新')
          .fontSize(13)
          .height(34)
          .backgroundColor('#E5484D')
          .enabled(!this.running)
          .onClick(() => {
            this.checkUpdates();
          })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })

      Text('书架中共有 ' + String(this.shelfCount) + ' 话未读' + (this.lastAt > 0 ? ' · 上次检查 ' + formatRelativeTime(this.lastAt, new Date().getTime()) : ''))
        .fontSize(12)
        .fontColor('#888888')
        .width('100%')
        .padding({ left: 16, right: 16, bottom: 8 })

      if (this.progress !== '') {
        Text(this.progress)
          .fontSize(12)
          .fontColor('#555555')
          .width('100%')
          .padding({ left: 16, right: 16, bottom: 6 })
      }
      if (this.summary !== '') {
        Text(this.summary)
          .fontSize(13)
          .fontColor('#1A1A1A')
          .width('100%')
          .padding({ left: 16, right: 16, bottom: 6 })
      }

      List() {
        ForEach(this.lines, (l: UpdateLine, idx: number) => {
          ListItem() {
            Row() {
              Text(l.title)
                .fontSize(14)
                .fontColor('#1A1A1A')
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .layoutWeight(1)
              Text(l.added > 0 ? '新增 ' + String(l.added) + ' 话' : '无更新')
                .fontSize(12)
                .fontColor(l.added > 0 ? '#E5484D' : '#999999')
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 10, bottom: 10 })
          }
        }, (l: UpdateLine, idx: number) => String(idx) + l.title)
        if (this.lines.length === 0) {
          ListItem() {
            Text('点击右上角「检查更新」刷新书架上全部作品的新章节')
              .fontSize(13)
              .fontColor('#999999')
              .padding(24)
          }
        }
      }
      .width('100%')
      .layoutWeight(1)
      .padding({ bottom: 104 })
      .divider({ strokeWidth: 1, color: '#F0F0F0' })
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
