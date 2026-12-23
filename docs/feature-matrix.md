# MihonSY 功能对照表（Android → HarmonyOS NEXT）

状态图例：✅ 已实现（有单测或明确代码路径）· 🟡 部分实现（有明确缺口）· ❌ 未实现（如实标注）

## 1. 扩展仓库与插件

| 功能 | 状态 | 说明 |
| --- | --- | --- |
| keiyoushi `repo/index.pb`（gzip + protobuf） | ✅ | 纯 TS INFLATE + protobuf reader；真实索引 fixture 断言 1743 个扩展、包装消息 `101 → {1: repeated Extension}`、source id 64 位转十进制、nsfw 1/2/3 |
| copymanga-copy20 `repo/index.min.json` | ✅ | 经典 JSON 数组，5 个扩展（copymanga / vomicmh / baozimanhuaplus / manwayuplus / hipmh），相对 `apk` 解析为 raw URL |
| 仓库刷新、索引缓存（增量单行存储） | ✅ | `repo_service.refreshRepo` / `loadRepoIndex`，`extension_index_cache` 表 |
| 语言 / 内容分级过滤 | ✅ | `extensionAllowed` + `queryExtensions`；UI 语言循环、内容分级 1/2/3 |
| 扩展安装 / 卸载 | ✅ | 下载 APK 到 `filesDir/extensions/<pkg>-<version>.apk`，登记 `extension` 表与 `sourcesJson` |
| 扩展更新检测 | 🟡 | 列表对比已安装 code/version 与仓库最新版本；无一键批量更新队列 |
| 自定义仓库添加 | 🟡 | `db.upsertRepo` / `repo_service.refreshRepo` 已支持任意 index.pb / index.min.json，UI 暂未提供添加入口（内置两条仓库已自动登记） |
| Android APK 扩展直接运行 | ❌ | 纯血鸿蒙无 ART/Dalvik；APK 仅归档并登记来源。替代路径：原生移植 + MHSR 规则 + 预留 JVM 宿主（见 `extension-compat.md`） |
| 拷贝漫画（copymanga-copy20 1.6.90 原生移植） | ✅ | 热门 / 最新（update、new_books 两种）/ 搜索 / 排行 / 收藏 / 详情 / 分组章节分页（100/页）/ 图片分辨率替换 / `chapter2` 重写 / HotManga 线路 / 5 类筛选器；有单测 |
| MHSR 规则运行时 | ✅ | `core/rule_engine.ts`：CSS/JSON/regex/const 表达式、变换管道、列表/详情/章节/页面映射、请求规划与校验；有单测（规则包模板见 `mhsr-rules.md`） |
| 规则包示例库 | ❌ | 只提供格式与模板；未批量编写各站点的规则包 |

## 2. 书架与阅读管理

| 功能 | 状态 | 说明 |
| --- | --- | --- |
| 书架网格、分类筛选、筛选器（全部/未读/已读完/已开始）、排序（最近阅读/标题/加入时间/最近更新） | ✅ | `LibraryView` + `db.listLibrary` |
| 分类管理（新建/重命名/排序/拖拽） | 🟡 | 分类表与同步并集、按名建类已有；无分类管理界面 |
| 漫画详情与章节列表 | ✅ | 封面、作者、状态、简介、章节已读/进度/书签/离线标记 |
| 章节操作 | ✅ | 长按：标已读/未读、章节书签、离线下载/删除 |
| 全部已读 / 全部未读 | ✅ | `db.markChaptersRead` |
| 书库批量更新 | ✅ | 更新页逐个刷新并统计新增章节 |
| 历史记录 | ✅ | 显示「已读 X / Y · Z%」与相对时间，单条移除、清空（写墓碑同步标记） |
| 书签页签 | ✅ | 书架内「书签(n)」切换；页码书签可跳转、删除；设置里可关闭页签 |
| 离线下载 | ✅ | 章节级下载到 `filesDir/downloads`，阅读时优先离线文件；无下载队列管理页 |
| 本地漫画（CBZ/文件夹） | ❌ | 未实现 |
| 从 Android 客户端迁移本地数据 | ❌ | 可通过 WebDAV 同步（JSON 格式）或 JSON 备份迁移；`*.tachibk` 不支持 |

## 3. 阅读器与 SY 增强

