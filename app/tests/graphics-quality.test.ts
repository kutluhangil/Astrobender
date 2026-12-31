import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GRAPHICS_QUALITY_ORDER,
  GRAPHICS_QUALITY_PROFILES,
  computeEffectiveDpr,
  isGraphicsQuality,
} from '../src/lib/graphics-quality.ts'

test('graphics quality presets step monotonically from auto to ultra 2x', () => {
  const caps = GRAPHICS_QUALITY_ORDER.map((id) => GRAPHICS_QUALITY_PROFILES[id].dprCap)
  assert.deepEqual(caps, [1.5, 1.75, 2.0])
  assert.equal(isGraphicsQuality('ultra'), true)
  assert.equal(isGraphicsQuality('potato'), false)
})

test('effective DPR honours device pixel ratio, preset cap, pixel budget, and adaptive fallback', () => {
  assert.equal(computeEffectiveDpr(1440, 900, 2, 'auto', false), 1.5)
  assert.equal(computeEffectiveDpr(1440, 900, 2, 'high', false), 1.75)
  assert.equal(computeEffectiveDpr(1440, 900, 2, 'ultra', false), 2.0)
  // Non-Retina display never oversamples above its native 1x DPR.
  assert.equal(computeEffectiveDpr(1920, 1080, 1, 'ultra', false), 1.0)
  // Degraded adaptive state caps at 1.0.
  assert.equal(computeEffectiveDpr(1440, 900, 2, 'ultra', true), 1.0)
  // Huge 8K viewport clamps safely via maxPixels budget.
  const hugeDpr = computeEffectiveDpr(7680, 4320, 2, 'auto', false)
  assert.ok(hugeDpr < 1.0 && hugeDpr >= 0.5)
})
