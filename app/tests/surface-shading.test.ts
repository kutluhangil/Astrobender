import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PLANET_OBLATENESS,
  PLANET_REGOLITH_PROFILES,
  PLANET_ZONAL_DRIFT_RATES,
  computeEclipseSunlight,
  computeLunarEclipseTint,
  computeOrenNayar,
  computeSphericalTangentBasis,
  saturnRingOpticalDepth,
  solarAngularRadiusRad,
} from '../src/lib/surface-shading.ts'
import { PLANETS } from '../src/lib/planets.ts'

test('solar angular radius matches physical 1 AU and outer-planet inverse distance scaling', () => {
  const earthSunDeg = (solarAngularRadiusRad('earth') * 180) / Math.PI
  const jupiterSunDeg = (solarAngularRadiusRad('jupiter') * 180) / Math.PI
  const ioSunDeg = (solarAngularRadiusRad('io', 'jupiter') * 180) / Math.PI

  assert.ok(Math.abs(earthSunDeg - 0.2666) < 0.003, `Expected ~0.2666 deg at 1 AU, got ${earthSunDeg}`)
  assert.ok(Math.abs(jupiterSunDeg - earthSunDeg / 5.2044) < 0.002)
  assert.equal(ioSunDeg, jupiterSunDeg)
})

test('angular-disc eclipse occlusion models full umbra, partial penumbra, and sunlit side accurately', () => {
  const sunAng = solarAngularRadiusRad('earth')

  // Total lunar eclipse: Earth (r=1) sits directly between Moon (x=-60.3) and Sun (+X).
  const totalLunar = computeEclipseSunlight(
    [-60.3, 0, 0],
    [1, 0, 0],
    sunAng,
    [{ x: 0, y: 0, z: 0, radius: 1.0 }],
  )
  assert.equal(totalLunar, 0, 'Center of Earth umbra must completely block the solar disc')

  // Moon on the sunward side (x=+60.3): Earth is behind the Moon -> full sunlight.
  const sunlitMoon = computeEclipseSunlight(
    [60.3, 0, 0],
    [1, 0, 0],
    sunAng,
    [{ x: 0, y: 0, z: 0, radius: 1.0 }],
  )
  assert.equal(sunlitMoon, 1, 'Occluder behind surface relative to Sun must not cast shadow')

  // Penumbra edge: Earth shifted laterally by ~1.0 Earth radii at Moon distance
  const penumbra = computeEclipseSunlight(
    [-60.3, 1.0, 0],
    [1, 0, 0],
    sunAng,
    [{ x: 0, y: 0, z: 0, radius: 1.0 }],
  )
  assert.ok(penumbra > 0.05 && penumbra < 0.95, `Expected partial penumbra, got ${penumbra}`)

  // Total solar eclipse on Earth: Moon (r=0.2725) at x=+60.3 along +X Sun vector
  const solarUmbra = computeEclipseSunlight(
    [1.0, 0, 0],
    [1, 0, 0],
    sunAng,
    [{ x: 60.3, y: 0, z: 0, radius: 0.2725 }],
  )
  assert.ok(solarUmbra < 0.06, `Expected near-total solar eclipse umbra, got ${solarUmbra}`)
})

test('Oren-Nayar reflectance lifts rough regolith backscatter relative to Lambertian falloff', () => {
  const ndl = 0.5
  const ndv = 0.5
  // Zero azimuth (sun behind viewer): rough regolith reflects brighter toward grazing angles than Lambert
  const lambert = computeOrenNayar(ndl, ndv, 1.0, 0)
  const roughBackscatter = computeOrenNayar(ndl, ndv, 1.0, 0.88)
  const roughForward = computeOrenNayar(ndl, ndv, 0.0, 0.88)

  assert.equal(lambert, ndl)
  assert.ok(roughBackscatter > roughForward, 'Backscatter must exceed perpendicular scatter')
  assert.ok(roughBackscatter > lambert * 0.98)
  assert.equal(computeOrenNayar(-0.1, 0.5, 1.0, 0.88), 0)
})

