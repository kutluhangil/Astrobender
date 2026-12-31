import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import {
  computeMagnetopauseStandoffRe,
  createMagnetosphere,
  shueMagnetopauseRadius,
} from '../src/lib/magnetosphere.ts'
import {
  HELIOPAUSE_AU,
  OORT_PARTICLE_COUNT,
  TERMINATION_SHOCK_AU,
  createHeliosphere,
  getHeliosphereNoseEqj,
} from '../src/lib/heliosphere.ts'
import { compressDistanceAu } from '../src/lib/orbital-mechanics.ts'

test('Earth magnetopause compresses under Kp storms and flares monotonically toward the tail', () => {
  const quiet = computeMagnetopauseStandoffRe(1)
  const storm = computeMagnetopauseStandoffRe(8)
  assert.ok(quiet > 10.5 && storm < 8.0 && quiet > storm)

  const subsolar = shueMagnetopauseRadius(0, 10.2)
  const flank = shueMagnetopauseRadius(Math.PI / 2, 10.2)
  const tail = shueMagnetopauseRadius(2.4, 10.2)
  assert.ok(Math.abs(subsolar - 10.2) < 1e-6)
  assert.ok(flank > subsolar * 1.4)
  assert.ok(tail > flank)

  const mag = createMagnetosphere(1.0)
  assert.equal(mag.windGroup.visible, false)
  assert.equal(mag.beltsGroup.visible, false)
  mag.setVisible(true)
  mag.update(4.0, new THREE.Vector3(1, 0, 0), 7.0, false)
  assert.equal(mag.windGroup.visible, true)
  assert.equal(mag.beltsGroup.visible, true)
})

test('Heliosphere boundaries place Voyager 1 (168 AU) outside Heliopause and New Horizons (65 AU) inside Termination Shock', () => {
  const helio = createHeliosphere()
  const newHorizonsScene = compressDistanceAu(65)
  const voyager2Scene = compressDistanceAu(141)
  const voyager1Scene = compressDistanceAu(168)

  assert.equal(helio.terminationShockRadius, compressDistanceAu(TERMINATION_SHOCK_AU))
  assert.equal(helio.heliopauseRadius, compressDistanceAu(HELIOPAUSE_AU))
  assert.ok(newHorizonsScene < helio.terminationShockRadius)
  assert.ok(helio.terminationShockRadius < helio.heliopauseRadius)
  assert.ok(voyager2Scene > helio.heliopauseRadius && voyager1Scene > helio.heliopauseRadius)
  assert.ok(helio.oortRadius > voyager1Scene)

  const [nx, ny, nz] = getHeliosphereNoseEqj()
  assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-9)

  const oort = helio.group.getObjectByName('oort-cloud-schematic') as THREE.Points
  assert.equal(oort.geometry.getAttribute('position').count, OORT_PARTICLE_COUNT)

  const src = readFileSync('src/lib/heliosphere.ts', 'utf8')
  assert.doesNotMatch(src, /Math\.random\(/)
})
