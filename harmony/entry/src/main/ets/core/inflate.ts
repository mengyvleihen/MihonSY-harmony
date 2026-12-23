/**
 * Pure TypeScript DEFLATE (RFC 1951) + GZIP (RFC 1952) decompressor.
 *
 * Why not @ohos.zlib? In-memory gunzip is available on newer API levels only, and the
 * extension index must be decoded the same way in unit tests (Node) and on device.
 * The Keiyoushi `index.pb` is a gzip-compressed protobuf, so this is on the critical path.
 *
 * Algorithm: canonical Huffman decoding following the structure of Mark Adler's "puff".
 */

const MAX_BITS = 15;
const MAX_LCODES = 286;
const MAX_DCODES = 30;

class BitReader {
  data: Uint8Array;
  pos: number;
  bitBuf: number;
  bitCnt: number;

  constructor(data: Uint8Array, start: number) {
    this.data = data;
    this.pos = start;
    this.bitBuf = 0;
    this.bitCnt = 0;
  }

  bits(need: number): number {
    let val = this.bitBuf;
    while (this.bitCnt < need) {
      if (this.pos >= this.data.length) {
        throw new Error('inflate: unexpected end of input');
      }
      val |= this.data[this.pos] << this.bitCnt;
      this.pos++;
      this.bitCnt += 8;
    }
    this.bitBuf = val >>> need;
    this.bitCnt -= need;
    return val & ((1 << need) - 1);
  }

  alignToByte(): void {
    this.bitBuf = 0;
    this.bitCnt = 0;
  }

  readByteAligned(): number {
    if (this.pos >= this.data.length) {
      throw new Error('inflate: unexpected end of stored block');
    }
    const b = this.data[this.pos];
    this.pos++;
    return b;
  }
}

class Huffman {
  count: Int32Array;
  symbol: Int32Array;

  constructor(lengths: number[], n: number) {
    this.count = new Int32Array(MAX_BITS + 1);
    this.symbol = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const len = lengths[i];
      if (len > MAX_BITS) {
        throw new Error('inflate: code length too large');
      }
      this.count[len]++;
    }
    const offs = new Int32Array(MAX_BITS + 1);
    let sum = 0;
    for (let len = 1; len <= MAX_BITS; len++) {
      offs[len] = sum;
      sum += this.count[len];
    }
    for (let sym = 0; sym < n; sym++) {
      const len = lengths[sym];
      if (len !== 0) {
        this.symbol[offs[len]] = sym;
        offs[len]++;
      }
    }
  }

  decode(br: BitReader): number {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len <= MAX_BITS; len++) {
      code |= br.bits(1);
      const count = this.count[len];
      if (code - count < first) {
        return this.symbol[index + (code - first)];
      }
      index += count;
      first += count;
      first <<= 1;
      code <<= 1;
    }
    throw new Error('inflate: invalid Huffman code');
  }
}

const LEN_BASE: number[] = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE: number[] = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
  8193, 12289, 16385, 24577,
];
const DIST_EXTRA: number[] = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL_ORDER: number[] = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

class Output {
  buf: Uint8Array;
  len: number;

  constructor(initial: number) {
    this.buf = new Uint8Array(initial > 1024 ? initial : 1024);
    this.len = 0;
  }

  private ensure(extra: number): void {
    if (this.len + extra <= this.buf.length) {
      return;
    }
    let cap = this.buf.length;
    while (cap < this.len + extra) {
      cap = cap * 2;
    }
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.len), 0);
    this.buf = next;
  }

  push(b: number): void {
    this.ensure(1);
    this.buf[this.len] = b;
    this.len++;
  }

  copy(dist: number, length: number): void {
    if (dist <= 0 || dist > this.len) {
      throw new Error('inflate: invalid distance ' + dist);
    }
    this.ensure(length);
    let from = this.len - dist;
    for (let i = 0; i < length; i++) {
      this.buf[this.len] = this.buf[from];
      this.len++;
      from++;
    }
  }

  result(): Uint8Array {
    return this.buf.subarray(0, this.len);
  }
}

let fixedLit: Huffman | null = null;
let fixedDist: Huffman | null = null;

function getFixedTables(): Huffman[] {
  if (fixedLit === null || fixedDist === null) {
    const litLengths: number[] = [];
    for (let i = 0; i < 288; i++) {
      if (i < 144) {
        litLengths.push(8);
      } else if (i < 256) {
        litLengths.push(9);
      } else if (i < 280) {
        litLengths.push(7);
      } else {
        litLengths.push(8);
      }
    }
    fixedLit = new Huffman(litLengths, 288);
    const distLengths: number[] = [];
    for (let i = 0; i < 30; i++) {
      distLengths.push(5);
    }
    fixedDist = new Huffman(distLengths, 30);
  }
  return [fixedLit, fixedDist];
}

