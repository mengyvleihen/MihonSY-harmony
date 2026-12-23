import { promptAction } from '@kit.ArkUI';
import {
  getWebdav,
  setWebdav,
  getSyncSections,
  setSyncSections,
  getSyncTriggers,
  setSyncTriggers,
} from '../services/prefs';
import { fullSync, lightSync, describeSyncState, SyncOutcome } from '../services/sync_service';
import { back } from '../components/nav';
import { SyncTriggerOptions, WebDavConfig } from '../core/models';

interface LabelMap {
  key: string;
  label: string;
}

const SECTION_LABELS: LabelMap[] = [
  { key: 'library', label: '书架' },
  { key: 'categories', label: '分类' },
  { key: 'chapters', label: '章节' },
  { key: 'readStatus', label: '阅读状态与进度' },
  { key: 'tracking', label: '追番同步 (tracking)' },
  { key: 'history', label: '阅读历史' },
  { key: 'bookmarks', label: '书签（页 / 章节）' },
  { key: 'customInfo', label: '自定义信息' },
  { key: 'savedSearches', label: '保存的搜索' },
  { key: 'appSettings', label: '应用设置' },
  { key: 'sourceSettings', label: '来源设置' },
  { key: 'extensionStoreSettings', label: '扩展仓库设置' },
  { key: 'readerSettings', label: '阅读器设置' },
];

const TRIGGER_LABELS: LabelMap[] = [
  { key: 'syncOnChapterOpen', label: '打开章节时同步（轻量）' },
  { key: 'syncOnChapterRead', label: '退出章节时同步（轻量）' },
  { key: 'syncOnLibrary', label: '打开书架时同步（轻量）' },
  { key: 'syncOnAppStart', label: '应用启动时同步' },
  { key: 'syncOnAppResume', label: '应用回到前台时同步' },
  { key: 'fullSyncOnAppStart', label: '启动时执行全量同步' },
  { key: 'fullSyncOnAppResume', label: '回前台时执行全量同步' },
];

@Entry
@Component
struct SyncPage {
  @State url: string = '';
  @State username: string = '';
  @State password: string = '';
  @State sections: Record<string, boolean> = {};
  @State triggers: SyncTriggerOptions = {
    syncOnChapterRead: true,
    syncOnChapterOpen: true,
    syncOnLibrary: true,
    syncOnAppStart: true,
    syncOnAppResume: true,
    fullSyncOnAppStart: false,
    fullSyncOnAppResume: false,
  };
  @State status: string = '';
  @State busy: boolean = false;

  aboutToAppear(): void {
    const cfg = getWebdav();
    this.url = cfg.url;
    this.username = cfg.username;
    this.password = cfg.password;
    this.sections = getSyncSections();
    this.triggers = getSyncTriggers();
    this.status = describeSyncState();
  }

  private saveConfig(): void {
    const cfg: WebDavConfig = { url: this.url.trim(), username: this.username, password: this.password, trustAllCerts: false };
    setWebdav(cfg);
    setSyncSections(this.sections);
    setSyncTriggers(this.triggers);
    promptAction.showToast({ message: '同步设置已保存' });
  }

  private toggleSection(key: string, on: boolean): void {
    const next: Record<string, boolean> = {};
    const keys = Object.keys(this.sections);
    for (let i = 0; i < keys.length; i++) {
      next[keys[i]] = this.sections[keys[i]];
    }
    next[key] = on;
    this.sections = next;
    setSyncSections(next);
  }

  private updateTrigger(key: string, on: boolean): void {
    const t = this.triggers;
    const next: SyncTriggerOptions = {
      syncOnChapterOpen: t.syncOnChapterOpen,
      syncOnChapterRead: t.syncOnChapterRead,
      syncOnLibrary: t.syncOnLibrary,
      syncOnAppStart: t.syncOnAppStart,
      syncOnAppResume: t.syncOnAppResume,
      fullSyncOnAppStart: t.fullSyncOnAppStart,
      fullSyncOnAppResume: t.fullSyncOnAppResume,
    };
    if (key === 'syncOnChapterOpen') {
      next.syncOnChapterOpen = on;
    } else if (key === 'syncOnChapterRead') {
      next.syncOnChapterRead = on;
    } else if (key === 'syncOnLibrary') {
      next.syncOnLibrary = on;
    } else if (key === 'syncOnAppStart') {
      next.syncOnAppStart = on;
    } else if (key === 'syncOnAppResume') {
      next.syncOnAppResume = on;
    } else if (key === 'fullSyncOnAppStart') {
      next.fullSyncOnAppStart = on;
    } else if (key === 'fullSyncOnAppResume') {
      next.fullSyncOnAppResume = on;
    }
    this.triggers = next;
    setSyncTriggers(next);
  }

  private triggerOn(key: string): boolean {
    const t = this.triggers;
    if (key === 'syncOnChapterOpen') {
      return t.syncOnChapterOpen;
    }
    if (key === 'syncOnChapterRead') {
      return t.syncOnChapterRead;
    }
    if (key === 'syncOnLibrary') {
      return t.syncOnLibrary;
    }
    if (key === 'syncOnAppStart') {
      return t.syncOnAppStart;
    }
    if (key === 'syncOnAppResume') {
      return t.syncOnAppResume;
    }
    if (key === 'fullSyncOnAppStart') {
      return t.fullSyncOnAppStart;
    }
    return t.fullSyncOnAppResume;
  }

