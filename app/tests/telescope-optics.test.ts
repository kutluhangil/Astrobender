import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TELESCOPE_PRESETS,
  computeEyepieceObservation,
  formatAngularSize,
} from '../src/lib/telescope-optics.ts'

test('eyepiece angular diameters match realistic sky ranges for Moon, Jupiter, and Saturn', () => {
  const epoch = Date.UTC(2026, 8, 15, 0, 0, 0)

  const moon = computeEyepieceObservation('moon', epoch)
  assert.ok(
    moon.angularDiameterArcsec > 1700 && moon.angularDiameterArcsec < 2100,
    `Moon angular diameter should be ~1860", got ${moon.angularDiameterArcsec.toFixed(1)}"`,
  )

  const jupiter = computeEyepieceObservation('jupiter', epoch)
  assert.ok(
    jupiter.angularDiameterArcsec > 28 && jupiter.angularDiameterArcsec < 52,
    `Jupiter angular diameter should be 29–50", got ${jupiter.angularDiameterArcsec.toFixed(1)}"`,
  )
  assert.equal(jupiter.galileanMoons.length, 4)

  const saturn = computeEyepieceObservation('saturn', epoch)
  assert.ok(
    saturn.angularDiameterArcsec > 14 && saturn.angularDiameterArcsec < 22,
    `Saturn equatorial diameter should be 14–21", got ${saturn.angularDiameterArcsec.toFixed(1)}"`,
  )
  assert.ok(
    saturn.saturnRingTiltDeg !== null && Math.abs(saturn.saturnRingTiltDeg) < 28,
    `Saturn ring tilt B must lie within +-27°, got ${saturn.saturnRingTiltDeg}`,
  )
})

test('telescope presets cover naked eye through Hubble and format angular sizes cleanly', () => {
  assert.equal(TELESCOPE_PRESETS.length, 5)
  assert.equal(TELESCOPE_PRESETS[4].spaceBased, true)
  assert.equal(formatAngularSize(42.3), '42.3″')
  assert.equal(formatAngularSize(1860), '31.0′')
  assert.equal(formatAngularSize(7200), '2.00°')
})
