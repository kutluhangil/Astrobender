import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DEEP_FIELD_SPHERE_RADIUS,
  DEEP_FIELD_STAR_COUNT,
  buildDeepFieldStarBuffers,
} from '../src/lib/deep-field-stars.ts'
import { CELESTIAL_SPHERE_RADIUS } from '../src/lib/star-catalog.ts'

test('deep-field stars sit deterministically outside the catalogued sphere and inside far plane', () => {
  const first = buildDeepFieldStarBuffers()
  const second = buildDeepFieldStarBuffers()

  assert.equal(DEEP_FIELD_STAR_COUNT, 24000)
  assert.ok(DEEP_FIELD_SPHERE_RADIUS > CELESTIAL_SPHERE_RADIUS)
  assert.ok(DEEP_FIELD_SPHERE_RADIUS < 25000)

  assert.equal(first.positions.length, DEEP_FIELD_STAR_COUNT * 3)
  assert.equal(first.colours.length, DEEP_FIELD_STAR_COUNT * 3)
  assert.equal(first.sizes.length, DEEP_FIELD_STAR_COUNT)
  assert.equal(first.phases.length, DEEP_FIELD_STAR_COUNT)

  assert.deepEqual(first.positions, second.positions)
  assert.deepEqual(first.colours, second.colours)
  assert.deepEqual(first.sizes, second.sizes)
  assert.deepEqual(first.phases, second.phases)

  for (let i = 0; i < DEEP_FIELD_STAR_COUNT; i++) {
    const radius = Math.hypot(
      first.positions[i * 3],
      first.positions[i * 3 + 1],
      first.positions[i * 3 + 2],
    )
    assert.ok(
      Math.abs(radius - DEEP_FIELD_SPHERE_RADIUS) < 1e-1,
      `Star ${i} off sphere at ${radius}`,
    )
    assert.ok(Number.isFinite(first.sizes[i]) && first.sizes[i] > 0)
    assert.ok(first.phases[i] >= 0 && first.phases[i] < 1)
    for (let c = 0; c < 3; c++) {
      const ch = first.colours[i * 3 + c]
      assert.ok(ch >= 0 && ch <= 1, `Channel out of gamut: ${ch}`)
    }
  }
})

test('deep-field star generator stays deterministic without Math.random', () => {
  const source = readFileSync('src/lib/deep-field-stars.ts', 'utf8')
  assert.doesNotMatch(source, /Math\.random\(/)
})
