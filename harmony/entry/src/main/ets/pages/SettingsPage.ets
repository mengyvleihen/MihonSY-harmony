import { fileIo } from '@kit.CoreFileKit';
import { promptAction } from '@kit.ArkUI';
import {
  KEY,
  getBool,
  getString,
  setBool,
  setString,
  getContentPref,
  setContentPref,
  getCopyApiDomain,
  getCopyWebDomain,
  getCopyResolution,
  setCopyResolution,
} from '../services/prefs';
import { backupDir, createBackupFile, createLibraryCsvFile, readBackupFile, restoreBackup } from '../services/backup_service';
import { publicDirCached, resetPublicDir, testPublicDir } from '../services/public_storage';
import { COPY_RESOLUTION_OPTIONS, COPY_LATEST_UPDATE, COPY_LATEST_NEW_BOOKS } from '../sources/copymanga';
import { back } from '../components/nav';
import { APP_VERSION_CODE, APP_VERSION_NAME, UPSTREAM_VERSION_NAME } from '../core/version';

@Entry
@Component
struct SettingsPage {
  @State contentPref: number = 1;
  @State showBookmarksTab: boolean = true;
  @State apiDomain: string = '';
  @State webDomain: string = '';
  @State resolution: string = '1500';
  @State latestMode: string = COPY_LATEST_UPDATE;
  @State files: string[] = [];
  @State message: string = '';
  @State smartGrip: boolean = true;
  @State downloadDir: string = '';

  aboutToAppear(): void {
    this.contentPref = getContentPref();
    this.showBookmarksTab = getBool(KEY.showBookmarksTab, true);
    this.apiDomain = getCopyApiDomain();
    this.webDomain = getCopyWebDomain();
    this.resolution = getCopyResolution();
    this.latestMode = getString(KEY.copyLatestMode, COPY_LATEST_UPDATE);
    this.smartGrip = getBool(KEY.smartGrip, true);
    this.downloadDir = publicDirCached();
    this.reloadFiles();
  }

  private async testDownloadDir(): Promise<void> {
    this.message = await testPublicDir();
    this.downloadDir = publicDirCached();
    promptAction.showToast({ message: '已测试系统「下载」文件夹写入' });
  }

  private reauthorizeDownloadDir(): void {
    resetPublicDir();
    this.downloadDir = '';
    this.testDownloadDir();
  }

  private reloadFiles(): void {
    const dir = backupDir();
    if (!fileIo.accessSync(dir)) {
      this.files = [];
      return;
    }
    try {
      const names = fileIo.listFileSync(dir);
      const out: string[] = [];
      for (let i = 0; i < names.length; i++) {
        if (names[i].endsWith('.json') || names[i].endsWith('.csv')) {
          out.push(names[i]);
        }
      }
      out.sort();
      out.reverse();
      this.files = out;
    } catch (e) {
      this.files = [];
    }
  }

  private async doBackup(): Promise<void> {
    try {
      const r = await createBackupFile(new Date().getTime());
      if (r.downloadPath !== '') {
        this.message = '备份已保存到系统「下载」文件夹：' + r.downloadPath;
      } else {
        this.message = '备份已生成应用内副本：' + r.sandboxPath + '（导出到下载文件夹失败：' + r.downloadError + '）';
      }
      this.downloadDir = publicDirCached();
      this.reloadFiles();
      promptAction.showToast({ message: r.downloadPath !== '' ? '备份已保存到系统下载文件夹' : '备份已生成（未导出）' });
    } catch (e) {
      this.message = '备份失败：' + (e as Error).message;
    }
  }

  private async doCsv(): Promise<void> {
    try {
      const r = await createLibraryCsvFile(new Date().getTime());
      if (r.downloadPath !== '') {
        this.message = 'CSV 已导出到系统「下载」文件夹：' + r.downloadPath;
      } else {
        this.message = 'CSV 已生成应用内副本：' + r.sandboxPath + '（导出失败：' + r.downloadError + '）';
      }
      this.downloadDir = publicDirCached();
      this.reloadFiles();
      promptAction.showToast({ message: r.downloadPath !== '' ? 'CSV 已导出到系统下载文件夹' : 'CSV 已生成（未导出）' });
    } catch (e) {
      this.message = '导出失败：' + (e as Error).message;
    }
  }

  private async restore(name: string): Promise<void> {
    if (!name.endsWith('.json')) {
      promptAction.showToast({ message: 'CSV 只用于导出，不支持恢复' });
      return;
    }
    try {
      const env = readBackupFile(backupDir() + '/' + name);
      const r = await restoreBackup(env);
      this.message = '恢复完成：新增 ' + String(r.mangas) + ' 部作品、' + String(r.chapters) + ' 话、' + String(r.bookmarks) + ' 个书签';
      promptAction.showToast({ message: '恢复完成' });
    } catch (e) {
      this.message = '恢复失败：' + (e as Error).message;
    }
  }

