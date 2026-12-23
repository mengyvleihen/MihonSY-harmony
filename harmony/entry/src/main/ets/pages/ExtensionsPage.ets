import { promptAction } from '@kit.ArkUI';
import * as db from '../services/db';
import {
  ExtensionWithState,
  addRepo,
  listAllExtensions,
  listAvailableSources,
  refreshRepo,
  removeRepo,
  installExtension,
  uninstallExtension,
  listReposWithCount,
  AvailableSource,
} from '../services/repo_service';
import { runtimeLabel } from '../services/source_service';
import { getContentPref, setContentPref } from '../services/prefs';
import { NetImage } from '../components/NetImage';
import { back, pushBrowse } from '../components/nav';
import { NSFW_NSFW, NSFW_SAFE } from '../core/models';

const LANG_KEYS: string[] = ['all', 'zh', 'en', 'ja', 'ko', 'other'];

@Entry
@Component
struct ExtensionsPage {
  @State repos: db.RepoWithCount[] = [];
  @State all: ExtensionWithState[] = [];
  @State shown: ExtensionWithState[] = [];
  @State sources: AvailableSource[] = [];
  @State langIdx: number = 0;
  @State contentPref: number = 1;
  @State busy: string = '';
  @State message: string = '';
  @State installedOnly: boolean = false;
  @State newRepoUrl: string = '';
  @State newRepoName: string = '';

  aboutToAppear(): void {
    this.contentPref = getContentPref();
    this.reload();
  }

  async reload(): Promise<void> {
    try {
      this.repos = await listReposWithCount();
      this.all = await listAllExtensions();
      this.sources = await listAvailableSources();
      this.applyFilter();
      this.message = '';
    } catch (e) {
      this.message = '加载失败：' + (e as Error).message;
    }
  }

  private applyFilter(): void {
    const lang = LANG_KEYS[this.langIdx];
    const out: ExtensionWithState[] = [];
    for (let i = 0; i < this.all.length; i++) {
      const e = this.all[i];
      if (this.installedOnly && !e.installed) {
        continue;
      }
      if (lang !== 'all') {
        if (lang === 'other') {
          if (e.meta.lang === 'all' || e.meta.lang === 'zh' || e.meta.lang === 'en' || e.meta.lang === 'ja' || e.meta.lang === 'ko') {
            continue;
          }
        } else if (e.meta.lang !== lang) {
          continue;
        }
      }
      if (this.contentPref === NSFW_SAFE && e.meta.nsfw === NSFW_NSFW) {
        continue;
      }
      out.push(e);
    }
    this.shown = out;
  }

