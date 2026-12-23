#!/usr/bin/env node
/**
 * MihonSY Harmony — upstream tracker.
 *
 * Keeps the Harmony port aligned with upstream ruzhe85/MihonSY:
 *
 *   node tools/upstream_sync.mjs check    # compare upstream with upstream.lock.json, emit GITHUB_OUTPUT
 *   node tools/upstream_sync.mjs apply    # bump Harmony version + write porting checklist + update lock
 *   node tools/upstream_sync.mjs verify   # CI gate: app.json5 / oh-package.json5 / lock must agree
 *   node tools/upstream_sync.mjs notes    # write release notes markdown for the current lock
 *
 * The script has no npm dependencies (Node 20+ built-in fetch) and never needs the HarmonyOS SDK.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

export const UPSTREAM_REPO = 'ruzhe85/MihonSY';
export const UPSTREAM_BRANCH = 'master';
export const LOCK_PATH = 'upstream.lock.json';
export const MAP_PATH = 'tools/upstream_map.json';
export const CHANGES_DOC = 'docs/upstream-changes.md';
export const APP_JSON5 = 'harmony/AppScope/app.json5';
export const ENTRY_PACKAGE = 'harmony/entry/oh-package.json5';
export const VERSION_TS = 'harmony/entry/src/main/ets/core/version.ts';

const CHANGES_HEADER = `# 上游 MihonSY 变化与鸿蒙移植清单

> 本文件由 \`node tools/upstream_sync.mjs apply\` 自动追加，每次上游 \`ruzhe85/MihonSY\` 出现新版本
> 或新提交时生成一节。**版本号由脚本自动更新并自动出 HAP；表中列出的“待核对/待移植”模块
> 仍需人工确认并按需移植到 ArkTS**，完成后可在对应条目前打勾。

`;

/* ------------------------------------------------------------------ */
/* Pure helpers (exported for unit tests)                              */
/* ------------------------------------------------------------------ */

/** Extracts versionName / versionCode from upstream app/build.gradle.kts. */
export function parseUpstreamVersion(gradleText) {
  const nameMatch = /versionName\s*=\s*"([^"]+)"/.exec(gradleText);
  const codeMatch = /versionCode\s*=\s*(\d+)/.exec(gradleText);
  if (!nameMatch || !codeMatch) {
    throw new Error('无法从 app/build.gradle.kts 解析 versionName / versionCode');
  }
  return { versionName: nameMatch[1].trim(), versionCode: Number(codeMatch[1]) };
}

/** Splits a semver-ish version ("1.4.0", "1.4.0-rc1") into numeric parts. */
export function splitVersion(versionName) {
  const nums = [];
  for (const part of String(versionName).split('-')[0].split('.')) {
    const n = Number.parseInt(part, 10);
    nums.push(Number.isFinite(n) ? n : 0);
  }
  while (nums.length < 3) nums.push(0);
  return nums.slice(0, 3);
}

/** Harmony versionName: "<upstream>-harmony.<revision>". */
export function harmonyVersionName(upstreamVersionName, revision) {
  return `${upstreamVersionName}-harmony.${revision}`;
}

/**
 * Harmony versionCode. Must be a positive int32 and monotonically increase.
 * Layout: 1_000_000 + major*100_000 + minor*10_000 + patch*100 + revision.
 * Example: upstream 1.4.0, revision 1 -> 1_140_001.
 */
export function harmonyVersionCode(upstreamVersionName, revision) {
  const [major, minor, patch] = splitVersion(upstreamVersionName);
  return 1000000 + major * 100000 + minor * 10000 + patch * 100 + revision;
}

/** Pulls the `## vX.Y.Z ...` section out of upstream CHANGELOG.md (empty when absent). */
export function extractChangelogSection(changelogText, versionName) {
  if (!changelogText) return '';
  const lines = changelogText.split(/\r?\n/);
  const escaped = versionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startRe = new RegExp(`^##\\s+v?${escaped}(?:\\s|\\(|$)`);
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (startRe.test(lines[i])) {
      start = i;
      break;
    }
  }
  if (start < 0) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n').trim();
}

