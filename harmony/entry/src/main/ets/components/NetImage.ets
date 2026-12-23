/** Remote image view that sends per-image headers (Referer/User-Agent) and caches pixel maps. */
import { image } from '@kit.ImageKit';
import { httpRequest } from '../services/http_client';

const pixelCache: Map<string, image.PixelMap> = new Map();
const MAX_CACHE = 80;

export function cachedPixel(url: string): image.PixelMap | undefined {
  return pixelCache.get(url);
}

function remember(url: string, pm: image.PixelMap): void {
  if (pixelCache.size >= MAX_CACHE) {
    const first = pixelCache.keys().next();
    if (!first.done) {
      pixelCache.delete(first.value);
    }
  }
  pixelCache.set(url, pm);
}

export async function fetchPixel(url: string, referer: string): Promise<image.PixelMap | null> {
  if (url === '') {
    return null;
  }
  const hit = pixelCache.get(url);
  if (hit !== undefined) {
    return hit;
  }
  try {
    const headers: Record<string, string> = { 'Referer': referer };
    const resp = await httpRequest(url, { method: 'GET', headers: headers, timeoutMs: 30000 });
    if (resp.status < 200 || resp.status >= 300) {
      return null;
    }
    const src = new Uint8Array(resp.bytes.length);
    for (let i = 0; i < resp.bytes.length; i++) {
      src[i] = resp.bytes[i];
    }
    const source = image.createImageSource(src.buffer as ArrayBuffer);
    const opts: image.DecodingOptions = { desiredPixelFormat: image.PixelMapFormat.RGBA_8888 };
    const pm = await source.createPixelMap(opts);
    remember(url, pm);
    return pm;
  } catch (e) {
    return null;
  }
}

@Component
export struct NetImage {
  @Prop url: string = '';
  @Prop referer: string = '';
  @Prop imgWidth: Length = '100%';
  @Prop imgHeight: Length = '100%';
  @Prop imgRadius: number = 8;
  @State pix: image.PixelMap | undefined = undefined;
  @State failed: boolean = false;

  aboutToAppear(): void {
    this.load();
  }

  private async load(): Promise<void> {
    this.failed = false;
    this.pix = undefined;
    if (this.url === '') {
      this.failed = true;
      return;
    }
    const pm = await fetchPixel(this.url, this.referer);
    if (pm === null) {
      this.failed = true;
      return;
    }
    this.pix = pm;
  }

  build() {
    Stack() {
      if (this.pix !== undefined) {
        Image(this.pix)
          .width('100%')
          .height('100%')
          .objectFit(ImageFit.Cover)
          .borderRadius(this.imgRadius)
      } else {
        Column() {
          Text(this.failed ? '无图' : '…')
            .fontSize(12)
            .fontColor('#99FFFFFF')
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor('#22FFFFFF')
        .borderRadius(this.imgRadius)
      }
    }
    .width(this.imgWidth)
    .height(this.imgHeight)
  }
}