function inflateBlock(br: BitReader, out: Output, lit: Huffman, dist: Huffman): void {
  while (true) {
    const sym = lit.decode(br);
    if (sym < 256) {
      out.push(sym);
    } else if (sym === 256) {
      return;
    } else {
      const li = sym - 257;
      if (li >= LEN_BASE.length) {
        throw new Error('inflate: invalid length symbol ' + sym);
      }
      const length = LEN_BASE[li] + br.bits(LEN_EXTRA[li]);
      const dsym = dist.decode(br);
      if (dsym >= DIST_BASE.length) {
        throw new Error('inflate: invalid distance symbol ' + dsym);
      }
      const distance = DIST_BASE[dsym] + br.bits(DIST_EXTRA[dsym]);
      out.copy(distance, length);
    }
  }
}

function readDynamicTables(br: BitReader): Huffman[] {
  const hlit = br.bits(5) + 257;
  const hdist = br.bits(5) + 1;
  const hclen = br.bits(4) + 4;
  if (hlit > MAX_LCODES || hdist > MAX_DCODES) {
    throw new Error('inflate: too many length or distance codes');
  }
  const clLengths: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < hclen; i++) {
    clLengths[CL_ORDER[i]] = br.bits(3);
  }
  const clHuff = new Huffman(clLengths, 19);
  const lengths: number[] = [];
  const total = hlit + hdist;
  while (lengths.length < total) {
    const sym = clHuff.decode(br);
    if (sym < 16) {
      lengths.push(sym);
    } else if (sym === 16) {
      if (lengths.length === 0) {
        throw new Error('inflate: repeat with no previous length');
      }
      const prev = lengths[lengths.length - 1];
      const rep = 3 + br.bits(2);
      for (let i = 0; i < rep; i++) {
        lengths.push(prev);
      }
    } else if (sym === 17) {
      const rep = 3 + br.bits(3);
      for (let i = 0; i < rep; i++) {
        lengths.push(0);
      }
    } else {
      const rep = 11 + br.bits(7);
      for (let i = 0; i < rep; i++) {
        lengths.push(0);
      }
    }
  }
  if (lengths.length !== total) {
    throw new Error('inflate: code length overflow');
  }
  const litLengths = lengths.slice(0, hlit);
  const distLengths = lengths.slice(hlit, total);
  return [new Huffman(litLengths, hlit), new Huffman(distLengths, hdist)];
}

/** Inflates a raw DEFLATE stream. */
export function inflateRaw(data: Uint8Array, start?: number): Uint8Array {
  const br = new BitReader(data, start === undefined ? 0 : start);
  const out = new Output(data.length * 4);
  while (true) {
    const last = br.bits(1);
    const type = br.bits(2);
    if (type === 0) {
      br.alignToByte();
      const len = br.readByteAligned() | (br.readByteAligned() << 8);
      const nlen = br.readByteAligned() | (br.readByteAligned() << 8);
      if (((len ^ 0xffff) & 0xffff) !== nlen) {
        throw new Error('inflate: stored block length mismatch');
      }
      for (let i = 0; i < len; i++) {
        out.push(br.readByteAligned());
      }
    } else if (type === 1) {
      const tables = getFixedTables();
      inflateBlock(br, out, tables[0], tables[1]);
    } else if (type === 2) {
      const tables = readDynamicTables(br);
      inflateBlock(br, out, tables[0], tables[1]);
    } else {
      throw new Error('inflate: invalid block type');
    }
    if (last === 1) {
      break;
    }
  }
  return out.result();
}

/** Inflates a GZIP stream (single member). */
export function gunzip(data: Uint8Array): Uint8Array {
  if (data.length < 18 || data[0] !== 0x1f || data[1] !== 0x8b) {
    throw new Error('gunzip: not a gzip stream');
  }
  if (data[2] !== 8) {
    throw new Error('gunzip: unsupported compression method ' + data[2]);
  }
  const flg = data[3];
  let pos = 10;
  if ((flg & 0x04) !== 0) {
    // FEXTRA
    const xlen = data[pos] | (data[pos + 1] << 8);
    pos += 2 + xlen;
  }
  if ((flg & 0x08) !== 0) {
    // FNAME
    while (pos < data.length && data[pos] !== 0) {
      pos++;
    }
    pos++;
  }
  if ((flg & 0x10) !== 0) {
    // FCOMMENT
    while (pos < data.length && data[pos] !== 0) {
      pos++;
    }
    pos++;
  }
  if ((flg & 0x02) !== 0) {
    // FHCRC
    pos += 2;
  }
  if (pos >= data.length) {
    throw new Error('gunzip: truncated header');
  }
  return inflateRaw(data, pos);
}

/** True when the buffer starts with the gzip magic bytes. */
export function isGzip(data: Uint8Array): boolean {
  return data.length > 2 && data[0] === 0x1f && data[1] === 0x8b;
}