  private async runFull(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.saveConfig();
    this.status = '正在全量同步…';
    const r: SyncOutcome = await fullSync();
    this.status = r.message + (r.pushedFiles.length > 0 ? '（' + r.pushedFiles.join('、') + '）' : '');
    this.busy = false;
    promptAction.showToast({ message: r.message });
  }

  private async runLight(): Promise<void> {
    if (this.busy) {
      return;
    }
    this.busy = true;
    this.saveConfig();
    this.status = '正在同步轻量通道（进度 / 历史 / 书签）…';
    const r: SyncOutcome = await lightSync();
    this.status = r.message + (r.pushedFiles.length > 0 ? '（' + r.pushedFiles.join('、') + '）' : '');
    this.busy = false;
    promptAction.showToast({ message: r.message });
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
      Text('同步设置')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .layoutWeight(1)
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  @Builder
  davBlock() {
    Column() {
      Text('WebDAV').fontSize(15).fontWeight(FontWeight.Medium).fontColor('#1A1A1A')
        .width('100%')
      TextInput({ placeholder: 'https://dav.example.com/mihon', text: this.url })
        .fontSize(14)
        .height(40)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .margin({ top: 8 })
        .onChange((v: string) => {
          this.url = v;
        })
      TextInput({ placeholder: '用户名', text: this.username })
        .fontSize(14)
        .height(40)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .margin({ top: 8 })
        .onChange((v: string) => {
          this.username = v;
        })
      TextInput({ placeholder: '密码 / 应用专用密码', text: this.password })
        .type(InputType.Password)
        .fontSize(14)
        .height(40)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .margin({ top: 8 })
        .onChange((v: string) => {
          this.password = v;
        })
      Text('文件：' + 'MihonSY_sync.json（全量） · MihonSY_progress.json · MihonSY_history.json · MihonSY_bookmarks.json')
        .fontSize(11)
        .fontColor('#999999')
        .width('100%')
        .margin({ top: 6 })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 8 })
  }

  @Builder
  actionRow() {
    Column() {
      Row() {
        Button(this.busy ? '同步中…' : '立即全量同步')
          .fontSize(14)
          .height(38)
          .backgroundColor('#E5484D')
          .layoutWeight(1)
          .enabled(!this.busy)
          .onClick(() => {
            this.runFull();
          })
        Button('仅轻量同步')
          .fontSize(14)
          .height(38)
          .backgroundColor('#F0F0F0')
          .fontColor('#333333')
          .layoutWeight(1)
          .margin({ left: 8 })
          .enabled(!this.busy)
          .onClick(() => {
            this.runLight();
          })
      }
      .width('100%')
      Text(this.status)
        .fontSize(12)
        .fontColor('#666666')
        .width('100%')
        .margin({ top: 8 })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 4, bottom: 8 })
  }

  @Builder
  sectionRow(item: LabelMap) {
    Row() {
      Text(item.label).fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
      Toggle({ type: ToggleType.Switch, isOn: this.sections[item.key] === true })
        .selectedColor('#E5484D')
        .onChange((on: boolean) => {
          this.toggleSection(item.key, on);
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 6 })
  }

  @Builder
  triggerRow(item: LabelMap) {
    Row() {
      Text(item.label).fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
      Toggle({ type: ToggleType.Switch, isOn: this.triggerOn(item.key) })
        .selectedColor('#E5484D')
        .onChange((on: boolean) => {
          this.updateTrigger(item.key, on);
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 6 })
  }

  build() {
    Column() {
      this.topBar()
      Scroll() {
        Column() {
          this.davBlock()
          this.actionRow()
          Text('全量同步内容（13 项）').fontSize(15).fontWeight(FontWeight.Medium).fontColor('#1A1A1A')
            .width('100%')
            .padding({ left: 16, right: 16, top: 8, bottom: 2 })
          Text('书架类（书架/分类/章节/阅读状态/历史/书签）跨设备取并集并合并冲突；其余项按本机勾选决定是否采用远端。')
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
            .padding({ left: 16, right: 16, bottom: 4 })
          ForEach(SECTION_LABELS, (item: LabelMap) => {
            this.sectionRow(item)
          }, (item: LabelMap) => 'sec_' + item.key)
          Text('触发开关（轻量通道与全量同步的调度）')
            .fontSize(15)
            .fontWeight(FontWeight.Medium)
            .fontColor('#1A1A1A')
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 2 })
          ForEach(TRIGGER_LABELS, (item: LabelMap) => {
            this.triggerRow(item)
          }, (item: LabelMap) => 'trg_' + item.key)
          Text('冲突规则：进度按最新写入胜出（同时完成章节优先）；页书签用墓碑 + 账本合并；历史清空者胜读者；删除通过墓碑传播。')
            .fontSize(11)
            .fontColor('#999999')
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 24 })
        }
        .width('100%')
      }
      .layoutWeight(1)
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
