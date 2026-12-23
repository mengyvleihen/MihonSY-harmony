/**
 * Image enhancement + webtoon enhancement policy (port of MihonSY's decisions).
 *
 * Android MihonSY runs ncnn/Vulkan (AnimeVideoMiniV18 / OmniMiniV2 / OmniTurboV15), QNN/HTP NPU and
 * native Lanczos3 / Catmull-Rom. On HarmonyOS NEXT the same *policy* is kept here, while the pixel
 * work is done by the XEngine Kit (device dependent) or by the bundled NAPI C++ resampler
 * (entry/src/main/cpp/enhance.cpp). This file is pure and unit-tested.
 */

export const ENHANCE_OFF = 0;
export const ENHANCE_LANCZOS3 = 2;
export const ENHANCE_CATMULL_ROM = 3;
export const ENHANCE_AI = 5;

/** Pixel guard for enhanced output: 36 MP ≈ 144 MB ARGB_8888 (same constant as MihonSY). */
export const MAX_ENHANCE_OUTPUT_PIXELS = 36000000;
export const AI_UPSCALE_FACTOR = 2;
/** Downscale to display below this ratio uses area averaging instead of bilinear. */
export const AREA_DOWNSCALE_TRIGGER = 0.85;
/** Chroma distance under which a pixel is treated as near-grayscale for the AI gray mask. */
export const GRAY_CHROMA_THRESHOLD = 8;
/** Guided denoise is skipped above this many input pixels. */
export const MAX_DENOISE_INPUT_PIXELS = 6000000;
export const SCALE_OPTIONS: number[] = [150, 200, 250, 300];
/** First page height/width above this triggers automatic webtoon mode. */
export const WEBTOON_RATIO_THRESHOLD = 2.5;

export interface EnhancePrefsLike {
  mode: number;
  scalePercent: number;
  denoiseLevel: number;
  badgeEnabled: boolean;
}

export interface EnhanceInput {
  width: number;
  height: number;
  /** false when the page scrolled away while enhancement was still running (burst guard). */
  visible: boolean;
  /** true while the user is flinging pages quickly (EnhanceBurst). */
  bursting: boolean;
}

export type EnhanceAction = 'pass' | 'denoise' | 'resample' | 'ai';

export interface EnhancePlan {
  action: EnhanceAction;
  engine: string;
  /** Requested upscale factor (1 when nothing is upscaled). */
  scale: number;
  outWidth: number;
  outHeight: number;
  /** True when the output had to be reduced to fit MAX_ENHANCE_OUTPUT_PIXELS. */
  capped: boolean;
  /** true = this page received no enhancement at all (badge shows 跳过). */
  skipped: boolean;
  skipReason: string;
  denoise: boolean;
  denoiseSkipped: boolean;
  /** AI only: neutralise near-gray pixels before/after inference (HTP artifact fix). */
  grayMask: boolean;
  /** Estimated ARGB_8888 output bytes. */
  outBytes: number;
}

export function engineName(mode: number): string {
  if (mode === ENHANCE_LANCZOS3) {
    return 'Lanczos3';
  }
  if (mode === ENHANCE_CATMULL_ROM) {
    return 'Catmull-Rom';
  }
  if (mode === ENHANCE_AI) {
    return 'AI 超分';
  }
  return '关闭';
}

export function scaleFor(mode: number, scalePercent: number): number {
  if (mode === ENHANCE_AI) {
    return AI_UPSCALE_FACTOR;
  }
  if (mode === ENHANCE_LANCZOS3 || mode === ENHANCE_CATMULL_ROM) {
    return scalePercent / 100;
  }
  return 1;
}

export function exceedsOutputCap(width: number, height: number, mode: number, scalePercent: number): boolean {
  const scale = scaleFor(mode, scalePercent);
  if (scale <= 1) {
    return false;
  }
  return width * height * scale * scale > MAX_ENHANCE_OUTPUT_PIXELS;
}

export interface Size {
  width: number;
  height: number;
  capped: boolean;
}

/** Fits width*height into the 36 MP cap by a uniform factor (never enlarges). */
export function capOutputSize(width: number, height: number): Size {
  const pixels = width * height;
  if (pixels <= MAX_ENHANCE_OUTPUT_PIXELS) {
    return { width: width, height: height, capped: false };
  }
  const factor = Math.sqrt(MAX_ENHANCE_OUTPUT_PIXELS / pixels);
  const w = Math.max(1, Math.round(width * factor));
  const h = Math.max(1, Math.round(height * factor));
  return { width: w, height: h, capped: true };
}

