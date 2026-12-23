#!/usr/bin/env node
/**
 * Zero-dependency test runner for the pure-TS core of the HarmonyOS port.
 *
 * ArkTS imports sibling modules without a file extension (`./pb`), which Node's native
 * type-stripping ESM loader does not resolve. This script copies the pure modules into
 * tools/.build with `.ts` extensions added to relative imports, then runs every
 * tools/tests/*.test.ts with `node`.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const etsDir = join(here, '..', 'harmony', 'entry', 'src', 'main', 'ets');

rmSync(join(here, '.build'), { recursive: true, force: true });

const dirs = ['core', 'sources'];
for (const d of dirs) {
  const srcDir = join(etsDir, d);
  const outDir = join(here, '.build', d);
  mkdirSync(outDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    if (!name.endsWith('.ts')) continue;
    let src = readFileSync(join(srcDir, name), 'utf8');
    src = src.replace(/from '(\.\.?\/[A-Za-z0-9_\/]+)'/g, (m, p) => (p.endsWith('.ts') ? m : `from '${p}.ts'`));
    writeFileSync(join(outDir, name), src);
  }
}

const testsDir = join(here, 'tests');
const tests = readdirSync(testsDir).filter((f) => f.endsWith('.test.ts')).sort();
let failed = 0;
for (const t of tests) {
  const res = spawnSync(process.execPath, [join(testsDir, t)], { stdio: 'inherit' });
  if (res.status !== 0) {
    failed++;
    console.error(`FAIL ${t}`);
  } else {
    console.log(`PASS ${t}`);
  }
}
if (failed > 0) {
  console.error(`${failed} test file(s) failed`);
  process.exit(1);
}
console.log(`All ${tests.length} test file(s) passed.`);
