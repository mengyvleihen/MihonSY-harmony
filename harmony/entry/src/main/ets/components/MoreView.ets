/** 更多 tab: mirrors the upstream "MihonSY" more screen (toggles + feature entries). */
import { KEY, getBool, setBool } from '../services/prefs';
import { describeSyncState, onSyncEvent } from '../services/sync_service';
import { describeQueue, queueSnapshot } from '../services/download_service';
import { openPage } from './nav';
import { APP_VERSION_CODE, APP_VERSION_NAME, UPSTREAM_VERSION_NAME } from '../core/version';

interface MoreEntry {
  title: string;
  subtitle: string;
  url: string;
}

const ENTRIES: MoreEntry[] = [
  { title: '下载队列', subtitle: '', url: 'pages/DownloadsPage' },
  { title: '分类', subtitle: '管理书架分类', url: 'pages/CategoriesPage' },
  { title: '统计', subtitle: '阅读与存储统计', url: 'pages/StatsPage' },
  { title: '数据与同步', subtitle: 'WebDAV 全量同步与轻量通道', url: 'pages/SyncPage' },
  { title: '批量导入', subtitle: '从系统「下载」文件夹导入 JSON 备份', url: 'pages/BatchImportPage' },
  { title: '扩展与仓库', subtitle: '添加自定义仓库索引与来源（不内置任何仓库链接）', url: 'pages/ExtensionsPage' },
  { title: '阅读与增强', subtitle: '图像增强、降噪、条漫与预载', url: 'pages/EnhancementPage' },
  { title: '设置', subtitle: '备份恢复、拷贝漫画设置与系统下载目录', url: 'pages/SettingsPage' },
  { title: '关于', subtitle: '版本、许可与免责声明', url: 'pages/AboutPage' },
  { title: '帮助', subtitle: '使用说明与常见问题', url: 'pages/HelpPage' },
];

@Component
export struct MoreView {
  @Prop @Watch('onTick') tick: number = 0;
  @State onlyDownloaded: boolean = false;
  @State incognito: boolean = false;
  @State smartGrip: boolean = true;
  @State syncLine: string = '';
  @State queueLine: string = '空闲';

  aboutToAppear(): void {
    this.refreshState();
  }

  onTick(): void {
    this.refreshState();
  }

  refreshState(): void {
    this.onlyDownloaded = getBool(KEY.onlyDownloaded, false);
    this.incognito = getBool(KEY.incognito, false);
    this.smartGrip = getBool(KEY.smartGrip, true);
    this.syncLine = describeSyncState();
    this.queueLine = describeQueue(queueSnapshot());
  }

  private async manualSync(): Promise<void> {
    this.syncLine = '正在同步…';
    const r = await onSyncEvent('manual');
    this.syncLine = r === null ? '尚未配置 WebDAV' : r.message;
  }

  private entrySubtitle(index: number): string {
    if (index === 0) {
      return this.queueLine;
    }
    return ENTRIES[index].subtitle;
  }

  private entryIcon(index: number): Resource {
    if (index === 0) {
      return $r('app.media.ic_more_download');
    }
    if (index === 1) {
      return $r('app.media.ic_more_category');
    }
    if (index === 2) {
      return $r('app.media.ic_more_stats');
    }
    if (index === 3) {
      return $r('app.media.ic_more_sync');
    }
    if (index === 4) {
      return $r('app.media.ic_more_import');
    }
    if (index === 5) {
      return $r('app.media.ic_tab_browse');
    }
    if (index === 6) {
      return $r('app.media.ic_more_repair');
    }
    if (index === 7) {
      return $r('app.media.ic_more_settings');
    }
    if (index === 8) {
      return $r('app.media.ic_more_about');
    }
    return $r('app.media.ic_more_help');
  }

  private toggleTitle(which: number): string {
    if (which === 0) {
      return '仅限已下载内容';
    }
    if (which === 1) {
      return '无痕模式';
    }
    return '智感握姿';
  }

  private toggleSubtitle(which: number): string {
    if (which === 0) {
      return '书架只显示有离线下载章节的作品';
    }
    if (which === 1) {
      return '阅读时不记录历史';
    }
    return '底部浮动栏随握持手自动移到左手 / 右手一侧';
  }

  private toggleValue(which: number): boolean {
    if (which === 0) {
      return this.onlyDownloaded;
    }
    if (which === 1) {
      return this.incognito;
    }
    return this.smartGrip;
  }

  private applyToggle(which: number, on: boolean): void {
    if (which === 0) {
      this.onlyDownloaded = on;
      setBool(KEY.onlyDownloaded, on);
    } else if (which === 1) {
      this.incognito = on;
      setBool(KEY.incognito, on);
    } else {
      this.smartGrip = on;
      setBool(KEY.smartGrip, on);
    }
  }

  @Builder
  toggleRow(which: number) {
    Row() {
      Column() {
        Text(this.toggleTitle(which)).fontSize(15).fontColor('#1A1A1A')
        Text(this.toggleSubtitle(which)).fontSize(11).fontColor('#999999').margin({ top: 2 })
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Toggle({ type: ToggleType.Switch, isOn: this.toggleValue(which) })
        .selectedColor('#E5484D')
        .onChange((on: boolean) => {
          this.applyToggle(which, on);
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 10, bottom: 10 })
  }

  build() {
    Column() {
      List() {
        ListItem() {
          Column() {
            Image($r('app.media.app_icon'))
              .width(72)
              .height(72)
              .borderRadius(18)
              .margin({ top: 14 })
            Text('MihonSY Harmony')
              .fontSize(17)
              .fontWeight(FontWeight.Bold)
              .fontColor('#1A1A1A')
              .margin({ top: 8 })
            Text(APP_VERSION_NAME + ' (' + String(APP_VERSION_CODE) + ') · 上游 MihonSY ' + UPSTREAM_VERSION_NAME)
              .fontSize(11)
              .fontColor('#999999')
              .margin({ top: 3, bottom: 10 })
          }
          .width('100%')
        }

        ListItem() {
          this.toggleRow(0)
        }
        ListItem() {
          this.toggleRow(1)
        }
        ListItem() {
          this.toggleRow(2)
        }

        ListItem() {
          Row() {
            Column() {
              Text('立即同步').fontSize(15).fontColor('#1A1A1A')
              Text(this.syncLine === '' ? describeSyncState() : this.syncLine)
                .fontSize(11)
                .fontColor('#888888')
                .margin({ top: 2 })
            }
            .alignItems(HorizontalAlign.Start)
            .layoutWeight(1)
            Text('同步 ›').fontSize(13).fontColor('#E5484D')
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 12, bottom: 12 })
          .onClick(() => {
            this.manualSync();
          })
        }

        ForEach(ENTRIES, (m: MoreEntry, idx: number) => {
          ListItem() {
            Row() {
              Image(this.entryIcon(idx))
                .width(22)
                .height(22)
                .fillColor('#E5484D')
                .margin({ right: 14 })
              Column() {
                Text(m.title).fontSize(15).fontColor('#1A1A1A')
                Text(this.entrySubtitle(idx))
                  .fontSize(11)
                  .fontColor('#999999')
                  .margin({ top: 2 })
                  .maxLines(2)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              Text('›').fontSize(16).fontColor('#CCCCCC')
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 12 })
            .onClick(() => {
              openPage(m.url);
            })
          }
        }, (m: MoreEntry) => m.url)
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
