// Image enhancement + webtoon policy (port of MihonSY decisions).
import assert from 'node:assert/strict';
import {
  areaDownscaleStrength,
  capOutputSize,
  clampScrollDuration,
  confirmSticky,
  decideWebtoon,
  denoiseParams,
  engineName,
  ENHANCE_AI,
  ENHANCE_CATMULL_ROM,
  ENHANCE_LANCZOS3,
  ENHANCE_OFF,
  exceedsOutputCap,
  formatBadge,
  isLongStripRatio,
  MAX_ENHANCE_OUTPUT_PIXELS,
  planPreload,
  scaleFor,
  selectEnhancePlan,
  shouldAreaDownscale,
  shouldPreloadNextChapter,
  STICKY_NONE,
  STICKY_REJECTED,
  STICKY_WEBTOON,
  tapScrollDistance,
} from '../.build/core/enhance_policy.ts';

const off = { mode: ENHANCE_OFF, scalePercent: 200, denoiseLevel: 0, badgeEnabled: false };

// disabled → no work
{
  const p = selectEnhancePlan({ width: 1000, height: 1500, visible: true, bursting: false }, off);
  assert.equal(p.action, 'pass');
  assert.equal(p.skipped, true);
  assert.equal(p.skipReason, '增强已关闭');
  assert.equal(formatBadge(p.skipped, p.engine, 3, p.outWidth, p.outHeight), '跳过');
}

// Lanczos3 2x
{
  const prefs = { mode: ENHANCE_LANCZOS3, scalePercent: 200, denoiseLevel: 0, badgeEnabled: true };
  const p = selectEnhancePlan({ width: 1000, height: 1500, visible: true, bursting: false }, prefs);
  assert.equal(p.action, 'resample');
  assert.equal(p.engine, 'Lanczos3');
  assert.equal(p.scale, 2);
  assert.equal(p.outWidth, 2000);
  assert.equal(p.outHeight, 3000);
  assert.equal(p.skipped, false);
  assert.equal(p.capped, false);
  assert.equal(p.outBytes, 2000 * 3000 * 4);
  assert.equal(p.denoise, false);
  assert.equal(formatBadge(p.skipped, p.engine, 128, p.outWidth, p.outHeight), 'Lanczos3 · 128ms · 2000×3000');
}

// scale options: 1.5x / 2x / 2.5x / 3x; Catmull-Rom label
{
  const prefs = { mode: ENHANCE_CATMULL_ROM, scalePercent: 250, denoiseLevel: 0, badgeEnabled: false };
  const p = selectEnhancePlan({ width: 800, height: 1200, visible: true, bursting: false }, prefs);
  assert.equal(p.engine, 'Catmull-Rom');
  assert.equal(p.scale, 2.5);
  assert.equal(p.outWidth, 2000);
  assert.equal(p.outHeight, 3000);
  assert.equal(scaleFor(ENHANCE_LANCZOS3, 150), 1.5);
  assert.equal(scaleFor(ENHANCE_LANCZOS3, 300), 3);
  assert.equal(scaleFor(ENHANCE_AI, 150), 2); // AI is fixed 2x
  assert.equal(engineName(ENHANCE_AI), 'AI 超分');
  assert.equal(engineName(ENHANCE_OFF), '关闭');
}