/** Reads versionCode / versionName out of AppScope/app.json5. */
export function parseAppJson5Versions(text) {
  const codeMatch = /"versionCode"\s*:\s*(\d+)/.exec(text);
  const nameMatch = /"versionName"\s*:\s*"([^"]+)"/.exec(text);
  if (!codeMatch || !nameMatch) return null;
  return { versionCode: Number(codeMatch[1]), versionName: nameMatch[1] };
}

/** Replaces versionCode / versionName in AppScope/app.json5 text, preserving formatting. */
export function replaceAppJson5Versions(text, versionName, versionCode) {
  const codeRe = /("versionCode"\s*:\s*)\d+/;
  const nameRe = /("versionName"\s*:\s*")[^"]*(")/;
  if (!codeRe.test(text) || !nameRe.test(text)) {
    throw new Error('app.json5 中没有找到 versionCode / versionName，无法替换');
  }
  // Presence is checked on the input, so an idempotent run (same values) is not treated as a missing field.
  return text
    .replace(codeRe, `$1${versionCode}`)
    .replace(nameRe, `$1${versionName}$2`);
}

/** Renders the auto-generated ArkTS version constants module. */
export function renderVersionModule(info) {
  return `/**
 * AUTO-GENERATED by tools/upstream_sync.mjs apply — do not edit manually.
 * Source of truth: upstream.lock.json
 */
export const APP_VERSION_NAME = '${info.harmonyVersionName}';
export const APP_VERSION_CODE = ${info.harmonyVersionCode};
export const UPSTREAM_VERSION_NAME = '${info.upstreamVersionName}';
export const UPSTREAM_VERSION_CODE = ${info.upstreamVersionCode};
`;
}

/** Replaces the `version` field in a package json5 file. */
export function replacePackageVersion(text, version) {
  const re = /("version"\s*:\s*")[^"]*(")/;
  if (!re.test(text)) {
    throw new Error('oh-package.json5 中没有找到 version 字段，无法替换');
  }
  // Same-version upstream commits keep the version string unchanged; only a missing field is an error.
  return text.replace(re, `$1${version}$2`);
}

function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        re += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if ('\\^$.|+()[]{}'.includes(c)) {
      re += '\\' + c;
    } else {
      re += c;
    }
  }
  return new RegExp('^' + re + '$');
}

function matchesRule(path, rule) {
  if (rule.endsWith('/')) return path.startsWith(rule);
  if (rule.endsWith('**')) return path.startsWith(rule.slice(0, -2));
  if (rule.includes('*') || rule.includes('?')) return globToRegExp(rule).test(path);
  return path === rule;
}

/**
 * Classifies upstream changed files into porting areas from tools/upstream_map.json.
 * Returns { areas: [{name, matched:[{file,status,additions,deletions}], harmony, note}], ignoredCount }.
 */
export function classifyFiles(files, map) {
  const ignored = map.ignore || [];
  const buckets = new Map();
  let ignoredCount = 0;
  for (const f of files) {
    if (ignored.some((rule) => matchesRule(f.filename, rule))) {
      ignoredCount++;
      continue;
    }
    let area = null;
    for (const candidate of map.areas) {
      if ((candidate.match || []).some((rule) => matchesRule(f.filename, rule))) {
        area = candidate;
        break;
      }
    }
    if (!area) area = map.fallback;
    if (!buckets.has(area.name)) {
      buckets.set(area.name, { name: area.name, matched: [], harmony: area.harmony || [], note: area.note || '' });
    }
    buckets.get(area.name).matched.push(f);
  }
  return { areas: [...buckets.values()], ignoredCount };
}

function statusLabel(status) {
  switch (status) {
    case 'added':
      return '新增';
    case 'removed':
      return '删除';
    case 'renamed':
      return '重命名';
    default:
      return '修改';
  }
}

