/** 关于: version, license and legal disclaimer. */
import { back } from '../components/nav';
import { APP_VERSION_CODE, APP_VERSION_NAME, UPSTREAM_VERSION_NAME } from '../core/version';

@Entry
@Component
struct AboutPage {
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
      Text('关于')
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
      Scroll() {
        Column() {
          Image($r('app.media.app_icon'))
            .width(84)
            .height(84)
            .borderRadius(20)
            .margin({ top: 16 })
          Text('MihonSY Harmony')
            .fontSize(18)
            .fontWeight(FontWeight.Bold)
            .fontColor('#1A1A1A')
            .margin({ top: 10 })
          Text('版本 ' + APP_VERSION_NAME + '（versionCode ' + String(APP_VERSION_CODE) + '）')
            .fontSize(12)
            .fontColor('#888888')
            .margin({ top: 4 })
          Text('对应上游 MihonSY ' + UPSTREAM_VERSION_NAME + '（纯血鸿蒙 ArkTS 移植）')
            .fontSize(12)
            .fontColor('#888888')
            .margin({ top: 2 })

          Text('功能概览')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor('#1A1A1A')
            .width('100%')
            .margin({ top: 18, bottom: 4 })
          Text('• 六个底部页签：书架、更新、历史、书签、浏览、更多\n• 浮动胶囊底栏，支持鸿蒙「智感握姿」：随握持手自动移到左手 / 右手一侧\n• 自定义扩展仓库（支持 gzip+protobuf 的 index.pb 与经典 index.min.json），不内置任何仓库链接\n• 下载队列与离线阅读，下载的漫画与备份 / 配置文件保存到系统「下载」文件夹\n• WebDAV 同步（全量信封与进度 / 历史 / 书签轻量通道）、分类、统计、批量导入\n• 图像增强（Lanczos3 / Catmull-Rom / AI 兜底）、降噪、条漫检测与预载\n• 无痕模式与「仅限已下载内容」筛选')
            .fontSize(12)
            .fontColor('#555555')
            .width('100%')
            .lineHeight(20)

          Text('开源与许可')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor('#1A1A1A')
            .width('100%')
            .margin({ top: 16, bottom: 4 })
          Text('本应用基于 MihonSY / TachiyomiSY 移植，遵循 Apache License 2.0。上游项目：ruzhe85/MihonSY；本移植项目：mengyvleihen/MihonSY-harmony。')
            .fontSize(12)
            .fontColor('#555555')
            .width('100%')
            .lineHeight(19)

          Text('免责声明')
            .fontSize(14)
            .fontWeight(FontWeight.Medium)
            .fontColor('#1A1A1A')
            .width('100%')
            .margin({ top: 16, bottom: 4 })
          Text('1. 本应用不内置、不推荐、不托管任何扩展仓库链接，也不包含任何漫画内容或第三方扩展安装包。\n2. 用户自行添加的仓库地址与来源扩展均由用户自主选择，应用仅按所填地址下载索引与文件；相关内容与服务的合法性、合规性由来源提供方与用户自行负责。\n3. 请确保你添加的来源符合当地法律法规，并尊重版权；建议仅用于个人学习、研究与已获授权的作品。\n4. 「智感握姿」由 HarmonyOS 系统能力提供，仅在支持的华为设备上生效；不支持时底栏保持居中，不影响使用。')
            .fontSize(12)
            .fontColor('#666666')
            .width('100%')
            .lineHeight(20)
            .margin({ bottom: 30 })
        }
        .width('100%')
        .padding({ left: 20, right: 20 })
        .alignItems(HorizontalAlign.Center)
      }
      .layoutWeight(1)
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
