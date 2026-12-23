# 发布到 GitHub 并持续产出华为可用 HAP

本指南覆盖三件事，按顺序做即可：

1. 把本仓库以 **MihonSY-harmony** 之名发布到 GitHub；
2. 用 GitHub Actions 云端编译出 HAP，并**签名**成华为手机可安装的包；
3. 上游 `ruzhe85/MihonSY` 每次更新后，如何**自动出包**、哪些环节需要人工移植。

> 当前状态（2026-12-23）：**第 1 步已完成**，仓库已发布在
> <https://github.com/mengyvleihen/MihonSY-harmony>。`v1.4.0-harmony.3` 起：
> - 构建工具链升级为 **HarmonyOS 7.0（API 26）**：Command Line Tools `26.0.1.450` + JDK 21，
>   `targetSdkVersion 26.0.0` / `compatibleSdkVersion 5.0.0(12)` / `modelVersion 26.0.0`；
> - 应用图标换回上游 MihonSY 原版图标（`app/src/main/ic_launcher-web.png` → 216×216 满幅 PNG）；
> - bundleName 改为 `eu.kanade.mihonsy.harmony`，与设备上可能已存在的旧包 `eu.kanade.mihonsy`
>   （Android 版经卓易通安装 / 旧鸿蒙版）隔离，解决真机 `code:9568276 error: install already exist`；
> - CI 增加 `tools/verify_hap.mjs` 产物校验（包名、版本、API 26、全部页面已编译、大小明细）。
>
> `v1.4.0-harmony.4` 起：
> - **不再内置任何扩展仓库**（移除预置仓库链接与旧版自动登记行），保留用户自填仓库地址的完整支持，
>   仓库在「扩展与仓库」页添加 / 刷新 / 移除；
> - 下载的漫画图片（`Download/<包名>/comics/<作品>/<章节>/001.jpg…`）与配置 / 备份 / CSV
>   （`Download/<包名>/config/`）写入鸿蒙系统「下载」文件夹，目录经 `DocumentViewPicker.save(DOWNLOAD)`
>   免界面授权并持久化；离线阅读仍保留沙箱副本；
> - 底部补齐为 **6 页签**（书架 / 更新 / 历史 / 书签 / 浏览 / 更多），改为**浮动胶囊 Dock**
>   （磨砂半透明 + 圆角 + 阴影），并支持**智感握姿**（左右手握持时 Dock 滑向对应侧，需动作感知权限，
>   设备不支持时居中）；新增下载队列、分类、统计、批量导入、无痕、仅已下载、关于、帮助等页面（共 16 页）。
>
> Upstream sync 已端到端验证（自动提交、issue #1、自动派发构建出新包）。**第 2 步（签名）** 仍是把 HAP
> 装到真机的必要步骤。第 1 步保留作为复现或迁移到其它账号的参考。命令以 Windows + Git Bash 为例。



---

## 第 1 步：在 GitHub 创建 `MihonSY-harmony` 并推送（一次性，约 3 分钟）

### 1.1 在网页上建空仓库

打开 <https://github.com/new>：

- **Repository name**：`MihonSY-harmony`
- 可见性：Public（免费 Actions 分钟数不限；Private 也可用，免费额度 2000 分钟/月）
- **不要**勾选 Add a README / .gitignore / license（必须为空仓库，否则首次 push 会冲突）
- 点击 **Create repository**

> 应用在手机桌面的名称仍是 `MihonSY`（`EntryAbility_label`）。如果想让桌面名字也变成
> “MihonSY Harmony”，改 `harmony/entry/src/main/resources/base/element/string.json` 里的
> `EntryAbility_label` 即可。bundleName 为 `eu.kanade.mihonsy.harmony`：与 Android 版 / 旧包
> `eu.kanade.mihonsy` 隔离，避免真机报 `9568276 install already exist`；申请 AGC 证书/Profile 时
> 必须使用这个新包名。若之后再改 bundleName，签名 Profile 会作废，需要重新申请。

