/** Thin wrapper over @kit.NetworkKit http with binary/text helpers and gzip support. */
import { http } from '@kit.NetworkKit';
import { utf8Decode, utf8Encode } from '../core/pb';
import { gunzip } from '../core/inflate';

export interface HttpOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
  timeoutMs?: number;
}

export interface HttpResult {
  status: number;
  headers: Record<string, string>;
  bytes: Uint8Array;
  etag: string;
}

function methodOf(method: string): http.RequestMethod {
  if (method === 'POST') {
    return http.RequestMethod.POST;
  }
  if (method === 'PUT') {
    return http.RequestMethod.PUT;
  }
  if (method === 'DELETE') {
    return http.RequestMethod.DELETE;
  }
  if (method === 'HEAD') {
    return http.RequestMethod.HEAD;
  }
  if (method === 'PATCH') {
    return http.RequestMethod.PUT;
  }
  return http.RequestMethod.GET;
}

/** Performs an HTTP request and returns raw bytes (gzip bodies are decoded automatically). */
export async function httpRequest(url: string, options?: HttpOptions): Promise<HttpResult> {
  const req = http.createHttp();
  const method = options === undefined || options.method === undefined ? 'GET' : options.method;
  const timeout = options === undefined || options.timeoutMs === undefined ? 30000 : options.timeoutMs;
  try {
    const header: Record<string, string> = {};
    if (options !== undefined && options.headers !== undefined) {
      const keys = Object.keys(options.headers);
      for (let i = 0; i < keys.length; i++) {
        header[keys[i]] = options.headers[keys[i]];
      }
    }
    let extra: string | ArrayBuffer | undefined = undefined;
    if (options !== undefined && options.body !== undefined) {
      if (typeof options.body === 'string') {
        extra = options.body as string;
      } else {
        const body = options.body as Uint8Array;
        const ab = new ArrayBuffer(body.length);
        const view = new Uint8Array(ab);
        for (let i = 0; i < body.length; i++) {
          view[i] = body[i];
        }
        extra = ab;
      }
    }
    const resp = await req.request(url, {
      method: methodOf(method),
      header: header,
      extraData: extra,
      expectDataType: http.HttpDataType.ARRAY_BUFFER,
      connectTimeout: timeout,
      readTimeout: timeout,
      usingCache: false,
    });
    let bytes = new Uint8Array(0);
    if (resp.result instanceof ArrayBuffer) {
      bytes = new Uint8Array(resp.result as ArrayBuffer);
    } else if (typeof resp.result === 'string') {
      bytes = utf8Encode(resp.result as string);
    }
    const headers: Record<string, string> = {};
    if (resp.header !== undefined && resp.header !== null) {
      const raw = resp.header as Record<string, Object>;
      const keys = Object.keys(raw);
      for (let i = 0; i < keys.length; i++) {
        headers[keys[i].toLowerCase()] = String(raw[keys[i]]);
      }
    }
    const enc = headers['content-encoding'];
    if (enc !== undefined && enc.indexOf('gzip') >= 0 && bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      try {
        bytes = gunzip(bytes);
      } catch (e) {
        // keep raw bytes when the body was not actually gzip
      }
    }
    const rawEtag = headers['etag'];
    return {
      status: resp.responseCode as number,
      headers: headers,
      bytes: bytes,
      etag: rawEtag === undefined ? '' : rawEtag,
    };
  } finally {
    req.destroy();
  }
}

export async function httpText(url: string, options?: HttpOptions): Promise<string> {
  const r = await httpRequest(url, options);
  if (r.status < 200 || r.status >= 300) {
    throw new Error(`HTTP ${r.status}: ${url}`);
  }
  return utf8Decode(r.bytes);
}

export async function httpGetText(url: string, headers?: Record<string, string>): Promise<string> {
  const opts: HttpOptions = { method: 'GET', headers: headers };
  return httpText(url, opts);
}

/** Returns body text for any status (used by WebDAV where 404/412 are meaningful). */
export async function httpGetTextAny(url: string, headers?: Record<string, string>): Promise<HttpResult> {
  const opts: HttpOptions = { method: 'GET', headers: headers };
  return httpRequest(url, opts);
}