/** Guided-filter parameters for denoise level 1 (radius in pixels, eps in luma^2 units). */
export function denoiseParams(level: number): number[] {
  if (level === 0) {
    return [0, 0];
  }
  return [2, 96];
}

/** Decides what to do with one decoded page. Pure; mirrors MihonSyEnhancer.enhance(). */
export function selectEnhancePlan(input: EnhanceInput, prefs: EnhancePrefsLike): EnhancePlan {
  const mode = prefs.mode;
  const engine = engineName(mode);
  const wantDenoise = prefs.denoiseLevel !== 0;
  const base: EnhancePlan = {
    action: 'pass',
    engine: engine,
    scale: 1,
    outWidth: input.width,
    outHeight: input.height,
    capped: false,
    skipped: true,
    skipReason: '',
    denoise: false,
    denoiseSkipped: false,
    grayMask: false,
    outBytes: input.width * input.height * 4,
  };

  if (mode === ENHANCE_OFF && !wantDenoise) {
    base.skipReason = '增强已关闭';
    return base;
  }
  if (!input.visible) {
    base.skipReason = '页面已滑出，取消增强';
    return base;
  }
  if (input.bursting && mode !== ENHANCE_OFF) {
    // While the reader is flinging, skip the whole pipeline (including CPU fallback) so the
    // reader stays responsive; the page is shown as decoded and enhanced again on settle.
    base.skipReason = '快速翻页中，跳过增强';
    return base;
  }

  if (mode !== ENHANCE_OFF) {
    if (exceedsOutputCap(input.width, input.height, mode, prefs.scalePercent)) {
      base.skipReason = `输出超过 ${MAX_ENHANCE_OUTPUT_PIXELS / 1000000}MP 上限，已跳过`;
      return base;
    }
    const scale = scaleFor(mode, prefs.scalePercent);
    if (scale > 1) {
      const capped = capOutputSize(Math.round(input.width * scale), Math.round(input.height * scale));
      base.action = mode === ENHANCE_AI ? 'ai' : 'resample';
      base.scale = scale;
      base.outWidth = capped.width;
      base.outHeight = capped.height;
      base.capped = capped.capped;
      base.skipped = false;
      base.outBytes = capped.width * capped.height * 4;
    }
  }

  if (wantDenoise) {
    const pixels = input.width * input.height;
    if (pixels > MAX_DENOISE_INPUT_PIXELS) {
      base.denoiseSkipped = true;
    } else {
      base.denoise = true;
      if (base.action === 'pass') {
        base.action = 'denoise';
        base.skipped = false;
      }
    }
  }
  if (base.action === 'ai') {
    base.grayMask = true;
  }
  return base;
}

/** Badge text drawn in the bottom-left corner of an enhanced page (MihonSY "增强状态角标"). */
export function formatBadge(skipped: boolean, engine: string, costMs: number, outWidth: number, outHeight: number): string {
  if (skipped) {
    return '跳过';
  }
  return `${engine} · ${costMs}ms · ${outWidth}×${outHeight}`;
}

/* ------------------------------------------------------------------ */
/* Display downscale: area averaging when the ratio is below 0.85      */
/* ------------------------------------------------------------------ */

export function shouldAreaDownscale(srcWidth: number, dstWidth: number): boolean {
  if (srcWidth <= 0 || dstWidth <= 0 || dstWidth >= srcWidth) {
    return false;
  }
  return dstWidth / srcWidth < AREA_DOWNSCALE_TRIGGER;
}

/** Area-downscale blend strength: 0 when not triggered, up to 1 for heavy reductions. */
export function areaDownscaleStrength(srcWidth: number, dstWidth: number): number {
  if (!shouldAreaDownscale(srcWidth, dstWidth)) {
    return 0;
  }
  const ratio = dstWidth / srcWidth;
  const s = (AREA_DOWNSCALE_TRIGGER - ratio) / AREA_DOWNSCALE_TRIGGER;
  return s < 0 ? 0 : s > 1 ? 1 : s;
}

/* ------------------------------------------------------------------ */
/* Auto webtoon detection                                              */
/* ------------------------------------------------------------------ */

