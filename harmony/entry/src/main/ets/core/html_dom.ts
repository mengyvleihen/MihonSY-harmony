/**
 * Tiny, tolerant HTML parser + CSS selector subset used by the declarative rule runtime.
 * Pure TS (no DOM, no regex backtracking bombs) so it runs on ArkTS and in Node tests.
 *
 * Supported selectors:
 *   tag, *, #id, .class, [attr], [attr=v], [attr^=v], [attr$=v], [attr*=v], [attr~=v],
 *   descendant (space), child (>), adjacent sibling (+), general sibling (~), comma groups,
 *   and the :first-child / :last-child pseudo classes.
 */

export interface DomNode {
  isText: boolean;
  tag: string;
  attrs: Record<string, string>;
  text: string;
  children: DomNode[];
  parent: DomNode | null;
}

const VOID_TAGS: Record<string, boolean> = {
  area: true, base: true, br: true, col: true, embed: true, hr: true, img: true, input: true,
  link: true, meta: true, param: true, source: true, track: true, wbr: true,
};

const RAW_TEXT_TAGS: Record<string, boolean> = {
  script: true, style: true, textarea: true, title: true,
};

function mkElement(tag: string, attrs: Record<string, string>, parent: DomNode | null): DomNode {
  return { isText: false, tag: tag, attrs: attrs, text: '', children: [], parent: parent };
}

function mkText(text: string, parent: DomNode | null): DomNode {
  return { isText: true, tag: '', attrs: {}, text: text, children: [], parent: parent };
}

export function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) {
    return s;
  }
  let out = '';
  let i = 0;
  while (i < s.length) {
    const amp = s.indexOf('&', i);
    if (amp < 0) {
      out += s.substring(i);
      break;
    }
    out += s.substring(i, amp);
    const semi = s.indexOf(';', amp);
    if (semi < 0 || semi - amp > 10) {
      out += '&';
      i = amp + 1;
      continue;
    }
    const body = s.substring(amp + 1, semi);
    let replaced = '';
    if (body === 'amp') {
      replaced = '&';
    } else if (body === 'lt') {
      replaced = '<';
    } else if (body === 'gt') {
      replaced = '>';
    } else if (body === 'quot') {
      replaced = '"';
    } else if (body === 'apos') {
      replaced = "'";
    } else if (body === 'nbsp') {
      replaced = ' ';
    } else if (body.charAt(0) === '#') {
      let cp = -1;
      if (body.charAt(1) === 'x' || body.charAt(1) === 'X') {
        cp = parseInt(body.substring(2), 16);
      } else {
        cp = parseInt(body.substring(1), 10);
      }
      if (!isNaN(cp) && cp > 0 && cp < 0x110000) {
        replaced = String.fromCodePoint(cp);
      }
    }
    if (replaced === '' && body !== '') {
      out += s.substring(amp, semi + 1);
    } else if (body === '') {
      out += '&';
      i = amp + 1;
      continue;
    } else {
      out += replaced;
    }
    i = semi + 1;
  }
  return out;
}

function isSpace(c: string): boolean {
  return c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f';
}

function isNameChar(c: string): boolean {
  return isTagChar(c) || c === ':' || c === '.';
}

function isTagChar(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '-' || c === '_';
}

function isIdentChar(c: string): boolean {
  return isTagChar(c) || c === ':' || c === '.';
}

class HtmlParser {
  html: string;
  pos: number;
  stack: DomNode[];
  root: DomNode;

  constructor(html: string) {
    this.html = html;
    this.pos = 0;
    this.root = mkElement('#root', {}, null);
    this.stack = [this.root];
  }

  private top(): DomNode {
    return this.stack[this.stack.length - 1];
  }

  private appendText(text: string): void {
    if (text === '') {
      return;
    }
    const t = mkText(decodeEntities(text), this.top());
    this.top().children.push(t);
  }

  run(): DomNode {
    const html = this.html;
    const n = html.length;
    let textStart = 0;
    while (this.pos < n) {
      const lt = html.indexOf('<', this.pos);
      if (lt < 0) {
        break;
      }
      const next = html.charAt(lt + 1);
      if (html.substring(lt, lt + 4) === '<!--') {
        this.appendText(html.substring(textStart, lt));
        const end = html.indexOf('-->', lt + 4);
        this.pos = end < 0 ? n : end + 3;
        textStart = this.pos;
        continue;
      }
      if (next === '!' || next === '?') {
        this.appendText(html.substring(textStart, lt));
        const gt = html.indexOf('>', lt);
        this.pos = gt < 0 ? n : gt + 1;
        textStart = this.pos;
        continue;
      }
      if (next === '/') {
        this.appendText(html.substring(textStart, lt));
        const gt = html.indexOf('>', lt);
        const end = gt < 0 ? n : gt;
        const name = html.substring(lt + 2, end).trim().toLowerCase();
        this.closeTag(name);
        this.pos = gt < 0 ? n : gt + 1;
        textStart = this.pos;
        continue;
      }
      if (!isNameChar(next)) {
        // stray '<' in text
        this.pos = lt + 1;
        continue;
      }
      this.appendText(html.substring(textStart, lt));
      this.parseOpenTag(lt);
      textStart = this.pos;
    }
    this.appendText(html.substring(textStart));
    return this.root;
  }