### 1.2 本地改分支名并推送

```bash
cd /c/ai/WorkBuddy/MihonSY_harmony
git branch -M main
git remote add origin https://github.com/<你的用户名>/MihonSY-harmony.git   # 已存在则用 set-url
git push -u origin main
```

- 推送时 Git 会弹出浏览器登录（Git Credential Manager），或要求输入用户名 + Personal Access Token  
  （GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens，给本仓库  
  Contents: Read and write）。
- 推送成功后打开仓库首页应能看到 `harmony/`、`tools/`、`.github/workflows/` 等目录。

**可选：用 GitHub CLI 一条命令完成建仓 + 推送**（已安装 `gh` 并 `gh auth login` 时）：

```bash
winget install --id GitHub.cli
gh auth login
cd /c/ai/WorkBuddy/MihonSY_harmony
git branch -M main
gh repo create MihonSY-harmony --public --source . --remote origin --push
```

### 1.3 检查 Actions 权限

仓库主页 → **Settings → Actions → General → Workflow permissions**：

- 选 **Read and write permissions**（工作流需要向 main 提交版本号、创建 Release 和 issue）
- 保存。两个工作流文件里已显式声明 `permissions:`，此处是双保险；若组织策略锁定了默认权限，  
  需让管理员放行 `contents / issues / actions: write`。

推送 `main` 后会自动触发第一次 **Build HAP**：

- 打开仓库 **Actions** 标签页 → 点进 `Build HAP` 最新一次运行；
- 首次约 15–30 分钟（下载约 2.3 GB 的鸿蒙命令行工具 + 编译 C++），之后命中缓存约 3–8 分钟；
- 运行结束后在 **Releases** 里会出现 `v1.4.0-harmony.1`，里面有：
  - `MihonSY-harmony-1.4.0-harmony.1-release-unsigned.hap`（未签名）
  - `SHA256SUMS.txt`、`release_notes.md`
  - 如果配置了签名 Secrets，还会多一个 `...-release-signed.hap`

也可以 **Actions → Build HAP → Run workflow** 手动重跑（`release` 保持勾选即可更新 Release）。

> 首次在云端编译时，如果 ArkTS 严格模式或 C++ 暴露了问题，日志会指出具体文件与行号；  
> 修复后 push 到 `main` 即自动重编。本文末尾的「FAQ」列出常见失败点。

---

## 第 2 步：让 HAP 能装到华为手机（签名）

**未签名 HAP 不能安装**，`hdc install` 会报 `install sign info inconsistent`（9568332）。  
`Build HAP` 工作流在未配置 Secrets 时只产出未签名包。签名有两条路，按你的使用场景选：

| 方案                             | 适用场景                    | 需要什么                                | CI 自动出签名包              |
| ------------------------------ | ----------------------- | ----------------------------------- | ---------------------- |
| **A. DevEco 自动签名**             | 只装自己的一两台手机，最快           | 安装 DevEco Studio + 华为账号 + 数据线       | 否（本机出包）                |
| **B. AGC 材料 + GitHub Secrets** | 每次 CI 直接出可安装包，发给多台已登记设备 | 华为开发者账号、手动生成 `.p12/.cer/.p7b`       | 是                      |
| **C. 发布证书上架**                  | 上架华为应用市场 / 长期分发         | 企业/开发者认证、发布证书 + 发布 Profile、`.app` 包 | 需额外 `assembleApp`（见文末） |

### 方案 A：DevEco Studio 自动签名（个人自用最省事）

1. 安装 **DevEco Studio 26.0.0 Release**（配套 HarmonyOS 7.0 / API 26 SDK；Windows 版，官网下载），首次启动登录华为账号。
2. `File → Open` 选择本仓库的 `harmony/` 目录，等待同步完成（工程 `modelVersion 26.0.0`、`targetSdkVersion 26.0.0`）。
3. 手机开启开发者模式与 USB 调试并连接电脑：设置 → 关于本机 → 连续点击版本号 7 次 →  
   系统和更新 → 开发人员选项 → USB 调试；连接后手机弹窗选「传输文件」并允许调试。
