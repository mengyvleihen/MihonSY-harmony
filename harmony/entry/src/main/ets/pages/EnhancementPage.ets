import { promptAction } from '@kit.ArkUI';
import {
  getEnhancementPrefs,
  setEnhancementPrefs,
  getWebtoonPrefs,
  setWebtoonPrefs,
} from '../services/prefs';
import { back } from '../components/nav';
import { EnhancementPrefs, WebtoonPrefs } from '../core/models';
import { ENHANCE_AI, ENHANCE_CATMULL_ROM, ENHANCE_LANCZOS3, ENHANCE_OFF, SCALE_OPTIONS } from '../core/enhance_policy';

interface ModeOption {
  mode: number;
  label: string;
  desc: string;
}

const MODES: ModeOption[] = [
  { mode: ENHANCE_OFF, label: '关闭', desc: '不插值放大' },
  { mode: ENHANCE_LANCZOS3, label: 'Lanczos3', desc: '经典高质量插值，1.5x–3x 可选' },
  { mode: ENHANCE_CATMULL_ROM, label: 'Catmull-Rom', desc: '更锐利的双三次插值，1.5x–3x 可选' },
  { mode: ENHANCE_AI, label: 'AI 超分', desc: '固定 2x；纯血鸿蒙无 ncnn 运行时，以 Lanczos3 2x 兼容兜底' },
];

interface TapOption {
  key: string;
  label: string;
}

const TAP_OPTIONS: TapOption[] = [
  { key: 'half', label: '半屏' },
  { key: 'threeQuarter', label: '3/4 屏' },
  { key: 'full', label: '全屏' },
];

@Entry
@Component
struct EnhancementPage {
  @State mode: number = 0;
  @State scalePercent: number = 200;
  @State denoise: boolean = false;
  @State badge: boolean = false;
  @State tapScroll: string = 'half';
  @State scrollDuration: number = 200;
  @State ratioDetection: boolean = true;
  @State preloadPages: number = 4;
  @State preloadScreens: number = 2;
  @State preloadNext: boolean = true;
  @State originalResolution: boolean = true;

  aboutToAppear(): void {
    const e = getEnhancementPrefs();
    this.mode = e.mode;
    this.scalePercent = e.scalePercent;
    this.denoise = e.denoiseLevel !== 0;
    this.badge = e.badgeEnabled;
    const w = getWebtoonPrefs();
    this.tapScroll = w.tapScroll;
    this.scrollDuration = w.scrollDurationMs;
    this.ratioDetection = w.ratioDetection;
    this.preloadPages = w.preloadPages;
    this.preloadScreens = w.preloadScreens;
    this.preloadNext = w.preloadNextChapter;
    this.originalResolution = w.originalResolution;
  }

  private saveEnhance(): void {
    const p: EnhancementPrefs = {
      mode: this.mode,
      scalePercent: this.scalePercent,
      denoiseLevel: this.denoise ? 1 : 0,
      badgeEnabled: this.badge,
    };
    setEnhancementPrefs(p);
  }

  private saveWebtoon(): void {
    const p: WebtoonPrefs = {
      tapScroll: this.tapScroll,
      scrollDurationMs: this.scrollDuration,
      ratioDetection: this.ratioDetection,
      preloadPages: this.preloadPages,
      preloadScreens: this.preloadScreens,
      preloadNextChapter: this.preloadNext,
      originalResolution: this.originalResolution,
    };
    setWebtoonPrefs(p);
  }

