import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeEclipseShadow,
  sampleEclipseGroundTrack,
} from '../src/lib/eclipse-shadow.ts'

test('2027-08-02 total solar eclipse casts a central umbra over North Africa / Egypt', () => {
  const shadow = computeEclipseShadow(Date.parse('2027-08-02T10:06:39Z'))
  assert.ok(shadow, '2027-08-02 eclipse must hit Earth')
  assert.equal(shadow.centralHit, true)
  assert.equal(shadow.penumbraHit, true)
  assert.equal(shadow.kind, 'total')
  assert.ok(shadow.umbraRadiusKm > 50 && shadow.umbraRadiusKm < 200, `umbra ${shadow.umbraRadiusKm} km`)
  assert.ok(shadow.penumbraRadiusKm > 2500 && shadow.penumbraRadiusKm < 4500, `penumbra ${shadow.penumbraRadiusKm} km`)
  assert.ok(shadow.lat > 15 && shadow.lat < 35, `lat ${shadow.lat}`)
  assert.ok(shadow.lon > 15 && shadow.lon < 45, `lon ${shadow.lon}`)
})

test('2030-06-01 annular solar eclipse crosses Mediterranean/Turkey at 05:00 UTC and peaks near 56.5°N at 06:28 UTC', () => {
  const turkeyPass = computeEclipseShadow(Date.parse('2030-06-01T05:00:00Z'))
  assert.ok(turkeyPass, '2030-06-01 annular eclipse must hit Earth at 05:00 UTC')
  assert.equal(turkeyPass.centralHit, true)
  assert.equal(turkeyPass.kind, 'annular')
  assert.ok(turkeyPass.lat > 35 && turkeyPass.lat < 46, `Turkey pass lat ${turkeyPass.lat}`)
  assert.ok(turkeyPass.lon > 15 && turkeyPass.lon < 45, `Turkey pass lon ${turkeyPass.lon}`)

  const greatest = computeEclipseShadow(Date.parse('2030-06-01T06:28:00Z'))
  assert.ok(greatest, '2030-06-01 greatest eclipse must hit Earth')
  assert.equal(greatest.centralHit, true)
  assert.equal(greatest.kind, 'annular')
  assert.ok(greatest.umbraRadiusKm > 20 && greatest.umbraRadiusKm < 250, `antumbra ${greatest.umbraRadiusKm} km`)
  assert.ok(greatest.lat > 52 && greatest.lat < 60, `greatest lat ${greatest.lat}`)
  assert.ok(greatest.lon > 65 && greatest.lon < 90, `greatest lon ${greatest.lon}`)
})

test('non-eclipse instants return null and ground track samples ordered points', () => {
  assert.equal(computeEclipseShadow(Date.parse('2026-11-28T12:00:00Z')), null)

  const track = sampleEclipseGroundTrack(Date.parse('2027-08-02T10:06:39Z'), 3, 5)
  assert.ok(track.length >= 10, `expected >= 10 track points, got ${track.length}`)
  for (let i = 1; i < track.length; i++) {
    assert.ok(track[i].timeMs > track[i - 1].timeMs)
    assert.ok(Number.isFinite(track[i].lat) && Number.isFinite(track[i].lon))
  }

  assert.throws(() => computeEclipseShadow(Number.NaN), /Invalid eclipse shadow time/)
  assert.throws(() => sampleEclipseGroundTrack(Date.parse('2027-08-02T10:06:39Z'), 3, 0), /positive/)
})