4. `File → Project Structure → Project → Signing Configs` → 勾选  
   **Automatically generate signature** → 等待自动生成（会向华为申请调试证书与 Profile，并把当前设备  
   UDID 写进 Profile）→ `OK`。
5. `Build → Build Hap(s)/APP(s) → Build Hap(s)`（或直接点工具栏 Run ▶）。
6. 产物在 `harmony/entry/build/default/outputs/default/` 下：
   - `entry-default-signed.hap`（已签名，可直接安装）
   - 安装：`hdc install harmony/entry/build/default/outputs/default/entry-default-signed.hap`  
     （`hdc` 位于 `<DevEco 安装目录>/sdk/default/openharmony/toolchains/` 或  
     `C:\Program Files\Huawei\DevEco Studio\sdk\default\openharmony\toolchains\`）

注意：

- 自动签名生成的是**调试**证书/Profile，只对已登记 UDID 的设备有效（最多 100 台），通常 90 天到期；  
  到期后在 Signing Configs 里重新勾选自动签名或重新 Run 一次即可续期。
- DevEco 会把签名配置写回 `harmony/build-profile.json5` 的 `signingConfigs`。**不要提交带签名配置的  
  `build-profile.json5`**（里面有本机路径、加密口令和设备信息），提交前执行  
  `git checkout -- harmony/build-profile.json5` 还原。
- 自动签名材料位于 `%USERPROFILE%\.ohos\config\`（`default_<工程>_<bundleName>_*.p12/.cer/.p7b`）。  
  如果你知道该 `.p12` 的密钥库口令和密钥别名，也可以直接把它们填进方案 B 的 Secrets，省去手动生成。

### 方案 B：AGC 签名材料 + GitHub Secrets（推荐，CI 每次自动出可安装包）

只需做一次。核心是准备四样东西：**keystore（.p12）/ 证书（.cer）/ Profile（.p7b）/ 口令与别名**。

#### B1. 生成密钥库与 CSR

在 DevEco Studio 里 `Build → Generate Key and CSR`：

- Key store path：新建 `mihonsy.p12`，设置 **Keystore password**（记住）
- Alias：例如 `mihonsy`，设置 **Key password**（记住；可与 store password 相同）
- CSR：新建 `mihonsy.csr` → Finish
- 完成后得到 `mihonsy.p12`（密钥库）与 `mihonsy.csr`（证书请求，提交给 AGC）

> 不安装 DevEco 也可用 JDK 的 `keytool` 生成 `.p12` 与 CSR，但 DevEco 向导最省事。

#### B2. 在 AppGallery Connect 创建应用、申请调试证书和 Profile

1. 登录 [AppGallery Connect](https://developer.huawei.com/consumer/cn/service/josp/agc/index.html) →
   **我的项目** → 新建项目 → **添加应用**：平台选 HarmonyOS（NEXT），包名填 `eu.kanade.mihonsy.harmony`
   （必须与 `harmony/AppScope/app.json5` 的 `bundleName` 一致；旧包名 `eu.kanade.mihonsy` 已弃用）。
2. **证书、APP ID 和 Profile → 证书** → 新增：
   - 类型选 **调试证书**（个人设备自用；上架才需要发布证书）
   - 上传 B1 的 `.csr` → 提交 → 下载得到 `mihonsy.cer`
3. **设备** → 添加设备：
   - 手机连电脑，执行 `hdc shell bm get --udid` 获取 UDID（`hdc` 在 DevEco 安装目录的  
     `sdk/default/openharmony/toolchains/` 下，或直接在 DevEco 底部 Terminal 里执行）
   - 把 UDID 填进 AGC → 保存
4. **Profile** → 新增：
   - 类型选 **调试 Profile**
   - 选择应用 `eu.kanade.mihonsy.harmony`、B1 申请的调试证书、第 3 步登记的设备
   - 提交 → 下载得到 `mihonsy-debug.p7b`
5. 记住：**别名**（B1 的 Alias）、**Keystore password**、**Key password**。

#### B3. 把材料写入 GitHub Secrets

在仓库 **Settings → Secrets and variables → Actions → New repository secret** 添加 6 个：

| Secret 名             | 内容                                |
| -------------------- | --------------------------------- |
| `HAP_SIGN_P12_B64`   | `mihonsy.p12` 的 base64            |
| `HAP_SIGN_CER_B64`   | `mihonsy.cer` 的 base64            |
| `HAP_SIGN_P7B_B64`   | `mihonsy-debug.p7b` 的 base64      |
| `HAP_SIGN_STORE_PWD` | Keystore password（明文）             |
| `HAP_SIGN_KEY_PWD`   | Key password（明文；未设则回退用 STORE_PWD） |
| `HAP_SIGN_ALIAS`     | 密钥别名，例如 `mihonsy`                 |

生成 base64（Git Bash，**注意 `-w0` 不换行**）：

```bash
base64 -w0 mihonsy.p12
base64 -w0 mihonsy.cer
base64 -w0 mihonsy-debug.p7b
```

PowerShell：

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\mihonsy.p12"))
```

