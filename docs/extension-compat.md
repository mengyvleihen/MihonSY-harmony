# 扩展兼容方案（Android APK → 纯血鸿蒙）

## 为什么不能直接运行 APK

Mihon 系扩展是 **Android APK / DEX**，运行在 ART 上，依赖 `tachiyomi.*` / `eu.kanade.tachiyomi.*` 的 JVM 接口与
OkHttp/JSoup 等库。HarmonyOS NEXT（纯血鸿蒙）不提供 ART/Dalvik 兼容层，也不允许安装 Android APK，
因此**无法直接执行**扩展代码。

社区已有的两条路线：

| 路线 | 做法 | 代价 |
| --- | --- | --- |
| 内嵌 JVM 宿主（如 JHenTai 的鸿蒙实验） | 在应用内打包 JVM + 扩展 API 桩 + 类加载器跑 DEX/JAR | 包体大、启动慢、NDK/JNI 桥接复杂，且扩展常依赖 Android Framework 类需要大量 shim |
| 声明式规则（如 Honya 的规则仓库） | 用 JSON 描述抓取与解析规则，由 ArkTS 运行时执行 | 每个站点需要写规则，复杂站点（登录、加密、WebView 交互）覆盖不了 |

本仓库同时准备了三层运行时，并在 UI 与文档中**如实标明每个来源的运行时状态**：

```
runtimeKindFor(pkg, sourceId) → 'native' | 'rule' | 'jvm'(预留) | 'unsupported'
```

- **native**：ArkTS 原生移植的扩展。当前已完整移植 **拷贝漫画（copymanga-copy20 1.6.90）**。
- **rule**：MHSR 规则包（见 `mhsr-rules.md`），通过 `registerRulePackage` 注册后即可在「浏览」中出现。
- **unsupported**：其余 Android APK 扩展。安装仍然会下载 APK 到 `filesDir/extensions/<pkg>-<version>.apk`
  并登记来源元数据（包名、版本、code、语言、分级、来源 id 列表、图标），以便：
  1. 书架/历史里的 `sourceId` 永远能追溯到来源（`resolveSourceRef` 反查扩展包名）；
  2. 未来启用 JVM 扩展宿主时，已安装的 APK 可以直接复用；
  3. 用户能明确看到「已安装 · 暂不可运行」，不会静默失败。

## 两个扩展仓库的索引格式

### keiyoushi/extensions — `repo/index.pb`

- 没有 `index.min.json`（请求返回 404），只有 gzip 压缩的 protobuf `index.pb`。
- 顶层消息：`1 name`, `2 shortName`, `3 fingerprint`, `4 contact{1 website, 2 discord}`, `5 iconUrl`,
  **`101` = 包装消息 `{ repeated Extension extensions = 1; }`**（不是把 Extension 直接放在 101）。
- `Extension`：`1 name` `2 pkg` `3 urls{1 apkUrl, 2 iconUrl, 501 jarUrl}` `4 extLibVersion` `5 code`
  `6 versionName` `7 nsfw(1 安全 / 2 混合 / 3 18+)` `8 repeated Source{1 id uint64, 2 name, 3 lang, 4 baseUrl}`。
- Source id 为随机 64 位整数，必须用 `(hi, lo)` 拼成十进制字符串（JS number 会丢精度）。
- 真实索引当前共 **1743** 个扩展，其中 `zh` 110 个（另有 `lang = "all"` 的扩展）。

实现：`core/inflate.ts`（纯 TS GZIP/INFLATE）→ `core/pb.ts`（wire 解析 + uint64 十进制）→
`core/extension_index.ts#parseKeiyoushiIndex`。fixture `tools/fixtures/keiyoushi.index.pb` 为真实数据。

### LittleSurvival/copymanga-copy20 — `repo/index.min.json`

