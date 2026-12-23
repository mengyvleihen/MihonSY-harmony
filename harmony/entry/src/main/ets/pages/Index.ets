import { promptAction } from '@kit.ArkUI';
import { LibraryView } from '../components/LibraryView';
import { HistoryView } from '../components/HistoryView';
import { UpdatesView } from '../components/UpdatesView';
import { openPage } from '../components/nav';
import { onSyncEvent, describeSyncState } from '../services/sync_service';
import { createBackupFile, createLibraryCsvFile } from '../services/backup_service';
import { APP_VERSION_CODE, APP_VERSION_NAME, UPSTREAM_VERSION_NAME } from '../core/version';

interface MenuEntry {
  title: string;
  subtitle: string;
  url: string;
}

const MENU: MenuEntry[] = [
  { title: '浏览 / 搜索', subtitle: '从已安装来源看热门、最新与搜索', url: 'pages/BrowsePage' },
  { title: '扩展与仓库', subtitle: 'Keiyoushi (index.pb) · copymanga-copy20', url: 'pages/ExtensionsPage' },
  { title: '阅读与增强', subtitle: '图像增强、降噪、条漫与预载', url: 'pages/EnhancementPage' },
  { title: '同步', subtitle: 'WebDAV 实时通道与全量同步', url: 'pages/SyncPage' },
  { title: '备份与恢复', subtitle: '本地 JSON 备份、CSV 导出与设置', url: 'pages/SettingsPage' },
];

@Entry
@Component
struct Index {
  @State tabIndex: number = 0;
  @State tick: number = 0;
  @State syncLine: string = '';
  @State backupLine: string = '';

  onPageShow(): void {
    this.tick++;
    this.syncLine = describeSyncState();
  }

  private async quickBackup(): Promise<void> {
    try {
      const path = await createBackupFile(new Date().getTime());
      this.backupLine = '已生成备份：' + path;
      promptAction.showToast({ message: '备份已保存到应用沙箱 backups 目录' });
    } catch (e) {
      this.backupLine = '备份失败：' + (e as Error).message;
    }
  }

  private async quickCsv(): Promise<void> {
    try {
      const path = await createLibraryCsvFile(new Date().getTime());
      this.backupLine = '已导出 CSV：' + path;
    } catch (e) {
      this.backupLine = '导出失败：' + (e as Error).message;
    }
  }

  private async manualSync(): Promise<void> {
    this.syncLine = '正在同步…';
    const r = await onSyncEvent('manual');
    this.syncLine = r === null ? '尚未配置 WebDAV' : r.message;
  }

  @Builder
  tabBarItem(index: number, title: string) {
    Column() {
      Text(title)
        .fontSize(13)
        .fontWeight(this.tabIndex === index ? FontWeight.Bold : FontWeight.Normal)
        .fontColor(this.tabIndex === index ? '#E5484D' : '#888888')
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
  }

  @Builder
  meTab() {
    Column() {
      Text('我的').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#1A1A1A')
        .width('100%')
        .padding({ left: 16, top: 12, bottom: 4 })
      Text('MihonSY Harmony · ' + APP_VERSION_NAME + ' (' + String(APP_VERSION_CODE) + ')  ·  上游 MihonSY ' + UPSTREAM_VERSION_NAME)
        .fontSize(12)
        .fontColor('#888888')
        .width('100%')
        .padding({ left: 16, bottom: 10 })

      List() {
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
        ForEach(MENU, (m: MenuEntry) => {
          ListItem() {
            Row() {
              Column() {
                Text(m.title).fontSize(15).fontColor('#1A1A1A')
                Text(m.subtitle).fontSize(11).fontColor('#888888').margin({ top: 2 })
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
        }, (m: MenuEntry) => m.url)
        ListItem() {
          Row() {
            Button('生成本地备份').fontSize(13).height(34).backgroundColor('#F0F0F0').fontColor('#333333')
              .onClick(() => {
                this.quickBackup();
              })
            Button('导出书架 CSV').fontSize(13).height(34).backgroundColor('#F0F0F0').fontColor('#333333')
              .margin({ left: 10 })
              .onClick(() => {
                this.quickCsv();
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 12, bottom: 12 })
        }
      }
      .width('100%')
      .layoutWeight(1)
      .divider({ strokeWidth: 1, color: '#F0F0F0' })

      if (this.backupLine !== '') {
        Text(this.backupLine)
          .fontSize(11)
          .fontColor('#666666')
          .padding({ left: 16, right: 16, bottom: 10 })
          .maxLines(2)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }

  build() {
    Tabs({ barPosition: BarPosition.End, index: this.tabIndex }) {
      TabContent() {
        LibraryView({ tick: this.tick })
      }
      .tabBar(this.tabBarItem(0, '书架'))

      TabContent() {
        HistoryView({ tick: this.tick })
      }
      .tabBar(this.tabBarItem(1, '历史'))

      TabContent() {
        UpdatesView({ tick: this.tick })
      }
      .tabBar(this.tabBarItem(2, '更新'))

      TabContent() {
        this.meTab()
      }
      .tabBar(this.tabBarItem(3, '我的'))
    }
    .barHeight(52)
    .onChange((index: number) => {
      this.tabIndex = index;
      if (index === 0) {
        onSyncEvent('libraryOpen').catch(() => {
          // ignore
        });
      }
    })
    .width('100%')
    .height('100%')
  }
}
