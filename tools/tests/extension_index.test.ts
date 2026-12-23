// Extension index parsing against the real repository indexes (fixtures under tools/fixtures).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { gunzip, inflateRaw } from '../.build/core/inflate.ts';
import { u64ToDecimal } from '../.build/core/pb.ts';
import {
  extensionAllowed,
  indexLanguages,
  parseExtensionIndex,
  parseKeiyoushiIndex,
  normalizeRepoUrl,
  parseLegacyJsonIndex,
  queryExtensions,
  repoNameFromUrl,
  resolveRepoFile,
} from '../.build/core/extension_index.ts';
import { NSFW_MIXED, NSFW_NSFW, NSFW_SAFE } from '../.build/core/models.ts';

const here = dirname(fileURLToPath(import.meta.url));
const fx = join(here, '..', 'fixtures');
// The app ships no built-in repositories; these are just representative index URLs for the parsers.
const KEY_URL = 'https://example.test/pb-repo/repo/index.pb';
const COPY_URL = 'https://example.test/json-repo/repo/index.min.json';

// --- inflate: DEFLATE raw stream generated with zlib (fixed + dynamic Huffman) ---------
import { deflateRawSync, gzipSync } from 'node:zlib';
{
  const text = 'MihonSY harmony '.repeat(400) + '拷贝漫画 1234567890';
  const raw = deflateRawSync(Buffer.from(text, 'utf8'));
  assert.equal(Buffer.from(inflateRaw(new Uint8Array(raw))).toString('utf8'), text);
  const gz = gzipSync(Buffer.from(text, 'utf8'));
  assert.equal(Buffer.from(gunzip(new Uint8Array(gz))).toString('utf8'), text);
  // stored block
  const stored = deflateRawSync(Buffer.from('x'), { level: 0 });
  assert.equal(Buffer.from(inflateRaw(new Uint8Array(stored))).toString('utf8'), 'x');
}

// --- 64-bit varint to decimal ---------------------------------------------------------
{
  assert.equal(u64ToDecimal(0, 0), '0');
  assert.equal(u64ToDecimal(0, 42), '42');
  assert.equal(u64ToDecimal(1, 0), '4294967296');
  // 9124545289113350724 = hi 2124473752, lo 3062936132 (first source id of the live keiyoushi index)
  assert.equal(u64ToDecimal(2124473752, 3062936132), '9124545289113350724');
}

// --- keiyoushi index.pb (gzip + protobuf v2) ------------------------------------------
{
  const bytes = new Uint8Array(readFileSync(join(fx, 'keiyoushi.index.pb')));
  const idx = parseExtensionIndex(bytes, KEY_URL, 'Keiyoushi');
  assert.equal(idx.format, 'pb-v2');
  assert.equal(idx.meta.repoName, 'Keiyoushi');
  assert.equal(idx.meta.shortName, 'KEI');
  assert.equal(idx.meta.fingerprint.length, 64);
  assert.equal(idx.meta.website, 'https://keiyoushi.github.io');
  assert.ok(idx.extensions.length > 1500, `expected >1500 extensions, got ${idx.extensions.length}`);

  const achy = idx.extensions.find((e) => e.pkg === 'eu.kanade.tachiyomi.extension.all.achymanga');
  assert.ok(achy, 'AchyManga extension present');
  assert.equal(achy.name, 'AchyManga');
  assert.equal(achy.version, '1.6.1');
  assert.equal(achy.code, 106001);
  assert.equal(achy.extLibVersion, '1.6');
  assert.equal(achy.lang, 'all');
  assert.equal(achy.nsfw, NSFW_MIXED);
  assert.match(achy.apkUrl, /^https:\/\/github\.com\/keiyoushi\/extensions\/releases\/download\/.*\.apk$/);
  assert.match(achy.jarUrl, /\.jar$/);
  assert.match(achy.iconUrl, /ic_launcher\.png$/);
  assert.equal(achy.apkName, 'tachiyomi-all.achymanga-v1.6.1.apk');
  const firstSource = achy.sources[0];
  assert.equal(firstSource.id, '9124545289113350724');
  assert.equal(firstSource.name, 'AchyManga');
  assert.equal(firstSource.baseUrl, 'https://achymanga.online');
  assert.equal(firstSource.lang, 'es');
  assert.equal(firstSource.pkg, achy.pkg);

  // NSFW level mapping verified with known extensions (nhentai -> 3, MangaDex -> 2, Manhua Plus -> 1)
  const byPkg = (pkg: string) => idx.extensions.find((e) => e.pkg === pkg);
  assert.equal(byPkg('eu.kanade.tachiyomi.extension.all.nhentaito')?.nsfw, NSFW_NSFW);
  assert.equal(byPkg('eu.kanade.tachiyomi.extension.all.mangadex')?.nsfw, NSFW_MIXED);
  assert.equal(byPkg('eu.kanade.tachiyomi.extension.en.manhuaplus')?.nsfw, NSFW_SAFE);
  assert.equal(byPkg('eu.kanade.tachiyomi.extension.zh.baozimanhua')?.lang, 'zh');

  // zh language filter + search
  const langs = indexLanguages(idx.extensions);
  assert.ok(langs.includes('zh'));
  assert.ok(!langs.includes('all'));
  const zh = queryExtensions(idx.extensions, { lang: 'zh', text: '', contentPref: NSFW_NSFW });
  assert.ok(zh.length > 50);
  assert.ok(zh.every((e) => e.lang === 'zh' || e.lang === 'all'));
  assert.ok(!extensionAllowed(byPkg('eu.kanade.tachiyomi.extension.all.nhentaito')!, NSFW_MIXED));
  assert.ok(extensionAllowed(byPkg('eu.kanade.tachiyomi.extension.all.mangadex')!, NSFW_MIXED));
  assert.ok(!extensionAllowed(byPkg('eu.kanade.tachiyomi.extension.all.mangadex')!, NSFW_SAFE));
  const search = queryExtensions(idx.extensions, { lang: 'all', text: 'mangadex', contentPref: NSFW_MIXED });
  assert.ok(search.some((e) => e.pkg === 'eu.kanade.tachiyomi.extension.all.mangadex'));
  // sorting is by lowercase name
  for (let i = 1; i < search.length; i++) {
    assert.ok(search[i - 1].name.toLowerCase() <= search[i].name.toLowerCase());
  }

  // idempotent: calling the specific parser on already-unzipped protobuf works too
  const plain = gunzip(bytes);
  const idx2 = parseKeiyoushiIndex(plain, KEY_URL, 'Keiyoushi');
  assert.equal(idx2.extensions.length, idx.extensions.length);
}

