// MihonSY sync core: bookmarks tombstones + ledger, progress/history merge, sections, triggers, WebDAV helpers.
import assert from 'node:assert/strict';
import {
  asBookmarkTombstone,
  base64Encode,
  basicAuthHeader,
  bookmarkKeyOf,
  buildLedger,
  decodeSyncSections,
  encodeSyncSections,
  inLedger,
  ledgerRemoved,
  mergeBookmarks,
  mergeHistory,
  mergeHistoryEntry,
  mergeProgress,
  mergeProgressEntry,
  mergeSyncSections,
  progressKey,
  pushOutcome,
  selectionsDiffer,
  shouldRunFullSync,
  shouldRunLightSync,
  trimChannel,
  upsertProgress,
  webdavFileUrl,
} from '../.build/core/sync_core.ts';
import { defaultSyncSections, defaultTriggerOptions, SYNC_LIBRARY_SECTIONS, SYNC_SECTIONS } from '../.build/core/models.ts';

const bm = (manga: string, page: number, createdAt: number, deletedAt = 0) => ({  sourceId: '1001',
  mangaUrl: '/comic/' + manga,
  chapterUrl: '/comic/' + manga + '/ch/1',
  page: page,
  createdAt: createdAt,
  deletedAt: deletedAt,
});

// --- bookmarks: union of new bookmarks ------------------------------------------------
{
  const local = [bm('a', 1, 1000)];
  const remote = [bm('b', 2, 2000)];
  const merged = mergeBookmarks(local, remote, true, true, {}, 5000);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((b) => b.mangaUrl.endsWith('/b'))!.deletedAt, 0);
}

// --- bookmarks: local delete wins via ledger (tombstone) ------------------------------
{
  const local: ReturnType<typeof bm>[] = [];
  const remote = [bm('a', 1, 1000)];
  const ledger = buildLedger([bookmarkKeyOf(remote[0])], 3000);
  assert.deepEqual(ledgerRemoved(ledger, []), [bookmarkKeyOf(remote[0])]);
  const merged = mergeBookmarks(local, remote, true, true, ledger, 5000);
  assert.equal(merged.length, 1);
  assert.ok(merged[0].deletedAt > 0, 'remote bookmark deleted locally must come back as a tombstone');
  assert.equal(merged[0].deletedAt, 5000);
  // without ledger knowledge (first sync, other device never owned it) → tombstone would be wrong
  const noLedger = mergeBookmarks(local, remote, true, true, {}, 5000);
  assert.equal(noLedger[0].deletedAt, 0);
  // if this device does not sync bookmarks, absence is not a deletion
  const notSyncing = mergeBookmarks(local, remote, false, true, ledger, 5000);
  assert.equal(notSyncing[0].deletedAt, 0);
}

// --- bookmarks: remote delete propagates as tombstone ---------------------------------
{
  const local = [bm('a', 1, 1000)];
  const remote = [bm('a', 1, 1000, 4000)];
  const merged = mergeBookmarks(local, remote, true, true, {}, 5000);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].deletedAt, 4000);
  // both tombstoned → later deletion wins
  const both = mergeBookmarks([bm('a', 1, 1000, 3000)], [bm('a', 1, 1000, 4000)], true, true, {}, 5000);
  assert.equal(both[0].deletedAt, 4000);
}

// --- bookmarks: re-created after deletion is a NEW bookmark, not deleted again --------
{
  // tombstone deletedAt is seconds (createdAt is millis)
  const local = [bm('a', 1, 10_000_000)]; // created at 10_000 s
  const remote = [bm('a', 1, 1000, 5000)]; // deleted at 5000 s
  const merged = mergeBookmarks(local, remote, true, true, {}, 20_000_000);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].deletedAt, 0, 'createdAt/1000 > deletedAt → live bookmark wins');
  assert.equal(merged[0].createdAt, 10_000_000);
  // created before the deletion → stays tombstoned
  const old = mergeBookmarks([bm('a', 1, 4000_000)], [bm('a', 1, 1000, 5000)], true, true, {}, 20_000_000);
  assert.ok(old[0].deletedAt > 0);
}

// --- tombstone clock is strictly monotonic per ledger key -----------------------------
{
  const b = bm('a', 1, 1000);
  const key = bookmarkKeyOf(b);
  const ledger: Record<string, number> = {};
  ledger[key] = 9000;
  const t = asBookmarkTombstone(b, ledger, 8000);
  assert.equal(t.deletedAt, 9001, 'next(previous=9000, now=8000) = 9001');
  assert.equal(asBookmarkTombstone(b, ledger, 9500).deletedAt, 9500);
}

