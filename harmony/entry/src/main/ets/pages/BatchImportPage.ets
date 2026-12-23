/** 批量导入: restore JSON backups from the system file manager (Downloads) or the sandbox list. */
import { promptAction } from '@kit.ArkUI';
import { fileIo, picker } from '@kit.CoreFileKit';
import { appContext } from '../services/app_context';
import { back } from '../components/nav';
import {
  backupDir,
  readBackupFile,
  readBackupFromUri,
  restoreBackup,
} from '../services/backup_service';
import { getString, KEY } from '../services/prefs';

@Entry
@Component
struct BatchImportPage {
  @State files: string[] = [];
  @State message: string = '';
  @State busy: string = '';
  @State publicDir: string = '';

  aboutToAppear(): void {
    this.publicDir = getString(KEY.publicDownloadDir, '');
    this.reloadFiles();
  }

  onPageShow(): void {
    this.reloadFiles();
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
        if (names[i].endsWith('.json')) {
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

  private async pickAndImport(): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    try {
      const opts = new picker.DocumentSelectOptions();
      opts.maxSelectNumber = 1;
      opts.fileSuffixFilters = ['JSON 备份|.json'];
      const documentPicker = new picker.DocumentViewPicker(appContext());
      const uris: string[] = await documentPicker.select(opts);
      if (uris === undefined || uris === null || uris.length === 0) {
        return;
      }
      this.busy = '正在解析备份…';
      const env = readBackupFromUri(uris[0]);
      this.busy = '正在恢复…';
      const r = await restoreBackup(env);
      this.busy = '';
      this.message = '导入完成：新增 ' + String(r.mangas) + ' 部作品、' + String(r.chapters) + ' 话、书签 ' + String(r.bookmarks) + ' 个、历史 ' + String(r.history) + ' 条';
      promptAction.showToast({ message: '导入完成' });
    } catch (e) {
      this.busy = '';
      this.message = '导入失败：' + (e as Error).message;
    }
  }

  private async restoreSandbox(name: string): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    try {
      this.busy = '正在恢复 ' + name + '…';
      const env = readBackupFile(backupDir() + '/' + name);
      const r = await restoreBackup(env);
      this.busy = '';
      this.message = '恢复完成：新增 ' + String(r.mangas) + ' 部作品、' + String(r.chapters) + ' 话、书签 ' + String(r.bookmarks) + ' 个';
      promptAction.showToast({ message: '恢复完成' });
    } catch (e) {
      this.busy = '';
      this.message = '恢复失败：' + (e as Error).message;
    }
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
      Text('批量导入')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .layoutWeight(1)
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  build() {
    Column() {
      this.topBar()
      Column() {
        Text('从系统文件管理器选择 JSON 备份（保存在系统「下载」文件夹的应用目录 config/ 下）。支持合并导入书架、章节状态、历史、书签与设置；.tachibk 格式暂不支持。')
          .fontSize(11)
          .fontColor('#999999')
          .width('100%')
        Button(this.busy !== '' ? this.busy : '从系统文件选择 JSON 备份导入')
          .fontSize(13)
          .height(38)
          .backgroundColor('#E5484D')
          .margin({ top: 10 })
          .enabled(this.busy === '')
          .onClick(() => {
            this.pickAndImport();
          })
        Text('应用内备份副本目录：' + backupDir() + (this.publicDir === '' ? '' : '\n系统下载目录：' + this.publicDir))
          .fontSize(10)
          .fontColor('#AAAAAA')
          .width('100%')
          .margin({ top: 8 })
        if (this.message !== '') {
          Text(this.message)
            .fontSize(12)
            .fontColor('#555555')
            .width('100%')
            .margin({ top: 8 })
        }
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 4, bottom: 8 })
      .alignItems(HorizontalAlign.Start)

      Text('应用内备份副本').fontSize(14).fontWeight(FontWeight.Medium).fontColor('#1A1A1A')
        .width('100%').padding({ left: 16, right: 16, top: 6, bottom: 4 })

      List() {
        ForEach(this.files, (name: string) => {
          ListItem() {
            Row() {
              Text(name)
                .fontSize(12)
                .fontColor('#333333')
                .layoutWeight(1)
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Text('恢复')
                .fontSize(12)
                .fontColor('#E5484D')
                .padding({ left: 10, right: 10, top: 6, bottom: 6 })
                .onClick(() => {
                  this.restoreSandbox(name);
                })
            }
            .width('100%')
            .padding({ left: 16, right: 12, top: 8, bottom: 8 })
          }
        }, (name: string) => name)
        if (this.files.length === 0) {
          ListItem() {
            Text('应用内还没有备份副本，可在「设置」或「更多」中生成备份。')
              .fontSize(12)
              .fontColor('#999999')
              .padding(20)
          }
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