| 功能 | 状态 | 说明 |
| --- | --- | --- |
| 分页阅读（LTR / RTL） | ✅ | 点击左右区域翻页；每书 `viewerFlags` 覆盖 |
| 条漫 / 纵向连续阅读 | ✅ | 虚拟化 List 按需解码，离屏页回收 |
| 自动条漫判定 | ✅ | 标签 + 首图高宽比 > 2.5 + 按书粘住 + 复审拒绝 → 图文混排回退（`decideWebtoon` / `confirmSticky` / `STICKY_REJECTED`），单测覆盖 |
| Lanczos3 / Catmull-Rom 插值（1.5x / 2x / 2.5x / 3x） | ✅ | `libenhance.resample`（NAPI C++ 可分离卷积，逐通道 4 通道处理，中间缓冲受控） |
| 独立降噪（导向滤波，与增强解耦） | ✅ | `libenhance.denoise`（主色导向 + 前缀和盒滤波），6MP 以上跳过 |
| 增强角标 | ✅ | 「引擎 · 耗时ms · 宽×高」或「跳过」，可选开关 |
| 36MP 输出上限 | ✅ | `selectEnhancePlan` 超限直接跳过并给原因 |
| AI 超分（ncnn / Vulkan / QNN） | ❌ | 纯血鸿蒙无 ncnn 运行时；选择 AI 模式时以 Lanczos3 2x 兼容兜底并标注 `aiFallback`，角标显示「AI超分→Lanczos3」 |
| 条漫点击滚动距离（半屏 / 3/4 屏 / 全屏） | ✅ | `tapScrollDistance`，上下区域区分上滚/下滚 |
| 滚动动画 0–1000 ms | 🟡 | 设置项存储与 clamp 已实现；列表滚动当前使用系统默认动画，时长尚未接入 `scrollBy` 动画参数 |
| 原始分辨率（条漫 1:1 像素） | ✅ | 页面按像素宽高计算显示高度，不做额外压缩（默认开启） |
| 预载（页/屏）与下一话首屏预载 | ✅ | `planPreload` / `shouldPreloadNextChapter`；下一话只预取页列表与首图 |
| 阅读器画面滤镜（亮度 / 对比度 / 伽马 / 自定义屏幕亮度） | ❌ | 上游 v1.4.0 新增，鸿蒙阅读器尚未移植（见 `upstream-changes.md`） |
| 深度裁边、双页、手势缩放、阅读菜单 | ❌ | 未实现 |
| 章节切换与进度保存 | ✅ | 顶部上一话/下一话、恢复上次页码、到末页自动标记已读 |

## 4. 同步（WebDAV）

| 功能 | 状态 | 说明 |
| --- | --- | --- |
| 13 项全量同步选择 | ✅ | `SYNC_SECTIONS`；书架类取并集，其余按本机勾选决定是否采用远端 |
| 全量同步信封 | ✅ | `MihonSY_sync.json`，`mihonsy-harmony/1` JSON（书架、章节与阅读状态、分类、历史、书签、增强/条漫/内容设置） |
| 三条实时轻通道 | ✅ | `MihonSY_progress.json` / `MihonSY_history.json` / `MihonSY_bookmarks.json`，上限 200 |
| 进度冲突：最新写入胜出，平局已完成优先 | ✅ | `mergeProgressEntry` + `upsertProgress` |
| 历史冲突：清除者胜读者 | ✅ | 毫秒阅读时间 vs 秒清空时间，`mergeHistoryEntry` |
| 页书签墓碑 + 账本 | ✅ | `mergeBookmarks` / `asBookmarkTombstone` / `nextClock`；本地/远端缺失且账本有记录 → 墓碑；删除后重建视为新书签 |
| 412 乐观锁重试 | ✅ | 读取 ETag → `If-Match` / `If-None-Match: *` → 412 重读重合并，最多 3 次 |
| 触发开关（7 项） | ✅ | 打开/退出章节、打开书架、启动、回前台 + 是否全量；`EntryAbility` 已接启动与回前台，阅读页接打开/退出/书签，书架页接打开 |
| Android ↔ Harmony 跨端同步 | ❌ | Android 端为 `MihonSY_sync.proto.gz` protobuf；当前 JSON 信封仅 Harmony 端互通，protobuf 互转为后续任务 |
| Komga 逐本同步 | ❌ | 未实现 |

## 5. 备份、设置与其他

| 功能 | 状态 | 说明 |
| --- | --- | --- |
| JSON 备份 / 恢复 | ✅ | `backup_service`：书架、章节状态、历史、书签、设置；沙箱 `files/backups` |
| 书架 CSV 导出 | ✅ | RFC 4180 转义 |
| `.tachibk` 导入导出 | ❌ | 解析时给出明确提示 |
| 图像增强 / 条漫设置页 | ✅ | 模式、倍率、降噪、角标、点击距离、动画时长、比例判定、预载页/屏、下一话预载、原始分辨率 |
| 内容分级、书签页签开关 | ✅ | 设置页 |
| 拷贝漫画设置（API/Web 域名、分辨率、最新数据源） | ✅ | 设置页，立即生效（来源每次调用读取偏好） |
| 主题（深色模式） | ❌ | 仅浅色主题 |
| 定时更新 / 后台任务 | ❌ | 仅手动与启动/回前台同步触发 |
| 追踪（MAL/AniList/Bangumi） | ❌ | 未实现 |
| 跨设备/账户登录 | ❌ | 纯本地 + WebDAV |

