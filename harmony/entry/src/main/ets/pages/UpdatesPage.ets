import { UpdatesView } from '../components/UpdatesView';

/** Standalone library updates page. */
@Entry
@Component
struct UpdatesPage {
  @State tick: number = 0;

  onPageShow(): void {
    this.tick++;
  }

  build() {
    Column() {
      UpdatesView({ tick: this.tick })
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
