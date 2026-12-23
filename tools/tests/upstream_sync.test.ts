// Unit tests for tools/upstream_sync.mjs (pure helpers only; no network).
import {
  parseUpstreamVersion,
  harmonyVersionName,
  harmonyVersionCode,
  extractChangelogSection,
  parseAppJson5Versions,
  replaceAppJson5Versions,
  classifyFiles,
  computeSyncPlan,
  renderChangeSection,
  renderVersionModule,
  replacePackageVersion,
} from '../upstream_sync.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;

function eq<T>(actual: T, expected: T, label: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failed++;
    console.error(`FAIL ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  } else {
    console.log(`ok   ${label}`);
  }
}

const gradle = `
android {
    defaultConfig {
        applicationId = "eu.kanade.mihonsy"
        versionCode = 13
        versionName = "1.4.0"
    }
}
`;
eq(parseUpstreamVersion(gradle), { versionName: '1.4.0', versionCode: 13 }, 'parseUpstreamVersion');
eq(harmonyVersionName('1.4.0', 1), '1.4.0-harmony.1', 'harmonyVersionName');
eq(harmonyVersionCode('1.4.0', 1), 1140001, 'harmonyVersionCode 1.4.0 r1');
eq(harmonyVersionCode('1.10.2', 3), 1200203, 'harmonyVersionCode 1.10.2 r3');

const changelog = `# Changelog

## v1.4.0 (MihonSY)

### 新增
- 亮度调节

## v1.3.0 (MihonSY)

- old
`;
eq(
  extractChangelogSection(changelog, '1.4.0'),
  '## v1.4.0 (MihonSY)\n\n### 新增\n- 亮度调节',
  'extractChangelogSection',
);
eq(extractChangelogSection(changelog, '9.9.9'), '', 'extractChangelogSection missing');

const appText = `{
  "app": {
    "bundleName": "eu.kanade.mihonsy",
    "versionCode": 1002001,
    "versionName": "1.2.1",
    "icon": "$media:app_icon"
  }
}
`;
const parsed = parseAppJson5Versions(appText);
eq(parsed, { versionCode: 1002001, versionName: '1.2.1' }, 'parseAppJson5Versions');
const bumped = replaceAppJson5Versions(appText, '1.4.0-harmony.1', 1140001);
eq(parseAppJson5Versions(bumped), { versionCode: 1140001, versionName: '1.4.0-harmony.1' }, 'replaceAppJson5Versions');
eq(bumped.includes('"bundleName": "eu.kanade.mihonsy"'), true, 'replace keeps other fields');

const map = JSON.parse(readFileSync(join(here, '..', 'upstream_map.json'), 'utf8'));
const classified = classifyFiles(
  [
    { filename: 'README.md', status: 'modified', additions: 1, deletions: 0 },
    { filename: 'app/src/main/java/eu/kanade/tachiyomi/data/sync/MergeRules.kt', status: 'modified', additions: 3, deletions: 1 },
    { filename: 'app/src/main/java/eu/kanade/presentation/reader/settings/ImageEnhancementPage.kt', status: 'modified', additions: 2, deletions: 2 },
    { filename: 'app/src/main/java/eu/kanade/some/Unmapped.kt', status: 'added', additions: 9, deletions: 0 },
    { filename: 'app/src/main/java/eu/kanade/tachiyomi/data/database/migration/Migration.kt', status: 'modified', additions: 1, deletions: 1 },
  ],
  map,
);
eq(classified.ignoredCount, 1, 'classify ignores README.md');
eq(classified.areas.map((a: { name: string }) => a.name), [
  '同步（WebDAV / 轻通道 / 触发器 / 账本）',
  '图像增强 / 条漫 / 阅读器',
  '其他（未映射，需人工判断）',
  '数据库 / 迁移',
], 'classify areas order');
eq(classified.areas[0].matched[0].filename, 'app/src/main/java/eu/kanade/tachiyomi/data/sync/MergeRules.kt', 'classify sync bucket');
eq(classified.areas[0].harmony.includes('harmony/entry/src/main/ets/core/sync_core.ts'), true, 'classify sync harmony mapping');

const lock = {
  upstream: { versionName: '1.4.0', versionCode: 13, commit: 'aaa' },
  harmony: { versionName: '1.4.0-harmony.1', versionCode: 1140001, revision: 1 },
};
eq(computeSyncPlan(lock, { versionName: '1.4.0', versionCode: 13, commit: 'aaa' }), { hasUpdate: false }, 'plan unchanged');
eq(
  computeSyncPlan(lock, { versionName: '1.4.0', versionCode: 13, commit: 'bbb' }),
  { hasUpdate: true, revision: 2, harmonyVersionName: '1.4.0-harmony.2', harmonyVersionCode: 1140002, previousCommit: 'aaa' },
  'plan same version new commit',
);
eq(
  computeSyncPlan(lock, { versionName: '1.5.0', versionCode: 14, commit: 'ccc' }),
  { hasUpdate: true, revision: 1, harmonyVersionName: '1.5.0-harmony.1', harmonyVersionCode: 1150001, previousCommit: 'aaa' },
  'plan new version resets revision',
);

const section = renderChangeSection(
  {
    upstreamVersionName: '1.5.0',
    upstreamVersionCode: 14,
    upstreamCommit: 'cccccccccccc',
    previousCommit: 'aaaaaaaaaaaa',
    harmonyVersionName: '1.5.0-harmony.1',
    harmonyVersionCode: 1150001,
  },
  {
    now: '2026-12-23T00:00:00.000Z',
    changelogSection: '## v1.5.0\n\n- 新特性',
    classified,
    compareAvailable: true,
  },
);
eq(section.includes('## 1.5.0-harmony.1（上游 v1.5.0 / code 14）'), true, 'render section title');
eq(section.includes('[ ] 待核对/移植'), true, 'render checklist boxes');
eq(section.includes('`aaaaaaaaaa` → `cccccccccc`'), true, 'render commit range');

// Same-version upstream commits (revision bump only) keep entry/oh-package.json5 and app.json5 version values
// unchanged; replacing them must be a no-op instead of throwing "field not found".
{
  const pkg = '{\n  "name": "entry",\n  "version": "1.4.0"\n}\n';
  eq(replacePackageVersion(pkg, '1.4.0'), pkg, 'replacePackageVersion same value is a no-op');
  eq(replacePackageVersion(pkg, '1.5.0').includes('"version": "1.5.0"'), true, 'replacePackageVersion bumps');
  let threw = false;
  try {
    replacePackageVersion('{ "name": "x" }', '1.4.0');
  } catch {
    threw = true;
  }
  eq(threw, true, 'replacePackageVersion missing field throws');

  const app = '{\n  "app": {\n    "versionCode": 1140001,\n    "versionName": "1.4.0-harmony.1"\n  }\n}\n';
  eq(replaceAppJson5Versions(app, '1.4.0-harmony.1', 1140001), app, 'replaceAppJson5Versions same values is a no-op');
  const bumped = replaceAppJson5Versions(app, '1.4.0-harmony.2', 1140002);
  eq(bumped.includes('"versionCode": 1140002') && bumped.includes('"versionName": "1.4.0-harmony.2"'), true, 'replaceAppJson5Versions bumps');
}

const versionTs = renderVersionModule({
  harmonyVersionName: '1.4.0-harmony.1',
  harmonyVersionCode: 1140001,
  upstreamVersionName: '1.4.0',
  upstreamVersionCode: 13,
});
eq(versionTs.includes("APP_VERSION_NAME = '1.4.0-harmony.1'"), true, 'renderVersionModule name');
eq(versionTs.includes('APP_VERSION_CODE = 1140001'), true, 'renderVersionModule code');
eq(versionTs.includes("UPSTREAM_VERSION_NAME = '1.4.0'"), true, 'renderVersionModule upstream');

if (failed > 0) {
  console.error(`${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('upstream_sync: all assertions passed');
