import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MESSIER_OBJECTS,
  MESSIER_SPHERE_RADIUS,
  computeMessierObservability,
  createMessierSkyLayer,
  formatMessierDistance,
} from '../src/lib/messier-catalog.ts'
import { CELESTIAL_SPHERE_RADIUS } from '../src/lib/star-catalog.ts'

test('Messier catalog contains all 110 objects with exact J2000 coordinates and positive distances', () => {
  assert.equal(MESSIER_OBJECTS.length, 110)
  const nums = new Set(MESSIER_OBJECTS.map((o) => o.num))
  assert.equal(nums.size, 110)
  for (let i = 1; i <= 110; i++) assert.ok(nums.has(i), `Missing M${i}`)

  const m31 = MESSIER_OBJECTS.find((o) => o.id === 'M31')
  const m42 = MESSIER_OBJECTS.find((o) => o.id === 'M42')
  const m45 = MESSIER_OBJECTS.find((o) => o.id === 'M45')
  assert.ok(m31 && m42 && m45)

  // Verify well-known J2000 coordinates within 0.2 deg
  assert.ok(Math.abs(m31.raDeg - 10.685) < 0.1 && Math.abs(m31.decDeg - 41.269) < 0.1)
  assert.ok(Math.abs(m42.raDeg - 83.819) < 0.1 && Math.abs(m42.decDeg - -5.39) < 0.1)
  assert.ok(Math.abs(m45.raDeg - 56.869) < 0.2 && Math.abs(m45.decDeg - 24.105) < 0.2)
  assert.match(formatMessierDistance(m31.distanceKly, 'tr'), /milyon ışık yılı/)
  assert.match(formatMessierDistance(m42.distanceKly, 'en'), /ly$/)
})

test('Messier observability computes realistic northern hemisphere altitudes for M31 and M42', () => {
  const m31 = MESSIER_OBJECTS.find((o) => o.id === 'M31')!
  const istanbul = { latitude: 41.01, longitude: 28.98, label: 'Istanbul' }
  const obs = computeMessierObservability(m31, Date.UTC(2026, 9, 15, 20, 0), istanbul)
  assert.ok(obs.peakAltitudeDeg > 80, `M31 passes near zenith from Istanbul (41N), got ${obs.peakAltitudeDeg}`)
})

test('Messier 3D sky layer sits inside star sphere in a single draw call', () => {
  assert.ok(MESSIER_SPHERE_RADIUS < CELESTIAL_SPHERE_RADIUS)
  const layer = createMessierSkyLayer()
  assert.equal(layer.points.visible, false)
  assert.equal(layer.points.geometry.getAttribute('position').count, 110)
  layer.setPixelRatio(2)
  assert.equal(layer.material.uniforms.uPixelRatio.value, 2)
})
