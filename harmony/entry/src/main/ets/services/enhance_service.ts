/**
 * Image enhancement service: decodes a page with ImageKit, applies the SY enhancement policy
 * (core/enhance_policy) and runs the native resampler / denoiser from libenhance.
 */
import { image } from '@kit.ImageKit';
import { resample, denoise, areaDownscale } from 'libenhance.so';
import {
  EnhanceInput,
  EnhancePlan,
  ENHANCE_AI,
  ENHANCE_OFF,
  denoiseParams,
  formatBadge,
  selectEnhancePlan,
  shouldAreaDownscale,
} from '../core/enhance_policy';
import { EnhancementPrefs } from '../core/models';

export interface EnhancedPage {
  pixelMap: image.PixelMap;
  width: number;
  height: number;
  /** Badge text when shown (null = no badge). */
  badge: string;
  skipped: boolean;
  /** True when AI mode fell back to Lanczos3 (no ncnn runtime on HarmonyOS NEXT). */
  aiFallback: boolean;
  costMs: number;
  plan: EnhancePlan;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    copy[i] = bytes[i];
  }
  return copy.buffer;
}

/** Decodes compressed image bytes into an editable RGBA_8888 pixel map. */
export async function decodePage(bytes: Uint8Array): Promise<image.PixelMap> {
  const source = image.createImageSource(toArrayBuffer(bytes));
  const opts: image.DecodingOptions = {
    desiredPixelFormat: image.PixelMapFormat.RGBA_8888,
    editable: true,
  };
  const pm = await source.createPixelMap(opts);
  return pm;
}

async function readPixels(pm: image.PixelMap, width: number, height: number): Promise<ArrayBuffer> {
  const buf = new ArrayBuffer(width * height * 4);
  await pm.readPixelsToBuffer(buf);
  return buf;
}

function pixelsToPixelMap(buf: ArrayBuffer, width: number, height: number): image.PixelMap {
  const opts: image.InitializationOptions = {
    size: { width: width, height: height },
    pixelFormat: image.PixelMapFormat.RGBA_8888,
    editable: false,
    alphaType: image.AlphaType.OPAQUE,
  };
  return image.createPixelMapSync(buf, opts);
}

/**
 * Enhances one decoded page following `selectEnhancePlan`:
 *  - resample (Lanczos3 / Catmull-Rom) via libenhance.resample
 *  - denoise via libenhance.denoise (independent of enhancement mode)
 *  - AI mode: no ncnn runtime on HarmonyOS NEXT, falls back to Lanczos3 2x and flags aiFallback
 */
export async function enhancePage(bytes: Uint8Array, input: EnhanceInput, prefs: EnhancementPrefs): Promise<EnhancedPage> {
  const started = new Date().getTime();
  const pm = await decodePage(bytes);
  const info = await pm.getImageInfo();
  const width = info.size.width;
  const height = info.size.height;
  const effInput: EnhanceInput = {
    width: input.width > 0 ? input.width : width,
    height: input.height > 0 ? input.height : height,
    visible: input.visible,
    bursting: input.bursting,
  };
  const plan = selectEnhancePlan(effInput, prefs);
  let outPm = pm;
  let outW = width;
  let outH = height;
  let aiFallback = false;

  if (plan.action !== 'pass') {
    let src = await readPixels(pm, width, height);
    let curW = width;
    let curH = height;

    if (plan.action === 'ai') {
      // No ncnn runtime on HarmonyOS NEXT: AI mode falls back to Lanczos3 at the same 2x factor.
      aiFallback = true;
    }
    if ((plan.action === 'resample' || plan.action === 'ai') && (plan.outWidth !== curW || plan.outHeight !== curH)) {
      const targetW = plan.outWidth;
      const targetH = plan.outHeight;
      const kernel = plan.action === 'ai' ? 2 : prefs.mode;
      src = resample(src, curW, curH, targetW, targetH, kernel);
      curW = targetW;
      curH = targetH;
    }
    if (plan.denoise) {
      const params = denoiseParams(prefs.denoiseLevel);
      src = denoise(src, curW, curH, Math.round(params[0]), params[1]);
    }
    outPm = pixelsToPixelMap(src, curW, curH);
    outW = curW;
    outH = curH;
  }

  const costMs = new Date().getTime() - started;
  const skipped = plan.skipped;
  let badge = '';
  if (prefs.badgeEnabled) {
    const engine = plan.action === 'ai' ? 'AI超分→Lanczos3' : plan.engine;
    badge = formatBadge(skipped, engine, costMs, outW, outH);
  }
  return {
    pixelMap: outPm,
    width: outW,
    height: outH,
    badge: badge,
    skipped: skipped,
    aiFallback: aiFallback,
    costMs: costMs,
    plan: plan,
  };
}

/** Decodes only when enhancement is off or the plan says pass (fast path). */
export async function decodeOrEnhance(bytes: Uint8Array, input: EnhanceInput, prefs: EnhancementPrefs): Promise<EnhancedPage> {
  if (prefs.mode === ENHANCE_OFF && prefs.denoiseLevel === 0) {
    const started = new Date().getTime();
    const pm = await decodePage(bytes);
    const info = await pm.getImageInfo();
    const plan: EnhancePlan = selectEnhancePlan(input, prefs);
    return {
      pixelMap: pm,
      width: info.size.width,
      height: info.size.height,
      badge: prefs.badgeEnabled ? formatBadge(true, plan.engine, new Date().getTime() - started, info.size.width, info.size.height) : '',
      skipped: true,
      aiFallback: false,
      costMs: new Date().getTime() - started,
      plan: plan,
    };
  }
  return await enhancePage(bytes, input, prefs);
}

/**
 * Area-averaged downscale used when a page is displayed much smaller than its native size
 * (ratio below 0.85), matching SY's area downscale.
 */
export async function downscaleForDisplay(pm: image.PixelMap, dstWidth: number, dstHeight: number): Promise<image.PixelMap> {
  const info = await pm.getImageInfo();
  const sw = info.size.width;
  const sh = info.size.height;
  if (sw <= 0 || sh <= 0 || dstWidth <= 0 || dstHeight <= 0) {
    return pm;
  }
  if (!shouldAreaDownscale(sw, dstWidth)) {
    return pm;
  }
  const src = await readPixels(pm, sw, sh);
  const out = areaDownscale(src, sw, sh, dstWidth, dstHeight);
  return pixelsToPixelMap(out, dstWidth, dstHeight);
}
