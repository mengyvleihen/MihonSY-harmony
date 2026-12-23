// Download queue state machine: enqueue, sequential processing, pause/resume, persistence.
import assert from 'node:assert/strict';
import {
  Q_DONE,
  Q_FAILED,
  Q_QUEUED,
  Q_RUNNING,
  clearFinished,
  doneCount,
  emptySnapshot,
  enqueueItem,
  findItem,
  markDone,
  markFailed,
  markProgress,
  markRunning,
  nextQueued,
  parseSnapshot,
  remainingCount,
  removeItem,
  serializeSnapshot,
  setPaused,
} from '../.build/core/download_queue.ts';

function item(chapterId: number) {
  return {
    chapterId,
    mangaId: 7,
    title: 'T',
    chapterName: 'C' + chapterId,
    status: Q_QUEUED,
    progress: '',
    error: '',
    exportedPath: '',
  };
}

{
  let snap = emptySnapshot();
  snap = enqueueItem(snap, item(1));
  snap = enqueueItem(snap, item(2));
  snap = enqueueItem(snap, item(2)); // duplicate while queued is ignored
  assert.equal(snap.items.length, 2);
  assert.equal(remainingCount(snap), 2);
  assert.equal(nextQueued(snap)?.chapterId, 1);

  snap = markRunning(snap, 1);
  assert.equal(findItem(snap, 1)?.status, Q_RUNNING);
  assert.equal(snap.running, true);
  assert.equal(remainingCount(snap), 2); // running still counts as remaining
  assert.equal(nextQueued(snap)?.chapterId, 2);

  snap = markProgress(snap, 1, '3/10');
  assert.equal(findItem(snap, 1)?.progress, '3/10');

  snap = markDone(snap, 1, '/Download/eu.kanade.mihonsy.harmony/comics/T/C1/010.jpg');
  assert.equal(findItem(snap, 1)?.status, Q_DONE);
  assert.equal(snap.running, false);
  assert.equal(doneCount(snap), 1);
  assert.equal(remainingCount(snap), 1);

  // finished chapter can be re-queued and moves to the end
  snap = enqueueItem(snap, item(1));
  const last = snap.items[snap.items.length - 1];
  assert.equal(last.chapterId, 1);
  assert.equal(last.status, Q_QUEUED);
  assert.equal(last.exportedPath, '');

  snap = markRunning(snap, 2);
  snap = markFailed(snap, 2, 'HTTP 500');
  assert.equal(findItem(snap, 2)?.status, Q_FAILED);
  assert.equal(findItem(snap, 2)?.error, 'HTTP 500');
}

{
  // persistence: a crash while running must restore as queued with running=false
  let snap = emptySnapshot();
  snap = enqueueItem(snap, item(5));
  snap = markRunning(snap, 5);
  const restored = parseSnapshot(serializeSnapshot(snap));
  assert.equal(restored.running, false);
  assert.equal(findItem(restored, 5)?.status, Q_QUEUED);
  assert.equal(parseSnapshot('not json').items.length, 0);
  assert.equal(parseSnapshot('').paused, false);
}

{
  let snap = enqueueItem(emptySnapshot(), item(1));
  snap = enqueueItem(snap, item(2));
  snap = setPaused(snap, true);
  assert.equal(snap.paused, true);
  snap = removeItem(snap, 1);
  assert.equal(snap.items.length, 1);
  snap = markRunning(snap, 2);
  snap = markDone(snap, 2, '');
  snap = clearFinished(snap);
  assert.equal(snap.items.length, 0);
}

console.log('test_download_queue: ok');
