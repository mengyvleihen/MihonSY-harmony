/**
 * Access to the HarmonyOS public Download folder.
 *
 * HarmonyOS NEXT isolates app sandboxes from public directories. The sanctioned way for an
 * app to own files under `Download/` is the FilePicker "DOWNLOAD" mode: it skips the picker UI,
 * auto-creates `Download/<bundleName>/` and returns a URI with persistent write permission.
 * Everything the user asks to keep (config backups, CSV exports, downloaded chapter images)
 * is copied there; the app keeps its own sandbox copy for offline reading and quick restore.
 */
import { fileIo, picker, fileUri } from '@kit.CoreFileKit';
import { appContext } from './app_context';
import { KEY, getString, setString } from './prefs';
import { utf8Encode } from '../core/pb';

let cachedDir: string = '';

export function publicDirCached(): string {
  if (cachedDir !== '') {
    return cachedDir;
  }
  return getString(KEY.publicDownloadDir, '');
}

/** Clears the persisted download-folder grant (used by "重新授权"). */
export function resetPublicDir(): void {
  cachedDir = '';
  setString(KEY.publicDownloadDir, '');
}

/** Ensures every directory segment of `path` exists inside the sandbox or an authorised public path. */
export function ensureDirPath(path: string): void {
  if (path === '') {
    return;
  }
  if (fileIo.accessSync(path)) {
    return;
  }
  const parts = path.split('/');
  let cur = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p === '') {
      continue;
    }
    cur += (i === 0 ? '' : '/') + p;
    try {
      if (!fileIo.accessSync(cur)) {
        fileIo.mkdirSync(cur);
      }
    } catch (e) {
      if (!fileIo.accessSync(cur)) {
        throw new Error('无法创建目录：' + cur);
      }
    }
  }
}

function dirWritable(dir: string): boolean {
  if (dir === '') {
    return false;
  }
  try {
    if (!fileIo.accessSync(dir)) {
      return false;
    }
  } catch (e) {
    return false;
  }
  const probe = dir + '/.mihonsy_probe';
  try {
    const f = fileIo.openSync(probe, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
    fileIo.closeSync(f);
    fileIo.unlinkSync(probe);
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Returns a writable path for the app's folder under the system Download directory
 * (`Download/<bundleName>/`), requesting the persistent grant on first use.
 */
export async function ensurePublicDir(): Promise<string> {
  const saved = publicDirCached();
  if (saved !== '' && dirWritable(saved)) {
    cachedDir = saved;
    return saved;
  }
  const opts = new picker.DocumentSaveOptions();
  opts.pickerMode = picker.DocumentPickerMode.DOWNLOAD;
  const documentPicker = new picker.DocumentViewPicker(appContext());
  const uris: string[] = await documentPicker.save(opts);
  if (uris === undefined || uris === null || uris.length === 0) {
    throw new Error('未能获取系统「下载」目录的写入授权');
  }
  const uri = uris[0];
  let dirPath = '';
  try {
    dirPath = new fileUri.FileUri(uri).path;
  } catch (e) {
    dirPath = '';
  }
  if (dirPath === '') {
    dirPath = uri;
  }
  if (!dirWritable(dirPath)) {
    throw new Error('系统「下载」目录不可写：' + dirPath);
  }
  cachedDir = dirPath;
  setString(KEY.publicDownloadDir, dirPath);
  return dirPath;
}

export interface PublicWriteResult {
  path: string;
  /** '' on success, otherwise the failure reason. */
  error: string;
}

/** Writes UTF-8 text to `<Download>/<bundleName>/<relPath>`. Never throws. */
export async function saveTextToDownloads(relPath: string, text: string): Promise<PublicWriteResult> {
  try {
    const root = await ensurePublicDir();
    const full = root + '/' + relPath;
    const slash = full.lastIndexOf('/');
    if (slash > 0) {
      ensureDirPath(full.substring(0, slash));
    }
    const f = fileIo.openSync(full, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
    try {
      fileIo.writeSync(f.fd, text);
    } finally {
      fileIo.closeSync(f);
    }
    return { path: full, error: '' };
  } catch (e) {
    return { path: '', error: (e as Error).message };
  }
}

/** Writes binary data to `<Download>/<bundleName>/<relPath>`. Throws on failure. */
export async function writeBytesToDownloads(relPath: string, bytes: Uint8Array): Promise<string> {
  const root = await ensurePublicDir();
  const full = root + '/' + relPath;
  const slash = full.lastIndexOf('/');
  if (slash > 0) {
    ensureDirPath(full.substring(0, slash));
  }
  const f = fileIo.openSync(full, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
  try {
    let ab: ArrayBuffer;
    if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
      ab = bytes.buffer as ArrayBuffer;
    } else {
      const copy = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) {
        copy[i] = bytes[i];
      }
      ab = copy.buffer;
    }
    fileIo.writeSync(f.fd, ab);
  } finally {
    fileIo.closeSync(f);
  }
  return full;
}

/** Writes UTF-8 text to `<Download>/<bundleName>/<relPath>` and throws on failure. */
export async function writeTextToDownloads(relPath: string, text: string): Promise<string> {
  const root = await ensurePublicDir();
  const full = root + '/' + relPath;
  const slash = full.lastIndexOf('/');
  if (slash > 0) {
    ensureDirPath(full.substring(0, slash));
  }
  const bytes = utf8Encode(text);
  const f = fileIo.openSync(full, fileIo.OpenMode.CREATE | fileIo.OpenMode.READ_WRITE | fileIo.OpenMode.TRUNC);
  try {
    let ab: ArrayBuffer;
    if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
      ab = bytes.buffer as ArrayBuffer;
    } else {
      const copy = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) {
        copy[i] = bytes[i];
      }
      ab = copy.buffer;
    }
    fileIo.writeSync(f.fd, ab);
  } finally {
    fileIo.closeSync(f);
  }
  return full;
}

/** Writes a probe file to verify (and re-grant when needed) access to the Download folder. */
export async function testPublicDir(): Promise<string> {
  try {
    const path = await writeTextToDownloads('config/.write_test', 'mihonsy harmony download write test ' + String(new Date().getTime()));
    return '可写入：' + path;
  } catch (e) {
    return '不可写：' + (e as Error).message;
  }
}