  private closeTag(name: string): void {
    for (let i = this.stack.length - 1; i >= 1; i--) {
      if (this.stack[i].tag === name) {
        this.stack.length = i;
        return;
      }
    }
  }

  private parseOpenTag(lt: number): void {
    const html = this.html;
    const n = html.length;
    let p = lt + 1;
    let name = '';
    while (p < n && isTagChar(html.charAt(p))) {
      name += html.charAt(p);
      p++;
    }
    name = name.toLowerCase();
    const attrs: Record<string, string> = {};
    let selfClosing = false;
    while (p < n) {
      while (p < n && isSpace(html.charAt(p))) {
        p++;
      }
      const c = html.charAt(p);
      if (c === '>') {
        p++;
        break;
      }
      if (c === '/') {
        if (html.charAt(p + 1) === '>') {
          selfClosing = true;
          p += 2;
          break;
        }
        p++;
        continue;
      }
      if (c === '') {
        break;
      }
      let attrName = '';
      while (p < n && isIdentChar(html.charAt(p))) {
        attrName += html.charAt(p);
        p++;
      }
      if (attrName === '') {
        p++;
        continue;
      }
      while (p < n && isSpace(html.charAt(p))) {
        p++;
      }
      let value = '';
      if (html.charAt(p) === '=') {
        p++;
        while (p < n && isSpace(html.charAt(p))) {
          p++;
        }
        const q = html.charAt(p);
        if (q === '"' || q === "'") {
          p++;
          let v = '';
          while (p < n && html.charAt(p) !== q) {
            v += html.charAt(p);
            p++;
          }
          p++;
          value = decodeEntities(v);
        } else {
          let v = '';
          while (p < n && !isSpace(html.charAt(p)) && html.charAt(p) !== '>') {
            v += html.charAt(p);
            p++;
          }
          value = decodeEntities(v);
        }
      }
      attrs[attrName.toLowerCase()] = value;
    }
    this.pos = p;

    // Implicit close rules keep malformed listing pages usable.
    const cur = this.top();
    if (name === 'li' && cur.tag === 'li') {
      this.stack.pop();
    } else if ((name === 'p' || name === 'div' || name === 'ul' || name === 'ol' || name === 'table') && cur.tag === 'p') {
      this.stack.pop();
    } else if ((name === 'td' || name === 'th') && (cur.tag === 'td' || cur.tag === 'th')) {
      this.stack.pop();
    } else if (name === 'tr' && (cur.tag === 'td' || cur.tag === 'th' || cur.tag === 'tr')) {
      while (this.stack.length > 1 && (this.top().tag === 'td' || this.top().tag === 'th' || this.top().tag === 'tr')) {
        this.stack.pop();
      }
    } else if (name === 'option' && cur.tag === 'option') {
      this.stack.pop();
    }

    const el = mkElement(name, attrs, this.top());
    this.top().children.push(el);

    if (RAW_TEXT_TAGS[name] === true && !selfClosing) {
      // Raw text element: consume until the matching closing tag.
      const closeIdx = html.toLowerCase().indexOf('</' + name, this.pos);
      const end = closeIdx < 0 ? n : closeIdx;
      const raw = html.substring(this.pos, end);
      if (raw !== '') {
        el.children.push(mkText(name === 'title' || name === 'textarea' ? decodeEntities(raw) : raw, el));
      }
      if (closeIdx < 0) {
        this.pos = n;
      } else {
        const gt = html.indexOf('>', closeIdx);
        this.pos = gt < 0 ? n : gt + 1;
      }
      return;
    }

    if (!selfClosing && VOID_TAGS[name] !== true) {
      this.stack.push(el);
    }
  }
}

/** Parses an HTML string into a DOM tree rooted at a `#root` element. */
export function parseHtml(html: string): DomNode {
  return new HtmlParser(html).run();
}

/** Concatenated text of a node and all its descendants. */
export function textOf(node: DomNode): string {
  if (node.isText) {
    return node.text;
  }
  let out = '';
  for (let i = 0; i < node.children.length; i++) {
    out += textOf(node.children[i]);
  }
  return out;
}

