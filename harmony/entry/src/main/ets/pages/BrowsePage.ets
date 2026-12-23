import { promptAction } from '@kit.ArkUI';
import { getSource } from '../services/source_service';
import { OnlineSource } from '../sources/source_api';
import { openManga } from '../services/library_service';
import { NetImage } from '../components/NetImage';
import { back, paramString, pushManga } from '../components/nav';
import { MangaItem, MangaPageResult, SourceFilter } from '../core/models';

@Entry
@Component
struct BrowsePage {
  @State pkg: string = '';
  @State sourceId: string = '';
  @State sourceName: string = '浏览';
  @State mode: number = 0;
  @State query: string = '';
  @State filters: SourceFilter[] = [];
  @State items: MangaItem[] = [];
  @State page: number = 1;
  @State hasNext: boolean = false;
  @State loading: boolean = false;
  @State error: string = '';
  private source: OnlineSource | null = null;

  aboutToAppear(): void {
    this.pkg = paramString('pkg', '');
    this.sourceId = paramString('sourceId', '');
    this.sourceName = paramString('name', '浏览');
    this.source = getSource(this.pkg, this.sourceId);
    if (this.source === null) {
      this.error = '该来源在当前设备没有可用运行时（原生 / 规则），请在「扩展与仓库」查看运行时状态';
      return;
    }
    this.filters = this.source.filters();
    this.load(true);
  }

  private async load(reset: boolean): Promise<void> {
    if (this.source === null || this.loading) {
      return;
    }
    this.loading = true;
    this.error = '';
    if (reset) {
      this.page = 1;
      this.items = [];
    }
    try {
      let res: MangaPageResult;
      if (this.mode === 0) {
        res = await this.source.popular(this.page);
      } else if (this.mode === 1) {
        res = await this.source.latest(this.page);
      } else {
        res = await this.source.search(this.page, this.query, this.filters);
      }
      const merged = reset ? res.items : this.items.concat(res.items);
      this.items = merged;
      this.hasNext = res.hasNext;
      if (res.hasNext) {
        this.page = this.page + 1;
      }
    } catch (e) {
      this.error = '加载失败：' + (e as Error).message;
    }
    this.loading = false;
  }

  private changeMode(mode: number): void {
    if (this.mode === mode) {
      return;
    }
    this.mode = mode;
    this.load(true);
  }

  private cycleFilter(f: SourceFilter): void {
    const next: SourceFilter[] = [];
    for (let i = 0; i < this.filters.length; i++) {
      const cur = this.filters[i];
      if (cur.name === f.name) {
        if (cur.type === 'select') {
          const sel = cur.keys.length > 0 ? (cur.selected + 1) % cur.keys.length : 0;
          next.push({
            type: cur.type,
            name: cur.name,
            keys: cur.keys,
            values: cur.values,
            selected: sel,
            ascending: cur.ascending,
            checked: cur.checked,
            text: cur.text,
          });
        } else if (cur.type === 'sort') {
          next.push({
            type: cur.type,
            name: cur.name,
            keys: cur.keys,
            values: cur.values,
            selected: cur.selected,
            ascending: !cur.ascending,
            checked: cur.checked,
            text: cur.text,
          });
        } else if (cur.type === 'checkbox') {
          next.push({
            type: cur.type,
            name: cur.name,
            keys: cur.keys,
            values: cur.values,
            selected: cur.selected,
            ascending: cur.ascending,
            checked: !cur.checked,
            text: cur.text,
          });
        } else if (cur.type === 'tristate') {
          next.push({
            type: cur.type,
            name: cur.name,
            keys: cur.keys,
            values: cur.values,
            selected: (cur.selected + 1) % 3,
            ascending: cur.ascending,
            checked: cur.checked,
            text: cur.text,
          });
        } else {
          next.push(cur);
        }
      } else {
        next.push(cur);
      }
    }
    this.filters = next;
    if (this.mode === 2) {
      this.load(true);
    }
  }

  private filterLabel(f: SourceFilter): string {
    if (f.type === 'select' || f.type === 'sort') {
      const v = f.values.length > 0 && f.selected < f.values.length ? f.values[f.selected] : '';
      if (f.type === 'sort') {
        return f.name + '：' + v + (f.ascending ? ' ↑' : ' ↓');
      }
      return f.name + '：' + v;
    }
    if (f.type === 'checkbox') {
      return f.name + (f.checked ? '：开' : '：关');
    }
    if (f.type === 'tristate') {
      const labels: string[] = ['包含', '排除', '忽略'];
      return f.name + '：' + labels[f.selected % 3];
    }
    return f.name;
  }

