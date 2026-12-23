/** 帮助: quick guide and FAQ. */
import { back } from '../components/nav';

interface HelpItem {
  q: string;
  a: string;
}

const FAQ: HelpItem[] = [
  {
    q: '如何添加扩展仓库？',
    a: '进入「更多 → 扩展与仓库」，粘贴仓库索引地址（支持 gzip+protobuf 的 index.pb，或经典 JSON 的 index.min.json）后点「添加并刷新仓库」。应用不内置任何仓库链接，所有仓库均由你自行添加，可随时移除。',
  },
  {
    q: '为什么首次安装没有来源？',
    a: '应用不预置仓库。可直接在「浏览」里使用内置原生来源「拷贝漫画」，或在添加仓库并安装扩展后获得更多来源。',
  },
  {
    q: '下载的漫画和配置文件保存在哪里？',
    a: '都保存在系统「下载」文件夹的应用目录（Download/应用包名/）内：comics/<作品>/<章节>/001.jpg… 为离线下载的漫画图片，config/ 为 JSON 备份与 CSV 导出。首次保存时系统会自动创建目录并授予写入权限，无需额外存储权限。应用内同时保留一份离线副本用于无网阅读与快速恢复。',
  },
  {
    q: '如何批量下载？',
    a: '在漫画详情页点击「下载未读」把未读章节加入下载队列，或在章节长按菜单里单话下载。队列进度可在「更多 → 下载队列」查看、暂停或继续；已下载章节可一键导出到系统下载文件夹。',
  },
  {
    q: '底部浮动栏的智感握姿怎么用？',
    a: '保持「更多 → 智感握姿」开启并授予动作感知权限后，单手握持时会自动识别左右手，浮动底栏会平滑移动到握持手一侧，方便拇指点按。设备不支持或使用双掌握持时保持居中；可在设置中关闭。',
  },
  {
    q: '无痕模式和「仅限已下载内容」有什么用？',
    a: '「无痕模式」开启后阅读不会写入阅读历史；「仅限已下载内容」让书架只显示含有离线下载章节的作品，方便离线时快速找到可读内容。',
  },
  {
    q: '备份如何恢复或迁移？',
    a: '「更多 → 批量导入」可从系统文件管理器选择 JSON 备份（位于下载文件夹 config/ 下）合并恢复书架、章节状态、历史、书签与设置；「数据与同步」支持 WebDAV 同步。.tachibk 格式暂不支持导入。',
  },
  {
    q: '支持的扩展运行时有哪些？',
    a: '1）原生运行时：内置拷贝漫画（ArkTS 原生实现）；2）规则运行时：MHSR 声明式规则；3）Android APK 扩展：可下载归档并查看来源信息，但纯血鸿蒙不运行 ART，JVM 宿主尚未启用。',
  },
];

@Entry
@Component
struct HelpPage {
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
      Text('帮助')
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
      List() {
        ForEach(FAQ, (item: HelpItem) => {
          ListItem() {
            Column() {
              Text(item.q)
                .fontSize(14)
                .fontWeight(FontWeight.Medium)
                .fontColor('#1A1A1A')
                .width('100%')
              Text(item.a)
                .fontSize(12)
                .fontColor('#666666')
                .width('100%')
                .lineHeight(19)
                .margin({ top: 4 })
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 12, bottom: 12 })
            .alignItems(HorizontalAlign.Start)
          }
        }, (item: HelpItem) => item.q)
        ListItem() {
          Text('提示：阅读中点击书签按钮可添加页面书签；在漫画详情页长按章节可添加章节书签、下载或标记已读。')
            .fontSize(11)
            .fontColor('#999999')
            .padding({ left: 16, right: 16, top: 8, bottom: 30 })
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