  private async addNewRepo(): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    const url = this.newRepoUrl.trim();
    if (url === '') {
      promptAction.showToast({ message: '请先粘贴仓库索引地址' });
      return;
    }
    this.busy = '正在获取仓库索引…';
    try {
      const idx = await addRepo(url, this.newRepoName.trim());
      this.busy = '';
      this.newRepoUrl = '';
      this.newRepoName = '';
      promptAction.showToast({ message: '已添加仓库：' + String(idx.extensions.length) + ' 个扩展' });
      this.reload();
    } catch (e) {
      this.busy = '';
      promptAction.showToast({ message: '添加失败：' + (e as Error).message });
    }
  }

  private async refreshOne(r: db.RepoWithCount): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    this.busy = '正在刷新 ' + r.name + '…';
    try {
      const idx = await refreshRepo(r.url, r.name);
      this.busy = '';
      promptAction.showToast({ message: r.name + '：' + String(idx.extensions.length) + ' 个扩展' });
      this.reload();
    } catch (e) {
      this.busy = '';
      promptAction.showToast({ message: r.name + ' 刷新失败：' + (e as Error).message });
    }
  }

  private async removeOne(r: db.RepoWithCount): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    try {
      await removeRepo(r.url);
      promptAction.showToast({ message: '已移除仓库 ' + r.name });
      this.reload();
    } catch (e) {
      promptAction.showToast({ message: '移除失败：' + (e as Error).message });
    }
  }

  private async refreshAll(): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    const repos = this.repos.slice();
    for (let i = 0; i < repos.length; i++) {
      this.busy = '正在刷新 ' + repos[i].name + ' 的索引…';
      try {
        const idx = await refreshRepo(repos[i].url, repos[i].name);
        promptAction.showToast({ message: repos[i].name + '：' + String(idx.extensions.length) + ' 个扩展' });
      } catch (e) {
        promptAction.showToast({ message: repos[i].name + ' 刷新失败：' + (e as Error).message });
      }
    }
    this.busy = '';
    this.reload();
  }

  private async toggleInstall(e: ExtensionWithState): Promise<void> {
    if (this.busy !== '') {
      return;
    }
    if (e.installed) {
      const rows = await db.listInstalledExtensions();
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].pkg === e.meta.pkg) {
          await uninstallExtension(rows[i]);
          promptAction.showToast({ message: '已卸载 ' + e.meta.name });
        }
      }
      this.reload();
      return;
    }
    this.busy = '正在下载 ' + e.meta.name + ' ' + e.meta.version + ' …';
    try {
      await installExtension(e.meta);
      this.busy = '';
      promptAction.showToast({ message: '已安装 ' + e.meta.name + ' ' + e.meta.version + '（运行时：' + runtimeLabel(e.runtime) + '）' });
      this.reload();
    } catch (err) {
      this.busy = '';
      promptAction.showToast({ message: '安装失败：' + (err as Error).message });
    }
  }

  private cycleLang(): void {
    this.langIdx = (this.langIdx + 1) % LANG_KEYS.length;
    this.applyFilter();
  }

  private setContent(v: number): void {
    this.contentPref = v;
    setContentPref(v);
    this.applyFilter();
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
      Text('扩展与仓库')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .layoutWeight(1)
      Text(this.busy !== '' ? this.busy : '刷新全部')
        .fontSize(13)
        .fontColor(this.busy !== '' ? '#888888' : '#E5484D')
        .onClick(() => {
          this.refreshAll();
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  @Builder
  repoBlock() {
    Column() {
      Text('自定义仓库')
        .fontSize(14)
        .fontWeight(FontWeight.Medium)
        .fontColor('#1A1A1A')
        .width('100%')
      Text('应用不内置、不推荐任何扩展仓库链接。粘贴仓库索引地址即可添加：支持 gzip+protobuf 的 index.pb，也支持经典 JSON 格式的 index.min.json。')
        .fontSize(11)
        .fontColor('#999999')
        .width('100%')
        .margin({ top: 4, bottom: 6 })

      TextInput({ placeholder: '仓库索引地址（https://…/repo/index.min.json 或 index.pb）', text: this.newRepoUrl })
        .fontSize(12)
        .height(38)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .width('100%')
        .onChange((v: string) => {
          this.newRepoUrl = v;
        })
      TextInput({ placeholder: '仓库名称（可选，留空自动生成）', text: this.newRepoName })
        .fontSize(12)
        .height(38)
        .backgroundColor('#F5F5F5')
        .borderRadius(8)
        .width('100%')
        .margin({ top: 6 })
        .onChange((v: string) => {
          this.newRepoName = v;
        })
      Button(this.busy !== '' ? this.busy : '添加并刷新仓库')
        .fontSize(13)
        .height(36)
        .backgroundColor('#E5484D')
        .enabled(this.busy === '')
        .margin({ top: 8 })
        .onClick(() => {
          this.addNewRepo();
        })

      if (this.repos.length === 0) {
        Text('尚未添加任何仓库。添加后即可在下方浏览、安装扩展来源。')
          .fontSize(12)
          .fontColor('#888888')
          .width('100%')
          .margin({ top: 10, bottom: 4 })
      }

      ForEach(this.repos, (r: db.RepoWithCount) => {
        Column() {
          Row() {
            Column() {
              Text(r.name)
                .fontSize(13)
                .fontWeight(FontWeight.Medium)
                .fontColor('#1A1A1A')
                .maxLines(1)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Text(r.url)
                .fontSize(10)
                .fontColor('#888888')
                .maxLines(2)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
              Text(String(r.count) + ' 个扩展' + (r.updatedAt > 0 ? ' · 已缓存索引' : ' · 尚未刷新'))
                .fontSize(10)
                .fontColor('#AAAAAA')
                .margin({ top: 2 })
            }
            .alignItems(HorizontalAlign.Start)
            .layoutWeight(1)

            Text('刷新')
              .fontSize(12)
              .fontColor('#E5484D')
              .padding({ left: 8, right: 8, top: 6, bottom: 6 })
              .onClick(() => {
                this.refreshOne(r);
              })
            Text('移除')
              .fontSize(12)
              .fontColor('#888888')
              .padding({ left: 8, right: 4, top: 6, bottom: 6 })
              .onClick(() => {
                this.removeOne(r);
              })
          }
          .width('100%')
          .padding({ top: 8, bottom: 8 })
        }
        .width('100%')
        .border({ width: { bottom: 1 }, color: '#F0F0F0' })
      }, (r: db.RepoWithCount) => r.url + String(r.count) + String(r.updatedAt))

      Text('免责声明：仓库与扩展由第三方提供，应用仅按用户填写的地址下载索引，不托管、不分发任何扩展或漫画内容；请确保所添加来源符合当地法律法规。')
        .fontSize(10)
        .fontColor('#AAAAAA')
        .width('100%')
        .margin({ top: 8 })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 4, bottom: 10 })
  }

  @Builder
  filterBlock() {
    Column() {
      Scroll() {
        Row() {
          Text('语言：' + (LANG_KEYS[this.langIdx] === 'all' ? '全部' : LANG_KEYS[this.langIdx] === 'other' ? '其他' : LANG_KEYS[this.langIdx]))
            .fontSize(12)
            .fontColor('#555555')
            .backgroundColor('#F0F0F0')
            .padding({ left: 10, right: 10, top: 5, bottom: 5 })
            .borderRadius(12)
            .margin({ right: 8 })
            .onClick(() => {
              this.cycleLang();
            })
          Text('内容：' + (this.contentPref === 1 ? '仅安全' : this.contentPref === 2 ? '含混合' : '全部(18+)'))
            .fontSize(12)
            .fontColor('#555555')
            .backgroundColor('#F0F0F0')
            .padding({ left: 10, right: 10, top: 5, bottom: 5 })
            .borderRadius(12)
            .margin({ right: 8 })
            .onClick(() => {
              this.setContent((this.contentPref % 3) + 1);
            })
          Text(this.installedOnly ? '仅已安装' : '全部扩展')
            .fontSize(12)
            .fontColor('#555555')
            .backgroundColor('#F0F0F0')
            .padding({ left: 10, right: 10, top: 5, bottom: 5 })
            .borderRadius(12)
            .onClick(() => {
              this.installedOnly = !this.installedOnly;
              this.applyFilter();
            })
        }
      }
      .scrollable(ScrollDirection.Horizontal)
      .scrollBar(BarState.Off)
      .width('100%')

      Text('共 ' + String(this.shown.length) + ' 个扩展 · 可用来源 ' + String(this.sources.length) + ' 个')
        .fontSize(11)
        .fontColor('#999999')
        .width('100%')
        .margin({ top: 6 })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 4, bottom: 6 })
  }

  build() {
    Column() {
      this.topBar()
      if (this.message !== '') {
        Text(this.message).fontSize(12).fontColor('#E5484D').padding({ left: 16, right: 16, bottom: 6 })
      }
      List() {
        ListItem() {
          this.repoBlock()
        }
        ListItem() {
          this.filterBlock()
        }
        ForEach(this.sources, (s: AvailableSource) => {
          ListItem() {
            Row() {
              Column() {
                Text(s.extName + ' · ' + s.ref.name)
                  .fontSize(14)
                  .fontColor('#1A1A1A')
                Text(runtimeLabel(s.runtime) + ' · ' + s.ref.id)
                  .fontSize(11)
                  .fontColor('#888888')
                  .margin({ top: 2 })
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              Text('浏览 ›')
                .fontSize(13)
                .fontColor('#E5484D')
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 10, bottom: 10 })
            .backgroundColor('#FFF8F8')
            .onClick(() => {
              pushBrowse(s.ref.pkg, s.ref.id, s.ref.name);
            })
          }
        }, (s: AvailableSource) => s.ref.id)
        ForEach(this.shown, (e: ExtensionWithState) => {
          ListItem() {
            Row() {
              NetImage({ url: e.meta.iconUrl, imgWidth: 40, imgHeight: 40, imgRadius: 8 })
              Column() {
                Row() {
                  Text(e.meta.name)
                    .fontSize(14)
                    .fontWeight(FontWeight.Medium)
                    .fontColor('#1A1A1A')
                    .maxLines(1)
                    .textOverflow({ overflow: TextOverflow.Ellipsis })
                  Text('v' + e.meta.version)
                    .fontSize(11)
                    .fontColor('#888888')
                    .margin({ left: 6 })
                }
                Text(e.meta.pkg)
                  .fontSize(10)
                  .fontColor('#AAAAAA')
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                Row() {
                  Text(e.meta.lang)
                    .fontSize(10)
                    .fontColor('#555555')
                    .backgroundColor('#F0F0F0')
                    .padding({ left: 5, right: 5, top: 1, bottom: 1 })
                    .borderRadius(4)
                  Text(e.meta.nsfw === 3 ? '18+' : e.meta.nsfw === 2 ? '混合' : '安全')
                    .fontSize(10)
                    .fontColor(e.meta.nsfw === 3 ? '#E5484D' : '#2F7D4F')
                    .margin({ left: 6 })
                  Text(runtimeLabel(e.runtime))
                    .fontSize(10)
                    .fontColor(e.runtime === 'native' ? '#2F7D4F' : e.runtime === 'rule' ? '#B7791F' : '#999999')
                    .margin({ left: 6 })
                  if (e.installed) {
                    Text('已安装')
                      .fontSize(10)
                      .fontColor('#2F7D4F')
                      .margin({ left: 6 })
                  }
                }
                .margin({ top: 3 })
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              .margin({ left: 10 })

              Text(e.installed ? '卸载' : '安装')
                .fontSize(12)
                .fontColor(e.installed ? '#888888' : '#FFFFFF')
                .backgroundColor(e.installed ? '#F0F0F0' : '#E5484D')
                .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                .borderRadius(14)
                .onClick(() => {
                  this.toggleInstall(e);
                })
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 8, bottom: 8 })
          }
        }, (e: ExtensionWithState) => e.meta.pkg + e.meta.version + (e.installed ? '1' : '0') + e.runtime)
      }
      .width('100%')
      .layoutWeight(1)
      .divider({ strokeWidth: 1, color: '#F2F2F2' })
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
