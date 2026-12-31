import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import {
  computeAuroraOvalLatDeg,
  computeSolarActivityLevel,
  createEarthAuroraCurtains,
  createSolarCmeWave,
} from '../src/lib/space-weather-effects.ts'

test('auroral oval expands equatorward monotonically with NOAA Kp geomagnetic storm level', () => {
  const quiet = computeAuroraOvalLatDeg(1)
  const moderate = computeAuroraOvalLatDeg(4)
  const g1Storm = computeAuroraOvalLatDeg(5)
  const g5Extreme = computeAuroraOvalLatDeg(9)

  assert.ok(quiet > moderate && moderate > g1Storm && g1Storm > g5Extreme)
  assert.ok(quiet > 67 && quiet < 71)
  assert.ok(g5Extreme > 45 && g5Extreme < 52)
})

test('GOES X-ray peak flux maps smoothly to 0..1 solar activity index', () => {
  const quietB = computeSolarActivityLevel(1e-7)
  const flareM1 = computeSolarActivityLevel(1e-5)
  const flareX2 = computeSolarActivityLevel(2e-4)

  assert.ok(quietB < flareM1 && flareM1 < flareX2)
  assert.ok(flareM1 > 0.55 && flareM1 < 0.75)
  assert.ok(flareX2 > 0.88 && flareX2 <= 1.0)
  assert.equal(computeSolarActivityLevel(null), 0.2)
})

test('3D Earth aurora curtains build both hemispheres and react to Kp & CME boost', () => {
  const curtains = createEarthAuroraCurtains(1.0)
  assert.equal(curtains.group.children.length, 2)
  const north = curtains.group.getObjectByName('aurora-borealis-curtain') as THREE.Mesh
  const mat = north.material as THREE.ShaderMaterial

  curtains.update(4.0, new THREE.Vector3(1, 0, 0), 2.0, 0, 'dark', false)
  const quietColat = mat.uniforms.uOvalColatRad.value as number
  const quietIntensity = mat.uniforms.uIntensity.value as number

  curtains.update(4.0, new THREE.Vector3(1, 0, 0), 7.5, 0.8, 'dark', false)
  const stormColat = mat.uniforms.uOvalColatRad.value as number
  const stormIntensity = mat.uniforms.uIntensity.value as number

  assert.ok(stormColat > quietColat, 'Geomagnetic storm must widen auroral oval colatitude')
  assert.ok(stormIntensity > quietIntensity, 'Geomagnetic storm must intensify curtains')
})

test('solar CME shockwave propagates from Sun to Earth and peaks impact boost at 1 AU', () => {
  const cme = createSolarCmeWave()
  assert.equal(cme.isActive(), false)
  cme.trigger(0.9)
  assert.equal(cme.isActive(), true)
  assert.equal(cme.group.visible, true)

  const sunPos = new THREE.Vector3(-32, 0, 0)
  const earthPos = new THREE.Vector3(0, 0, 0)
  let maxBoost = 0
  for (let i = 0; i < 120; i++) {
    const boost = cme.update(0.1, i * 0.1, sunPos, earthPos, 2.5, false)
    if (boost > maxBoost) maxBoost = boost
  }
  assert.ok(maxBoost > 0.75, `Expected strong geomagnetic impact boost near 1 AU, got ${maxBoost}`)
  assert.equal(cme.isActive(), false, 'Wave should deactivate after passing Earth')
  assert.equal(cme.group.visible, false)
})