  private async openItem(item: MangaItem): Promise<void> {
    try {
      const opened = await openManga(item, false, true);
      pushManga(opened.mangaId);
    } catch (e) {
      promptAction.showToast({ message: '打开失败：' + (e as Error).message });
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
      Text(this.sourceName)
        .fontSize(17)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  @Builder
  modeRow() {
    Row() {
      Text('热门')
        .fontSize(13)
        .fontColor(this.mode === 0 ? '#FFFFFF' : '#555555')
        .backgroundColor(this.mode === 0 ? '#E5484D' : '#F0F0F0')
        .padding({ left: 14, right: 14, top: 6, bottom: 6 })
        .borderRadius(14)
        .onClick(() => {
          this.changeMode(0);
        })
      Text('最新')
        .fontSize(13)
        .fontColor(this.mode === 1 ? '#FFFFFF' : '#555555')
        .backgroundColor(this.mode === 1 ? '#E5484D' : '#F0F0F0')
        .padding({ left: 14, right: 14, top: 6, bottom: 6 })
        .borderRadius(14)
        .margin({ left: 8 })
        .onClick(() => {
          this.changeMode(1);
        })
      Text('搜索')
        .fontSize(13)
        .fontColor(this.mode === 2 ? '#FFFFFF' : '#555555')
        .backgroundColor(this.mode === 2 ? '#E5484D' : '#F0F0F0')
        .padding({ left: 14, right: 14, top: 6, bottom: 6 })
        .borderRadius(14)
        .margin({ left: 8 })
        .onClick(() => {
          this.changeMode(2);
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, bottom: 6 })
  }

  @Builder
  searchRow() {
    Column() {
      Row() {
        TextInput({ placeholder: '输入关键字搜索', text: this.query })
          .fontSize(14)
          .height(38)
          .layoutWeight(1)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .onChange((v: string) => {
            this.query = v;
          })
        Button('搜索')
          .fontSize(13)
          .height(38)
          .margin({ left: 8 })
          .backgroundColor('#E5484D')
          .onClick(() => {
            this.load(true);
          })
      }
      .width('100%')

      if (this.filters.length > 0) {
        Scroll() {
          Row() {
            ForEach(this.filters, (f: SourceFilter) => {
              Text(this.filterLabel(f))
                .fontSize(12)
                .fontColor('#555555')
                .backgroundColor('#F0F0F0')
                .padding({ left: 10, right: 10, top: 5, bottom: 5 })
                .borderRadius(12)
                .margin({ right: 8 })
                .onClick(() => {
                  this.cycleFilter(f);
                })
            }, (f: SourceFilter) => f.name + String(f.selected) + String(f.ascending) + String(f.checked))
          }
        }
        .scrollable(ScrollDirection.Horizontal)
        .scrollBar(BarState.Off)
        .width('100%')
        .margin({ top: 8 })
      }
    }
    .width('100%')
    .padding({ left: 16, right: 16, bottom: 8 })
  }

  build() {
    Column() {
      this.topBar()
      this.modeRow()
      if (this.mode === 2) {
        this.searchRow()
      }
      if (this.error !== '') {
        Text(this.error)
          .fontSize(13)
          .fontColor('#E5484D')
          .padding(16)
          .width('100%')
      }
      if (this.loading && this.items.length === 0) {
        Text('加载中…').fontSize(13).fontColor('#888888').padding(24)
      }
      Grid() {
        ForEach(this.items, (m: MangaItem) => {
          GridItem() {
            Column() {
              NetImage({ url: m.thumbnailUrl, imgWidth: '100%', imgHeight: 150, imgRadius: 8 })
              Text(m.title)
                .fontSize(13)
                .fontColor('#1A1A1A')
                .maxLines(2)
                .textOverflow({ overflow: TextOverflow.Ellipsis })
                .margin({ top: 4 })
                .width('100%')
            }
            .alignItems(HorizontalAlign.Start)
            .onClick(() => {
              this.openItem(m);
            })
          }
        }, (m: MangaItem) => m.sourceId + '|' + m.url)
      }
      .columnsTemplate('1fr 1fr 1fr')
      .columnsGap(10)
      .rowsGap(12)
      .padding({ left: 16, right: 16, bottom: 12 })
      .width('100%')
      .layoutWeight(1)
      .scrollBar(BarState.Off)

      if (this.hasNext) {
        Button(this.loading ? '加载中…' : '加载更多')
          .fontSize(13)
          .height(36)
          .width('90%')
          .backgroundColor('#F0F0F0')
          .fontColor('#333333')
          .margin({ bottom: 10 })
          .enabled(!this.loading)
          .onClick(() => {
            this.load(false);
          })
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