// 36 MP output cap: 800x10082 @2x = 32.3MP passes; 800x10082 @3x = 72.6MP is skipped entirely
{
  assert.equal(exceedsOutputCap(1600, 20164, ENHANCE_LANCZOS3, 200), true); // 64.5MP
  assert.equal(exceedsOutputCap(800, 10082, ENHANCE_LANCZOS3, 200), false); // 32.3MP
  assert.equal(exceedsOutputCap(800, 10082, ENHANCE_LANCZOS3, 300), true); // 72.6MP
  assert.equal(exceedsOutputCap(800, 10082, ENHANCE_AI, 150), false); // AI fixed 2x
  const p = selectEnhancePlan({ width: 800, height: 10082, visible: true, bursting: false }, {
    mode: ENHANCE_LANCZOS3, scalePercent: 300, denoiseLevel: 0, badgeEnabled: false,
  });
  assert.equal(p.skipped, true);
  assert.equal(p.action, 'pass');
  assert.ok(p.skipReason.includes('36MP'));
  // capOutputSize shrinks uniformly
  const c = capOutputSize(2400, 29781);
  assert.equal(c.capped, true);
  assert.ok(c.width * c.height <= MAX_ENHANCE_OUTPUT_PIXELS);
  assert.ok(c.width * c.height > MAX_ENHANCE_OUTPUT_PIXELS * 0.98);
  assert.equal(capOutputSize(1000, 1000).capped, false);
}

// burst guard: flinging pages skips the whole pipeline, including denoise-only and CPU fallback
{
  const p = selectEnhancePlan({ width: 1000, height: 1000, visible: true, bursting: true }, {
    mode: ENHANCE_LANCZOS3, scalePercent: 200, denoiseLevel: 1, badgeEnabled: false,
  });
  assert.equal(p.skipped, true);
  assert.ok(p.skipReason.includes('快速翻页'));
  assert.equal(p.denoise, false);
  const offBurst = selectEnhancePlan({ width: 1000, height: 1000, visible: true, bursting: true }, off);
  assert.equal(offBurst.skipReason, '增强已关闭');
}

// page scrolled away while decoding → cancel
{
  const p = selectEnhancePlan({ width: 1000, height: 1000, visible: false, bursting: false }, {
    mode: ENHANCE_LANCZOS3, scalePercent: 200, denoiseLevel: 0, badgeEnabled: false,
  });
  assert.equal(p.skipped, true);
  assert.ok(p.skipReason.includes('滑出'));
}

// denoise is decoupled from enhancement: mode 0 + denoise = denoise only
{
  const p = selectEnhancePlan({ width: 1000, height: 1000, visible: true, bursting: false }, {
    mode: ENHANCE_OFF, scalePercent: 200, denoiseLevel: 1, badgeEnabled: false,
  });
  assert.equal(p.action, 'denoise');
  assert.equal(p.skipped, false);
  assert.equal(p.denoise, true);
  assert.equal(p.outWidth, 1000);
  assert.deepEqual(denoiseParams(1), [2, 96]);
  assert.deepEqual(denoiseParams(0), [0, 0]);
}

// denoise runs before resample (and for AI), skipped above 6 MP input
{
  const p = selectEnhancePlan({ width: 1000, height: 1500, visible: true, bursting: false }, {
    mode: ENHANCE_LANCZOS3, scalePercent: 200, denoiseLevel: 1, badgeEnabled: false,
  });
  assert.equal(p.action, 'resample');
  assert.equal(p.denoise, true);
  const big = selectEnhancePlan({ width: 2000, height: 4000, visible: true, bursting: false }, {
    mode: ENHANCE_AI, scalePercent: 200, denoiseLevel: 1, badgeEnabled: false,
  });
  assert.equal(big.action, 'ai');
  assert.equal(big.denoise, false);
  assert.equal(big.denoiseSkipped, true);
  assert.equal(big.grayMask, true);
  assert.equal(big.scale, 2);
}

// area downscale for display
{
  assert.equal(shouldAreaDownscale(1600, 1440), false); // 0.9 → no
  assert.equal(shouldAreaDownscale(1600, 1000), true); // 0.625
  assert.equal(shouldAreaDownscale(1600, 1400), false); // 0.875
  assert.equal(shouldAreaDownscale(1440, 1000), true); // 0.694
  assert.ok(areaDownscaleStrength(1600, 1000) > 0);
  assert.equal(areaDownscaleStrength(1600, 1400), 0);
  assert.equal(areaDownscaleStrength(1000, 2000), 0);
}

