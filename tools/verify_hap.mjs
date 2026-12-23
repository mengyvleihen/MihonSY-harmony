#!/usr/bin/env node
/**
 * Validates a built HarmonyOS HAP (pure Node, no external deps):
 *   - ZIP integrity + required entries and their sizes
 *   - module.json: bundleName / version / buildMode / target API level (must be HarmonyOS 7 / API 26+)
 *   - every page in resources/base/profile/main_pages.json is present in ets/modules.abc
 *
 * Usage: node tools/verify_hap.mjs <file.hap>
 */
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const EXPECTED_BUNDLE = 'eu.kanade.mihonsy.harmony';
const MIN_TARGET_API = 26000000;

function fail(msg) {
  console.error(`[verify_hap] FAIL: ${msg}`);
  process.exit(1);
}

/** Minimal ZIP central-directory reader. Returns Map<name, Buffer>. */
function readZip(buf) {
  // Locate End Of Central Directory (0x06054b50), scanning backwards (comment <= 64KB).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) fail('不是有效的 ZIP/HAP（未找到 EOCD）');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) fail('ZIP 中央目录损坏');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    // Local file header: skip its own name/extra lengths.
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + compSize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = inflateRawSync(raw);
    else fail(`ZIP 条目 ${name} 使用了不支持的压缩方式 ${method}`);
    entries.set(name, { data, compSize });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

const file = process.argv[2];
if (!file) fail('用法: node tools/verify_hap.mjs <file.hap>');
const buf = readFileSync(file);
if (buf.length < 1024) fail(`HAP 大小异常（${buf.length} 字节），疑似截断`);
const entries = readZip(buf);

const required = [
  'module.json',
  'pack.info',
  'resources.index',
  'ets/modules.abc',
  'libs/arm64-v8a/libenhance.so',
  'resources/base/media/app_icon.png',
  'resources/base/profile/main_pages.json',
];
for (const name of required) {
  if (!entries.has(name)) fail(`缺少关键条目: ${name}`);
}

// No ZIP entry may be truncated / empty.
let rawTotal = 0;
const rows = [];
for (const [name, { compSize, data }] of [...entries.entries()].sort((a, b) => b[1].data.length - a[1].data.length)) {
  if (data.length === 0) fail(`条目为空: ${name}`);
  rawTotal += compSize;
  rows.push([name, data.length, compSize]);
}

const moduleJson = JSON.parse(entries.get('module.json').data.toString('utf8'));
const app = moduleJson.app || {};
const mod = moduleJson.module || {};
const lock = JSON.parse(readFileSync(new URL('../upstream.lock.json', import.meta.url), 'utf8'));
const harmony = lock.harmony || {};

const checks = [
  ['bundleName', app.bundleName, EXPECTED_BUNDLE],
  ['versionName', app.versionName, harmony.versionName],
  ['versionCode', app.versionCode, harmony.versionCode],
  ['buildMode', app.buildMode, 'release'],
  ['debug', app.debug, false],
  ['bundleType', app.bundleType, 'app'],
];
for (const [label, actual, expected] of checks) {
  if (actual !== expected) fail(`${label}=${JSON.stringify(actual)}，期望 ${JSON.stringify(expected)}`);
}
if (!(Number(app.targetAPIVersion) >= MIN_TARGET_API)) {
  fail(`targetAPIVersion=${app.targetAPIVersion} 低于 HarmonyOS 7.0 (API 26 / ${MIN_TARGET_API})`);
}
const compileSdk = String(app.compileSdkVersion || '');
if (!compileSdk.startsWith('26.')) fail(`compileSdkVersion=${compileSdk}，期望 26.x（HarmonyOS 7.0 SDK）`);

// Every declared page must exist in the compiled ArkTS bytecode.
const pages = JSON.parse(entries.get('resources/base/profile/main_pages.json').data.toString('utf8')).src || [];
const abc = entries.get('ets/modules.abc').data;
for (const page of pages) {
  const leaf = page.split('/').pop();
  if (!abc.includes(Buffer.from(leaf))) fail(`页面 ${page} 未编译进 ets/modules.abc`);
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`HAP: ${file}`);
console.log(`大小: ${buf.length} 字节 (${(buf.length / 1024 / 1024).toFixed(2)} MB)，压缩条目合计 ${kb(rawTotal)}，解压后合计 ${kb(rows.reduce((s, r) => s + r[1], 0))}`);
console.log(`bundleName=${app.bundleName} versionName=${app.versionName} versionCode=${app.versionCode} targetAPIVersion=${app.targetAPIVersion} compileSdkVersion=${app.compileSdkVersion}`);
console.log(`页面数: ${pages.length}（全部已编译进 modules.abc）`);
console.log('| 条目 | 解压后 | 压缩后 |');
console.log('| --- | ---: | ---: |');
for (const [name, size, comp] of rows) console.log(`| ${name} | ${kb(size)} | ${kb(comp)} |`);
console.log('[verify_hap] OK');
