// text helpers, backup envelope, CSV export.
import assert from 'node:assert/strict';
import {
  ellipsize,
  extractChapterNumber,
  formatProgress,
  hostOf,
  naturalCompare,
  originOf,
  parseDateLoose,
  resolveUrl,
} from '../.build/core/text_utils.ts';
import {
  createBackup,
  csvEscape,
  libraryToCsv,
  parseBackup,
  statusLabel,
  summarizeBackup,
} from '../.build/core/backup_core.ts';

// chapter numbers
assert.equal(extractChapterNumber('第12话'), 12);
assert.equal(extractChapterNumber('第 12.5 話'), 12.5);
assert.equal(extractChapterNumber('第3章'), 3);
assert.equal(extractChapterNumber('Ch. 34'), 34);
assert.equal(extractChapterNumber('Chapter 7'), 7);
assert.equal(extractChapterNumber('第1050回'), 1050);
assert.equal(extractChapterNumber('12'), 12);
assert.equal(extractChapterNumber('12.5'), 12.5);
assert.equal(extractChapterNumber('海贼王 1050'), 1050);
assert.equal(extractChapterNumber('番外 生日'), -1);
assert.equal(extractChapterNumber(''), -1);
assert.equal(extractChapterNumber('Ep 09'), 9);

// natural compare
assert.equal(naturalCompare('第2话', '第10话') < 0, true);
assert.equal(naturalCompare('Chapter 2', 'chapter 10') < 0, true);
assert.equal(naturalCompare('a', 'a'), 0);
assert.equal(naturalCompare('v1.10', 'v1.2') > 0, true);
assert.equal(naturalCompare('A', 'a'), 0);
assert.equal(naturalCompare('abc', 'abcd') < 0, true);

// urls
assert.equal(resolveUrl('https://a.test/comic/x.html', 'b.html'), 'https://a.test/comic/b.html');
assert.equal(resolveUrl('https://a.test/comic/x.html', '/b.html'), 'https://a.test/b.html');
assert.equal(resolveUrl('https://a.test/comic/x.html', '../b.html'), 'https://a.test/b.html');
assert.equal(resolveUrl('https://a.test/comic/x.html', './b/../c.html'), 'https://a.test/comic/c.html');
assert.equal(resolveUrl('https://a.test/comic/x.html', '//cdn.test/i.jpg'), 'https://cdn.test/i.jpg');
assert.equal(resolveUrl('https://a.test/comic/x.html', 'https://other.test/y'), 'https://other.test/y');
assert.equal(resolveUrl('https://a.test/comic/x.html', '?page=2'), 'https://a.test/comic/x.html?page=2');
assert.equal(resolveUrl('https://a.test/comic/x.html', ''), '');
assert.equal(resolveUrl('https://a.test', '/img/1.jpg'), 'https://a.test/img/1.jpg');
assert.equal(originOf('https://a.test:8443/x/y?z=1'), 'https://a.test:8443');
assert.equal(originOf('/relative'), '');
assert.equal(hostOf('https://WWW.Copy5000.com/x'), 'www.copy5000.com');
assert.equal(hostOf('nope'), '');

// progress / dates / misc
assert.equal(formatProgress(0, 30), '1 / 30 · 3%');
assert.equal(formatProgress(11, 30), '12 / 30 · 40%');
assert.equal(formatProgress(29, 30), '30 / 30 · 100%');
assert.equal(formatProgress(35, 30), '30 / 30 · 100%');
assert.equal(formatProgress(3, 0), '');
assert.equal(parseDateLoose('2024-05-02'), new Date(2024, 4, 2).getTime());
assert.equal(parseDateLoose('2024-05-02 12:30:05'), new Date(2024, 4, 2, 12, 30, 5).getTime());
assert.equal(parseDateLoose(''), 0);
assert.equal(parseDateLoose('not a date'), 0);
assert.equal(ellipsize('  a   b  c ', 20), 'a b c');
assert.equal(ellipsize('abcdefghij', 5), 'abcd…');

// backup envelope
const backupData = {
  library: [
    {
      sourceId: '1001', url: '/comic/a', title: '作品, "一"', author: '作者', artist: '', description: '', genre: '冒险', status: 1,
      thumbnailUrl: '', dateAdded: 1000, categories: ['默认', '收藏'], viewerFlags: 0, customInfo: '备注',
      chapters: [
        { url: 'ch1', name: '第1话', chapterNumber: 1, read: true, bookmark: false, lastPageRead: 3, dateUpload: 0 },
        { url: 'ch2', name: '第2话', chapterNumber: 2, read: false, bookmark: true, lastPageRead: 0, dateUpload: 0 },
      ],
    },
  ],
  categories: ['默认', '收藏'],
  history: [{ sourceId: '1001', mangaUrl: '/comic/a', chapterUrl: 'ch1', lastRead: 5000, readDuration: 100 }],
  bookmarks: [{ sourceId: '1001', mangaUrl: '/comic/a', chapterUrl: 'ch2', page: 2, createdAt: 4000, deletedAt: 0 }],
  settings: { 'theme': 'system' },
  savedSearches: ['海贼'],
};
const json = createBackup(backupData, 9999);
const parsed = parseBackup(json);
assert.equal(parsed.createdAt, 9999);
assert.deepEqual(parsed.data, backupData);
assert.deepEqual(summarizeBackup(parsed), { mangaCount: 1, chapterCount: 2, bookmarkCount: 1, historyCount: 1, categoryCount: 2 });
assert.throws(() => parseBackup('not json'), /JSON/);
assert.throws(() => parseBackup('{"format":"other","version":1}'), /不是 MihonSY/);
assert.throws(() => parseBackup('{"format":"mihonsy-harmony.backup","version":2,"data":{"library":[]}}'), /版本/);
assert.throws(() => parseBackup('{"format":"mihonsy-harmony.backup","version":1,"data":{}}'), /缺少书架/);

// CSV export
assert.equal(csvEscape('plain'), 'plain');
assert.equal(csvEscape('a,b'), '"a,b"');
assert.equal(csvEscape('a"b'), '"a""b"');
const csv = libraryToCsv(backupData.library);
assert.ok(csv.startsWith('title,author,artist,status,genre,sourceId,url,categories\n'));
assert.ok(csv.includes('"作品, ""一""",作者,,连载中,冒险,1001,/comic/a,默认;收藏'));
assert.equal(csv.split('\n').length, 3); // header + row + trailing newline
assert.equal(statusLabel(2), '已完结');
assert.equal(statusLabel(0), '未知');

console.log('text_backup.test: ok');