/** Sticky override values stored per library entry (viewer_flags bits 8..9). */
export const STICKY_NONE = 0;
export const STICKY_WEBTOON = 3;
/** Review failed: mixed text/image work, fall back to tag + default. */
export const STICKY_REJECTED = -1;

export function isLongStripRatio(width: number, height: number): boolean {
  if (width <= 0) {
    return false;
  }
  return height / width > WEBTOON_RATIO_THRESHOLD;
}

export interface WebtoonDetectInput {
  /** Source supplied webtoon / long strip tag. */
  tagged: boolean;
  /** First page height/width > 2.5. */
  firstPageLong: boolean;
  /** Sticky decision from a previous chapter (0 none, 3 webtoon, -1 review rejected). */
  sticky: number;
  /** User enabled ratio-based detection. */
  ratioDetection: boolean;
}

export interface WebtoonDecision {
  webtoon: boolean;
  reason: string;
  /** Sticky value that should be persisted for the manga: 0 keep, 3 approve, -2 clear. */
  persistSticky: number;
  /** true when the first page triggered a pending review (needs confirmSticky once more pages load). */
  needsReview: boolean;
}

export function decideWebtoon(input: WebtoonDetectInput): WebtoonDecision {
  if (input.sticky === STICKY_REJECTED) {
    // Mixed work: the ratio heuristic is permanently disabled for it; tags/default only.
    return { webtoon: input.tagged, reason: 'mixed-fallback', persistSticky: 0, needsReview: false };
  }
  if (input.sticky === STICKY_WEBTOON) {
    return { webtoon: true, reason: 'sticky', persistSticky: 0, needsReview: false };
  }
  if (input.tagged) {
    return { webtoon: true, reason: 'tag', persistSticky: 0, needsReview: false };
  }
  if (input.ratioDetection && input.firstPageLong) {
    return { webtoon: true, reason: 'ratio', persistSticky: STICKY_WEBTOON, needsReview: true };
  }
  return { webtoon: false, reason: 'default', persistSticky: 0, needsReview: false };
}

/**
 * Second-pass review for ratio-triggered webtoon mode: every reviewed page must still be a long
 * strip. A single non-long page marks the work as mixed and rejects the sticky flag.
 */
export function confirmSticky(pageRatios: number[]): number {
  if (pageRatios.length === 0) {
    return STICKY_NONE;
  }
  for (let i = 0; i < pageRatios.length; i++) {
    if (pageRatios[i] <= WEBTOON_RATIO_THRESHOLD) {
      return STICKY_REJECTED;
    }
  }
  return STICKY_WEBTOON;
}

/* ------------------------------------------------------------------ */
/* Webtoon reading ergonomics                                          */
/* ------------------------------------------------------------------ */

/** Tap-to-scroll distance in vp/px for the current viewport height. */
export function tapScrollDistance(viewportHeight: number, option: string): number {
  let f = 0.5;
  if (option === 'threeQuarter') {
    f = 0.75;
  } else if (option === 'full') {
    f = 1.0;
  }
  return Math.round(viewportHeight * f);
}

export function clampScrollDuration(ms: number): number {
  if (ms < 0) {
    return 0;
  }
  return ms > 1000 ? 1000 : ms;
}

export interface PreloadPlan {
  /** Page indices (relative to the chapter) to start loading now. */
  pageIndices: number[];
  /** Whether the first screen of the next chapter should be preloaded. */
  nextChapter: boolean;
}

export function planPreload(
  currentIndex: number,
  totalPages: number,
  webtoon: boolean,
  preloadPages: number,
  preloadScreens: number,
): PreloadPlan {
  const ahead = webtoon ? preloadScreens : preloadPages;
  const count = ahead < 0 ? 0 : ahead;
  const idx: number[] = [];
  const limit = currentIndex + 1 + count;
  for (let i = currentIndex + 1; i < totalPages && i < limit; i++) {
    idx.push(i);
  }
  return { pageIndices: idx, nextChapter: false };
}

/** True when the reader is close enough to the end to preload the next chapter's first screen. */
export function shouldPreloadNextChapter(currentIndex: number, totalPages: number, webtoon: boolean, preloadPages: number, preloadScreens: number): boolean {
  if (totalPages <= 0) {
    return false;
  }
  const ahead = webtoon ? preloadScreens : preloadPages;
  return totalPages - 1 - currentIndex <= Math.max(1, ahead);
}