- 该仓库的 `index.pb` 404，实际入口是经典 JSON 数组 `index.min.json`。
- 字段：`name, pkg, version, code, nsFW(0/1), extLibVersion, apk(相对仓库路径→raw URL), iconUrl, sources[{id, name, lang, baseUrl}]`。
- 当前 5 个扩展：
  | pkg | 名称 | version | 状态 |
  | --- | --- | --- | --- |
  | `eu.kanade.tachiyomi.extension.zh.copymanga` | 拷贝漫画 | 1.6.90 | **native 原生移植** |
  | `eu.kanade.tachiyomi.extension.zh.vomicmh` | vomic漫+ | 1.6.90 | 待规则或移植 |
  | `eu.kanade.tachiyomi.extension.zh.baozimanhuaplus` | 包子漫画+ | — | 待规则或移植 |
  | `eu.kanade.tachiyomi.extension.zh.manwayuplus` | 漫蛙2+ | — | 待规则或移植 |
  | `eu.kanade.tachiyomi.extension.zh.hipmh` | 嬉皮漫畫 | — | 待规则或移植 |

## 拷贝漫画原生移植（`sources/copymanga.ts`）

对照 copymanga-copy20 1.6.90（NanoSource，扩展 API 1.6）逐项移植：

- API `/api/v3`，域名候选 `api.mangacopy.com`（国际服）及各 HotManga 线路；默认 API `api.copy4000.com`、
  Web `www.copy5000.com`，可在设置页修改并立即生效。
- 公共请求头 `Version: 2026.08.21`、`Region: 0`、`Webp: 0`、`platform: 1`、`Origin` 等；图片请求头单独提供。
- 路径：热门 `/recs?pos=3200102`、最新（`latest_update`→`/update/newest`，`new_books`→`/comics?ordering=-datetime_updated`）、
  搜索 `/search/comic`、排行 `/ranks`、收藏 `/member/collect/comics`、详情 `/comic2/<path_word>`、
  章节列表 `/comic/<path>/group/<group>/chapters`（100/页）、图片列表 `/comic/<path>/chapter/<uuid>`。
- 细节：图片列表请求把 `/chapter/` 重写为 `/chapter2/`（HotManga 域名除外）、图片 URL 中 `\d+(?=x\.(?:jpg|webp)$)` 替换分辨率
  （800 / 1200 / 1500）、`words` 数组重排分页、筛选器类型/排行/受众/排序/地区/主题。
- 单测：`tools/tests/copymanga.test.ts`（URL、请求头、各映射与分页）。

## 新增一个可运行来源

### 方式 A：原生移植（推荐给头部站点）

1. 在 `ets/sources/<name>.ts` 实现纯映射函数（可单测，不导入 `@kit`）。
2. 在 `ets/services/source_service.ts` 实现 `OnlineSource`（`popular/latest/search/details/chapters/pages/imageHeaders`），
   在 `getSource` 与 `runtimeKindFor` 中登记 `pkg + sourceId`。
3. 在 `tools/tests/` 补映射单测。

### 方式 B：MHSR 规则包（无需改代码）

写一个 `RulePackage` JSON（格式见 `mhsr-rules.md`），解析后调用 `registerRulePackage(pkg)`；
`getSource` 会自动为它创建 `RuleSource`，`runtimeKindFor` 返回 `rule`。

## 预留：JVM 扩展宿主

`runtimeKindFor` 的 `'jvm'` 与 `runtimeLabel('jvm') → 'JVM 扩展宿主'` 已预留，但**未在设备上启用**：

- 目标：打包精简 JVM（如 jlink 运行时）+ 扩展 API 桩（`Source`、`HttpSource`、`ParsedHttpSource`、`Request`、
  `Response`、`Document`、`Element`）+ DEX→JAR 转换或直接解析 DEX，通过 NAPI 提供 HTTP、文件、日志；
- 难点：扩展大量使用 Android Framework 类（`android.util.Log`、`Base64` 等）与 OkHttp/JSoup，需要 shim
  或直接内置对应库；内存与启动开销也需评估；
- 在此之前，已安装 APK 归档不会丢失，启用后即可直接加载。
