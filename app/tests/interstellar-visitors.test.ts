import assert from 'node:assert/strict'
import test from 'node:test'
import {
  APOPHIS_2029,
  APOPHIS_FLYBY_WINDOW_END_MS,
  APOPHIS_FLYBY_WINDOW_START_MS,
  GEO_ORBIT_RADIUS_KM,
  INTERSTELLAR_VISITORS,
  createInterstellarLayer,
  getApophisFlybyGeocentricKm,
  getApophisFlybyTelemetry,
  getApophisHeliocentricAu,
  getInterstellarHeliocentricAu,
  sampleInterstellarOrbitScene,
  solveHyperbolicAnomaly,
} from '../src/lib/interstellar-visitors.ts'

test('hyperbolic Kepler solver satisfies e * sinh(H) - H = M across wide regimes', () => {
  const cases: [number, number][] = [
    [0, 1.2],
    [0.05, 1.2011],
    [-0.5, 3.356],
    [2.5, 6.123],
    [-12.0, 2.4],
    [40.0, 1.5],
  ]
  for (const [m, e] of cases) {
    const h = solveHyperbolicAnomaly(m, e)
    const residual = e * Math.sinh(h) - h - m
    assert.ok(
      Math.abs(residual) < 1e-10,
      `Residual too large for M=${m}, e=${e}: ${residual}`,
    )
  }
})

test('all three interstellar visitors pass through their exact SBDB perihelion distance at tp', () => {
  assert.equal(INTERSTELLAR_VISITORS.length, 3)
  for (const visitor of INTERSTELLAR_VISITORS) {
    assert.ok(visitor.eccentricity > 1, `${visitor.id} must be hyperbolic`)
    const tpMs = (visitor.tpJd - 2_440_587.5) * 86_400_000
    const pos = getInterstellarHeliocentricAu(visitor, tpMs)
    const r = Math.hypot(pos.x, pos.y, pos.z)
    assert.ok(
      Math.abs(r - visitor.perihelionAu) < 1e-5,
      `${visitor.id} perihelion distance ${r} != ${visitor.perihelionAu}`,
    )
    const arc = sampleInterstellarOrbitScene(visitor, 40, 80)
    assert.equal(arc.length, 81)
  }
})

test('99942 Apophis April 13, 2029 flyby passes ~38,012 km from Earth centre (inside GEO ring)', () => {
  const peakVec = getApophisFlybyGeocentricKm(APOPHIS_2029.closeApproachPeakMs)
  assert.ok(peakVec !== null, 'Peak timestamp must fall inside the Horizons flyby table')
  const distKm = Math.hypot(peakVec.x, peakVec.y, peakVec.z)
  assert.ok(
    distKm > 37_800 && distKm < 38_200,
    `Apophis peak distance should be ~38,012 km, got ${distKm.toFixed(1)} km`,
  )
  assert.ok(distKm < GEO_ORBIT_RADIUS_KM, 'Apophis must pass strictly inside the 42,164 km GEO ring')

  const telemetry = getApophisFlybyTelemetry(APOPHIS_2029.closeApproachPeakMs)
  assert.ok(telemetry?.insideGeoRing)
  assert.ok((telemetry?.altitudeKm ?? 0) > 31_400 && (telemetry?.altitudeKm ?? 0) < 31_900)

  // Outside the 3-day flyby window, geocentric table returns null and heliocentric Kepler is finite.
  assert.equal(getApophisFlybyGeocentricKm(APOPHIS_FLYBY_WINDOW_START_MS - 3_600_000), null)
  assert.equal(getApophisFlybyGeocentricKm(APOPHIS_FLYBY_WINDOW_END_MS + 3_600_000), null)
  const helio = getApophisHeliocentricAu(Date.UTC(2026, 5, 1))
  const rAu = Math.hypot(helio.x, helio.y, helio.z)
  assert.ok(rAu > 0.72 && rAu < 1.15, `Apophis heliocentric range should lie between q and Q, got ${rAu}`)
})

test('createInterstellarLayer constructs hyperbolic arcs and the 1:1 GEO Apophis flyby group', () => {
  const runtime = createInterstellarLayer()
  assert.equal(runtime.group.visible, false)
  assert.ok(runtime.group.getObjectByName('apophis-geo-reference-ring'))
  assert.ok(runtime.group.getObjectByName('apophis-2029-flyby-arc'))
  assert.ok(runtime.group.getObjectByName('interstellar-orbit-3I'))
})
