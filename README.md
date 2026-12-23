# MihonSY Harmony

纯血鸿蒙（HarmonyOS NEXT / ArkTS + ArkUI）版本的 **MihonSY**（上游：TachiyomiSY / MihonSY 1.2.1）。

本仓库目标是：在纯血鸿蒙设备上**原生**重建 MihonSY 的阅读与管理体验，并保留其对
[keiyoushi/extensions](https://github.com/keiyoushi/extensions)（`repo/index.pb`）与
[copymanga-copy20](https://github.com/LittleSurvival/copymanga-copy20)（`repo/index.min.json`）
两个扩展仓库的插件支持。

> 上游 Android 仓库：<https://github.com/ruzhe85/MihonSY>（Apache-2.0）。
> 本仓库为其鸿蒙移植分支，Android 端 Kotlin 代码不在本仓库内运行，算法与行为以移植形式实现。

## 目录结构

```
harmony/                         HarmonyOS 工程（用 DevEco Studio 打开此目录即可）
  AppScope/app.json5             bundleName = eu.kanade.mihonsy, 1.2.1 (1002001)
  entry/src/main/
    ets/entryability/            EntryAbility：初始化数据库/仓库/同步触发器
    ets/core/                    纯 TS 核心（不依赖 @kit，可在 Node 上直接单测）
      pb.ts inflate.ts           Protobuf wire 解析 + 纯 TS GZIP/INFLATE
      extension_index.ts         keiyoushi index.pb 与 copymanga index.min.json 解析
      html_dom.ts                HTML 解析 + CSS 选择器子集
      rule_engine.ts             MHSR 声明式规则运行时
      enhance_policy.ts          SY 增强策略 / 条漫判定 / 预载
      sync_core.ts               SY 同步冲突规则（墓碑、账本、轻通道、触发器）
      backup_core.ts             备份信封与 CSV 导出
      models.ts text_utils.ts
    ets/sources/                 OnlineSource 契约 + 拷贝漫画 1.6.90 原生移植
    ets/services/                鸿蒙侧服务（RDB、Preferences、HTTP、仓库、同步、增强、缓存/下载、备份）
    ets/pages/                   Index / Browse / Manga / Reader / Extensions / History /
                                 Updates / Settings / Sync / Enhancement
    ets/components/              LibraryView / HistoryView / UpdatesView / NetImage / nav
    cpp/enhance.cpp              NAPI 原生图像处理（Lanczos3 / Catmull-Rom / 导向滤波 / 面积降采样）
tools/                           Node 单测与图标脚本（无需鸿蒙 SDK）
  run_tests.mjs                  把 ets/core、ets/sources 复制到 tools/.build 并运行 tests/*.test.ts
  tests/                         7 个测试文件，含真实仓库索引 fixture
  fixtures/                      keiyoushi.index.pb（真实）+ copymanga-copy20.index.min.json（真实）
docs/                            feature-matrix.md / extension-compat.md / mhsr-rules.md
ref/                             Android 端参考源码（.gitignore 排除，不入库）
```

## 快速开始

### 1. 单测试（当前环境即可运行，无需鸿蒙 SDK）

```bash
node tools/run_tests.mjs
# 7 个测试文件全部 PASS：扩展索引(pb+json 真实数据 1743 个扩展)、HTML/CSS、规则引擎、
# 增强策略、同步冲突规则、拷贝漫画映射、文本/备份
```

### 2. 构建 HAP

用 **DevEco Studio 5.0+（API 12 / HarmonyOS NEXT）** 打开 `harmony/` 目录：

1. `File → Open` 选择 `harmony/`
2. 等待 ohpm 同步（只依赖本地 `libenhance` C++ 模块）
3. 连接真机（arm64-v8a）后 `Run entry`

命令行等价：

```bash
cd harmony
ohpm install
hvigorw assembleHap --mode module -p product=default -p buildMode=debug
```

> 本仓库的开发环境中没有 DevEco Studio / hvigor / hdc，ArkTS 与 C++ 代码是静态编写并通过
> 纯 TS 核心的 Node 单测验证；首次在 IDE 中打开可能需要处理少量 ArkTS 严格模式告警。

### 3. Fork 与推送（需要你手动执行一次）

制作本仓库时使用的 GitHub 集成是只读的，**无法代替你在 GitHub 上创建 fork 或 push**。
本地已经是一个独立仓库，你可以这样把它变成你账号下的 fork：

```bash
# 在 GitHub 网页上 fork https://github.com/ruzhe85/MihonSY 之后：
git remote add upstream https://github.com/ruzhe85/MihonSY.git
git remote set-url origin https://github.com/<你的用户名>/MihonSY.git
git push -u origin HEAD
```

## 功能与兼容性

完整对照表见 [docs/feature-matrix.md](docs/feature-matrix.md)，扩展支持方案见
[docs/extension-compat.md](docs/extension-compat.md)，规则包格式见 [docs/mhsr-rules.md](docs/mhsr-rules.md)。

要点：

- **两个扩展仓库**：真实 `index.pb`（gzip + protobuf，1743 个扩展，`101 → 包装消息 → 1: repeated Extension`）
  与 `index.min.json`（copymanga-copy20 5 个扩展）均可下载、解析、缓存、按语言/内容分级过滤、安装与卸载。
- **拷贝漫画**：copymanga-copy20 1.6.90 的完整 ArkTS 原生移植（热门/最新/搜索/排行/收藏/详情/章节分页/图片地址与请求头/筛选器）。
- **Android APK 扩展**：纯血鸿蒙不运行 ART/Dalvik，APK 仅作归档保存并登记来源元数据；可运行的扩展通过
  “原生移植（如拷贝漫画）”或“MHSR 规则包”接入，JVM 扩展宿主为预留未启用项。
- **图像增强**：Lanczos3 / Catmull-Rom 1.5x–3x、独立导向滤波降噪、增强角标、36MP 输出上限、
  条漫自动判定（标签 + 首图比例 > 2.5 + 粘性 + 复审回退）、点击滚动距离、预载与下一话预载。
  AI 超分（ncnn/Vulkan/QNN）无法在纯血鸿蒙运行，现以 Lanczos3 2x 兼容兜底并在界面与文档中明确标注。
- **WebDAV 同步**：三条轻通道（进度 / 历史 / 书签）与 13 项全量同步，墓碑 + 账本、清除者胜读者、
  轻通道 200 条上限、412 乐观锁重试、7 个触发开关。同步文件为 JSON 信封 `mihonsy-harmony/1`
  （与 Android 端 protobuf 同步文件暂不互通）。

## 许可

Apache-2.0，遵循上游 MihonSY / TachiyomiSY 的许可与版权声明。
