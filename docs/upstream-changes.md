# 上游 MihonSY 变化与鸿蒙移植清单

> 本文件由 `node tools/upstream_sync.mjs apply` 自动追加，每次上游 `ruzhe85/MihonSY` 出现新版本
> 或新提交时生成一节。**版本号由脚本自动更新并自动出 HAP；表中列出的“待核对/待移植”模块
> 仍需人工确认并按需移植到 ArkTS**，完成后可在对应条目前打勾。

## 1.5.0-harmony.1（上游 v1.5.0 / code 14）

- 同步时间：2027-01-01T02:50:14.865Z
- 上游提交：`de14d9dce6` → `068412391f`
- 鸿蒙版本：`1.5.0-harmony.1`（versionCode 1150001）

### 上游更新日志摘录

## v1.5.0 (MihonSY)

### 新增
- **MTK图像增强**：现在联发科可以使用NPU超分，感谢Github@AngusHong的测试反馈 [**模型包**](https://github.com/ruzhe85/Komiho/releases/download/qnn-model/komiho-model-mediatek.apk) [**支持机型说明**](https://github.com/ruzhe85/Komiho/releases#release-qnn-model)
- **归档目录跳转**：多目录 CBZ / ZIP 章节在章节弹窗中新增「文件夹 / 章节」标签，可直接按目录跳页。

### 优化
- **高通NPU增强**：新增支持高通骁龙8EE6/8E6 [[V85模型包]](https://github.com/ruzhe85/Komiho/releases/download/qnn-model/komiho-model-v85.apk)
- **阅读器状态栏**：原「显示页码」升级为「显示状态栏」，可自选页码 / 电量 / 时间、显示顺序与位置（左下 / 居中 / 右下）。

### 修复
- **跨页自动放大误判**：跨页宽高比区间收紧为 1.4~1.55，16:9 / 16:10 单页横图不再被误放大裁切。
- **上游同步修复**：同步 mihon / SY 的追踪、备份、下载与扩展安装修复，加固页预览兼容，并补充 CBZ 创建失败提示。
  
### SP
- **Windows实时超分漫画阅读软件**：[NeeView+](https://github.com/ruzhe85/NeeView-Plus/releases)已经发布，4K屏看漫画不烧心

### 变更文件与待核对模块

| 移植领域 | 上游改动文件数 | 鸿蒙对应模块 | 状态 |
| --- | --- | --- | --- |
| 应用外壳 / 导航 / 构建配置 | 1 | `ets/entryability/EntryAbility.ets`<br>`ets/pages/Index.ets`<br>`ets/components/nav.ts`<br>`module.json5`<br>`harmony/build-profile.json5` | [ ] 待核对/移植 |
| 文档/资源/CI（无需移植） | 5 | — | 自动忽略 |

<details><summary>上游改动文件明细</summary>

**应用外壳 / 导航 / 构建配置**

- `app/build.gradle.kts` (修改, +2 -2)

</details>

## 1.4.0-harmony.7（上游 v1.4.0 / code 13）

- 同步时间：2026-12-30T02:46:27.490Z
- 上游提交：`82fb1f29a0` → `de14d9dce6`
- 鸿蒙版本：`1.4.0-harmony.7`（versionCode 1140007）

### 上游更新日志摘录

## v1.4.0 (MihonSY)

### 新增

- **图像亮度 / 对比度 / 伽马调节**：阅读器滤镜新增亮度、对比度、伽马与自定义屏幕亮度调节。
- **QNN 功耗档**：NPU 图像增强新增 QNN 功耗模式（性能 / 平衡）。

### 优化

- **ZIP 中央目录索引**：CBZ / ZIP 章节建立中央目录索引，打开与跳页定位更快。
- **备份互通**：补全备份 protobuf 默认值字段，SY 与 Mihon 互刷恢复不再丢设置。
- **页面预览缓存**：改用稳定缓存 key，E-Hentai / nhentai 缩略图不再因临时链接频繁失效或互相覆盖。

### 修复

- **双页拆分跨章节错位**：Pager 插入页按章节归属，不再串章错页。
- **条漫关闭后延迟点击崩溃**：残留的单击回调不再触发布局。
- **scanlator 过滤找不到章节**：当前章节被扫描组过滤时自动回退，不再崩溃。
- **页码滑块抖动**：页码位数变化时滑块位置不再跳动。
- **MangaDex 登录**：登录与登出请求带上改写后的 User-Agent。
- **网络日志脱敏**：调试日志中的 Authorization / Auth 请求头自动打码。
- **同名源下载目录归属**：占位源与已安装源同名时，已下载章节不再被误判为未下载或重复下载。

### 变更文件与待核对模块

| 移植领域 | 上游改动文件数 | 鸿蒙对应模块 | 状态 |
| --- | --- | --- | --- |
| 图像增强 / 条漫 / 阅读器 | 1 | `ets/core/enhance_policy.ts`<br>`ets/core/models.ts`<br>`ets/services/enhance_service.ts`<br>`ets/pages/ReaderPage.ets`<br>`ets/pages/EnhancementPage.ets`<br>`cpp/enhance.cpp` | [ ] 待核对/移植 |
| 其他（未映射，需人工判断） | 1 | — | [ ] 待核对/移植 |

<details><summary>上游改动文件明细</summary>

**图像增强 / 条漫 / 阅读器**

- `app/src/main/java/eu/kanade/presentation/reader/settings/ImageEnhancementSection.kt` (修改, +82 -10)

**其他（未映射，需人工判断）**

- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/Waifu2x.kt` (修改, +23 -0)

</details>

## 1.4.0-harmony.6（上游 v1.4.0 / code 13）

- 同步时间：2026-12-29T04:14:39.710Z
- 上游提交：`80781198d3` → `82fb1f29a0`
- 鸿蒙版本：`1.4.0-harmony.6`（versionCode 1140006）

### 上游更新日志摘录

## v1.4.0 (MihonSY)

### 新增

- **图像亮度 / 对比度 / 伽马调节**：阅读器滤镜新增亮度、对比度、伽马与自定义屏幕亮度调节。
- **QNN 功耗档**：NPU 图像增强新增 QNN 功耗模式（性能 / 平衡）。

### 优化

- **ZIP 中央目录索引**：CBZ / ZIP 章节建立中央目录索引，打开与跳页定位更快。
- **备份互通**：补全备份 protobuf 默认值字段，SY 与 Mihon 互刷恢复不再丢设置。
- **页面预览缓存**：改用稳定缓存 key，E-Hentai / nhentai 缩略图不再因临时链接频繁失效或互相覆盖。

### 修复

- **双页拆分跨章节错位**：Pager 插入页按章节归属，不再串章错页。
- **条漫关闭后延迟点击崩溃**：残留的单击回调不再触发布局。
- **scanlator 过滤找不到章节**：当前章节被扫描组过滤时自动回退，不再崩溃。
- **页码滑块抖动**：页码位数变化时滑块位置不再跳动。
- **MangaDex 登录**：登录与登出请求带上改写后的 User-Agent。
- **网络日志脱敏**：调试日志中的 Authorization / Auth 请求头自动打码。
- **同名源下载目录归属**：占位源与已安装源同名时，已下载章节不再被误判为未下载或重复下载。

### 变更文件与待核对模块

| 移植领域 | 上游改动文件数 | 鸿蒙对应模块 | 状态 |
| --- | --- | --- | --- |
| 其他（未映射，需人工判断） | 3 | — | [ ] 待核对/移植 |
| 图像增强 / 条漫 / 阅读器 | 3 | `ets/core/enhance_policy.ts`<br>`ets/core/models.ts`<br>`ets/services/enhance_service.ts`<br>`ets/pages/ReaderPage.ets`<br>`ets/pages/EnhancementPage.ets`<br>`cpp/enhance.cpp` | [ ] 待核对/移植 |

<details><summary>上游改动文件明细</summary>

**其他（未映射，需人工判断）**

- `app/src/main/cpp/litert_backend.cpp` (修改, +6 -9)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/LiteRtNative.kt` (修改, +9 -9)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/Waifu2x.kt` (修改, +71 -184)

**图像增强 / 条漫 / 阅读器**

- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/viewer/ReaderPageImageView.kt` (修改, +11 -0)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/viewer/webtoon/WebtoonConfig.kt` (修改, +8 -2)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/viewer/webtoon/WebtoonPageHolder.kt` (修改, +21 -3)

</details>

## 1.4.0-harmony.5（上游 v1.4.0 / code 13）

- 同步时间：2026-12-28T02:12:59.559Z
- 上游提交：`522a10a516` → `80781198d3`
- 鸿蒙版本：`1.4.0-harmony.5`（versionCode 1140005）

### 上游更新日志摘录

## v1.4.0 (MihonSY)

### 新增

- **图像亮度 / 对比度 / 伽马调节**：阅读器滤镜新增亮度、对比度、伽马与自定义屏幕亮度调节。
- **QNN 功耗档**：NPU 图像增强新增 QNN 功耗模式（性能 / 平衡）。

### 优化

- **ZIP 中央目录索引**：CBZ / ZIP 章节建立中央目录索引，打开与跳页定位更快。
- **备份互通**：补全备份 protobuf 默认值字段，SY 与 Mihon 互刷恢复不再丢设置。
- **页面预览缓存**：改用稳定缓存 key，E-Hentai / nhentai 缩略图不再因临时链接频繁失效或互相覆盖。

### 修复

- **双页拆分跨章节错位**：Pager 插入页按章节归属，不再串章错页。
- **条漫关闭后延迟点击崩溃**：残留的单击回调不再触发布局。
- **scanlator 过滤找不到章节**：当前章节被扫描组过滤时自动回退，不再崩溃。
- **页码滑块抖动**：页码位数变化时滑块位置不再跳动。
- **MangaDex 登录**：登录与登出请求带上改写后的 User-Agent。
- **网络日志脱敏**：调试日志中的 Authorization / Auth 请求头自动打码。
- **同名源下载目录归属**：占位源与已安装源同名时，已下载章节不再被误判为未下载或重复下载。

### 变更文件与待核对模块

| 移植领域 | 上游改动文件数 | 鸿蒙对应模块 | 状态 |
| --- | --- | --- | --- |
| 应用外壳 / 导航 / 构建配置 | 1 | `ets/entryability/EntryAbility.ets`<br>`ets/pages/Index.ets`<br>`ets/components/nav.ts`<br>`module.json5`<br>`harmony/build-profile.json5` | [ ] 待核对/移植 |
| 其他（未映射，需人工判断） | 54 | — | [ ] 待核对/移植 |
| 设置 / 偏好 | 2 | `ets/services/prefs.ts`<br>`ets/pages/SettingsPage.ets`<br>`ets/core/models.ts` | [ ] 待核对/移植 |
| 图像增强 / 条漫 / 阅读器 | 12 | `ets/core/enhance_policy.ts`<br>`ets/core/models.ts`<br>`ets/services/enhance_service.ts`<br>`ets/pages/ReaderPage.ets`<br>`ets/pages/EnhancementPage.ets`<br>`cpp/enhance.cpp` | [ ] 待核对/移植 |
| 备份 / 恢复 | 2 | `ets/core/backup_core.ts`<br>`ets/services/backup_service.ts` | [ ] 待核对/移植 |
| 书架 / 章节 / 历史 / 下载 | 1 | `ets/services/library_service.ts`<br>`ets/services/page_service.ts`<br>`ets/components/LibraryView.ets`<br>`ets/components/HistoryView.ets`<br>`ets/components/UpdatesView.ets`<br>`ets/pages/MangaPage.ets` | [ ] 待核对/移植 |
| 扩展 / 来源 / 仓库 | 3 | `ets/core/extension_index.ts`<br>`ets/core/rule_engine.ts`<br>`ets/services/repo_service.ts`<br>`ets/services/source_service.ts`<br>`ets/pages/ExtensionsPage.ets` | [ ] 待核对/移植 |
| 文档/资源/CI（无需移植） | 5 | — | 自动忽略 |

<details><summary>上游改动文件明细</summary>

**应用外壳 / 导航 / 构建配置**

- `app/build.gradle.kts` (修改, +5 -0)

**其他（未映射，需人工判断）**

- `app/proguard-rules.pro` (修改, +4 -0)
- `app/src/main/cpp/CMakeLists.txt` (修改, +24 -0)
- `app/src/main/cpp/include/QNN/HTP/QnnHtpCommon.h` (修改, +8 -0)
- `app/src/main/cpp/include/QNN/HTP/QnnHtpDevice.h` (修改, +1 -0)
- `app/src/main/cpp/include/QNN/QnnTypes.h` (修改, +1 -0)
- `app/src/main/cpp/litert_api.h` (新增, +216 -0)
- `app/src/main/cpp/litert_backend.cpp` (新增, +936 -0)
- `app/src/main/cpp/litert_backend.h` (新增, +89 -0)
- `app/src/main/cpp/litert_jni.cpp` (新增, +334 -0)
- `app/src/main/java/eu/kanade/domain/track/interactor/SyncChapterProgressWithTrack.kt` (修改, +5 -3)
- `app/src/main/java/eu/kanade/domain/track/interactor/TrackChapter.kt` (修改, +4 -2)
- `app/src/main/java/eu/kanade/presentation/webview/WebViewScreenContent.kt` (修改, +5 -1)
- `app/src/main/java/eu/kanade/tachiyomi/App.kt` (修改, +10 -0)
- `app/src/main/java/eu/kanade/tachiyomi/data/coil/TachiyomiImageDecoder.kt` (修改, +6 -8)
- `app/src/main/java/eu/kanade/tachiyomi/data/track/kavita/Kavita.kt` (修改, +6 -4)
- `app/src/main/java/eu/kanade/tachiyomi/data/track/kavita/KavitaInterceptor.kt` (修改, +6 -5)
- `app/src/main/java/eu/kanade/tachiyomi/data/track/mangaupdates/MangaUpdatesApi.kt` (修改, +1 -1)
- `app/src/main/java/eu/kanade/tachiyomi/data/track/mangaupdates/dto/MUListItem.kt` (修改, +6 -1)
- `app/src/main/java/eu/kanade/tachiyomi/data/track/shikimori/Shikimori.kt` (修改, +3 -0)
- `app/src/main/java/eu/kanade/tachiyomi/data/track/shikimori/dto/SMOAuth.kt` (修改, +3 -1)
- `app/src/main/java/eu/kanade/tachiyomi/diagnostic/DiagLog.kt` (新增, +37 -0)
- `app/src/main/java/eu/kanade/tachiyomi/diagnostic/DiagnosticLogBuffer.kt` (新增, +230 -0)
- `app/src/main/java/eu/kanade/tachiyomi/diagnostic/ProcessExitDiagnostics.kt` (新增, +279 -0)
- `app/src/main/java/eu/kanade/tachiyomi/source/online/all/EHentai.kt` (修改, +59 -49)
- `app/src/main/java/eu/kanade/tachiyomi/source/online/all/Lanraragi.kt` (修改, +55 -20)
- `app/src/main/java/eu/kanade/tachiyomi/ui/browse/source/globalsearch/SearchScreenModel.kt` (修改, +8 -2)
- `app/src/main/java/eu/kanade/tachiyomi/util/CrashLogUtil.kt` (修改, +7 -0)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/LiteRtNative.kt` (新增, +232 -0)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/LiteRtSelfTestActivity.kt` (新增, +443 -0)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/NpuModelPluginScanner.kt` (修改, +56 -4)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/UpscaleModelRegistry.kt` (修改, +4 -0)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/UpscaleModelSpec.kt` (修改, +24 -2)
- `app/src/main/java/eu/kanade/tachiyomi/util/waifu2x/Waifu2x.kt` (修改, +464 -51)
- `app/src/main/java/exh/eh/EHentaiUpdateHelper.kt` (修改, +86 -97)
- `app/src/main/java/exh/favorites/FavoritesSyncHelper.kt` (修改, +9 -4)
- `app/src/main/java/exh/md/network/MangaDexLoginHelper.kt` (修改, +1 -1)
- `app/src/main/java/exh/recs/batch/RecommendationSearchHelper.kt` (修改, +7 -2)
- `app/src/main/java/exh/uconfig/EHConfigurator.kt` (修改, +6 -4)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtp.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV69Skel.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV69Stub.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV73Skel.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV73Stub.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV75Skel.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV75Stub.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV79Skel.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV79Stub.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV81Skel.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV81Stub.so` (修改, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV85Skel.so` (新增, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnHtpV85Stub.so` (新增, +0 -0)
- `app/src/main/jniLibs/arm64-v8a/libQnnSystem.so` (修改, +0 -0)
- `core/common/src/main/kotlin/mihon/core/common/archive/ArchiveInputStream.kt` (修改, +1 -0)
- `presentation-core/src/main/java/tachiyomi/presentation/core/components/WheelPicker.kt` (修改, +5 -5)

**设置 / 偏好**

- `app/src/main/java/eu/kanade/presentation/more/settings/Preference.kt` (修改, +1 -1)
- `app/src/main/java/eu/kanade/presentation/more/settings/screen/SettingsReaderScreen.kt` (修改, +16 -12)

**图像增强 / 条漫 / 阅读器**

- `app/src/main/java/eu/kanade/presentation/reader/ChapterListDialog.kt` (修改, +125 -64)
- `app/src/main/java/eu/kanade/presentation/reader/ReaderPageIndicator.kt` (修改, +97 -3)
- `app/src/main/java/eu/kanade/presentation/reader/settings/GeneralSettingsPage.kt` (修改, +8 -6)
- `app/src/main/java/eu/kanade/presentation/reader/settings/ImageEnhancementSection.kt` (修改, +65 -6)
- `app/src/main/java/eu/kanade/presentation/reader/settings/ReaderStatusItemsChipRow.kt` (新增, +39 -0)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/ReaderActivity.kt` (修改, +89 -16)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/loader/ArchivePageLoader.kt` (修改, +63 -11)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/loader/ChapterLoader.kt` (修改, +1 -0)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/loader/PageLoader.kt` (修改, +12 -0)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/model/ReaderChapter.kt` (修改, +5 -0)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/setting/ReaderPreferences.kt` (修改, +26 -3)
- `app/src/main/java/eu/kanade/tachiyomi/ui/reader/viewer/ReaderPageImageView.kt` (修改, +10 -3)

**备份 / 恢复**

- `app/src/main/java/eu/kanade/tachiyomi/data/backup/BackupNotifier.kt` (修改, +1 -0)
- `app/src/main/java/eu/kanade/tachiyomi/data/backup/create/BackupCreator.kt` (修改, +3 -2)

**书架 / 章节 / 历史 / 下载**

- `app/src/main/java/eu/kanade/tachiyomi/data/download/Downloader.kt` (修改, +2 -1)

**扩展 / 来源 / 仓库**

- `app/src/main/java/eu/kanade/tachiyomi/extension/installer/PackageInstallerInstaller.kt` (修改, +8 -1)
- `source-api/consumer-proguard.pro` (修改, +4 -0)
- `source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/PagePreviewSource.kt` (修改, +3 -0)

</details>

## 1.4.0-harmony.2（上游 v1.4.0 / code 13）

- 同步时间：2026-12-23T15:36:29.465Z
- 上游提交：`522a10a516` → `522a10a516`
- 鸿蒙版本：`1.4.0-harmony.2`（versionCode 1140002）

### 上游更新日志摘录

## v1.4.0 (MihonSY)

### 新增

- **图像亮度 / 对比度 / 伽马调节**：阅读器滤镜新增亮度、对比度、伽马与自定义屏幕亮度调节。
- **QNN 功耗档**：NPU 图像增强新增 QNN 功耗模式（性能 / 平衡）。

### 优化

- **ZIP 中央目录索引**：CBZ / ZIP 章节建立中央目录索引，打开与跳页定位更快。
- **备份互通**：补全备份 protobuf 默认值字段，SY 与 Mihon 互刷恢复不再丢设置。
- **页面预览缓存**：改用稳定缓存 key，E-Hentai / nhentai 缩略图不再因临时链接频繁失效或互相覆盖。

### 修复

- **双页拆分跨章节错位**：Pager 插入页按章节归属，不再串章错页。
- **条漫关闭后延迟点击崩溃**：残留的单击回调不再触发布局。
- **scanlator 过滤找不到章节**：当前章节被扫描组过滤时自动回退，不再崩溃。
- **页码滑块抖动**：页码位数变化时滑块位置不再跳动。
- **MangaDex 登录**：登录与登出请求带上改写后的 User-Agent。
- **网络日志脱敏**：调试日志中的 Authorization / Auth 请求头自动打码。
- **同名源下载目录归属**：占位源与已安装源同名时，已下载章节不再被误判为未下载或重复下载。

> 首次同步或无法获取提交比较，未列出改动文件；请直接对照上游仓库与 `docs/feature-matrix.md` 核对。

## 1.4.0-harmony.1（上游 v1.4.0 / code 13）

- 同步时间：2026-12-23T15:05:00.000Z
- 上游提交：`522a10a516`
- 鸿蒙版本：`1.4.0-harmony.1`（versionCode 1140001）
- 说明：这是引入自动同步流水线时的基线。上一基线 1.2.1（上游 1.2.1 / code 11）到 1.4.0 的差异按 v1.4.0
  更新日志人工核对如下。

### 上游更新日志摘录（v1.4.0）

#### 新增

- **图像亮度 / 对比度 / 伽马调节**：阅读器滤镜新增亮度、对比度、伽马与自定义屏幕亮度调节。
- **QNN 功耗档**：NPU 图像增强新增 QNN 功耗模式（性能 / 平衡）。

#### 优化

- **ZIP 中央目录索引**：CBZ / ZIP 章节建立中央目录索引，打开与跳页定位更快。
- **备份互通**：补全备份 protobuf 默认值字段，SY 与 Mihon 互刷恢复不再丢设置。
- **页面预览缓存**：改用稳定缓存 key，E-Hentai / nhentai 缩略图不再因临时链接频繁失效或互相覆盖。

#### 修复

- **双页拆分跨章节错位**：Pager 插入页按章节归属，不再串章错页。
- **条漫关闭后延迟点击崩溃**：残留的单击回调不再触发布局。
- **scanlator 过滤找不到章节**：当前章节被扫描组过滤时自动回退，不再崩溃。

### 核对结论（v1.4.0）

| 上游条目 | 鸿蒙端结论 | 状态 |
| --- | --- | --- |
| 阅读器亮度 / 对比度 / 伽马 / 自定义屏幕亮度 | 鸿蒙阅读器尚无画面滤镜 | [ ] 待移植（`pages/ReaderPage.ets` + `services/prefs.ts`） |
| QNN 功耗档 | 纯血鸿蒙无 ncnn/QNN，AI 模式以 Lanczos3 2x 兜底 | 不适用 |
| ZIP 中央目录索引 | 鸿蒙端未实现本地 CBZ/ZIP 漫画 | 不适用 |
| 备份 protobuf 默认值 | 鸿蒙端为 JSON 备份，`.tachibk` 不支持 | 不适用 |
| 页面预览缓存 key | 鸿蒙端无列表缩略图预览缓存 | 不适用 |
| 双页拆分跨章节错位 | 鸿蒙端无双页模式 | 不适用 |
| 条漫延迟点击崩溃 | 鸿蒙条漫为 ArkUI List，与 Android WebtoonViewer 实现无关 | 不适用 |
| scanlator 过滤回退 | 鸿蒙端无 scanlator 过滤功能 | 不适用 |
