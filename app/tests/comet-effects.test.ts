import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { COMETS } from '../src/lib/comets.ts'
import { computeCometActivity, createCometVisual } from '../src/lib/comet-effects.ts'

test('comet outgassing scales inversely with heliocentric distance', () => {
  const perihelion = computeCometActivity(0.57)
  const earthOrbit = computeCometActivity(1.0)
  const outer = computeCometActivity(12.0)

  assert.ok(perihelion.activity > earthOrbit.activity)
  assert.ok(earthOrbit.activity > outer.activity)
  assert.ok(perihelion.ionLength > outer.ionLength)
  assert.ok(perihelion.ionLength > perihelion.dustLength)
})

test('comet ion tail points strictly anti-solar while dust tail lags behind orbital velocity', () => {
  const comet = COMETS[0]
  const visual = createCometVisual(comet)

  const sunPos = new THREE.Vector3(0, 0, 0)
  const worldPos = new THREE.Vector3(10, 0, 0)
  const velocityDir = new THREE.Vector3(0, 1, 0)

  visual.update({
    worldPos,
    sunPos,
    velocityDir,
    heliocentricAu: 0.9,
    timeS: 4.5,
    reducedMotion: false,
  })

  // Ion tail local +Z must align with anti-solar (+X).
  const ionAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(visual.ionTail.quaternion)
  assert.ok(ionAxis.x > 0.999 && Math.abs(ionAxis.y) < 1e-5 && Math.abs(ionAxis.z) < 1e-5)

  // Dust tail must lean opposite to orbital velocity (-Y) while still pointing outward (+X).
  const dustAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(visual.dustTail.quaternion)
  assert.ok(dustAxis.x > 0.85, `Expected outward +X component, got ${dustAxis.x}`)
  assert.ok(dustAxis.y < -0.35, `Expected trailing -Y component, got ${dustAxis.y}`)
})
