# harmony/ — HarmonyOS NEXT 工程说明

用 DevEco Studio 26.0.0（HarmonyOS 7.0 / API 26）打开本目录；`compatibleSdkVersion` 为 `5.0.0(12)`，`targetSdkVersion` 为 `26.0.0`，`modelVersion` 为 `26.0.0`。bundleName `eu.kanade.mihonsy.harmony`（与 Android 版 `eu.kanade.mihonsy` 隔离，避免安装冲突），versionName `1.4.0-harmony.3`，versionCode `1140003`（版本号以 `upstream.lock.json` 为准，由 `tools/upstream_sync.mjs` 自动更新）。图标为上游 MihonSY 原版图标（`tools/gen_icon.py` 由 `tools/assets/mihon_sy_icon_512.png` 生成 216×216 满幅 PNG）。

## 模块与文件

```
AppScope/app.json5                     应用级配置与图标
build-profile.json5 / hvigorfile.ts    工程构建配置（compatible 5.0.0(12)，target 26.0.0 / HarmonyOS 7.0）
entry/build-profile.json5              entry 模块，externalNativeOptions 指向 cpp/CMakeLists.txt（arm64-v8a）
entry/oh-package.json5                 本地依赖 libenhance
entry/src/main/module.json5            EntryAbility、页面列表、INTERNET / GET_NETWORK_INFO 权限
entry/src/main/cpp/enhance.cpp         NAPI：resample(Lanczos3/Catmull-Rom)、denoise(guided filter)、areaDownscale
entry/src/main/cpp/types/libenhance/   NAPI 类型声明与 oh-package.json5
entry/src/main/ets/
  entryability/EntryAbility.ets        初始化上下文/偏好/数据库/内置仓库/拷贝来源；启动与回前台同步触发
  core/                                纯 TS 核心（无 @kit 依赖，Node 可单测）
  sources/                             OnlineSource 接口 + copymanga.ts 原生移植
  services/
    app_context.ts                     保存 UIAbilityContext，导出 filesDir/cacheDir
    prefs.ts                           @kit.ArkData preferences 封装（KEY 常量 + typed accessors）
    http_client.ts                     @kit.NetworkKit http 封装（字节/文本、gzip 自动解压、ETag）
    db.ts                              @kit.ArkData relationalStore（mihonsy.db），建表、迁移列、书架/章节/历史/书签/分类/仓库/扩展/账本/同步导入导出
    source_service.ts                  CopyMangaSource、RuleSource、规则包注册、runtimeKindFor
    repo_service.ts                    内置仓库初始化、索引刷新与缓存、扩展安装/卸载、可用来源
    library_service.ts                 来源解析、打开漫画、刷新详情章节、书库更新、进度保存、上下章
    sync_service.ts                    WebDAV 全量信封 + 三轻通道、触发调度、WebDAV 传输
    enhance_service.ts                 ImageKit 解码 + enhance_policy + libenhance 调用
    page_service.ts                    页列表缓存、图片字节（离线→缓存→网络）、章节下载
    backup_service.ts                  JSON 备份/恢复、CSV 导出
  components/
    NetImage.ets                       带 Referer 的远程图片（PixelMap 内存缓存）
    LibraryView.ets                    书架网格 / 分类 / 筛选排序 / 书签页签
    HistoryView.ets                    历史（进度文案、删除、清空写墓碑）
    UpdatesView.ets                    检查更新
    nav.ts                             页面路由与参数读取
  pages/                               Index Browse Manga Reader Extensions History Updates Settings Sync Enhancement
```

## 数据流

- **来源**：`library_service.resolveSourceRef(sourceId)` 在已安装扩展的 `sourcesJson` 中反查包名 → `source_service.getSource(pkg, sourceId)` 按 `runtimeKindFor` 返回 `CopyMangaSource` / `RuleSource` / null。
- **打开漫画**：`openManga(item, favorite, force)` 写 `manga` 行 → 拉详情与章节 → `replaceChapters` 保留本地阅读状态。
- **阅读**：`ReaderPage` 读取章节页列表（`page_service.getChapterPages`，带缓存）→ 解码首图确定条漫 → `enhance_service.enhancePage` 在解码后用真实尺寸执行 `selectEnhancePlan` → 结果 PixelMap 直接给 `Image`。进度写入 `saveProgress`（含历史），到末页自动标记已读。
- **同步**：`sync_service` 以 `core/sync_core.ts` 的合并规则读写 WebDAV 上的 4 个 JSON 文件；书签账本在成功推送后写 `sync_ledger` 表；历史清空时间存于偏好 `history_cleared_at`。
- **增强策略**：`selectEnhancePlan` 决定 pass / denoise / resample / ai 及跳过原因；AI 模式无 ncnn 运行时，`enhance_service` 以 Lanczos3 2x 兜底并置 `aiFallback`。

## 云端构建与发布

- `.github/workflows/build.yml`：单测 + 类型检查 + 用 Command Line Tools 云编译 release HAP（arm64-v8a）+ 可选签名 + GitHub Release。
- `.github/workflows/upstream-sync.yml`：每天检查上游 `ruzhe85/MihonSY`，自动 bump 版本、生成 `docs/upstream-changes.md` 与移植 issue 并派发构建。
- 签名材料与 Secrets 名称、安装步骤见仓库根目录 `docs/publish-and-build.md`。
- 本机校验：`node tools/run_tests.mjs`、`node tools/upstream_sync.mjs verify`、`cd tools/typecheck && npm ci && npm run check`。

## 已知限制（首次真机编译时请留意）

1. `.ets` 与 `cpp/` 已在 GitHub Actions（Command Line Tools 26.0.1.450 + API 26 / HarmonyOS 7.0）上编译，产出 release HAP（含 `libs/arm64-v8a/libenhance.so` 与 `ets/modules.abc`），并由 `tools/verify_hap.mjs` 校验包名、版本、目标 API 与页面完整性；首次云端构建修复的问题见 `docs/publish-and-build.md` 的 FAQ。本地 DevEco 打开时如遇签名/预览差异，以云端构建日志为准。
2. `EntryAbility.onWindowStageCreate` 中数据库初始化是异步的，首屏若立即查询需要依赖 `Index.onPageShow` 重新加载（已这样处理）。
3. 图片解码使用 `image.createImageSource(ArrayBuffer)`、`readPixelsToBuffer`、`createPixelMapSync`，需要 API 12 的 ImageKit；若 SDK 版本差异导致签名不同，按提示调整。
4. WebDAV 密码保存在应用沙箱 Preferences 中（明文，仅本机可读）；生产使用建议改为 Asset Store Kit 或加密存储。
5. 仅浅色主题；`Slider` 的滚动动画时长目前只保存不驱动滚动。

## 调试

- 单元测试（Node）：仓库根目录 `node tools/run_tests.mjs`（8 个测试文件）。
- 服务层类型检查：`cd tools/typecheck && npm ci && npm run check`。
- 上游同步：`node tools/upstream_sync.mjs check|apply|verify|notes`。
- 日志：`hilog`；同步失败信息显示在「同步设置」页的状态文本。