// auto webtoon detection
{
  assert.equal(isLongStripRatio(800, 2000), false); // exactly 2.5 → not > 2.5
  assert.equal(isLongStripRatio(800, 2001), true);
  assert.equal(isLongStripRatio(800, 1200), false);
  assert.equal(isLongStripRatio(0, 100), false);

  // tag decides
  assert.deepEqual(decideWebtoon({ tagged: true, firstPageLong: false, sticky: STICKY_NONE, ratioDetection: true }), {
    webtoon: true, reason: 'tag', persistSticky: 0, needsReview: false,
  });
  // ratio decides when no tag, with pending review and sticky persistence
  assert.deepEqual(decideWebtoon({ tagged: false, firstPageLong: true, sticky: STICKY_NONE, ratioDetection: true }), {
    webtoon: true, reason: 'ratio', persistSticky: STICKY_WEBTOON, needsReview: true,
  });
  // disabled ratio detection → default
  assert.equal(decideWebtoon({ tagged: false, firstPageLong: true, sticky: STICKY_NONE, ratioDetection: false }).webtoon, false);
  // sticky applies to later chapters without re-evaluating ratio
  assert.deepEqual(decideWebtoon({ tagged: false, firstPageLong: false, sticky: STICKY_WEBTOON, ratioDetection: true }), {
    webtoon: true, reason: 'sticky', persistSticky: 0, needsReview: false,
  });
  // mixed work (review rejected) → fall back to tag/default, ratio ignored
  assert.equal(decideWebtoon({ tagged: false, firstPageLong: true, sticky: STICKY_REJECTED, ratioDetection: true }).webtoon, false);
  assert.equal(decideWebtoon({ tagged: false, firstPageLong: true, sticky: STICKY_REJECTED, ratioDetection: true }).reason, 'mixed-fallback');
  assert.equal(decideWebtoon({ tagged: true, firstPageLong: true, sticky: STICKY_REJECTED, ratioDetection: true }).webtoon, true);

  // second-pass review: all long pages → approve; one short page → reject
  assert.equal(confirmSticky([3.1, 2.8, 4.0]), STICKY_WEBTOON);
  assert.equal(confirmSticky([3.1, 1.4, 4.0]), STICKY_REJECTED);
  assert.equal(confirmSticky([]), STICKY_NONE);
}

// webtoon ergonomics
{
  assert.equal(tapScrollDistance(2000, 'half'), 1000);
  assert.equal(tapScrollDistance(2000, 'threeQuarter'), 1500);
  assert.equal(tapScrollDistance(2000, 'full'), 2000);
  assert.equal(tapScrollDistance(2001, 'half'), 1001);
  assert.equal(clampScrollDuration(-5), 0);
  assert.equal(clampScrollDuration(0), 0);
  assert.equal(clampScrollDuration(250), 250);
  assert.equal(clampScrollDuration(1500), 1000);

  const pre = planPreload(3, 10, false, 4, 2);
  assert.deepEqual(pre.pageIndices, [4, 5, 6, 7]);
  assert.equal(pre.nextChapter, false);
  const web = planPreload(8, 10, true, 4, 2);
  assert.deepEqual(web.pageIndices, [9]);
  assert.equal(planPreload(9, 10, false, 4, 2).pageIndices.length, 0);
  assert.equal(planPreload(0, 10, false, -1, 2).pageIndices.length, 0);

  assert.equal(shouldPreloadNextChapter(7, 10, false, 4, 2), true); // 2 left <= 4
  assert.equal(shouldPreloadNextChapter(4, 10, false, 4, 2), false); // 5 left
  assert.equal(shouldPreloadNextChapter(8, 10, true, 4, 2), true);
  assert.equal(shouldPreloadNextChapter(0, 0, true, 4, 2), false);
}

console.log('enhance_policy.test: ok');
