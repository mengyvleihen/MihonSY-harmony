# MihonSY Harmony

纯血鸿蒙（HarmonyOS NEXT / ArkTS + ArkUI）版本的 **MihonSY**。当前对应上游 MihonSY **1.4.0**，
鸿蒙版本号 `1.4.0-harmony.3`（versionCode `1140003`，以 `upstream.lock.json` 为准，随上游同步自动更新）。
应用图标使用上游 MihonSY 原版图标（`app/src/main/ic_launcher-web.png`），包名 `eu.kanade.mihonsy.harmony`
（与 Android 版 / 旧安装的 `eu.kanade.mihonsy` 隔离，避免真机 `9568276 install already exist` 冲突）。

> **已发布**：<https://github.com/mengyvleihen/MihonSY-harmony> ·
> **HAP 下载**：[Releases](https://github.com/mengyvleihen/MihonSY-harmony/releases)
> 云端 CI 用 **HarmonyOS 7.0（API 26）** 工具链（Command Line Tools 26.0.1.450 + JDK 21）编译，
> 产物已校验为 `targetAPIVersion 26000000` / `bundleName eu.kanade.mihonsy.harmony` / release HAP。
> 真机安装需要签名：按 [docs/publish-and-build.md](docs/publish-and-build.md) 第 2 步配置签名即可。

本仓库目标是：在纯血鸿蒙设备上**原生**重建 MihonSY 的阅读与管理体验，并保留其对
[keiyoushi/extensions](https://github.com/keiyoushi/extensions)（`repo/index.pb`）与
[copymanga-copy20](https://github.com/LittleSurvival/copymanga-copy20)（`repo/index.min.json`）
两个扩展仓库的插件支持。

> 上游 Android 仓库：<https://github.com/ruzhe85/MihonSY>（Apache-2.0）。
> 本仓库为其鸿蒙移植分支（发布名 **MihonSY-harmony**），Android 端 Kotlin 代码不在本仓库内运行，
> 算法与行为以移植形式实现。
>
> **构建、签名、发布与上游自动同步的完整步骤见 [docs/publish-and-build.md](docs/publish-and-build.md)。**

## 目录结构

```
.github/workflows/
  build.yml                     单测 + 类型检查 + 云编译 HAP + 签名（可选 Secrets）+ GitHub Release
  upstream-sync.yml             每天检查上游 MihonSY → 自动 bump 版本、生成移植清单、开 issue、派发构建
harmony/                         HarmonyOS 工程（用 DevEco Studio 打开此目录即可）
  AppScope/app.json5             bundleName = eu.kanade.mihonsy.harmony, 1.4.0-harmony.3 (1140003)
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
      version.ts                 版本常量（由上游同步脚本自动生成）
      models.ts text_utils.ts
    ets/sources/                 OnlineSource 契约 + 拷贝漫画 1.6.90 原生移植
    ets/services/                鸿蒙侧服务（RDB、Preferences、HTTP、仓库、同步、增强、缓存/下载、备份）
    ets/pages/                   Index / Browse / Manga / Reader / Extensions / History /
                                 Updates / Settings / Sync / Enhancement
    ets/components/              LibraryView / HistoryView / UpdatesView / NetImage / nav
    cpp/enhance.cpp              NAPI 原生图像处理（Lanczos3 / Catmull-Rom / 导向滤波 / 面积降采样）
tools/
  run_tests.mjs                  把 ets/core、ets/sources 复制到 tools/.build 并运行 tests/*.test.ts
  tests/                         8 个测试文件，含真实仓库索引 fixture
  fixtures/                      keiyoushi.index.pb（真实）+ copymanga-copy20.index.min.json（真实）
  typecheck/                     服务层 TypeScript 静态检查（带 @kit 桩，npm ci && npm run check）
  upstream_sync.mjs              上游版本检测 / 版本号 bump / 移植清单 / Release 说明生成
  upstream_map.json              上游路径 → 鸿蒙模块映射（决定移植清单内容）
  sign_hap.sh                    HAP 签名脚本（读取 HAP_SIGN_* 环境变量）
upstream.lock.json               已同步的上游版本、commit 与对应鸿蒙版本
docs/
  publish-and-build.md           发布到 GitHub / 签名 / 拿 HAP / 上游持续同步（操作手册）
  upstream-changes.md            每次上游更新自动追加的变更与待移植清单
  feature-matrix.md              功能对照表（✅/🟡/❌ 如实标注）
  extension-compat.md            扩展兼容方案
  mhsr-rules.md                  MHSR 规则包格式
ref/                             Android 端参考源码（.gitignore 排除，不入库）
```

## 快速开始

### 1. 本地校验（无需鸿蒙 SDK，当前环境即可运行）

```bash
node tools/run_tests.mjs                          # 8 个测试文件全部 PASS
node tools/upstream_sync.mjs verify               # 版本号 / 锁文件 / version.ts 一致
cd tools/typecheck && npm ci && npm run check     # 服务层 .ts 静态检查（@kit 用桩）
```

- 单测覆盖：真实 keiyoushi `index.pb`（1743 扩展）与 copymanga `index.min.json`（5 扩展）、
  HTML/CSS、规则引擎、增强策略、同步冲突规则、拷贝漫画映射、文本/备份、上游同步工具。

### 2. 云端构建 HAP（已启用）

推送到 `main`（或 Actions → Build HAP → Run workflow）自动触发 `Build HAP`：
单测 / 类型检查 / 版本校验 → Command Line Tools 云编译 → 产出 `MihonSY-harmony-<版本>-release-unsigned.hap`
并发布到 **Releases**（实测首次约 3 分钟；SDK 缓存命中后约 1.5 分钟）。
在仓库 Secrets 配置 `HAP_SIGN_*` 后会自动产出**已签名**、可直接 `hdc install` 的 HAP。
签名材料获取与安装步骤见 **[docs/publish-and-build.md](docs/publish-and-build.md)**。

### 3. 本地构建 HAP（DevEco Studio）

用 **DevEco Studio 5.0+（API 12 / HarmonyOS NEXT）** 打开 `harmony/` 目录：

1. `File → Open` 选择 `harmony/`
2. 等待 ohpm 同步（只依赖本地 `libenhance` C++ 模块）
3. `File → Project Structure → Signing Configs` 勾选 Automatically generate signature
4. 连接真机（arm64-v8a）后 `Run entry`，或 `Build → Build Hap(s)`

命令行等价：

```bash
cd harmony
ohpm install --all
hvigorw assembleHap --mode module -p product=default -p buildMode=release --no-daemon
```

> 首次云端编译暴露的 4 处问题（`hvigorw -v` 工作目录、`NetImage` 的 `Length` 类型、`Index.tabIndex`
> 与内置属性同名、NAPI 模块需以 `libenhance.so` + `Index.d.ts` 形式声明）均已修复；当前 ArkTS 与
> `cpp/enhance.cpp` 在 CI 上零错误编译，本地 DevEco 为可选项。常见问题见发布手册 FAQ。

### 4. 发布与上游自动同步（已上线并实测）

仓库已发布在 <https://github.com/mengyvleihen/MihonSY-harmony>，当前 `1.4.0-harmony.3` 由发布构建产出。
`Upstream sync` 每天北京时间 06:17 检查 `ruzhe85/MihonSY`，发现新版本或新提交时自动：
更新版本号（`X.Y.Z-harmony.N`，同版本新提交则 `N+1`）→ 生成 `docs/upstream-changes.md` 新一节 →
跑单测 → 提交 `main` → 开/更新 `upstream-sync` issue（按领域列出待移植清单）→ 派发 Build HAP 出新包。

2026-12-23 已用“同版本新提交”场景做过端到端自检：同步机器人自动提交 `1.4.0-harmony.2`、
创建 issue #1 并派发构建，约 1.5 分钟后 Release `v1.4.0-harmony.2` 出炉。
**出包全自动；Kotlin→ArkTS 的语义移植仍需按 issue 清单人工完成**（映射表 `tools/upstream_map.json` 可扩充）。
详见 [docs/publish-and-build.md](docs/publish-and-build.md)。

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
- **上游 v1.4.0 对齐情况**：仅「阅读器画面滤镜（亮度 / 对比度 / 伽马 / 自定义屏幕亮度）」待移植，
  其余 7 条为 Android 端专属或鸿蒙端不适用，逐条结论见 [docs/upstream-changes.md](docs/upstream-changes.md)。
- **WebDAV 同步**：三条轻通道（进度 / 历史 / 书签）与 13 项全量同步，墓碑 + 账本、清除者胜读者、
  轻通道 200 条上限、412 乐观锁重试、7 个触发开关。同步文件为 JSON 信封 `mihonsy-harmony/1`
  （与 Android 端 protobuf 同步文件暂不互通）。

## 许可

Apache-2.0（`LICENSE` 为完整 Apache License 2.0 文本，版权与来源声明见 `NOTICE`），
遵循上游 MihonSY / TachiyomiSY 的许可与版权声明。
