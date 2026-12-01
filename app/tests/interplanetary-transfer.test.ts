import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeInterplanetaryTransfer,
  sampleHohmannArcScene,
} from '../src/lib/interplanetary-transfer.ts'

const REF_TIME = Date.UTC(2026, 10, 28)

test('Earth to Mars Hohmann transfer matches standard orbital mechanics values', () => {
  const transfer = computeInterplanetaryTransfer('earth', 'mars', REF_TIME)
  assert.ok(transfer.transferDays > 255 && transfer.transferDays < 263, `flight ${transfer.transferDays} d`)
  assert.ok(transfer.requiredPhaseDeg > 40 && transfer.requiredPhaseDeg < 48, `phase ${transfer.requiredPhaseDeg}°`)
  assert.ok(transfer.totalDeltaVKmS > 5.3 && transfer.totalDeltaVKmS < 5.9, `Δv ${transfer.totalDeltaVKmS} km/s`)
  assert.ok(transfer.synodicPeriodDays > 770 && transfer.synodicPeriodDays < 790, `synodic ${transfer.synodicPeriodDays} d`)
  assert.ok(transfer.currentDistanceAu > 0.3 && transfer.currentDistanceAu < 2.7)
  assert.ok(transfer.lightSeconds > 150 && transfer.lightSeconds < 1400)
  assert.ok(transfer.daysToNextWindow >= 0 && transfer.daysToNextWindow <= transfer.synodicPeriodDays)
  assert.ok(transfer.nextWindowTimeMs >= REF_TIME)
})

test('Hohmann 3D transfer arcs sweep monotonically outward and inward with finite points', () => {
  const outbound = sampleHohmannArcScene('earth', 'jupiter', REF_TIME, 48)
  assert.equal(outbound.length, 49)
  for (const pt of outbound) {
    assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y) && Number.isFinite(pt.z))
  }
  const rOutStart = Math.hypot(outbound[0].x, outbound[0].y, outbound[0].z)
  const rOutEnd = Math.hypot(outbound[48].x, outbound[48].y, outbound[48].z)
  assert.ok(rOutEnd > rOutStart, 'Earth -> Jupiter arc must expand radially')

  const inbound = sampleHohmannArcScene('mars', 'earth', REF_TIME, 32)
  assert.equal(inbound.length, 33)
  const rInStart = Math.hypot(inbound[0].x, inbound[0].y, inbound[0].z)
  const rInEnd = Math.hypot(inbound[32].x, inbound[32].y, inbound[32].z)
  assert.ok(rInEnd < rInStart, 'Mars -> Earth arc must contract radially')
})

test('transfer calculator rejects invalid arguments', () => {
  assert.throws(() => computeInterplanetaryTransfer('earth', 'earth', REF_TIME), /must differ/)
  assert.throws(() => computeInterplanetaryTransfer('earth', 'mars', Number.NaN), /Invalid transfer simulation time/)
  assert.throws(() => sampleHohmannArcScene('earth', 'mars', REF_TIME, 2), /segments/)
})