/** Renders one "upstream release/commit" section for docs/upstream-changes.md. */
export function renderChangeSection(info, opts) {
  const { upstreamVersionName, upstreamVersionCode, upstreamCommit, previousCommit, harmonyVersionName: hName, harmonyVersionCode: hCode } = info;
  const lines = [];
  lines.push(`## ${hName}（上游 v${upstreamVersionName} / code ${upstreamVersionCode}）`);
  lines.push('');
  lines.push(`- 同步时间：${opts.now || new Date().toISOString()}`);
  lines.push(`- 上游提交：${previousCommit && previousCommit !== upstreamCommit ? `\`${previousCommit.slice(0, 10)}\` → ` : ''}\`${upstreamCommit.slice(0, 10)}\``);
  lines.push(`- 鸿蒙版本：\`${hName}\`（versionCode ${hCode}）`);
  if (opts.changelogSection) {
    lines.push('');
    lines.push('### 上游更新日志摘录');
    lines.push('');
    lines.push(opts.changelogSection);
  }
  lines.push('');
  if (opts.compareAvailable && opts.classified && opts.classified.areas.length > 0) {
    lines.push('### 变更文件与待核对模块');
    lines.push('');
    lines.push('| 移植领域 | 上游改动文件数 | 鸿蒙对应模块 | 状态 |');
    lines.push('| --- | --- | --- | --- |');
    for (const area of opts.classified.areas) {
      const mods = area.harmony.length > 0 ? area.harmony.map((p) => '`' + p.replace('harmony/entry/src/main/', '') + '`').join('<br>') : '—';
      lines.push(`| ${area.name} | ${area.matched.length} | ${mods} | [ ] 待核对/移植 |`);
    }
    if (opts.classified.ignoredCount > 0) {
      lines.push(`| 文档/资源/CI（无需移植） | ${opts.classified.ignoredCount} | — | 自动忽略 |`);
    }
    lines.push('');
    lines.push('<details><summary>上游改动文件明细</summary>');
    lines.push('');
    for (const area of opts.classified.areas) {
      lines.push(`**${area.name}**`);
      lines.push('');
      for (const f of area.matched) {
        const stat = `${f.status ? statusLabel(f.status) : '修改'}, +${f.additions ?? '?'} -${f.deletions ?? '?'}`;
        lines.push(`- \`${f.filename}\` (${stat})`);
      }
      lines.push('');
    }
    lines.push('</details>');
  } else if (!opts.compareAvailable) {
    lines.push('> 首次同步或无法获取提交比较，未列出改动文件；请直接对照上游仓库与 `docs/feature-matrix.md` 核对。');
  } else {
    lines.push('### 变更文件与待核对模块');
    lines.push('');
    lines.push('上游本次没有代码/资源文件改动（或全部落在忽略范围内）。');
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * Decides the next Harmony version given the current lock and fetched upstream info.
 */
export function computeSyncPlan(lock, upstream) {
  const prev = lock && lock.upstream ? lock.upstream : null;
  const prevHarmony = lock && lock.harmony ? lock.harmony : null;
  const sameVersion = !!prev && prev.versionName === upstream.versionName && prev.versionCode === upstream.versionCode;
  const sameCommit = !!prev && prev.commit === upstream.commit;
  if (sameVersion && sameCommit) {
    return { hasUpdate: false };
  }
  const revision = sameVersion && prevHarmony && prevHarmony.revision ? prevHarmony.revision + 1 : 1;
  const versionName = harmonyVersionName(upstream.versionName, revision);
  return {
    hasUpdate: true,
    revision,
    harmonyVersionName: versionName,
    harmonyVersionCode: harmonyVersionCode(upstream.versionName, revision),
    previousCommit: prev ? prev.commit : '',
  };
}

/* ------------------------------------------------------------------ */
/* I/O & network helpers                                               */
/* ------------------------------------------------------------------ */

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

function readText(path) {
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, 'utf8');
}

function apiHeaders(extra) {
  const headers = {
    'User-Agent': 'mihonsy-harmony-upstream-sync',
    Accept: 'application/vnd.github+json',
    ...extra,
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchWithRetry(url, { asJson, headers, attempts = 3 } = {}) {
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
      }
      return asJson ? await res.json() : await res.text();
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
    }
  }
  throw lastError;
}

async function fetchUpstreamFile(repo, branch, path) {
  // Prefer the GitHub API (works even where raw.githubusercontent.com is blocked); fall back to raw.
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`;
  try {
    return await fetchWithRetry(apiUrl, {
      headers: apiHeaders({ Accept: 'application/vnd.github.raw' }),
      attempts: 2,
    });
  } catch (apiErr) {
    const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${path}`;
    try {
      return await fetchWithRetry(rawUrl, { attempts: 2 });
    } catch (rawErr) {
      throw new Error(`读取 ${repo}/${path} 失败（API: ${apiErr.message}；raw: ${rawErr.message}）`);
    }
  }
}

