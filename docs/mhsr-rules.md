# MHSR 规则包格式（Mihon Harmony Source Rule）

MHSR 是纯血鸿蒙上除原生移植外的第二种可运行来源：用一个 JSON 描述“怎么请求、怎么解析”，
由 `ets/core/rule_engine.ts` 执行（纯函数，不触网），HTTP 由 `ets/services/source_service.ts#RuleSource`
发出。注册后来源会以「规则运行时」出现在「扩展与仓库 → 可用来源」与「浏览」中。

## 最小示例（与 `tools/tests/rule_engine.test.ts` 的测试包一致）

```json
{
  "schema": 1,
  "pkg": "com.example.demo",
  "sourceId": "1001",
  "name": "Demo HTML Source",
  "lang": "zh",
  "baseUrl": "https://demo.test",
  "version": 1,
  "headers": { "User-Agent": "MihonSY-Harmony", "Referer": "{base}/" },

  "popular": {
    "url": "/popular?page={page}", "method": "GET", "body": "", "kind": "html",
    "list": ".book-list li",
    "fields": {
      "url": "css:a@href",
      "title": "css:a@title",
      "thumbnail": "css:img@data-src|abs",
      "author": "css:.author@text",
      "genre": "css:.tag@text|first",
      "description": "", "status": "css:.status@text"
    },
    "nextPage": "css:a.next@href"
  },
  "latest": {
    "url": "/latest?page={page}", "method": "GET", "body": "", "kind": "html",
    "list": ".book-list li",
    "fields": { "url": "css:a@href", "title": "css:a@title", "thumbnail": "css:img@data-src|abs", "author": "", "genre": "", "description": "", "status": "" },
    "nextPage": ""
  },
  "search": {
    "url": "/search/{query}/{page}", "method": "GET", "body": "", "kind": "json",
    "list": "data.list",
    "fields": {
      "url": "json:path_word|pre:/comic/",
      "title": "json:name",
      "thumbnail": "json:cover",
      "author": "json:author[].name",
      "genre": "json:theme[0].name",
      "description": "json:desc|trim",
      "status": "json:status"
    },
    "nextPage": "json:data.hasNext"
  },
  "detail": {
    "url": "/comic/{url}", "kind": "html",
    "fields": {
      "url": "", "title": "css:h1.title@text",
      "thumbnail": "css:^meta[property=\"og:image\"]@content",
      "author": "css:.info .author@text|trim",
      "genre": "css:.info .tag@text",
      "description": "css:.summary@text|trim",
      "status": "css:.info .state@text"
    }
  },
  "chapters": {
    "url": "/chapters/{url}", "kind": "html", "list": "#chapters a",
    "fields": { "url": "css:@href", "name": "css:@text", "date": "css:@data-date" }
  },
  "pages": {
    "url": "/pages/{url}", "kind": "html", "list": "#reader img",
    "urlField": "css:@data-original|abs"
  }
}
```

## 字段说明

- `kind`: `html`（走容错 HTML 解析 + CSS 选择器）或 `json`（对响应体 `JSON.parse`）。
- `list`: HTML 为 CSS 选择器；JSON 为点路径。
- 列表/详情/章节/页面的 `fields` 都是**值表达式**，规则见下。
- `nextPage`: 存在下一页时返回非空值的表达式；为空或解析不出 → 没有下一页。
- 请求模板变量：`{base}` `{host}` `{query}`（URL 编码）`{page}` `{offset}` `{url}` `{value}`；`headers` 的值也会渲染 `{base}` 等变量。

## 值表达式

```
css:<selector>@<attr>     当前条目内第一个匹配；attr = text | href | src | html | 任意属性名
css:^<selector>@<attr>    始终从整篇文档查询（忽略当前条目）
css:@<attr>               当前条目元素本身（如列表项是 <a> 时取 css:@href）
json:<path>               JSON 点路径；[n] 取下标，[] 连接数组
regex:<pattern>           对原始响应体取第一个捕获组（无捕获组则整体）
const:<字面量>            常量
```

`css:` / `json:` 前缀可省略（按 `kind` 与上下文推断）。

变换管道（用 `|` 追加，可串联）：

| 变换 | 作用 |
| --- | --- |
| `abs` | 相对 URL 转绝对 URL（基于 `baseUrl` 或响应 URL） |
| `trim` | 去首尾空白并压缩连续空白 |
| `num` | 提取数字 |
| `lower` / `upper` | 大小写 |
| `first` | 取第一个（逗号/换行分隔的列表） |
| `pre:<s>` / `suf:<s>` | 加前缀 / 后缀 |
| `default:<s>` | 空值时使用默认值 |

## 校验与调试

- `validateRulePackage(obj)` 返回错误列表（`schema`、`pkg`、`name`、`baseUrl`、`popular/latest/search` 定义、`detail/chapters/pages` 等）。
- `previewRuleRequest(pkg, page, query, url)` 返回热门请求的最终 URL，用于调试模板渲染。
- `mapListing / mapDetails / mapChapters / mapPages` 是纯函数，可在 Node 中直接对真实 HTML/JSON 测试（参考 `tools/tests/rule_engine.test.ts`）。

## 注册规则包

```ts
import { registerRulePackage, listRulePackages } from '../services/source_service';
import type { RulePackage } from '../core/rule_engine';

const pkg: RulePackage = JSON.parse(jsonText) as RulePackage;
registerRulePackage(pkg); // 之后 runtimeKindFor(pkg.pkg, pkg.sourceId) === 'rule'
```

规则包的 `pkg` / `sourceId` 建议沿用对应 Android 扩展的包名与 source id，这样从书架/同步/备份里
带过来的 `sourceId` 可以直接命中规则运行时。规则包目前尚未做持久化加载（API 级注册），
持久化存储与规则市场属于后续工作。
