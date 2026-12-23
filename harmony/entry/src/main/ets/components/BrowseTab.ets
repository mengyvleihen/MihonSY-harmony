/** 浏览 tab: all runnable sources (built-in native runtime + installed extension sources). */
import { AvailableSource, listBrowseSources } from '../services/repo_service';
import { runtimeLabel } from '../services/source_service';
import { openPage, pushBrowse } from './nav';

@Component
export struct BrowseTab {
  @Prop @Watch('onTick') tick: number = 0;
  @State sources: AvailableSource[] = [];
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
      this.sources = await listBrowseSources();
      this.message = '';
    } catch (e) {
      this.message = '来源加载失败：' + (e as Error).message;
    }
    this.loading = false;
  }

  build() {
    Column() {
      Row() {
        Text('浏览').fontSize(22).fontWeight(FontWeight.Bold).fontColor('#1A1A1A')
        Blank()
        Text('扩展与仓库 ›')
          .fontSize(13)
          .fontColor('#E5484D')
          .padding({ top: 6, bottom: 6, left: 8 })
          .onClick(() => {
            openPage('pages/ExtensionsPage');
          })
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 8, bottom: 4 })

      Text('从已安装的来源浏览热门、最新与搜索；应用不内置任何仓库链接，请在「扩展与仓库」中添加自己的仓库索引。')
        .fontSize(11)
        .fontColor('#999999')
        .width('100%')
        .padding({ left: 16, right: 16, top: 2, bottom: 8 })

      if (this.message !== '') {
        Text(this.message).fontSize(12).fontColor('#E5484D').padding({ left: 16, right: 16, bottom: 6 })
      }

      List() {
        ForEach(this.sources, (s: AvailableSource) => {
          ListItem() {
            Row() {
              Column() {
                Text(s.extName)
                  .fontSize(15)
                  .fontWeight(FontWeight.Medium)
                  .fontColor('#1A1A1A')
                  .maxLines(1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis })
                Text(s.ref.name + ' · ' + runtimeLabel(s.runtime) + ' · ' + s.ref.lang)
                  .fontSize(11)
                  .fontColor('#888888')
                  .margin({ top: 2 })
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              Text('进入 ›')
                .fontSize(13)
                .fontColor('#E5484D')
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 12 })
            .onClick(() => {
              pushBrowse(s.ref.pkg, s.ref.id, s.extName);
            })
          }
        }, (s: AvailableSource) => s.ref.id)
        if (this.sources.length === 0 && !this.loading) {
          ListItem() {
            Column() {
              Text('还没有可用的来源').fontSize(15).fontColor('#888888')
              Text('前往「扩展与仓库」添加仓库索引并安装来源扩展')
                .fontSize(12)
                .fontColor('#AAAAAA')
                .margin({ top: 6 })
              Button('打开扩展与仓库')
                .fontSize(13)
                .height(36)
                .backgroundColor('#E5484D')
                .margin({ top: 12 })
                .onClick(() => {
                  openPage('pages/ExtensionsPage');
                })
            }
            .width('100%')
            .padding({ top: 60, bottom: 60 })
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
