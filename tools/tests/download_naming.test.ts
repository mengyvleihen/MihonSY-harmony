// Pure helpers that name exported chapter images / config files in the system Download folder.
import assert from 'node:assert/strict';
import {
  chapterExportRelDir,
  configExportRelDir,
  detectImageExtension,
  pageFileName,
  sanitizeFileSegment,
} from '../.build/core/download_naming.ts';

{
  assert.equal(sanitizeFileSegment('第1话: 开始/重逢?', 60, 'fallback'), '第1话_ 开始_重逢_');
  assert.equal(sanitizeFileSegment('   ', 60, 'fallback'), 'fallback');
  assert.equal(sanitizeFileSegment('..', 60, 'fallback'), 'fallback');
  assert.equal(sanitizeFileSegment('a'.repeat(100), 10, 'x'), 'aaaaaaaaaa');
  assert.equal(sanitizeFileSegment('name. ', 60, 'x'), 'name');
  assert.equal(sanitizeFileSegment('tab\there', 60, 'x'), 'tabhere');
}

{
  assert.equal(detectImageExtension(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(detectImageExtension(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
  assert.equal(detectImageExtension(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), 'gif');
  assert.equal(
    detectImageExtension(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    'webp',
  );
  assert.equal(detectImageExtension(new Uint8Array([1, 2])), 'jpg');
}

{
  assert.equal(pageFileName(0, 'jpg'), '001.jpg');
  assert.equal(pageFileName(9, 'png'), '010.png');
  assert.equal(pageFileName(999, 'webp'), '1000.webp');
  assert.equal(chapterExportRelDir('葬送的芙莉莲', '第1话'), 'comics/葬送的芙莉莲/第1话');
  assert.equal(chapterExportRelDir('a/b', 'c:d'), 'comics/a_b/c_d');
  assert.equal(configExportRelDir(), 'config');
}

console.log('test_download_naming: ok');
