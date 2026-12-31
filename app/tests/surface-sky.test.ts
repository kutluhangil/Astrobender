import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import {
  SURFACE_SKY_DOME_RADIUS,
  classifyLocalSkyPhase,
  computeSkyStarVisibility,
  createSurfaceSkyDome,
  getSurfaceAtmosphereProfile,
} from '../src/lib/surface-sky.ts'
import { CELESTIAL_SPHERE_RADIUS } from '../src/lib/star-catalog.ts'

test('surface atmosphere profiles distinguish Earth Rayleigh blue, Mars blue sunset, and airless vacuum', () => {
  const earth = getSurfaceAtmosphereProfile('earth')
  const mars = getSurfaceAtmosphereProfile('mars')
  const moon = getSurfaceAtmosphereProfile('moon')

  assert.ok(earth && mars)
  assert.equal(moon, null, 'Moon must remain airless vacuum')

  // Earth daytime zenith is blue-dominant; Mars daytime zenith is dusty red-ochre
  assert.ok(earth.zenithDay[2] > earth.zenithDay[0] * 4)
  assert.ok(mars.zenithDay[0] > mars.zenithDay[2] * 2)
  // Mars forward Mie sunset scatter is blue-dominant
  assert.ok(mars.mieColor[2] > mars.mieColor[0] * 1.5)
  assert.equal(earth.hasScintillation, true)
  assert.equal(mars.hasScintillation, true)
})

test('local sky phase and star visibility respond smoothly to solar elevation', () => {
  assert.equal(classifyLocalSkyPhase(32), 'day')
  assert.equal(classifyLocalSkyPhase(-4), 'twilight')
  assert.equal(classifyLocalSkyPhase(-25), 'night')

  const dayStars = computeSkyStarVisibility(30, 1.0)
  const twilightStars = computeSkyStarVisibility(-4, 1.0)
  const nightStars = computeSkyStarVisibility(-22, 1.0)
  const moonDayStars = computeSkyStarVisibility(45, 0)

  assert.ok(dayStars < 0.05, 'Daytime Earth atmosphere hides stars')
  assert.ok(twilightStars > 0.35 && twilightStars < 0.75)
  assert.equal(nightStars, 1)
  assert.equal(moonDayStars, 1, 'Airless Moon shows stars even in full daylight')
})

test('surface sky dome sits strictly inside star shell and toggles scintillation only at night on atmospheric worlds', () => {
  assert.ok(SURFACE_SKY_DOME_RADIUS < CELESTIAL_SPHERE_RADIUS)
  const dome = createSurfaceSkyDome()

  const up = new THREE.Vector3(0, 0, 1)
  const dayRes = dome.update({ bodyId: 'earth', localUp: up, sunDir: new THREE.Vector3(0, 0, 1) })
  assert.equal(dome.mesh.visible, true)
  assert.equal(dayRes.skyPhase, 'day')
  assert.equal(dayRes.twinkle, 0)

  const nightRes = dome.update({ bodyId: 'earth', localUp: up, sunDir: new THREE.Vector3(0, 0, -1) })
  assert.equal(dome.mesh.visible, false)
  assert.equal(nightRes.skyPhase, 'night')
  assert.equal(nightRes.starVisibility, 1)
  assert.equal(nightRes.twinkle, 1)

  const moonRes = dome.update({ bodyId: 'moon', localUp: up, sunDir: new THREE.Vector3(0, 0, 1) })
  assert.equal(dome.mesh.visible, false)
  assert.equal(moonRes.hasAtmosphere, false)
  assert.equal(moonRes.twinkle, 0)
})