## 6. 测试覆盖

`node tools/run_tests.mjs` → 8 个测试文件全部通过：

- `extension_index.test.ts`：真实 keiyoushi `index.pb`（1743 扩展）与 copymanga `index.min.json`（5 扩展）
- `html_dom.test.ts`：容错 HTML 解析、实体解码、CSS 选择器子集与属性操作符
- `rule_engine.test.ts`：表达式、模板、列表/详情/章节/页面映射、规则包校验
- `enhance_policy.test.ts`：增强策略、上限、降噪参数、条漫判定/粘性/复审、点击滚动、预载
- `sync_core.test.ts`：账本/墓碑、书签/进度/历史合并、分节位编码、触发器、WebDAV 辅助
- `copymanga.test.ts`：拷贝漫画 URL、请求头、映射与分页
- `text_backup.test.ts`：URL/章节号/自然排序/进度文案/日期、备份与 CSV
- `upstream_sync.test.ts`：上游版本解析、鸿蒙版本号映射、更新日志摘录、改动文件分类、同步计划、版本常量生成

另有两项不依赖鸿蒙 SDK 的静态门禁，已接入 CI：

- `node tools/upstream_sync.mjs verify`：`app.json5` / `oh-package.json5` / `core/version.ts` / `upstream.lock.json` 版本一致。
- `cd tools/typecheck && npm ci && npm run check`：用 `@kit` 模块桩对 `services/*.ts`、`components/nav.ts` 做 `tsc` 类型检查（0 错误）。

未覆盖（需真机/IDE）：`services/*` 的 ArkTS-RDB/HTTP/文件实现运行时行为、全部 `.ets` 页面在 HarmonyOS 7 真机上的表现。`cpp/enhance.cpp` 编译与工作流已由云端 CI 实跑覆盖（2026-12-23，CLT 26.0.1.450）。

## 7. 构建、发布与上游同步

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| GitHub Actions 云编译 HAP | ✅（已实跑，2026-12-23） | `.github/workflows/build.yml`：单测/类型检查 → CLT 26.0.1.450（HarmonyOS 7.0 / API 26）+ JDK 21 编译 → `tools/verify_hap.mjs` 产物校验 → 可选签名 → Release；已产出 `v1.4.0-harmony.1/2/3`，`harmony.3` 为 `targetAPIVersion 260000026`、`bundleName eu.kanade.mihonsy.harmony`（1.80 MB，10 个页面全部编译） |
| 应用图标 | ✅ | 使用上游 MihonSY 原版图标 `app/src/main/ic_launcher-web.png`，`tools/gen_icon.py` 生成 216×216 满幅 PNG（AppScope 与 entry 两份） |
| 真机安装冲突修复 | ✅（配置侧） | `9568276 install already exist`：`harmony.3` 起包名改为 `eu.kanade.mihonsy.harmony`，与设备上旧 `eu.kanade.mihonsy` 共存；真机安装仍需签名 |
| HAP 签名脚本 | 🟡（脚本就绪，未用真实 AGC 材料实跑） | `tools/sign_hap.sh` + 6 个 `HAP_SIGN_*` Secrets；`hap-sign-tool.jar sign-app`；需华为开发者账号材料 |
| 上游版本自动跟踪 | ✅（已端到端实跑，2026-12-23） | `.github/workflows/upstream-sync.yml` + `tools/upstream_sync.mjs`；每日 06:17（北京时间）检查，自动 bump `X.Y.Z-harmony.N`；已实测自动提交 `1.4.0-harmony.2`、issue #1 与自动派发构建 |
| 移植清单自动生成 | ✅ | `tools/upstream_map.json` 把上游改动路径映射到鸿蒙模块；输出 `docs/upstream-changes.md`、`tmp/porting_issue.md` 与 issue |
| 上游更新自动出包 | ✅（已实跑） | sync 推送后 `gh workflow run build.yml`（因 GITHUB_TOKEN 推送不触发 push 工作流），产出并更新 Release `v<版本>`；实测派发后约 1.5 分钟出包 |
| 语义自动移植（Kotlin→ArkTS） | ❌ | 人工按 issue 清单完成；纯逻辑先写 `core/*.ts` + 单测 |
| 上架用 `.app` 包 | 🟡 | 文档给出 `assembleApp` 思路，CI 默认只构建 HAP |