export async function fetchUpstreamInfo({ repo = UPSTREAM_REPO, branch = UPSTREAM_BRANCH } = {}) {
  const gradle = await fetchUpstreamFile(repo, branch, 'app/build.gradle.kts');
  const { versionName, versionCode } = parseUpstreamVersion(gradle);
  let changelog = '';
  try {
    changelog = await fetchUpstreamFile(repo, branch, 'CHANGELOG.md');
  } catch {
    changelog = '';
  }
  let commit = '';
  try {
    const data = await fetchWithRetry(`https://api.github.com/repos/${repo}/commits/${branch}`, {
      asJson: true,
      headers: apiHeaders(),
    });
    commit = data && data.sha ? String(data.sha) : '';
  } catch (err) {
    throw new Error(`无法获取上游 ${repo}@${branch} 的最新提交：${err.message}`);
  }
  return { versionName, versionCode, commit, changelog };
}

export async function fetchCompareFiles(repo, base, head) {
  if (!base || !head || base === head) return { available: false, files: [] };
  try {
    const data = await fetchWithRetry(`https://api.github.com/repos/${repo}/compare/${base}...${head}`, {
      asJson: true,
      headers: apiHeaders(),
    });
    const files = (data.files || []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
    }));
    return { available: true, files };
  } catch (err) {
    console.warn(`[upstream-sync] compare ${base.slice(0, 10)}...${head.slice(0, 10)} 失败：${err.message}`);
    return { available: false, files: [] };
  }
}

function setOutput(key, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  const text = String(value);
  appendFileSync(file, `${key}=${text.includes('\n') ? `<<EOF\n${text}\nEOF` : text}\n`);
}

/* ------------------------------------------------------------------ */
/* Commands                                                            */
/* ------------------------------------------------------------------ */

async function cmdCheck() {
  const lock = existsSync(join(ROOT, LOCK_PATH)) ? readJson(join(ROOT, LOCK_PATH)) : null;
  const upstream = await fetchUpstreamInfo();
  const plan = computeSyncPlan(lock, upstream);
  setOutput('has_update', plan.hasUpdate ? 'true' : 'false');
  setOutput('upstream_version', upstream.versionName);
  setOutput('upstream_code', upstream.versionCode);
  setOutput('upstream_commit', upstream.commit);
  setOutput('prev_commit', lock && lock.upstream ? lock.upstream.commit : '');
  setOutput('harmony_version', plan.hasUpdate ? plan.harmonyVersionName : lock && lock.harmony ? lock.harmony.versionName : '');
  setOutput('revision', plan.hasUpdate ? plan.revision : lock && lock.harmony ? lock.harmony.revision : 0);
  if (!plan.hasUpdate) {
    console.log(`[upstream-sync] 已是最新：上游 v${upstream.versionName} (code ${upstream.versionCode}, ${upstream.commit.slice(0, 10)})`);
    return;
  }
  console.log(
    `[upstream-sync] 发现更新：${lock && lock.upstream ? `v${lock.upstream.versionName} (${String(lock.upstream.commit).slice(0, 10)})` : '无基线'} -> ` +
      `v${upstream.versionName} (code ${upstream.versionCode}, ${upstream.commit.slice(0, 10)})；` +
      `鸿蒙版本 ${plan.harmonyVersionName}（versionCode ${plan.harmonyVersionCode}）`,
  );
}

function argValue(name) {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : '';
}