在 GitHub 的 Secret 输入框里直接粘贴输出的那一长串（不要加引号或多余空行）。

#### B4. 触发构建

**Actions → Build HAP → Run workflow**（`release` 勾选）。完成后 Release 里会出现
`MihonSY-harmony-1.4.0-harmony.3-release-signed.hap`；也可以在该次运行的 Artifacts 里下载 `hap-dist`。

安装到已登记 UDID 的设备：

```bash
hdc install -r MihonSY-harmony-1.4.0-harmony.3-release-signed.hap
# 或
hdc file send MihonSY-harmony-1.4.0-harmony.3-release-signed.hap data/local/tmp/app.hap
hdc shell bm install -p data/local/tmp/app.hap -r
```

> 换新包名后首次安装不需要卸载旧版 `eu.kanade.mihonsy`（两者可共存）；如果仍报
> `9568276 install already exist`，说明设备上已有一个同包名 `eu.kanade.mihonsy.harmony` 的旧构建，
> 先执行 `hdc uninstall eu.kanade.mihonsy.harmony` 或在桌面长按卸载，再安装。

> - 调试 Profile 只对登记过的 UDID 有效；换手机或 Profile 过期（通常 90 天）需重新在 AGC 更新  
>   Profile 并替换 `HAP_SIGN_P7B_B64`。
> - **发布证书 + 发布 Profile** 签出的包不能 `hdc install`（`signature verification failed due to
>   not trusted app source`），它们用于上架 AppGallery；个人侧载请用调试材料。
> - `mihonsy.p12 / .cer / .p7b` 与口令**不要提交到仓库**；`.gitignore` 已忽略常见的签名文件后缀，  
>   但请自行确认 `git status` 干净。

### 方案 C：上架华为应用市场（可选）

1. AGC 创建**发布证书**（3 年）与**发布 Profile**（选应用 + 发布证书，无需登记设备）。
2. 用发布材料替换 Secrets 后，在 `harmony/` 下额外执行  
   `hvigorw assembleApp --mode project -p product=default -p buildMode=release --no-daemon`  
   得到 `.app` 包（AGC 要求 `.app` 自带签名，用 `tools/sign_hap.sh` 把 in/out 换成 `.app` 即可）。
3. 把 `.app` 上传 AGC 提交审核。本仓库的 CI 默认只构建 HAP；如需自动出 `.app`，把 `assembleApp`  
   与签名步骤加进 `build.yml` 的 `build-hap` 任务即可。

---

## 第 3 步：上游更新后如何“快速编译出新版本”

工作流 `.github/workflows/upstream-sync.yml` 每天 **北京时间 06:17** 自动运行（也可手动触发）：

