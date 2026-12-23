/** Small text/url/date helpers shared by services and the rule runtime. Pure TS. */

/** Resolves a possibly relative url against a base url (handles /, ./, ../, //host, ?query). */
export function resolveUrl(baseUrl: string, rel: string): string {
  const relTrim = rel.trim();
  if (relTrim === '') {
    return '';
  }
  if (relTrim.indexOf('http://') === 0 || relTrim.indexOf('https://') === 0) {
    return relTrim;
  }
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*:)\/\/([^/?#]*)([^?#]*)/.exec(baseUrl);
  if (m === null) {
    return relTrim;
  }
  const scheme = m[1];
  const host = m[2];
  if (relTrim.indexOf('//') === 0) {
    return scheme + relTrim;
  }
  const basePath = m[3] === '' ? '/' : m[3];
  const cut = basePath.lastIndexOf('/');
  const dir = cut >= 0 ? basePath.substring(0, cut + 1) : '/';
  if (relTrim.charAt(0) === '?') {
    return scheme + '//' + host + basePath + relTrim;
  }
  if (relTrim.charAt(0) === '#') {
    return scheme + '//' + host + basePath + relTrim;
  }
  const joined = relTrim.charAt(0) === '/' ? relTrim : dir + relTrim;
  // Normalise . and .. segments.
  const segs = joined.split('/');
  const out: string[] = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s === '.') {
      continue;
    }
    if (s === '..') {
      if (out.length > 1) {
        out.pop();
      }
      continue;
    }
    out.push(s);
  }
  let path = out.join('/');
  if (path.charAt(0) !== '/') {
    path = '/' + path;
  }
  return scheme + '//' + host + path;
}

/** Extracts the origin (scheme://host[:port]) of a url; '' when not absolute. */
export function originOf(url: string): string {
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/?#]+)/.exec(url);
  return m === null ? '' : m[1];
}

/** Host name of a url (without scheme/port). */
export function hostOf(url: string): string {
  const m = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#:]+)/.exec(url);
  return m === null ? '' : m[1].toLowerCase();
}

/**
 * Extracts a chapter number from a chapter title.
 * Handles 第12话 / 第 12 章 / 12.5話 / Ch. 34 / Chapter 34 / 34 / 番外 etc. Returns -1 when unknown.
 */
export function extractChapterNumber(name: string): number {
  const s = name.trim();
  const patterns: string[] = [
    '第\\s*([0-9]+(?:\\.[0-9]+)?)\\s*[话話章回集卷]',
    '(?:ch(?:apter)?|chap|话|話|章|回|ep(?:isode)?)[\\s._:#-]*([0-9]+(?:\\.[0-9]+)?)',
    '^([0-9]+(?:\\.[0-9]+)?)(?:\\s|$|[话話章回集])',
  ];
  for (let i = 0; i < patterns.length; i++) {
    const re = new RegExp(patterns[i], 'i');
    const m = re.exec(s);
    if (m !== null) {
      const v = parseFloat(m[1]);
      if (!isNaN(v)) {
        return v;
      }
    }
  }
  // Fallback: last number in the title (e.g. "海贼王 1050").
  const re2 = /([0-9]+(?:\.[0-9]+)?)(?!.*[0-9])/;
  const m2 = re2.exec(s);
  if (m2 !== null) {
    const v = parseFloat(m2[1]);
    if (!isNaN(v)) {
      return v;
    }
  }
  return -1;
}

/** Natural ("chapter 2" < "chapter 10") case-insensitive comparison. */
export function naturalCompare(a: string, b: string): number {
  const ax = a.toLowerCase();
  const bx = b.toLowerCase();
  let i = 0;
  let j = 0;
  while (i < ax.length && j < bx.length) {
    const ca = ax.charAt(i);
    const cb = bx.charAt(j);
    const da = ca >= '0' && ca <= '9';
    const db = cb >= '0' && cb <= '9';
    if (da && db) {
      let ia = i;
      let jb = j;
      while (ia < ax.length && ax.charAt(ia) === '0') {
        ia++;
      }
      while (jb < bx.length && bx.charAt(jb) === '0') {
        jb++;
      }
      let ea = ia;
      let eb = jb;
      while (ea < ax.length && ax.charAt(ea) >= '0' && ax.charAt(ea) <= '9') {
        ea++;
      }
      while (eb < bx.length && bx.charAt(eb) >= '0' && bx.charAt(eb) <= '9') {
        eb++;
      }
      if (ea - ia !== eb - jb) {
        return ea - ia < eb - jb ? -1 : 1;
      }
      const numA = ax.substring(ia, ea);
      const numB = bx.substring(jb, eb);
      if (numA !== numB) {
        return numA < numB ? -1 : 1;
      }
      i = ea;
      j = eb;
      continue;
    }
    if (ca !== cb) {
      return ca < cb ? -1 : 1;
    }
    i++;
    j++;
  }
  return (ax.length - i) - (bx.length - j);
}

/** "已读 / 总页数 · 百分比" as shown in MihonSY history rows. */
export function formatProgress(lastPageRead: number, pageCount: number): string {
  if (pageCount <= 0) {
    return '';
  }
  const read = lastPageRead + 1 > pageCount ? pageCount : lastPageRead + 1;
  const pct = Math.floor((read * 100) / pageCount);
  return `${read} / ${pageCount} · ${pct}%`;
}

export function pad2(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

export function formatDate(ts: number): string {
  if (ts <= 0) {
    return '';
  }
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatRelativeTime(ts: number, now: number): string {
  if (ts <= 0) {
    return '';
  }
  const diff = now - ts;
  if (diff < 0) {
    return formatDate(ts);
  }
  const min = Math.floor(diff / 60000);
  if (min < 1) {
    return '刚刚';
  }
  if (min < 60) {
    return `${min} 分钟前`;
  }
  const hours = Math.floor(min / 60);
  if (hours < 24) {
    return `${hours} 小时前`;
  }
  const days = Math.floor(hours / 24);
  if (days < 30) {
    return `${days} 天前`;
  }
  return formatDate(ts);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Parses "2024-05-01" / "2024-05-01 12:30:00" / ISO dates to epoch millis (local time for date-only). */
export function parseDateLoose(s: string): number {
  if (s === null || s === undefined || s.trim() === '') {
    return 0;
  }
  const t = s.trim();
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(t);
  if (m !== null) {
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10) - 1;
    const d = parseInt(m[3], 10);
    const h = m[4] === undefined ? 0 : parseInt(m[4], 10);
    const mi = m[5] === undefined ? 0 : parseInt(m[5], 10);
    const se = m[6] === undefined ? 0 : parseInt(m[6], 10);
    return new Date(y, mo, d, h, mi, se).getTime();
  }
  const parsed = Date.parse(t);
  return isNaN(parsed) ? 0 : parsed;
}

/** Truncates text for previews. */
export function ellipsize(s: string, max: number): string {
  const flat = s.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) {
    return flat;
  }
  return flat.substring(0, max - 1) + '…';
}