/** Like textOf but collapses whitespace, for titles and labels. */
export function cleanTextOf(node: DomNode): string {
  const raw = textOf(node);
  let out = '';
  let prevSpace = true;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charAt(i);
    if (isSpace(c)) {
      if (!prevSpace) {
        out += ' ';
        prevSpace = true;
      }
    } else {
      out += c;
      prevSpace = false;
    }
  }
  return out.trim();
}

/* ------------------------------------------------------------------ */
/* CSS selector subset                                                 */
/* ------------------------------------------------------------------ */

interface AttrCond {
  name: string;
  op: string;
  value: string;
}

interface Compound {
  tag: string;
  id: string;
  classes: string[];
  attrs: AttrCond[];
  firstChild: boolean;
  lastChild: boolean;
}

interface SelToken {
  compound: Compound;
  /** Combinator between the previous token and this one: ' ', '>', '+', '~'. */
  comb: string;
}

function emptyCompound(): Compound {
  return { tag: '', id: '', classes: [], attrs: [], firstChild: false, lastChild: false };
}

interface CompoundResult {
  pos: number;
  compound: Compound;
}

function readCompound(sel: string, pos: number): CompoundResult {
  const c: Compound = emptyCompound();
  let p = pos;
  const n = sel.length;
  while (p < n) {
    const ch = sel.charAt(p);
    if (ch === '#') {
      p++;
      let v = '';
      while (p < n && isIdentChar(sel.charAt(p))) {
        v += sel.charAt(p);
        p++;
      }
      c.id = v;
    } else if (ch === '.') {
      p++;
      let v = '';
      while (p < n && isIdentChar(sel.charAt(p))) {
        v += sel.charAt(p);
        p++;
      }
      c.classes.push(v);
    } else if (ch === '[') {
      p++;
      let name = '';
      while (p < n && isIdentChar(sel.charAt(p))) {
        name += sel.charAt(p);
        p++;
      }
      let op = '';
      let value = '';
      while (p < n && isSpace(sel.charAt(p))) {
        p++;
      }
      if (p < n && '^$*~='.indexOf(sel.charAt(p)) >= 0) {
        op = sel.charAt(p);
        p++;
        if (op !== '=') {
          if (sel.charAt(p) === '=') {
            op = op + '=';
            p++;
          } else {
            op = 'exists';
          }
        }
      } else {
        op = 'exists';
      }
      while (p < n && isSpace(sel.charAt(p))) {
        p++;
      }
      if (sel.charAt(p) === '"' || sel.charAt(p) === "'") {
        const q = sel.charAt(p);
        p++;
        while (p < n && sel.charAt(p) !== q) {
          value += sel.charAt(p);
          p++;
        }
        p++;
      } else {
        while (p < n && sel.charAt(p) !== ']') {
          value += sel.charAt(p);
          p++;
        }
      }
      while (p < n && sel.charAt(p) !== ']') {
        p++;
      }
      p++; // ']'
      c.attrs.push({ name: name.toLowerCase(), op: op, value: value });
    } else if (ch === ':') {
      p++;
      let pseudo = '';
      while (p < n && isIdentChar(sel.charAt(p))) {
        pseudo += sel.charAt(p);
        p++;
      }
      if (pseudo === 'first-child') {
        c.firstChild = true;
      } else if (pseudo === 'last-child') {
        c.lastChild = true;
      }
    } else if (ch === '*') {
      p++;
    } else if (isTagChar(ch)) {
      let tag = '';
      while (p < n && isTagChar(sel.charAt(p))) {
        tag += sel.charAt(p);
        p++;
      }
      c.tag = tag.toLowerCase();
    } else {
      break;
    }
  }
  return { pos: p, compound: c };
}

function parseSelector(selector: string): SelToken[][] {
  const groups: SelToken[][] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= selector.length; i++) {
    const ch = i < selector.length ? selector.charAt(i) : ',';
    if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
    }
    if (ch === ',' && depth <= 0) {
      const part = selector.substring(start, i).trim();
      start = i + 1;
      if (part !== '') {
        groups.push(parseGroup(part));
      }
    }
  }
  return groups;
}

function parseGroup(part: string): SelToken[] {
  const tokens: SelToken[] = [];
  let p = 0;
  const n = part.length;
  let pendingComb = '';
  while (p < n) {
    let space = false;
    while (p < n && isSpace(part.charAt(p))) {
      space = true;
      p++;
    }
    if (p >= n) {
      break;
    }
    const ch = part.charAt(p);
    if (ch === '>' || ch === '+' || ch === '~') {
      pendingComb = ch;
      p++;
      continue;
    }
    const res = readCompound(part, p);
    if (res.pos === p) {
      p++;
      continue;
    }
    let comb = pendingComb;
    if (comb === '' && space && tokens.length > 0) {
      comb = ' ';
    }
    if (tokens.length === 0) {
      comb = '';
    }
    tokens.push({ compound: res.compound, comb: comb });
    pendingComb = '';
    p = res.pos;
  }
  return tokens;
}

