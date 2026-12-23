import { HistoryView } from '../components/HistoryView';

/** Standalone history page (same content as the Index history tab). */
@Entry
@Component
struct HistoryPage {
  @State tick: number = 0;

  onPageShow(): void {
    this.tick++;
  }

  build() {
    Column() {
      HistoryView({ tick: this.tick })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