test('analytical spherical tangent basis yields exact Eastward T and Northward B on +Z-pole spheres', () => {
  const pole: [number, number, number] = [0, 0, 1]
  // Prime meridian on equator: N = (+1, 0, 0) -> T = (0, +1, 0) East, B = (0, 0, +1) North
  const eqPrime = computeSphericalTangentBasis(pole, [1, 0, 0])
  assert.ok(Math.hypot(eqPrime.tangent[0], eqPrime.tangent[1] - 1, eqPrime.tangent[2]) < 1e-9)
  assert.ok(Math.hypot(eqPrime.bitangent[0], eqPrime.bitangent[1], eqPrime.bitangent[2] - 1) < 1e-9)

  // Far side (lon 180 deg): N = (-1, 0, 0) -> T = (0, -1, 0) East, B = (0, 0, +1) North
  const eqFar = computeSphericalTangentBasis(pole, [-1, 0, 0])
  assert.ok(Math.hypot(eqFar.tangent[0], eqFar.tangent[1] + 1, eqFar.tangent[2]) < 1e-9)
  assert.ok(Math.hypot(eqFar.bitangent[0], eqFar.bitangent[1], eqFar.bitangent[2] - 1) < 1e-9)

  // Verify gas giant zonal drift and lunar regolith profiles are configured
  assert.ok((PLANET_ZONAL_DRIFT_RATES.jupiter ?? 0) > 0)
  assert.ok((PLANET_ZONAL_DRIFT_RATES.neptune ?? 0) > (PLANET_ZONAL_DRIFT_RATES.jupiter ?? 0))
  assert.ok((PLANET_REGOLITH_PROFILES.moon?.regolith ?? 0) > 0.85)
})

test('giant planets carry physical NASA oblateness flattening along their +Z polar axis', () => {
  for (const [id, spec] of Object.entries(PLANET_OBLATENESS)) {
    const def = PLANETS.find((p) => p.id === id)
    assert.ok(def && def.shapeScale, `${id} must declare shapeScale`)
    assert.equal(def.shapeScale[0], 1)
    assert.equal(def.shapeScale[1], 1)
    assert.ok(Math.abs(def.shapeScale[2] - spec.polarScale) < 1e-4)
  }
  assert.ok(PLANET_OBLATENESS.saturn.flattening > PLANET_OBLATENESS.jupiter.flattening)
})

test('Saturn ring optical depth resolves opaque B ring, transparent Cassini & Encke gaps, and C/A bands', () => {
  const cRing = saturnRingOpticalDepth(1.38)
  const bRing = saturnRingOpticalDepth(1.74)
  const cassini = saturnRingOpticalDepth(1.985)
  const aRing = saturnRingOpticalDepth(2.12)
  const encke = saturnRingOpticalDepth(2.215)

  assert.ok(bRing > 0.85, `Expected dense B ring, got ${bRing}`)
  assert.ok(cassini < 0.08, `Expected transparent Cassini Division, got ${cassini}`)
  assert.ok(encke < 0.08, `Expected transparent Encke Gap, got ${encke}`)
  assert.ok(cRing > 0.1 && cRing < aRing && aRing < bRing)
  assert.equal(saturnRingOpticalDepth(1.1), 0)
  assert.equal(saturnRingOpticalDepth(2.6), 0)
})

test('lunar eclipse tint shifts from ozone turquoise at penumbra edge to copper-red Blood Moon in total umbra', () => {
  const [rFull, gFull, bFull] = computeLunarEclipseTint(1.0)
  assert.ok(rFull < 0.01 && gFull < 0.01 && bFull < 0.01)

  const [rEdge, gEdge, bEdge] = computeLunarEclipseTint(0.24)
  assert.ok(bEdge > gEdge && bEdge > 0.2, `Expected Chappuis ozone blue-turquoise border, got [${rEdge}, ${gEdge}, ${bEdge}]`)

  const [rTotal, gTotal, bTotal] = computeLunarEclipseTint(0.0)
  assert.ok(rTotal > 0.45 && rTotal > gTotal * 3 && gTotal > bTotal * 2, 'Deep umbra must be copper-red')
})
