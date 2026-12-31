import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EXOPLANET_SKY_RADIUS,
  NEARBY_EXOPLANET_SYSTEMS,
  createNearbyStarsSkyLayer,
} from '../src/lib/exoplanet-systems.ts'

test('TRAPPIST-1 catalog includes all 7 Agol et al. (2021) planets in strict orbital order', () => {
  const trappist = NEARBY_EXOPLANET_SYSTEMS.find((s) => s.id === 'trappist-1')
  assert.ok(trappist, 'TRAPPIST-1 must be present')
  assert.equal(trappist.planets.length, 7)

  for (let i = 1; i < trappist.planets.length; i++) {
    assert.ok(
      trappist.planets[i].semiMajorAxisAu > trappist.planets[i - 1].semiMajorAxisAu,
      'TRAPPIST-1 semi-major axes must strictly increase',
    )
    assert.ok(
      trappist.planets[i].periodDays > trappist.planets[i - 1].periodDays,
      'TRAPPIST-1 periods must strictly increase',
    )
  }

  const hzPlanets = trappist.planets.filter((p) => p.hzStatus === 'conservative-hz').map((p) => p.id)
  assert.deepEqual(hzPlanets, ['trappist-1e', 'trappist-1f', 'trappist-1g'])
})

test('all nearby star & exoplanet systems have valid J2000 coordinates and sky markers', () => {
  assert.ok(NEARBY_EXOPLANET_SYSTEMS.length >= 8)
  for (const sys of NEARBY_EXOPLANET_SYSTEMS) {
    assert.ok(sys.raDeg >= 0 && sys.raDeg < 360)
    assert.ok(sys.decDeg >= -90 && sys.decDeg <= 90)
    assert.ok(sys.distanceLy > 4 && sys.distanceLy < 1000)
    assert.ok(sys.sourceUrl.startsWith('https://'))
  }

  const sky = createNearbyStarsSkyLayer(2)
  assert.equal(sky.points.visible, false)
  const posAttr = sky.points.geometry.getAttribute('position')
  assert.equal(posAttr.count, NEARBY_EXOPLANET_SYSTEMS.length)
  const r0 = Math.hypot(posAttr.getX(0), posAttr.getY(0), posAttr.getZ(0))
  assert.ok(Math.abs(r0 - EXOPLANET_SKY_RADIUS) < 1e-2)
})
