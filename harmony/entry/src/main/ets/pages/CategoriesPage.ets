/** 分类管理: list / create / rename / delete shelf categories. */
import { promptAction } from '@kit.ArkUI';
import * as db from '../services/db';
import { back } from '../components/nav';

@Entry
@Component
struct CategoriesPage {
  @State rows: db.CategoryRow[] = [];
  @State nameInput: string = '';
  @State selectedId: number = 0;
  @State message: string = '';

  aboutToAppear(): void {
    this.reload();
  }

  onPageShow(): void {
    this.reload();
  }

  async reload(): Promise<void> {
    try {
      this.rows = await db.listCategoryRows();
    } catch (e) {
      this.message = '加载失败：' + (e as Error).message;
    }
  }

  private async addNew(): Promise<void> {
    const name = this.nameInput.trim();
    if (name === '') {
      promptAction.showToast({ message: '请输入分类名称' });
      return;
    }
    try {
      const id = await db.saveCategory(name);
      this.message = id > 0 ? '已添加分类：' + name : '添加失败';
      this.nameInput = '';
      this.reload();
    } catch (e) {
      this.message = '添加失败：' + (e as Error).message;
    }
  }

  private async renameSelected(): Promise<void> {
    if (this.selectedId <= 0) {
      promptAction.showToast({ message: '请先点选下方要重命名的分类' });
      return;
    }
    const name = this.nameInput.trim();
    if (name === '') {
      promptAction.showToast({ message: '请输入新的分类名称' });
      return;
    }
    try {
      await db.renameCategory(this.selectedId, name);
      this.message = '已重命名为：' + name;
      this.nameInput = '';
      this.selectedId = 0;
      this.reload();
    } catch (e) {
      this.message = '重命名失败：' + (e as Error).message;
    }
  }

  private async deleteSelected(): Promise<void> {
    if (this.selectedId <= 0) {
      promptAction.showToast({ message: '请先点选下方要删除的分类' });
      return;
    }
    try {
      await db.deleteCategoryRow(this.selectedId);
      this.message = '分类已删除，其中的作品已移回「未分类」';
      this.selectedId = 0;
      this.nameInput = '';
      this.reload();
    } catch (e) {
      this.message = '删除失败：' + (e as Error).message;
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
      Text('分类')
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
        Text('在漫画详情页点击分类标签即可把作品归入对应分类。点选下方分类后，可修改或删除。')
          .fontSize(11)
          .fontColor('#999999')
          .width('100%')
        TextInput({ placeholder: '分类名称', text: this.nameInput })
          .fontSize(14)
          .height(38)
          .backgroundColor('#F5F5F5')
          .borderRadius(8)
          .width('100%')
          .margin({ top: 8 })
          .onChange((v: string) => {
            this.nameInput = v;
          })
        Row() {
          Button(this.selectedId > 0 ? '重命名所选分类' : '新建分类')
            .fontSize(13)
            .height(36)
            .backgroundColor('#E5484D')
            .onClick(() => {
              if (this.selectedId > 0) {
                this.renameSelected();
              } else {
                this.addNew();
              }
            })
          Button('取消选择')
            .fontSize(13)
            .height(36)
            .backgroundColor('#F0F0F0')
            .fontColor('#333333')
            .margin({ left: 8 })
            .onClick(() => {
              this.selectedId = 0;
              this.nameInput = '';
            })
          Button('删除所选')
            .fontSize(13)
            .height(36)
            .backgroundColor('#F0F0F0')
            .fontColor('#E5484D')
            .margin({ left: 8 })
            .onClick(() => {
              this.deleteSelected();
            })
        }
        .width('100%')
        .margin({ top: 10 })

        if (this.message !== '') {
          Text(this.message)
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
            .margin({ top: 8 })
        }
      }
      .width('100%')
      .padding({ left: 16, right: 16, top: 4, bottom: 8 })
      .alignItems(HorizontalAlign.Start)

      List() {
        ListItem() {
          Row() {
            Text('未分类').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
            Text('默认').fontSize(12).fontColor('#999999')
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 12, bottom: 12 })
        }
        ForEach(this.rows, (r: db.CategoryRow) => {
          ListItem() {
            Row() {
              Text(r.name)
                .fontSize(14)
                .fontColor(this.selectedId === r.id ? '#E5484D' : '#1A1A1A')
                .fontWeight(this.selectedId === r.id ? FontWeight.Medium : FontWeight.Normal)
                .layoutWeight(1)
              Text(String(r.count) + ' 部')
                .fontSize(12)
                .fontColor('#888888')
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 12 })
            .backgroundColor(this.selectedId === r.id ? '#FFF3F3' : '#FFFFFF')
            .onClick(() => {
              this.selectedId = r.id;
              this.nameInput = r.name;
            })
          }
        }, (r: db.CategoryRow) => String(r.id) + r.name + String(r.count))
        if (this.rows.length === 0) {
          ListItem() {
            Text('还没有分类，在上方输入名称新建一个吧')
              .fontSize(12)
              .fontColor('#999999')
              .padding(24)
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
