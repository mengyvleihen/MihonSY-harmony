/**
 * Pure download-queue state machine (sequential chapter downloads).
 * Persisted as JSON by services/download_service.ts; unit tested under Node.
 */

export const Q_IDLE = 'idle';
export const Q_QUEUED = 'queued';
export const Q_RUNNING = 'running';
export const Q_DONE = 'done';
export const Q_FAILED = 'failed';

export interface QueueItem {
  chapterId: number;
  mangaId: number;
  title: string;
  chapterName: string;
  status: string;
  /** Progress text while running, e.g. "3/18". */
  progress: string;
  error: string;
  /** Public Download folder path once exported, empty when not exported yet. */
  exportedPath: string;
}

export interface QueueSnapshot {
  items: QueueItem[];
  paused: boolean;
  running: boolean;
}

export function emptySnapshot(): QueueSnapshot {
  return { items: [], paused: false, running: false };
}

export function parseSnapshot(raw: string): QueueSnapshot {
  if (raw === undefined || raw === null || raw === '') {
    return emptySnapshot();
  }
  try {
    const parsed = JSON.parse(raw) as QueueSnapshot;
    const snap: QueueSnapshot = emptySnapshot();
    snap.paused = parsed.paused === true;
    // A crash mid-download must not leave a stale "running" flag in the UI.
    snap.running = false;
    const list = parsed.items === undefined || parsed.items === null ? [] : parsed.items;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      snap.items.push({
        chapterId: it.chapterId,
        mangaId: it.mangaId,
        title: typeof it.title === 'string' ? it.title : '',
        chapterName: typeof it.chapterName === 'string' ? it.chapterName : '',
        status: it.status === Q_RUNNING ? Q_QUEUED : it.status,
        progress: typeof it.progress === 'string' ? it.progress : '',
        error: typeof it.error === 'string' ? it.error : '',
        exportedPath: typeof it.exportedPath === 'string' ? it.exportedPath : '',
      });
    }
    return snap;
  } catch (e) {
    return emptySnapshot();
  }
}

export function serializeSnapshot(snap: QueueSnapshot): string {
  return JSON.stringify(snap);
}

/** Adds an item unless the same chapter is already queued/running. Returns a new snapshot. */
export function enqueueItem(snap: QueueSnapshot, item: QueueItem): QueueSnapshot {
  const items: QueueItem[] = [];
  for (let i = 0; i < snap.items.length; i++) {
    const it = snap.items[i];
    if (it.chapterId === item.chapterId && (it.status === Q_QUEUED || it.status === Q_RUNNING)) {
      return snap;
    }
  }
  for (let i = 0; i < snap.items.length; i++) {
    const it = snap.items[i];
    if (it.chapterId === item.chapterId) {
      // keep finished/failed entries only once: move the refreshed entry to the end
      continue;
    }
    items.push(it);
  }
  const fresh: QueueItem = {
    chapterId: item.chapterId,
    mangaId: item.mangaId,
    title: item.title,
    chapterName: item.chapterName,
    status: Q_QUEUED,
    progress: '',
    error: '',
    exportedPath: '',
  };
  items.push(fresh);
  return { items: items, paused: snap.paused, running: snap.running };
}

/** First queued item, or null. */
export function nextQueued(snap: QueueSnapshot): QueueItem | null {
  for (let i = 0; i < snap.items.length; i++) {
    if (snap.items[i].status === Q_QUEUED) {
      return snap.items[i];
    }
  }
  return null;
}

function patch(snap: QueueSnapshot, chapterId: number, fn: (it: QueueItem) => void): QueueSnapshot {
  const items: QueueItem[] = [];
  for (let i = 0; i < snap.items.length; i++) {
    const src = snap.items[i];
    const copy: QueueItem = {
      chapterId: src.chapterId,
      mangaId: src.mangaId,
      title: src.title,
      chapterName: src.chapterName,
      status: src.status,
      progress: src.progress,
      error: src.error,
      exportedPath: src.exportedPath,
    };
    if (copy.chapterId === chapterId) {
      fn(copy);
    }
    items.push(copy);
  }
  return { items: items, paused: snap.paused, running: snap.running };
}

export function markRunning(snap: QueueSnapshot, chapterId: number): QueueSnapshot {
  const next = patch(snap, chapterId, (it: QueueItem): void => {
    it.status = Q_RUNNING;
    it.error = '';
    it.progress = '';
  });
  next.running = true;
  return next;
}

export function markProgress(snap: QueueSnapshot, chapterId: number, progress: string): QueueSnapshot {
  return patch(snap, chapterId, (it: QueueItem): void => {
    it.progress = progress;
  });
}

export function markDone(snap: QueueSnapshot, chapterId: number, exportedPath: string): QueueSnapshot {
  const next = patch(snap, chapterId, (it: QueueItem): void => {
    it.status = Q_DONE;
    it.error = '';
    it.progress = '';
    it.exportedPath = exportedPath;
  });
  next.running = false;
  return next;
}

export function markFailed(snap: QueueSnapshot, chapterId: number, error: string): QueueSnapshot {
  const next = patch(snap, chapterId, (it: QueueItem): void => {
    it.status = Q_FAILED;
    it.error = error;
    it.progress = '';
  });
  next.running = false;
  return next;
}

export function setPaused(snap: QueueSnapshot, paused: boolean): QueueSnapshot {
  return { items: snap.items, paused: paused, running: snap.running };
}

export function setExported(snap: QueueSnapshot, chapterId: number, exportedPath: string): QueueSnapshot {
  return patch(snap, chapterId, (it: QueueItem): void => {
    it.exportedPath = exportedPath;
  });
}

export function removeItem(snap: QueueSnapshot, chapterId: number): QueueSnapshot {
  const items: QueueItem[] = [];
  for (let i = 0; i < snap.items.length; i++) {
    if (snap.items[i].chapterId !== chapterId) {
      items.push(snap.items[i]);
    }
  }
  return { items: items, paused: snap.paused, running: snap.running };
}

/** Drops finished and failed rows. */
export function clearFinished(snap: QueueSnapshot): QueueSnapshot {
  const items: QueueItem[] = [];
  for (let i = 0; i < snap.items.length; i++) {
    const it = snap.items[i];
    if (it.status === Q_QUEUED || it.status === Q_RUNNING) {
      items.push(it);
    }
  }
  return { items: items, paused: snap.paused, running: snap.running };
}

export function remainingCount(snap: QueueSnapshot): number {
  let n = 0;
  for (let i = 0; i < snap.items.length; i++) {
    const st = snap.items[i].status;
    if (st === Q_QUEUED || st === Q_RUNNING) {
      n++;
    }
  }
  return n;
}

export function doneCount(snap: QueueSnapshot): number {
  let n = 0;
  for (let i = 0; i < snap.items.length; i++) {
    if (snap.items[i].status === Q_DONE) {
      n++;
    }
  }
  return n;
}

export function findItem(snap: QueueSnapshot, chapterId: number): QueueItem | null {
  for (let i = 0; i < snap.items.length; i++) {
    if (snap.items[i].chapterId === chapterId) {
      return snap.items[i];
    }
  }
  return null;
}