// --- progress: newest wins, tie-break read then page ----------------------------------
{
  const k = progressKey('1001', '/comic/a', 'ch1');
  const older = { key: k, sourceId: '1001', mangaUrl: '/comic/a', chapterUrl: 'ch1', lastPageRead: 10, pageCount: 20, read: false, updatedAt: 100 };
  const newer = { ...older, lastPageRead: 3, updatedAt: 200 };
  assert.equal(mergeProgressEntry(older, newer).lastPageRead, 3);
  assert.equal(mergeProgressEntry(newer, older).lastPageRead, 3);
  const readTie = { ...older, read: true };
  assert.equal(mergeProgressEntry(older, readTie).read, true);
  const pageTie = { ...older, lastPageRead: 15 };
  assert.equal(mergeProgressEntry(older, pageTie).lastPageRead, 15);
  const merged = mergeProgress([older], [newer, { ...older, key: progressKey('1001', '/comic/b', 'ch1'), updatedAt: 50 }]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((e) => e.key === k)!.lastPageRead, 3);
  // light channel upsert + trim keeps newest first and caps size
  let list = upsertProgress([], older, 2);
  list = upsertProgress(list, newer, 2);
  assert.equal(list.length, 1);
  assert.equal(list[0].lastPageRead, 3);
  const many = [1, 2, 3, 4, 5].map((i) => ({ ...older, key: 'k' + i, updatedAt: i }));
  const trimmed = trimChannel(many, 3, (e: typeof older) => e.updatedAt);
  assert.deepEqual(trimmed.map((e) => e.updatedAt), [5, 4, 3]);
  // cap smaller than existing length is respected
  list = upsertProgress(many, { ...older, key: 'k9', updatedAt: 99 }, 3);
  assert.equal(list.length, 3);
  assert.equal(list[0].key, 'k9');
}

// --- history: clearer wins over reader ------------------------------------------------
{
  const h = (lastRead: number, clearedAt: number, readDuration = 0) => ({
    key: '1001|/comic/a|ch1', sourceId: '1001', mangaUrl: '/comic/a', chapterUrl: 'ch1', lastRead, clearedAt, readDuration,
  });
  // both live: newer read wins; tie → longer duration
  assert.equal(mergeHistoryEntry(h(1000, 0), h(2000, 0)).lastRead, 2000);
  assert.equal(mergeHistoryEntry(h(2000, 0), h(1000, 0)).lastRead, 2000);
  assert.equal(mergeHistoryEntry(h(2000, 0, 10), h(2000, 0, 20)).readDuration, 20);
  // local cleared at 10 s (10000 ms) vs remote read at 9 s → cleared wins
  assert.equal(mergeHistoryEntry(h(0, 10), h(9000, 0)).clearedAt, 10);
  // remote read after the local clear → read wins
  assert.equal(mergeHistoryEntry(h(0, 10), h(15000, 0)).lastRead, 15000);
  // local live read at 20 s vs remote cleared at 15 s → read wins
  assert.equal(mergeHistoryEntry(h(20000, 0), h(0, 15)).lastRead, 20000);
  // two clears: later wins
  assert.equal(mergeHistoryEntry(h(0, 10), h(0, 12)).clearedAt, 12);
  const merged = mergeHistory([h(0, 10)], [h(9000, 0), { ...h(5000, 0), key: 'k2' }]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((e) => e.key === '1001|/comic/a|ch1')!.clearedAt, 10);
}

// --- sections: 13 flags, union for library sections, local choice for settings --------
{
  assert.equal(SYNC_SECTIONS.length, 13);
  const def = defaultSyncSections();
  assert.equal(encodeSyncSections(def), '1,1,1,1,1,1,1,1,1,1,1,1,1');
  const custom = defaultSyncSections();
  custom.library = true;
  custom.history = false;
  custom.appSettings = false;
  custom.bookmarks = true;
  assert.equal(encodeSyncSections(custom), '1,1,1,1,1,0,1,1,1,0,1,1,1');
  assert.deepEqual(decodeSyncSections('1,1,1,1,1,0,1,1,1,0,1,1,1'), custom);
  // old short payloads keep defaults for missing tail
  const short = decodeSyncSections('0,0');
  assert.equal(short.library, false);
  assert.equal(short.categories, false);
  assert.equal(short.appSettings, true);
  assert.deepEqual(decodeSyncSections(''), defaultSyncSections());

  const local = defaultSyncSections();
  const remote = defaultSyncSections();
  local.history = false; // library section: union → stays true
  local.appSettings = false; // settings section: local choice → false
  local.sourceSettings = false;
  remote.appSettings = true;
  remote.history = true;
  const merged = mergeSyncSections(local, remote);
  assert.equal(merged.history, true);
  assert.equal(merged.appSettings, false);
  assert.equal(merged.sourceSettings, false);
  assert.equal(merged.readerSettings, true);
  assert.ok(SYNC_LIBRARY_SECTIONS.includes('history'));
  assert.ok(!SYNC_LIBRARY_SECTIONS.includes('appSettings'));
  assert.equal(selectionsDiffer(local, remote), true);
  assert.equal(selectionsDiffer(def, defaultSyncSections()), false);
}

