import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import {
  SATURN_CASSINI_INNER,
  SATURN_CASSINI_OUTER,
  SATURN_ICE_COUNT,
  SATURN_RING_INNER,
  SATURN_RING_OUTER,
  buildSaturnIceSamples,
  createShadowedBandRing,
} from '../src/lib/saturn-ring.ts'
import { PLANETS } from '../src/lib/planets.ts'

const SATURN_RADIUS = 9.14

test('saturn ice ring chunks are deterministic, stay within ring bounds, and clear Cassini gap', () => {
  const first = buildSaturnIceSamples(SATURN_RADIUS)
  const second = buildSaturnIceSamples(SATURN_RADIUS)

  assert.equal(first.length, SATURN_ICE_COUNT)
  assert.deepEqual(first, second)

  const minR = SATURN_RING_INNER * SATURN_RADIUS
  const maxR = SATURN_RING_OUTER * SATURN_RADIUS
  const cassiniMin = SATURN_CASSINI_INNER * SATURN_RADIUS
  const cassiniMax = SATURN_CASSINI_OUTER * SATURN_RADIUS

  for (const ice of first) {
    assert.ok(ice.radius >= minR - 1e-6 && ice.radius <= maxR + 1e-6, `Ice radius ${ice.radius} out of bounds`)
    assert.ok(ice.radius <= cassiniMin + 1e-6 || ice.radius >= cassiniMax - 1e-6, `Ice particle inside Cassini gap at ${ice.radius}`)
    assert.ok(Number.isFinite(ice.size) && ice.size > 0)
    assert.ok(Math.abs(ice.zOffset) < SATURN_RADIUS * 0.08)
    for (const ch of ice.color) {
      assert.ok(ch >= 0 && ch <= 1)
    }
  }
})

test('uranus and neptune band rings merge into one analytic draw call per planet', () => {
  for (const id of ['uranus', 'neptune'] as const) {
    const planet = PLANETS.find((p) => p.id === id)
    assert.ok(planet?.ring?.bands?.length)
    const runtime = createShadowedBandRing(planet.radius, planet.ring)
    assert.equal(runtime.group.children.length, 1, `${id} bands must merge into 1 draw call`)
    const mesh = runtime.group.children[0] as THREE.Mesh
    const mat = mesh.material as THREE.ShaderMaterial
    assert.equal(mat.uniforms.uBandCount.value, planet.ring.bands.length)
  }
})

test('saturn ring module stays deterministic without Math.random', () => {
  const source = readFileSync('src/lib/saturn-ring.ts', 'utf8')
  assert.doesNotMatch(source, /Math\.random\(/)
})