```
检查上游 app/build.gradle.kts 的 versionName / versionCode + master 最新 commit
        │  与 upstream.lock.json 对比
        ├─ 无变化 → 结束
        └─ 有变化 ↓
1) 版本号：1.4.0-harmony.1 → 1.5.0-harmony.1（同版本新提交则 harmony.N 自动 +1）
   - harmony/AppScope/app.json5（versionName / versionCode）
   - harmony/entry/oh-package.json5（上游版本号）
   - harmony/entry/src/main/ets/core/version.ts（界面「关于」用的版本常量）
   - upstream.lock.json
2) 生成 docs/upstream-changes.md 新一节：上游更新日志摘录 + 改动文件按领域归类 + 鸿蒙对应模块 + 待移植勾选框
3) 跑单测 + 版本一致性校验（不过则中止，不会提交）
4) 提交到 main，并主动派发 Build HAP 工作流（GITHUB_TOKEN 推送不会触发 push 流水线，所以显式 dispatch）
5) 开一个 `upstream-sync` 标签的 issue（已存在则追加评论）列出待核对/待移植清单
        ↓
Build HAP：单测 + 类型检查 → 云编译 → （有 Secrets 则）签名 → 更新 Release（标签 v<版本>）
```

所以上游发版后，**HAP 会自动产出**，你只需要做两件事：

1. **看 issue / `docs/upstream-changes.md`**：确认本次上游改动里哪些需要真正移植。
2. **在 ArkTS 里补上移植**：纯逻辑先写进 `harmony/entry/src/main/ets/core/*.ts` 并加  
   `tools/tests/*.test.ts`，再改 `services/` 与 `.ets`；push 后 CI 自动重编发布。

> 为什么语义移植不能全自动？上游是 Kotlin + Jetpack Compose，本仓库是 ArkTS + ArkUI，且鸿蒙端  
> 没有 ART/ncnn。脚本能自动完成的是“发现更新、对齐版本号、编译出包、发布、生成清单”；  
> 逻辑与界面需要按清单人工移植。`tools/upstream_map.json` 定义了上游路径 → 鸿蒙模块的映射，  
> 新增模块时往里面加规则即可让清单更准确。

**手动操作方式**：

- 立即检查并出包（不等定时）：Actions → **Upstream sync** → Run workflow（`dry_run` 不勾选）。
- 只检查不改仓库：`dry_run` 勾选，或本地 `node tools/upstream_sync.mjs check`。
- 本地模拟同步（需要能访问 GitHub API）：
  ```bash
  node tools/upstream_sync.mjs check    # 打印是否有更新；GITHUB_OUTPUT 存在时写 output
  node tools/upstream_sync.mjs apply    # 本地更新版本号/清单/锁文件（不提交）
  node tools/run_tests.mjs && node tools/upstream_sync.mjs verify
  git diff                              # 检查生成内容后自行提交
  ```

**构建工具链**：默认使用鸿蒙 Command Line Tools `26.0.1.450`（HarmonyOS 7.0 / API 26）与 JDK 21，
由社区免登录镜像 `ErBWs/setup-ohos@v2` 提供。要换版本，在仓库
**Settings → Secrets and variables → Actions → Variables** 新建 `OHOS_CLT_VERSION`
（例如 `26.0.0.821`、`6.1.1.280`）；`26.0.0+` 必须使用 JDK 21（工作流已配置）。每次构建都会运行
`tools/verify_hap.mjs`，若 HAP 的 `targetAPIVersion` 低于 API 26 或缺少关键条目/页面会直接失败。

**上游改了构建/SDK 要求**（如 `compatibleSdkVersion` 提升）：同步 issue 的「应用外壳 / 导航 / 构建配置」  
会提示，需要手动改 `harmony/build-profile.json5` 的 `compatibleSdkVersion` / `targetSdkVersion`。

---

## 本地构建（可选，不依赖 GitHub）

### DevEco Studio（推荐 Windows 用户）