// --- triggers --------------------------------------------------------------------------
{
  const opts = defaultTriggerOptions();
  assert.equal(opts.syncOnChapterOpen, true);
  assert.equal(opts.syncOnChapterRead, true);
  assert.equal(opts.syncOnLibrary, true);
  // default: light channels on start/resume, no full sync
  assert.equal(shouldRunLightSync(opts, 'appStart'), true);
  assert.equal(shouldRunFullSync(opts, 'appStart'), false);
  assert.equal(shouldRunLightSync(opts, 'chapterOpen'), true);
  assert.equal(shouldRunLightSync(opts, 'chapterExit'), true);
  assert.equal(shouldRunLightSync(opts, 'libraryOpen'), true);
  assert.equal(shouldRunLightSync(opts, 'manual'), true);
  assert.equal(shouldRunFullSync(opts, 'manual'), true);
  assert.equal(shouldRunFullSync(opts, 'chapterOpen'), false);

  const full = { ...defaultTriggerOptions(), fullSyncOnAppStart: true, fullSyncOnAppResume: true };
  assert.equal(shouldRunFullSync(full, 'appStart'), true);
  assert.equal(shouldRunFullSync(full, 'appResume'), true);
  // full sync on start replaces the light pass for that event (no double pull)
  assert.equal(shouldRunLightSync(full, 'appStart'), false);

  const off = { ...defaultTriggerOptions(), syncOnChapterOpen: false, syncOnChapterRead: false, syncOnLibrary: false, syncOnAppStart: false, syncOnAppResume: false };
  assert.equal(shouldRunLightSync(off, 'chapterOpen'), false);
  assert.equal(shouldRunLightSync(off, 'chapterExit'), false);
  assert.equal(shouldRunLightSync(off, 'libraryOpen'), false);
  // full sync on start runs with the app-start master switch on, light pass is replaced
  assert.equal(shouldRunFullSync({ ...defaultTriggerOptions(), fullSyncOnAppStart: true }, 'appStart'), true);
  // the full-sync tick is a child of the app-start switch: master off → nothing runs
  assert.equal(shouldRunFullSync({ ...defaultTriggerOptions(), fullSyncOnAppStart: true, syncOnAppStart: false }, 'appStart'), false);
  assert.equal(shouldRunLightSync({ ...defaultTriggerOptions(), fullSyncOnAppStart: true, syncOnAppStart: false }, 'appStart'), false);
}

// --- WebDAV helpers --------------------------------------------------------------------
{
  assert.equal(base64Encode('user:pass'), 'dXNlcjpwYXNz');
  assert.equal(base64Encode('拷贝'), '5ou36LSd');
  assert.equal(base64Encode('a'), 'YQ==');
  assert.equal(base64Encode('ab'), 'YWI=');
  assert.equal(base64Encode(''), '');
  assert.equal(basicAuthHeader('', ''), '');
  assert.equal(basicAuthHeader('u', 'p'), 'Basic dTpw');
  assert.equal(webdavFileUrl('https://dav.test/remote.php/dav/files/u/', 'MihonSY_sync.json'), 'https://dav.test/remote.php/dav/files/u/MihonSY_sync.json');
  assert.equal(webdavFileUrl('https://dav.test/a', 'f.json'), 'https://dav.test/a/f.json');
  assert.equal(pushOutcome(201), 'ok');
  assert.equal(pushOutcome(204), 'ok');
  assert.equal(pushOutcome(412), 'preconditionFailed');
  assert.equal(pushOutcome(401), 'unauthorized');
  assert.equal(pushOutcome(409), 'parentMissing');
  assert.equal(pushOutcome(500), 'error');
  assert.equal(inLedger({ a: 1 }, 'a'), true);
  assert.equal(inLedger({ a: 1 }, 'b'), false);
}

console.log('sync_core.test: ok');