  private clampPreload(v: number): number {
    if (v < 0) {
      return 0;
    }
    if (v > 20) {
      return 20;
    }
    return v;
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
      Text('阅读与图像增强')
        .fontSize(18)
        .fontWeight(FontWeight.Bold)
        .fontColor('#1A1A1A')
        .layoutWeight(1)
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 4 })
  }

  @Builder
  sectionTitle(title: string) {
    Text(title)
      .fontSize(15)
      .fontWeight(FontWeight.Medium)
      .fontColor('#1A1A1A')
      .width('100%')
      .padding({ left: 16, right: 16, top: 12, bottom: 4 })
  }

  @Builder
  switchRow(label: string, desc: string, on: boolean, onChange: (v: boolean) => void) {
    Row() {
      Column() {
        Text(label).fontSize(14).fontColor('#1A1A1A')
        if (desc !== '') {
          Text(desc).fontSize(11).fontColor('#999999').margin({ top: 2 })
        }
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)
      Toggle({ type: ToggleType.Switch, isOn: on })
        .selectedColor('#E5484D')
        .onChange((v: boolean) => {
          onChange(v);
        })
    }
    .width('100%')
    .padding({ left: 16, right: 16, top: 6, bottom: 6 })
  }

  build() {
    Column() {
      this.topBar()
      Scroll() {
        Column() {
          this.sectionTitle('图像增强（对应 SY CPU 插值 / AI 超分）')
          ForEach(MODES, (m: ModeOption) => {
            Row() {
              Column() {
                Text(m.label).fontSize(14).fontColor(this.mode === m.mode ? '#E5484D' : '#1A1A1A')
                Text(m.desc).fontSize(11).fontColor('#999999').margin({ top: 2 })
              }
              .alignItems(HorizontalAlign.Start)
              .layoutWeight(1)
              if (this.mode === m.mode) {
                Text('已选').fontSize(12).fontColor('#E5484D')
              }
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 8, bottom: 8 })
            .backgroundColor(this.mode === m.mode ? '#FFF4F4' : '#FFFFFF')
            .onClick(() => {
              this.mode = m.mode;
              this.saveEnhance();
            })
          }, (m: ModeOption) => String(m.mode))

          if (this.mode === ENHANCE_LANCZOS3 || this.mode === ENHANCE_CATMULL_ROM) {
            Row() {
              ForEach(SCALE_OPTIONS, (s: number) => {
                Text(String(s) + '%')
                  .fontSize(13)
                  .fontColor(this.scalePercent === s ? '#FFFFFF' : '#555555')
                  .backgroundColor(this.scalePercent === s ? '#E5484D' : '#F0F0F0')
                  .padding({ left: 14, right: 14, top: 6, bottom: 6 })
                  .borderRadius(14)
                  .margin({ right: 8 })
                  .onClick(() => {
                    this.scalePercent = s;
                    this.saveEnhance();
                  })
              }, (s: number) => String(s))
            }
            .width('100%')
            .padding({ left: 16, right: 16, top: 4, bottom: 8 })
          } else if (this.mode === ENHANCE_AI) {
            Text('AI 超分为固定 2x；输出超过 36MP 上限的页面会自动跳过并在角标显示「跳过」。')
              .fontSize(11)
              .fontColor('#999999')
              .width('100%')
              .padding({ left: 16, right: 16, top: 4, bottom: 8 })
          }

          this.switchRow('独立降噪', '导向滤波；与增强解耦，6MP 以上页面自动跳过', this.denoise, (v: boolean) => {
            this.denoise = v;
            this.saveEnhance();
          })
          this.switchRow('增强角标', '左下角显示「引擎 · 耗时ms · 宽×高」或「跳过」', this.badge, (v: boolean) => {
            this.badge = v;
            this.saveEnhance();
          })

          this.sectionTitle('条漫 / 长图阅读')
          Row() {
            Text('点击滚动距离').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
            ForEach(TAP_OPTIONS, (t: TapOption) => {
              Text(t.label)
                .fontSize(13)
                .fontColor(this.tapScroll === t.key ? '#FFFFFF' : '#555555')
                .backgroundColor(this.tapScroll === t.key ? '#E5484D' : '#F0F0F0')
                .padding({ left: 12, right: 12, top: 6, bottom: 6 })
                .borderRadius(14)
                .margin({ left: 6 })
                .onClick(() => {
                  this.tapScroll = t.key;
                  this.saveWebtoon();
                })
            }, (t: TapOption) => t.key)
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 6, bottom: 6 })

          Column() {
            Row() {
              Text('滚动动画时长').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
              Text(String(this.scrollDuration) + ' ms').fontSize(13).fontColor('#555555')
            }
            .width('100%')
            Slider({ value: this.scrollDuration, min: 0, max: 1000, step: 50 })
              .selectedColor('#E5484D')
              .onChange((value: number) => {
                this.scrollDuration = Math.round(value);
                this.saveWebtoon();
              })
              .width('100%')
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 4, bottom: 6 })

          this.switchRow('自动条漫判定', '按标签 + 首图高宽比 > 2.5 判定；按书粘住，复审失败回退图文混排', this.ratioDetection, (v: boolean) => {
            this.ratioDetection = v;
            this.saveWebtoon();
          })
          this.switchRow('原始分辨率', '条漫按 1:1 原始像素渲染', this.originalResolution, (v: boolean) => {
            this.originalResolution = v;
            this.saveWebtoon();
          })
          this.switchRow('预载下一话首屏', '接近章节末尾时提前加载下一话第一屏', this.preloadNext, (v: boolean) => {
            this.preloadNext = v;
            this.saveWebtoon();
          })

          Row() {
            Text('分页模式预载页数').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
            Text('−').fontSize(18).fontColor('#E5484D').padding({ left: 10, right: 10 })
              .onClick(() => {
                this.preloadPages = this.clampPreload(this.preloadPages - 1);
                this.saveWebtoon();
              })
            Text(String(this.preloadPages)).fontSize(14).fontColor('#1A1A1A')
            Text('+').fontSize(18).fontColor('#E5484D').padding({ left: 10, right: 10 })
              .onClick(() => {
                this.preloadPages = this.clampPreload(this.preloadPages + 1);
                this.saveWebtoon();
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 6, bottom: 6 })

          Row() {
            Text('条漫模式预载屏数').fontSize(14).fontColor('#1A1A1A').layoutWeight(1)
            Text('−').fontSize(18).fontColor('#E5484D').padding({ left: 10, right: 10 })
              .onClick(() => {
                this.preloadScreens = this.clampPreload(this.preloadScreens - 1);
                this.saveWebtoon();
              })
            Text(String(this.preloadScreens)).fontSize(14).fontColor('#1A1A1A')
            Text('+').fontSize(18).fontColor('#E5484D').padding({ left: 10, right: 10 })
              .onClick(() => {
                this.preloadScreens = this.clampPreload(this.preloadScreens + 1);
                this.saveWebtoon();
              })
          }
          .width('100%')
          .padding({ left: 16, right: 16, top: 6, bottom: 6 })

          Button('保存设置')
            .fontSize(14)
            .height(38)
            .width('90%')
            .backgroundColor('#E5484D')
            .margin({ top: 12, bottom: 24 })
            .onClick(() => {
              this.saveEnhance();
              this.saveWebtoon();
              promptAction.showToast({ message: '阅读与增强设置已保存' });
            })
        }
        .width('100%')
      }
      .layoutWeight(1)
      .scrollBar(BarState.Off)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FFFFFF')
  }
}
