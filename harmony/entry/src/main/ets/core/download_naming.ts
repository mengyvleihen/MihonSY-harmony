/**
 * Pure helpers for exporting downloaded chapters / config files into the
 * HarmonyOS public Download folder (`Download/<bundleName>/`).
 * No platform imports so Node unit tests can execute this module directly.
 */

const ILLEGAL_CHARS: string = '/\\:*?"<>|';

/** Makes a string safe to use as a single path segment (file or folder name). */
export function sanitizeFileSegment(raw: string, maxLen: number, fallback: string): string {
  let out = '';
  const text = raw === undefined || raw === null ? '' : String(raw);
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    const code = text.charCodeAt(i);
    if (code < 32 || code === 127) {
      continue;
    }
    if (ILLEGAL_CHARS.indexOf(ch) >= 0) {
      if (out.length > 0 && out.charAt(out.length - 1) !== '_') {
        out += '_';
      }
      continue;
    }
    out += ch;
    if (out.length >= maxLen) {
      break;
    }
  }
  out = out.trim();
  while (out.length > 0 && (out.charAt(out.length - 1) === '.' || out.charAt(out.length - 1) === ' ')) {
    out = out.substring(0, out.length - 1);
  }
  if (out === '' || out === '.' || out === '..') {
    return fallback;
  }
  return out;
}

/** Detects the image container from its magic bytes; defaults to jpg. */
export function detectImageExtension(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpg';
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'png';
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return 'gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'bmp';
  }
  return 'jpg';
}

/** One-based zero padded page file name, e.g. 001.jpg. */
export function pageFileName(index: number, ext: string): string {
  let n = index + 1;
  let digits = String(n);
  while (digits.length < 3) {
    digits = '0' + digits;
  }
  return digits + '.' + ext;
}

/** Relative folder (under the app Download folder) for one downloaded chapter. */
export function chapterExportRelDir(mangaTitle: string, chapterName: string): string {
  const title = sanitizeFileSegment(mangaTitle, 60, 'untitled');
  const chapter = sanitizeFileSegment(chapterName, 60, 'chapter');
  return 'comics/' + title + '/' + chapter;
}

/** Relative folder for config files (backups, CSV exports). */
export function configExportRelDir(): string {
  return 'config';
}
