/**
 * Minimal protobuf wire-format reader (pure TS, shared by ArkTS and Node tests).
 * Handles varint / 64-bit / length-delimited / fixed32 / fixed64, which covers
 * every field of the Mihon/MihonSY extension repository index.
 */

export const WIRE_VARINT = 0;
export const WIRE_64 = 1;
export const WIRE_BYTES = 2;
export const WIRE_32 = 5;

export interface PbField {
  no: number;
  wire: number;
  /** Numeric value for varint/32/64 fields (may lose precision above 2^53). */
  num: number;
  /** Low 32 bits of a varint (unsigned). */
  lo: number;
  /** High 32 bits of a varint (unsigned). */
  hi: number;
  /** Payload for length-delimited fields. */
  bytes: Uint8Array | null;
}

export class PbReader {
  data: Uint8Array;
  pos: number;
  end: number;

  constructor(data: Uint8Array, start?: number, end?: number) {
    this.data = data;
    this.pos = start === undefined ? 0 : start;
    this.end = end === undefined ? data.length : end;
  }

  eof(): boolean {
    return this.pos >= this.end;
  }

  private readByte(): number {
    if (this.pos >= this.end) {
      throw new Error('PbReader: unexpected end of buffer');
    }
    const b = this.data[this.pos];
    this.pos++;
    return b;
  }

  readVarintParts(): number[] {
    // returns [lo, hi, num]
    let lo = 0;
    let hi = 0;
    let shift = 0;
    let b = 0;
    let count = 0;
    do {
      b = this.readByte();
      const part = b & 0x7f;
      if (shift < 28) {
        lo = (lo | (part << shift)) >>> 0;
      } else if (shift === 28) {
        lo = (lo | ((part & 0x0f) << 28)) >>> 0;
        hi = (hi | (part >>> 4)) >>> 0;
      } else if (shift <= 56) {
        hi = (hi | (part << (shift - 32))) >>> 0;
      }
      shift += 7;
      count++;
      if (count > 10) {
        throw new Error('PbReader: varint too long');
      }
    } while ((b & 0x80) !== 0);
    return [lo, hi, lo + hi * 4294967296];
  }

  readVarint(): number {
    return this.readVarintParts()[2];
  }

  /** Reads a tag; returns [fieldNo, wireType]. */
  readTag(): number[] {
    const parts = this.readVarintParts();
    const num = parts[2];
    return [Math.floor(num / 8), num % 8];
  }

  readBytes(): Uint8Array {
    const lenParts = this.readVarintParts();
    const len = lenParts[2];
    const start = this.pos;
    if (start + len > this.end || len < 0) {
      throw new Error('PbReader: length-delimited field exceeds buffer');
    }
    this.pos = start + len;
    return this.data.subarray(start, start + len);
  }

  skip(wire: number): void {
    if (wire === WIRE_VARINT) {
      this.readVarintParts();
    } else if (wire === WIRE_64) {
      this.pos += 8;
    } else if (wire === WIRE_BYTES) {
      this.readBytes();
    } else if (wire === WIRE_32) {
      this.pos += 4;
    } else {
      throw new Error('PbReader: unsupported wire type ' + wire);
    }
    if (this.pos > this.end) {
      throw new Error('PbReader: skip past end');
    }
  }

  readFixed(wire: number): number {
    if (wire === WIRE_32) {
      if (this.pos + 4 > this.end) {
        throw new Error('PbReader: fixed32 past end');
      }
      const d = this.data;
      const p = this.pos;
      this.pos += 4;
      return (d[p] | (d[p + 1] << 8) | (d[p + 2] << 16) | (d[p + 3] << 24)) >>> 0;
    }
    if (wire === WIRE_64) {
      if (this.pos + 8 > this.end) {
        throw new Error('PbReader: fixed64 past end');
      }
      const d = this.data;
      const p = this.pos;
      const lo = (d[p] | (d[p + 1] << 8) | (d[p + 2] << 16) | (d[p + 3] << 24)) >>> 0;
      const hi = (d[p + 4] | (d[p + 5] << 8) | (d[p + 6] << 16) | (d[p + 7] << 24)) >>> 0;
      this.pos += 8;
      return lo + hi * 4294967296;
    }
    throw new Error('PbReader: not a fixed-width field');
  }

  readField(wire: number, no: number): PbField {
    if (wire === WIRE_VARINT) {
      const parts = this.readVarintParts();
      return { no: no, wire: wire, num: parts[2], lo: parts[0], hi: parts[1], bytes: null };
    }
    if (wire === WIRE_BYTES) {
      const b = this.readBytes();
      return { no: no, wire: wire, num: b.length, lo: b.length, hi: 0, bytes: b };
    }
    if (wire === WIRE_32 || wire === WIRE_64) {
      const v = this.readFixed(wire);
      const lo = v >>> 0;
      const hi = wire === WIRE_64 ? Math.floor(v / 4294967296) : 0;
      return { no: no, wire: wire, num: v, lo: lo, hi: hi, bytes: null };
    }
    throw new Error('PbReader: unsupported wire type ' + wire);
  }

  readMessage(): PbField[] {
    const out: PbField[] = [];
    while (!this.eof()) {
      const tag = this.readTag();
      out.push(this.readField(tag[1], tag[0]));
    }
    return out;
  }
}

/** Parses one message level. */
export function parseMessage(data: Uint8Array, start?: number, end?: number): PbField[] {
  return new PbReader(data, start, end).readMessage();
}

/** Converts an unsigned 64-bit value given as (hi, lo) to a decimal string. */
export function u64ToDecimal(hi: number, lo: number): string {
  let h = hi >>> 0;
  let l = lo >>> 0;
  if (h === 0) {
    return String(l);
  }
  const digits: string[] = [];
  while (h !== 0 || l !== 0) {
    let rem = 0;
    let qh = 0;
    let ql = 0;
    for (let i = 63; i >= 0; i--) {
      const bit = i >= 32 ? (h >>> (i - 32)) & 1 : (l >>> i) & 1;
      rem = rem * 2 + bit;
      const qbit = rem >= 10 ? 1 : 0;
      if (qbit === 1) {
        rem -= 10;
      }
      if (i >= 32) {
        qh = (qh << 1) | qbit;
      } else {
        ql = (ql << 1) | qbit;
      }
    }
    digits.push(String(rem));
    h = qh >>> 0;
    l = ql >>> 0;
  }
  let s = '';
  for (let i = digits.length - 1; i >= 0; i--) {
    s += digits[i];
  }
  return s;
}

/** UTF-8 decode that also works in environments without TextDecoder (older ArkTS). */
export function utf8Decode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    const c = bytes[i];
    if (c < 0x80) {
      out += String.fromCharCode(c);
      i += 1;
    } else if ((c & 0xe0) === 0xc0 && i + 1 < n) {
      out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i + 1] & 0x3f));
      i += 2;
    } else if ((c & 0xf0) === 0xe0 && i + 2 < n) {
      out += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
      i += 3;
    } else if ((c & 0xf8) === 0xf0 && i + 3 < n) {
      let cp = ((c & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      i += 4;
    } else {
      out += '\uFFFD';
      i += 1;
    }
  }
  return out;
}

/** UTF-8 encode (pure; used for text bodies and JSON backups). */
export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const lo = text.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) {
    bytes[i] = out[i];
  }
  return bytes;
}

/** Reads a length-delimited field as UTF-8 text; '' when absent. */
export function fieldText(f: PbField | undefined): string {
  if (f === undefined || f.bytes === null) {
    return '';
  }
  return utf8Decode(f.bytes);
}