// --- copymanga-copy20 index.min.json (legacy format) ----------------------------------
{
  const bytes = new Uint8Array(readFileSync(join(fx, 'copymanga-copy20.index.min.json')));
  const idx = parseExtensionIndex(bytes, COPY_URL, 'TheNano (copymanga-copy20)');
  assert.equal(idx.format, 'json-legacy');
  assert.equal(idx.extensions.length, 5);
  const cm = idx.extensions[0];
  assert.equal(cm.pkg, 'eu.kanade.tachiyomi.extension.zh.copymanga');
  assert.equal(cm.name, 'Tachiyomi: CopyManga');
  assert.equal(cm.version, '1.6.90');
  assert.equal(cm.code, 90);
  assert.equal(cm.lang, 'zh');
  assert.equal(cm.nsfw, NSFW_NSFW);
  assert.equal(cm.apkUrl, COPY_URL.replace('index.min.json', 'tachiyomi-zh.copymanga-v1.6.90.apk'));
  assert.equal(cm.sources.length, 1);
  assert.equal(cm.sources[0].id, '6696312508930833206');
  assert.equal(cm.sources[0].name, '拷贝漫画');
  assert.equal(cm.sources[0].baseUrl, 'https://www.copy5000.com');
  assert.equal(cm.sources[0].pkg, cm.pkg);
  const vomic = idx.extensions.find((e) => e.pkg.endsWith('.vomicmh'))!;
  assert.equal(vomic.nsfw, NSFW_SAFE);
  // every extension in the repo resolves to an absolute apk url under /repo/
  for (const e of idx.extensions) {
    assert.ok(e.apkUrl.startsWith('https://example.test/json-repo/repo/'));
    assert.ok(e.apkUrl.endsWith('.apk'));
  }
  // 1.6.90 → the repo announces "extension API 1.6"
  assert.ok(idx.extensions.some((e) => e.name.includes('BaoziManhuaPlus')));
  assert.ok(idx.extensions.some((e) => e.name.includes('ManwaYuPlus')));
  assert.ok(idx.extensions.some((e) => e.pkg.endsWith('.hipmh')));
}

// --- helpers ---------------------------------------------------------------------------
{
  assert.equal(resolveRepoFile('https://x.test/repo/index.min.json', 'a.apk'), 'https://x.test/repo/a.apk');
  assert.equal(resolveRepoFile('https://x.test/repo/index.min.json', 'https://cdn/a.apk'), 'https://cdn/a.apk');
  assert.throws(() => parseExtensionIndex(new Uint8Array([1, 2, 3]), 'u', 'n'));
  assert.throws(() => parseLegacyJsonIndex('{}', 'u', 'n'));
  // repository URL normalisation (user supplied links only)
  assert.equal(normalizeRepoUrl('  example.test/repo/index.min.json/  '), 'https://example.test/repo/index.min.json');
  assert.equal(normalizeRepoUrl('http://example.test/repo/index.pb'), 'http://example.test/repo/index.pb');
  assert.equal(normalizeRepoUrl(''), '');
  assert.equal(repoNameFromUrl('https://example.test/my-repo/repo/index.pb'), 'my-repo/repo');
  assert.equal(repoNameFromUrl('https://example.test/index.min.json'), 'example.test');
}

console.log('test_extension_index: ok');