见第 2 步方案 A；`Build → Build Hap(s)` 即可，产物在  
`harmony/entry/build/default/outputs/default/`。


### 命令行（Windows 同样可用）

1. 从华为开发者联盟下载 **Command Line Tools for HarmonyOS**（Windows x64）并解压；或从社区镜像
   <https://github.com/ErBWs/ohos-sdk/releases> 下载 `ohos-sdk-windows-amd64.zip.aa/.ab` 拼接解压。
2. 把 `<解压目录>/command-line-tools/bin` 加入 PATH；安装 **JDK 21**（CLT 26.x 必需）。
3. 执行：

   ```bash
   cd harmony
   ohpm install --all
   hvigorw assembleHap --mode module -p product=default -p buildMode=release --no-daemon
   # 产物：entry/build/default/outputs/default/entry-default-unsigned.hap
   # 签名（需要 AGC 材料，见方案 B）：
   HAP_SIGN_P12_B64=... HAP_SIGN_CER_B64=... HAP_SIGN_P7B_B64=... \
   HAP_SIGN_STORE_PWD=... HAP_SIGN_KEY_PWD=... HAP_SIGN_ALIAS=mihonsy \
   bash tools/sign_hap.sh entry/build/default/outputs/default/entry-default-unsigned.hap MihonSY-harmony-signed.hap
   ```

---

## 发布前检查清单

- [ ] `node tools/run_tests.mjs` 全部通过（8 个测试文件）
- [ ] `node tools/upstream_sync.mjs verify` 通过
- [ ] `cd tools/typecheck && npm ci && npm run check` 无错误
- [ ] `harmony/build-profile.json5` 没有被 DevEco 写入本机签名配置（`git diff` 应为空）
- [ ] 没有把 `.p12/.cer/.p7b`、口令、`local.properties`、`oh_modules` 提交进仓库
- [ ] bundleName 为 `eu.kanade.mihonsy.harmony`；若改了 `bundleName`：必须重新申请证书与 Profile（Profile 绑定包名）
- [ ] 版本号只增不减：`versionCode` 由脚本按 `1_000_000 + major*100_000 + minor*10_000 + patch*100 + revision` 生成

## FAQ / 排错