async function cmdApply() {
  const lock = existsSync(join(ROOT, LOCK_PATH)) ? readJson(join(ROOT, LOCK_PATH)) : null;
  const map = readJson(join(ROOT, MAP_PATH));

  let upstreamVersionName = argValue('--upstream-version');
  let upstreamVersionCode = Number(argValue('--upstream-code') || '0');
  let upstreamCommit = argValue('--upstream-commit');
  let changelog = '';
  if (!upstreamVersionName || !upstreamVersionCode || !upstreamCommit) {
    const fetched = await fetchUpstreamInfo();
    upstreamVersionName = fetched.versionName;
    upstreamVersionCode = fetched.versionCode;
    upstreamCommit = fetched.commit;
    changelog = fetched.changelog;
  } else {
    try {
      const inf = await fetchUpstreamInfo();
      changelog = inf.changelog;
    } catch {
      changelog = '';
    }
  }

  const plan = computeSyncPlan(lock, { versionName: upstreamVersionName, versionCode: upstreamVersionCode, commit: upstreamCommit });
  if (!plan.hasUpdate) {
    console.log('[upstream-sync] 上游无变化，跳过版本更新。');
    setOutput('applied', 'false');
    return;
  }

  // 1. bump app.json5 + entry oh-package.json5
  const appPath = join(ROOT, APP_JSON5);
  writeText(appPath, replaceAppJson5Versions(readText(appPath), plan.harmonyVersionName, plan.harmonyVersionCode));
  const pkgPath = join(ROOT, ENTRY_PACKAGE);
  writeText(pkgPath, replacePackageVersion(readText(pkgPath), upstreamVersionName));
  writeText(
    join(ROOT, VERSION_TS),
    renderVersionModule({
      harmonyVersionName: plan.harmonyVersionName,
      harmonyVersionCode: plan.harmonyVersionCode,
      upstreamVersionName,
      upstreamVersionCode,
    }),
  );

  // 2. update lock
  const now = new Date().toISOString();
  const nextLock = {
    upstream: {
      repo: UPSTREAM_REPO,
      branch: UPSTREAM_BRANCH,
      versionName: upstreamVersionName,
      versionCode: upstreamVersionCode,
      commit: upstreamCommit,
      syncedAt: now,
    },
    harmony: {
      versionName: plan.harmonyVersionName,
      versionCode: plan.harmonyVersionCode,
      revision: plan.revision,
    },
  };
  writeText(join(ROOT, LOCK_PATH), JSON.stringify(nextLock, null, 2) + '\n');

  // 3. compare + classify changed files
  const cmp = await fetchCompareFiles(UPSTREAM_REPO, plan.previousCommit, upstreamCommit);
  const classified = cmp.available ? classifyFiles(cmp.files, map) : null;
  const changelogSection = extractChangelogSection(changelog, upstreamVersionName);
  const section = renderChangeSection(
    {
      upstreamVersionName,
      upstreamVersionCode,
      upstreamCommit,
      previousCommit: plan.previousCommit,
      harmonyVersionName: plan.harmonyVersionName,
      harmonyVersionCode: plan.harmonyVersionCode,
    },
    { now, changelogSection, classified, compareAvailable: cmp.available },
  );

  const changesPath = join(ROOT, CHANGES_DOC);
  const existing = existsSync(changesPath) ? readText(changesPath) : CHANGES_HEADER;
  const marker = existing.indexOf('\n## ');
  const head = marker >= 0 ? existing.slice(0, marker + 1) : existing.replace(/\s*$/, '\n\n');
  writeText(changesPath, head + section + '\n' + (marker >= 0 ? existing.slice(marker + 1) : ''));

  // 4. issue body for the porting checklist
  const issue = [];
  issue.push(`上游 [${UPSTREAM_REPO}](${`https://github.com/${UPSTREAM_REPO}`}) 已更新到 **v${upstreamVersionName}**（code ${upstreamVersionCode}，\`${upstreamCommit.slice(0, 10)}\`）。`);
  issue.push('');
  issue.push(`已自动生成鸿蒙版本 **${plan.harmonyVersionName}**（versionCode ${plan.harmonyVersionCode}），版本号已提交，工作流将自动编译并发布未签名/已签名 HAP。`);
  issue.push('');
  issue.push('### 需要人工核对/移植的内容');
  issue.push('');
  if (classified && classified.areas.length > 0) {
    for (const area of classified.areas) {
      const mods = area.harmony.length > 0 ? area.harmony.map((p) => '`' + p + '`').join('、') : '（未映射，需判断是否影响鸿蒙端）';
      issue.push(`- [ ] **${area.name}**：上游 ${area.matched.length} 个文件变更 → 核对 ${mods}`);
    }
  } else {
    issue.push('- [ ] 本次无法获取改动文件列表，请查看完整对照：`docs/upstream-changes.md`');
  }
  issue.push('');
  issue.push('移植步骤：');
  issue.push('1. 阅读 `docs/upstream-changes.md` 最新一节，确认上游行为变化（对照 `docs/feature-matrix.md`）。');
  issue.push('2. 把需要移植的逻辑先写进 `harmony/entry/src/main/ets/core/*.ts`（纯 TS，可直接 `node tools/run_tests.mjs` 验证）。');
  issue.push('3. 在 `tools/tests/*.test.ts` 增加断言，再接入 `services/*.ts` 与 `.ets` 页面。');
  issue.push('4. 在下方勾选并关闭本 issue。');
  issue.push('');
  issue.push('> 上游更新日志摘录见 `docs/upstream-changes.md`。');
  mkdirSync(join(ROOT, 'tmp'), { recursive: true });
  writeText(join(ROOT, 'tmp', 'porting_issue.md'), issue.join('\n') + '\n');
  writeText(join(ROOT, 'tmp', 'porting_issue_title.txt'), `上游 v${upstreamVersionName} 已发布：核对/移植鸿蒙端（${plan.harmonyVersionName}）\n`);

  setOutput('applied', 'true');
  setOutput('harmony_version', plan.harmonyVersionName);
  setOutput('harmony_code', plan.harmonyVersionCode);
  setOutput('revision', plan.revision);
  console.log(`[upstream-sync] 已生成 ${plan.harmonyVersionName} (${plan.harmonyVersionCode})，更新了 ${LOCK_PATH}、${APP_JSON5}、${ENTRY_PACKAGE}、${VERSION_TS}、${CHANGES_DOC}`);
}

function cmdVerify() {
  const errors = [];
  const lock = readJson(join(ROOT, LOCK_PATH));
  const app = parseAppJson5Versions(readText(join(ROOT, APP_JSON5)));
  if (!app) errors.push('无法解析 AppScope/app.json5 的版本字段');
  const pkgText = readText(join(ROOT, ENTRY_PACKAGE));
  const pkg = JSON.parse(pkgText);
  if (app) {
    if (app.versionName !== lock.harmony.versionName) {
      errors.push(`app.json5 versionName=${app.versionName} 与 upstream.lock.json (${lock.harmony.versionName}) 不一致`);
    }
    if (app.versionCode !== lock.harmony.versionCode) {
      errors.push(`app.json5 versionCode=${app.versionCode} 与 upstream.lock.json (${lock.harmony.versionCode}) 不一致`);
    }
    const expectedPrefix = `${lock.upstream.versionName}-harmony.`;
    if (!app.versionName.startsWith(expectedPrefix)) {
      errors.push(`app.json5 versionName=${app.versionName} 应以 ${expectedPrefix} 开头`);
    }
  }
  if (pkg.version !== lock.upstream.versionName) {
    errors.push(`entry/oh-package.json5 version=${pkg.version} 应为上游版本 ${lock.upstream.versionName}`);
  }
  const versionTsPath = join(ROOT, VERSION_TS);
  const versionTs = existsSync(versionTsPath) ? readText(versionTsPath) : '';
  const expectedModule = renderVersionModule({
    harmonyVersionName: lock.harmony.versionName,
    harmonyVersionCode: lock.harmony.versionCode,
    upstreamVersionName: lock.upstream.versionName,
    upstreamVersionCode: lock.upstream.versionCode,
  });
  if (versionTs !== expectedModule) {
    errors.push(`${VERSION_TS} 与 upstream.lock.json 不一致，请运行 node tools/upstream_sync.mjs apply 重新生成`);
  }
  if (errors.length > 0) {
    for (const e of errors) console.error(`[verify] ${e}`);
    process.exit(1);
  }
  console.log(
    `[verify] OK: ${lock.harmony.versionName} (versionCode ${lock.harmony.versionCode}) ← 上游 v${lock.upstream.versionName} (code ${lock.upstream.versionCode}, ${String(lock.upstream.commit).slice(0, 10)})`,
  );
}

function cmdNotes() {
  const lock = readJson(join(ROOT, LOCK_PATH));
  const out = argValue('--out') || 'release_notes.md';
  const changesPath = join(ROOT, CHANGES_DOC);
  let latest = '';
  if (existsSync(changesPath)) {
    const text = readText(changesPath);
    const start = text.indexOf('\n## ');
    if (start >= 0) {
      const rest = text.slice(start + 1);
      const next = rest.indexOf('\n## ', 1);
      latest = (next >= 0 ? rest.slice(0, next) : rest).trim();
    }
  }
  const signed = argValue('--signed') === 'true';
  const appText = readText(join(ROOT, APP_JSON5));
  const bundleName = (/"bundleName"\s*:\s*"([^"]+)"/.exec(appText) || [])[1] || 'eu.kanade.mihonsy.harmony';
  const hapName = `MihonSY-harmony-${lock.harmony.versionName}-release-${signed ? 'signed' : 'unsigned'}.hap`;
  const lines = [];
  lines.push(`# MihonSY Harmony ${lock.harmony.versionName}`);
  lines.push('');
  lines.push(`- 对应上游：\`${lock.upstream.repo}\` v${lock.upstream.versionName}（versionCode ${lock.upstream.versionCode}，提交 \`${String(lock.upstream.commit).slice(0, 10)}\`）`);
  lines.push(`- 鸿蒙 versionCode：${lock.harmony.versionCode}；目标架构：arm64-v8a；bundleName：\`${bundleName}\``);
  lines.push(`- 系统兼容：最低 HarmonyOS 5.0（API 12）；使用 HarmonyOS 7.0（API 26）SDK 编译，target API 26（release build）`);
  lines.push(`- 图标使用上游 MihonSY 原版图标（\`app/src/main/ic_launcher-web.png\`）`);
  lines.push(`- 底部导航：6 页签（书架 / 更新 / 历史 / 书签 / 浏览 / 更多）浮动胶囊 Dock，接入鸿蒙「智感握姿」跟随握持手左右移动`);
  lines.push(`- 仓库：应用不内置任何扩展仓库链接，在「扩展与仓库」中自行添加（支持 index.pb 与 index.min.json）`);
  lines.push(`- 存储：下载的漫画图片（comics/）与 JSON / CSV 配置备份（config/）保存到系统「下载」文件夹的应用目录（Download/包名/）`);
  lines.push(`- 安装包：${signed ? `**已签名**（\`${hapName}\`），可直接用 hdc 安装到签名 Profile 包含的设备` : `本次仅产出**未签名** HAP（仓库未配置签名 Secrets），需要按 docs/publish-and-build.md 签名后再安装`}`);
  lines.push('');
  lines.push('## 安装');
  lines.push('');
  lines.push('```bash');
  if (signed) {
    lines.push(`hdc install -r ${hapName}`);
  } else {
    lines.push('# 先在 DevEco Studio 26 中启用自动签名后 Build，或按 docs/publish-and-build.md 签名，再安装：');
    lines.push(`hdc install -r MihonSY-harmony-${lock.harmony.versionName}-release-signed.hap`);
  }
  lines.push('```');
  lines.push('');
  lines.push('> 若设备上已有旧的 `eu.kanade.mihonsy`（Android 版 / 旧鸿蒙版），本版已改用独立包名 `' + bundleName + '`，可与之共存，无需卸载旧应用。');
  lines.push('> 本版 HAP 为纯 ArkTS 原生移植，不含 Android 运行时与 APK 扩展，因此体积（约 2 MB）远小于上游 Android APK（约 78 MB），属正常现象。');
  lines.push('');
  if (latest) {
    lines.push('## 本次同步说明');
    lines.push('');
    lines.push(latest);
    lines.push('');
  }
  lines.push('> 未签名 HAP 无法直接安装（`install sign info inconsistent`）。签名材料说明与 CI Secrets 配置见 `docs/publish-and-build.md`。');
  lines.push('');
  writeText(join(ROOT, out), lines.join('\n'));
  console.log(`[notes] 已写入 ${out}`);
}

async function main() {
  const cmd = process.argv[2] || 'check';
  if (cmd === 'check') await cmdCheck();
  else if (cmd === 'apply') await cmdApply();
  else if (cmd === 'verify') cmdVerify();
  else if (cmd === 'notes') cmdNotes();
  else {
    console.error('用法: node tools/upstream_sync.mjs <check|apply|verify|notes> [options]');
    process.exit(2);
  }
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((err) => {
    console.error(`[upstream-sync] 失败：${err && err.stack ? err.stack : err}`);
    process.exit(1);
  });
}
