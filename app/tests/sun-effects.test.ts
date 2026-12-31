import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import {
  SOLAR_AM0_WHITE_RGB,
  SOLAR_LIMB_DARKENING,
  createSunEffects,
  createSunInnerCoronaMaterial,
  createSunPhotosphereMaterial,
} from '../src/lib/sun-effects.ts'

test('solar photosphere uses AM0 white chromaticity and Neckel-Labs wavelength-ordered limb darkening', () => {
  const [r, g, b] = SOLAR_AM0_WHITE_RGB
  assert.ok(r >= 0.99 && g >= 0.98 && b >= 0.96, 'AM0 solar continuum must stay near neutral white')
  // Blue must darken faster toward the limb than green, and green faster than red.
  assert.ok(SOLAR_LIMB_DARKENING.u1[0] < SOLAR_LIMB_DARKENING.u1[1])
  assert.ok(SOLAR_LIMB_DARKENING.u1[1] < SOLAR_LIMB_DARKENING.u1[2])

  const photosphere = createSunPhotosphereMaterial(new THREE.Texture())
  assert.match(photosphere.fragmentShader, /vec3 whiteCore = vec3\(1\.0, 0\.988, 0\.970\)/)
  assert.doesNotMatch(photosphere.fragmentShader, /vec3\(1\.0, 0\.58, 0\.18\)/)

  const innerCorona = createSunInnerCoronaMaterial()
  assert.doesNotMatch(innerCorona.fragmentShader, /vec4\(1\.0, 0\.62, 0\.20/)
})

test('createSunEffects builds H-alpha prominences, K-corona billboard, and white optical flare', () => {
  const effects = createSunEffects(2.5)
  assert.equal(effects.prominenceGroup.children.length, 7)
  assert.equal(effects.coronaBillboard.name, 'sun-k-corona-billboard')
  assert.equal(effects.flareGroup.children.length, 2)

  const camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 1000)
  camera.position.set(0, -30, 0)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()

  effects.update(10, camera, new THREE.Vector3(0, 0, 0), [], 'dark', false)
  assert.equal(effects.coronaBillboard.visible, true)

  effects.update(10, camera, new THREE.Vector3(0, 0, 0), [], 'light', false)
  assert.equal(effects.coronaBillboard.visible, false)
  assert.equal(effects.flareGroup.visible, false)
})