function attrMatches(el: DomNode, cond: AttrCond): boolean {
  const has = Object.prototype.hasOwnProperty.call(el.attrs, cond.name);
  if (!has) {
    return false;
  }
  if (cond.op === 'exists') {
    return true;
  }
  const actual = el.attrs[cond.name];
  if (cond.op === '=') {
    return actual === cond.value;
  }
  if (cond.op === '^=') {
    return cond.value !== '' && actual.indexOf(cond.value) === 0;
  }
  if (cond.op === '$=') {
    return cond.value !== '' && actual.length >= cond.value.length && actual.substring(actual.length - cond.value.length) === cond.value;
  }
  if (cond.op === '*=') {
    return cond.value !== '' && actual.indexOf(cond.value) >= 0;
  }
  if (cond.op === '~=') {
    if (cond.value === '') {
      return false;
    }
    const parts = actual.split(' ');
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === cond.value) {
        return true;
      }
    }
    return false;
  }
  return false;
}

function elementSiblings(el: DomNode): DomNode[] {
  const parent = el.parent;
  if (parent === null) {
    return [el];
  }
  const out: DomNode[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    if (!parent.children[i].isText) {
      out.push(parent.children[i]);
    }
  }
  return out;
}

function matchCompound(el: DomNode, c: Compound): boolean {
  if (el.isText || el.tag === '#root') {
    return false;
  }
  if (c.tag !== '' && el.tag !== c.tag) {
    return false;
  }
  if (c.id !== '' && el.attrs['id'] !== c.id) {
    return false;
  }
  if (c.classes.length > 0) {
    const cls = el.attrs['class'];
    if (cls === undefined) {
      return false;
    }
    const list = cls.split(' ');
    for (let i = 0; i < c.classes.length; i++) {
      let found = false;
      for (let j = 0; j < list.length; j++) {
        if (list[j] === c.classes[i]) {
          found = true;
          break;
        }
      }
      if (!found) {
        return false;
      }
    }
  }
  for (let i = 0; i < c.attrs.length; i++) {
    if (!attrMatches(el, c.attrs[i])) {
      return false;
    }
  }
  if (c.firstChild || c.lastChild) {
    const sibs = elementSiblings(el);
    if (c.firstChild && sibs[0] !== el) {
      return false;
    }
    if (c.lastChild && sibs[sibs.length - 1] !== el) {
      return false;
    }
  }
  return true;
}

function matchTokens(el: DomNode, tokens: SelToken[], idx: number): boolean {
  if (!matchCompound(el, tokens[idx].compound)) {
    return false;
  }
  if (idx === 0) {
    return true;
  }
  const comb = tokens[idx].comb;
  if (comb === '>') {
    return el.parent !== null && el.parent.tag !== '#root' && matchTokens(el.parent, tokens, idx - 1);
  }
  if (comb === '+') {
    const sibs = elementSiblings(el);
    const pos = sibs.indexOf(el);
    return pos > 0 && matchTokens(sibs[pos - 1], tokens, idx - 1);
  }
  if (comb === '~') {
    const sibs = elementSiblings(el);
    const pos = sibs.indexOf(el);
    for (let i = pos - 1; i >= 0; i--) {
      if (matchTokens(sibs[i], tokens, idx - 1)) {
        return true;
      }
    }
    return false;
  }
  let anc = el.parent;
  while (anc !== null && anc.tag !== '#root') {
    if (matchTokens(anc, tokens, idx - 1)) {
      return true;
    }
    anc = anc.parent;
  }
  return false;
}

function matchesAny(el: DomNode, groups: SelToken[][]): boolean {
  for (let g = 0; g < groups.length; g++) {
    if (groups[g].length > 0 && matchTokens(el, groups[g], groups[g].length - 1)) {
      return true;
    }
  }
  return false;
}

function walk(el: DomNode, groups: SelToken[][], out: DomNode[]): void {
  for (let i = 0; i < el.children.length; i++) {
    const ch = el.children[i];
    if (ch.isText) {
      continue;
    }
    if (matchesAny(ch, groups)) {
      out.push(ch);
    }
    walk(ch, groups, out);
  }
}

/** All descendants of `root` (root excluded) matching the selector, in document order. */
export function querySelectorAll(root: DomNode, selector: string): DomNode[] {
  const out: DomNode[] = [];
  const groups = parseSelector(selector);
  if (groups.length === 0) {
    return out;
  }
  walk(root, groups, out);
  return out;
}

/** First matching descendant or null. */
export function querySelector(root: DomNode, selector: string): DomNode | null {
  const all = querySelectorAll(root, selector);
  return all.length > 0 ? all[0] : null;
}