  private saveCopySettings(): void {
    setString(KEY.copyApiDomain, this.apiDomain.trim());
    setString(KEY.copyWebDomain, this.webDomain.trim());
    setCopyResolution(this.resolution);
    setString(KEY.copyLatestMode, this.latestMode);
    promptAction.showToast({ message: '拷贝漫画设置已保存' });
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
      Text('设置与备份')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .layoutWeight(1)
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  @Builder
  sectionTitle(title: string) {
    Text(title)
      .fontSize(15)
      .fontWeight(FontWeight.Medium)
      .fontColor('#1A1A1A')
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 4 })
  }

  build() {
    Column() {
      this.topBar()
      Scroll() {
        Column() {
          this.sectionTitle('内容与界面')
          Row() {
            Text('内容分级（扩展过滤）').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
            ForEach([1, 2, 3], (v: number) => {
              Text(v === 1 ? '仅安全' : v === 2 ? '含混合' : '全部')
                .fontSize(12)
                .fontColor(this.contentPref === v ? '#FFFFFF' : '#555555')
                .backgroundColor(this.contentPref === v ? '#E5484D' : '#F0F0F0')
                .padding({ left: 10, right: 10, top: 5, bottom: 5 })
                .borderRadius(12)
                .margin({ left: 6 })
                .onClick(() => {
                  this.contentPref = v;
                  setContentPref(v);
                })
            }, (v: number) => String(v))
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 6, bottom: 6 })

          Row() {
            Text('书架显示「书签」页签').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.showBookmarksTab })
              .selectedColor('#E5484D')
              .onChange((v: boolean) => {
                this.showBookmarksTab = v;
                setBool(KEY.showBookmarksTab, v);
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 6, bottom: 6 })

          Row() {
            Text('智感握姿（底部浮动栏跟随握持手）').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
            Toggle({ type: ToggleType.Switch, isOn: this.smartGrip })
              .selectedColor('#E5484D')
              .onChange((v: boolean) => {
                this.smartGrip = v;
                setBool(KEY.smartGrip, v);
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 6, bottom: 6 })

          this.sectionTitle('系统「下载」文件夹')
          Column() {
            Text('下载的漫画图片与备份 / 配置文件保存在系统「下载」文件夹的应用目录（Download/应用包名/：comics/ 与 config/），应用内同时保留一份副本用于离线阅读。')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
            Text(this.downloadDir === '' ? '当前：尚未授权（首次生成备份或下载章节时会自动创建目录并授权）' : '当前目录：' + this.downloadDir)
              .fontSize(11)
              .fontColor('#666666')
              .width('100%')
              .margin({ top: 4 })
            Row() {
              Button('测试写入')
                .fontSize(13)
                .height(36)
                .backgroundColor('#E5484D')
                .onClick(() => {
                  this.testDownloadDir();
                })
              Button('重新授权目录')
                .fontSize(13)
                .height(36)
                .backgroundColor('#F0F0F0')
                .fontColor('#333333')
                .margin({ left: 8 })
                .onClick(() => {
                  this.reauthorizeDownloadDir();
                })
            }
            .width('100%')
            .margin({ top: 8 })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 4, bottom: 8 })
          .alignItems(HorizontalAlign.Start)

          this.sectionTitle('拷贝漫画（内置原生来源）')
          Column() {
            Text('API 域名（默认 api.copy4000.com，可换 api.mangacopy.com / HotManga 线路）')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
            TextInput({ text: this.apiDomain })
              .fontSize(14)
              .height(38)
              .backgroundColor('#F5F5F5')
              .borderRadius(8)
              .margin({ top: 4 })
              .onChange((v: string) => {
                this.apiDomain = v;
              })
            Text('Web 域名（默认 www.copy5000.com）')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
              .margin({ top: 8 })
            TextInput({ text: this.webDomain })
              .fontSize(14)
              .height(38)
              .backgroundColor('#F5F5F5')
              .borderRadius(8)
              .margin({ top: 4 })
              .onChange((v: string) => {
                this.webDomain = v;
              })
            Row() {
              Text('图片分辨率').fontSize(13).fontColor('#333333').layoutWeight(1)
              ForEach(COPY_RESOLUTION_OPTIONS, (r: string) => {
                Text(r)
                  .fontSize(12)
                  .fontColor(this.resolution === r ? '#FFFFFF' : '#555555')
                  .backgroundColor(this.resolution === r ? '#E5484D' : '#F0F0F0')
                  .padding({ left: 10, right: 10, top: 5, bottom: 5 })
                  .borderRadius(12)
                  .margin({ left: 6 })
                  .onClick(() => {
                    this.resolution = r;
                    setCopyResolution(r);
                  })
              }, (r: string) => r)
            }
            .width('100%')
            .margin({ top: 10 })

            Row() {
              Text('最新页数据源').fontSize(13).fontColor('#333333').layoutWeight(1)
              Text('更新流')
                .fontSize(12)
                .fontColor(this.latestMode === COPY_LATEST_UPDATE ? '#FFFFFF' : '#555555')
                .backgroundColor(this.latestMode === COPY_LATEST_UPDATE ? '#E5484D' : '#F0F0F0')
                .padding({ left: 10, right: 10, top: 5, bottom: 5 })
                .borderRadius(12)
                .onClick(() => {
                  this.latestMode = COPY_LATEST_UPDATE;
                })
              Text('新书')
                .fontSize(12)
                .fontColor(this.latestMode === COPY_LATEST_NEW_BOOKS ? '#FFFFFF' : '#555555')
                .backgroundColor(this.latestMode === COPY_LATEST_NEW_BOOKS ? '#E5484D' : '#F0F0F0')
                .padding({ left: 10, right: 10, top: 5, bottom: 5 })
                .borderRadius(12)
                .margin({ left: 6 })
                .onClick(() => {
                  this.latestMode = COPY_LATEST_NEW_BOOKS;
                })
            }
            .width('100%')
            .margin({ top: 10 })

            Button('保存拷贝漫画设置')
              .fontSize(13)
              .height(36)
              .backgroundColor('#E5484D')
              .margin({ top: 10 })
              .onClick(() => {
                this.saveCopySettings();
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 4, bottom: 8 })
          .alignItems(HorizontalAlign.Start)

          this.sectionTitle('备份与恢复')
          Row() {
            Button('生成 JSON 备份')
              .fontSize(13)
              .height(36)
              .backgroundColor('#E5484D')
              .onClick(() => {
                this.doBackup();
              })
            Button('导出书架 CSV')
              .fontSize(13)
              .height(36)
              .backgroundColor('#F0F0F0')
              .fontColor('#333333')
              .margin({ left: 8 })
              .onClick(() => {
                this.doCsv();
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 6, bottom: 6 })

          if (this.message !== '') {
            Text(this.message)
              .fontSize(12)
              .fontColor('#555555')
              .width('100%')
              .padding({ left: 16, right: 16, bottom: 6 })
          }

          ForEach(this.files, (name: string) => {
            Row() {
              Text(name)
                .fontSize(12)
                .fontColor('#333333')
                .layoutWeight(1)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              if (name.endsWith('.json')) {
                Text('恢复')
                  .fontSize(12)
                  .fontColor('#E5484D')
                  .padding({ left: 10, right: 10, top: 4, bottom: 4 })
                  .onClick(() => {
                    this.restore(name);
                  })
              }
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 6, bottom: 6 })
          }, (name: string) => name)
          if (this.files.length === 0) {
            Text('还没有应用内备份副本。备份与 CSV 会同时保存到系统「下载」文件夹的 config/ 目录，卸载应用后仍可在文件管理中查看；应用内副本用于快速恢复。')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
              .padding({ left: 16, right: 16, top: 4, bottom: 8 })
          }

          this.sectionTitle('关于与兼容性')
          Text('MihonSY Harmony ' + APP_VERSION_NAME + '（versionCode ' + String(APP_VERSION_CODE) + '），基于 MihonSY / TachiyomiSY ' + UPSTREAM_VERSION_NAME + '。\n• 原生运行时：内置拷贝漫画（ArkTS 原生实现）\n• 规则运行时：MHSR 声明式规则（HTML/JSON 抓取）\n• Android APK 扩展：可下载归档并查看来源，但纯血鸿蒙不运行 ART，JVM 扩展宿主尚未启用\n• 扩展仓库：应用不内置任何仓库链接，由用户在「扩展与仓库」中自行添加 index.pb / index.min.json 地址\n• 跨端同步格式：mihonsy-harmony/1 JSON（与 Android 的 protobuf 同步文件暂不互通）\n• .tachibk 备份暂不支持导入，请使用 JSON 备份或 CSV 导出')
            .fontSize(11)
            .fontColor('#888888')
            .width('100%')
            .padding({ left: 16, right: 16, top: 4, bottom: 24 })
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
