import { LibraryView } from '../components/LibraryView';
import { UpdatesView } from '../components/UpdatesView';
import { HistoryView } from '../components/HistoryView';
import { BookmarksView } from '../components/BookmarksView';
import { BrowseTab } from '../components/BrowseTab';
import { MoreView } from '../components/MoreView';
import { onSyncEvent } from '../services/sync_service';
import { smartGripEnabled } from '../services/prefs';
import { isGripActive, startGrip, stopGrip } from '../services/grip_service';

const DOCK_LABELS: string[] = ['书架', '更新', '历史', '书签', '浏览', '更多'];
const DOCK_ITEM_W: number = 50;
const DOCK_PAD: number = 6;
const DOCK_W: number = DOCK_ITEM_W * 6 + DOCK_PAD * 2;
const DOCK_EDGE: number = 12;
const DOCK_BOTTOM: number = 16;

@Entry
@Component
struct Index {
  @State tabIdx: number = 0;
  @State tick: number = 0;
  @State handSide: string = 'center';
  @State rootW: number = 360;
  private tabsController: TabsController = new TabsController();

  aboutToAppear(): void {
    this.syncGrip();
  }

  onPageShow(): void {
    this.tick++;
    this.syncGrip();
  }

  aboutToDisappear(): void {
    stopGrip();
  }

  /** Starts or stops 智感握姿 tracking depending on the user setting. */
  private syncGrip(): void {
    if (!smartGripEnabled()) {
      stopGrip();
      this.handSide = 'center';
      return;
    }
    if (isGripActive()) {
      return;
    }
    startGrip((side: string) => {
      this.handSide = side;
    }).catch(() => {
      // unsupported device / sensor errors keep the dock centered
    });
  }

  private dockLeft(): number {
    const minLeft = DOCK_EDGE;
    const maxLeft = this.rootW - DOCK_W - DOCK_EDGE;
    if (maxLeft <= minLeft) {
      return minLeft;
    }
    if (this.handSide === 'left') {
      return minLeft;
    }
    if (this.handSide === 'right') {
      return maxLeft;
    }
    return Math.max(minLeft, Math.min(maxLeft, (this.rootW - DOCK_W) / 2));
  }

  private dockIcon(idx: number): Resource {
    if (idx === 0) {
      return $r('app.media.ic_tab_library');
    }
    if (idx === 1) {
      return $r('app.media.ic_tab_updates');
    }
    if (idx === 2) {
      return $r('app.media.ic_tab_history');
    }
    if (idx === 3) {
      return $r('app.media.ic_tab_bookmarks');
    }
    if (idx === 4) {
      return $r('app.media.ic_tab_browse');
    }
    return $r('app.media.ic_tab_more');
  }

  private selectTab(index: number): void {
    if (this.tabIdx === index) {
      return;
    }
    this.tabIdx = index;
    this.tick++;
    this.tabsController.changeIndex(index);
    if (index === 0) {
      onSyncEvent('libraryOpen').catch(() => {
        // sync failures are surfaced on the sync page
      });
    }
  }

  @Builder
  dockItem(idx: number, label: string) {
    Column({ space: 2 }) {
      Image(this.dockIcon(idx))
        .width(21)
        .height(21)
        .fillColor(this.tabIdx === idx ? '#E5484D' : '#8E8E93')
      Text(label)
        .fontSize(10)
        .fontWeight(this.tabIdx === idx ? FontWeight.Medium : FontWeight.Normal)
        .fontColor(this.tabIdx === idx ? '#E5484D' : '#8E8E93')
    }
    .width(DOCK_ITEM_W)
    .height(48)
    .justifyContent(FlexAlign.Center)
    .backgroundColor(this.tabIdx === idx ? '#1AE5484D' : '#00000000')
    .borderRadius(24)
    .onClick(() => {
      this.selectTab(idx);
    })
    .animation({ duration: 180, curve: Curve.EaseInOut })
  }

  build() {
    Stack({ alignContent: Alignment.BottomStart }) {
      Tabs({ barPosition: BarPosition.End, controller: this.tabsController }) {
        TabContent() {
          LibraryView({ tick: this.tick })
        }

        TabContent() {
          UpdatesView({ tick: this.tick })
        }

        TabContent() {
          HistoryView({ tick: this.tick })
        }

        TabContent() {
          BookmarksView({ tick: this.tick })
        }

        TabContent() {
          BrowseTab({ tick: this.tick })
        }

        TabContent() {
          MoreView({ tick: this.tick })
        }
      }
      .barHeight(0)
      .scrollable(true)
      .animationDuration(180)
      .onChange((index: number) => {
        this.tabIdx = index;
        this.tick++;
        if (index === 0) {
          onSyncEvent('libraryOpen').catch(() => {
            // sync failures are surfaced on the sync page
          });
        }
      })
      .width('100%')
      .height('100%')

      // Floating capsule dock: translucent, blurred, spring-follows the holding hand (智感握姿).
      Row() {
        ForEach(DOCK_LABELS, (label: string, idx: number) => {
          this.dockItem(idx, label)
        }, (label: string, idx: number) => String(idx) + label)
      }
      .width(DOCK_W)
      .height(60)
      .padding({ left: DOCK_PAD, right: DOCK_PAD })
      .alignItems(VerticalAlign.Center)
      .backgroundColor('#F0FFFFFF')
      .backdropBlur(28)
      .borderRadius(30)
      .border({ width: 1, color: '#14000000' })
      .shadow({ radius: 22, color: '#26000000', offsetX: 0, offsetY: 6 })
      .margin({ left: this.dockLeft(), bottom: DOCK_BOTTOM })
      .animation({ duration: 280, curve: Curve.EaseInOut })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
    .onAreaChange((oldValue: Area, newValue: Area) => {
      const w = newValue.width;
      if (typeof w === 'number' && (w as number) > 0) {
        this.rootW = w as number;
      }
    })
  }
}