| 现象 | 原因与处理 |
| --- | --- |
| Actions 里 `Build HAP` 找不到或没有触发 | 确认工作流在 `main` 分支、仓库 Actions 已启用；`docs/**` 等纯文档改动被 `paths-ignore` 忽略，属正常 |
| `ErBWs/setup-ohos` 下载失败 / 校验失败 | 社区镜像偶发网络问题，重跑该 job；或在仓库 Variables 换一个 `OHOS_CLT_VERSION`（默认 `26.0.1.450`） |
| 编译报 SDK 版本不匹配 / `00303313` | 工程 `targetSdkVersion 26.0.0`、`modelVersion 26.0.0` 需要 CLT `26.x` + JDK 21。确认工作流使用 `OHOS_CLT_VERSION=26.0.1.450` 且 `java-version: '21'`；在 DevEco 中需 26.0.0 Release |
| 真机安装报 `9568276 install already exist` | 设备上已存在同包名应用（旧 `eu.kanade.mihonsy`，常见于卓易通里的 Android 版）。`1.4.0-harmony.3` 起已改用独立包名 `eu.kanade.mihonsy.harmony` 可共存；若仍报错，卸载设备上同包名的旧构建：`hdc uninstall eu.kanade.mihonsy.harmony` |
| 真机安装报 `9568320 no signature file` / `9568332 sign info inconsistent` | 装的是 `-unsigned.hap`。用 DevEco 26 自动签名构建，或配置签名 Secrets 后下载 `-signed.hap` |
| 觉得 HAP 体积比 Android APK 小很多 | 正常：纯 ArkTS 原生移植约 1.3 万行，HAP 仅含编译后的 `ets/modules.abc`、`libenhance.so`、NDK `libc++_shared.so` 与资源（约 2 MB）；上游 78 MB APK 里是 Android 运行时/Compose/Kotlin/各 ABI 库。CI 日志会打印 HAP 内每个条目的大小明细 |
| 编译 OOM / 卡在打包 | 工作流已设 `NODE_OPTIONS=--max-old-space-size=10240`；仍失败可去掉 `--no-incremental` 或换自托管 runner |
| `未找到 HAP 产物` | 日志上方有真实编译错误；本地 DevEco 打开 `harmony/` 复现最快 |
| `sign_hap: 缺少环境变量` | 检查 6 个 Secret 名称拼写；`HAP_SIGN_ALIAS` 也必须是 Secret 名 |
| 签名报 `keystore password was incorrect` | base64 粘贴时带入换行/空格，或口令对应错了 `.p12`；重新生成 `base64 -w0` 内容 |
| 签名报证书/Profile 不匹配 | `.cer`、`.p7b`、`.p12`、别名必须是同一套；Profile 的应用包名必须是 `eu.kanade.mihonsy.harmony` |
| `install sign info inconsistent` (9568332) | 装的是未签名 HAP，或下载错了文件；改用 `-signed.hap` |
| `signature verification failed due to not trusted app source` | 用发布 Profile 签的包不能 `hdc install`；改用调试证书 + 调试 Profile |
| 改了 `bundleName` 后全部签名失效 | Profile 与包名绑定，必须回 AGC 重新创建 Profile/证书 |
| DevEco 打开后 `build-profile.json5` 多了签名块 | 提交前 `git checkout -- harmony/build-profile.json5`；不要把它推上 GitHub |
| 上游同步 workflow 提交失败 (403) | Settings → Actions → General → Workflow permissions 改为 Read and write；或组织策略禁止了 GITHUB_TOKEN 写权限，需要改用 Personal Access Token（在 workflow 的 checkout 与 push 处引用） |
| `gh workflow run` 报没有权限 | 若使用 PAT 触发，需要 `workflow` scope；默认 `GITHUB_TOKEN` 已通过 `actions: write` 授权 |
| `hvigorw -v` 报 `Hvigor config file .../hvigor/hvigor-config.json5 does not exist` | `hvigorw` 必须在 `harmony/` 目录下执行（`hvigor/hvigor-config.json5` 在工程根）；工作流已用 `working-directory: harmony` 修正 |
| `Failed to resolve OhmUrl` / `Failed to get a resolved OhmUrl for ".../types/libenhance/index.d.ts"` | NAPI 本地依赖的规范写法：目录内声明文件必须叫 `Index.d.ts`，`oh-package.json5` 的 `name` 为 `libenhance.so`、`types` 指向 `./Index.d.ts`，`entry/oh-package.json5` 的依赖键与 `import` 都写 `libenhance.so` |
| `Type 'number' is not assignable to type 'string'`（`NetImage` 的 `imgWidth/imgHeight`） | 组件属性用 `Length`（`string \| number`）而不是 `string`；已修复 |
| `Property 'tabIndex' in type 'Index' is not assignable to the same property in base type 'CustomComponent'` | 自定义状态变量别用内置组件属性名（`tabIndex`/`width`/`height` 等），改名如 `tabIdx`；已修复 |
| 上游同版本新提交时 `apply` 报 `oh-package.json5 中没有找到 version 字段` | 版本号替换改为“先按输入文本判断字段存在、再替换”，同值替换视为无操作；已修复并补单测 |
| 想要桌面名称显示 “MihonSY Harmony” | 改 `harmony/entry/src/main/resources/base/element/string.json` 的 `EntryAbility_label`，不要随意改 `bundleName` |
| 需要重新生成图标 | 确认 `tools/assets/mihon_sy_icon_512.png` 是上游 `app/src/main/ic_launcher-web.png`，运行 `python tools/gen_icon.py`（Pillow），会生成 216×216 满幅 PNG 到 AppScope 与 entry 的 `media/` |
