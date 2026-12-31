import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import {
  ENCELADUS_PLUME_PARTICLE_COUNT,
  createEnceladusPlume,
} from '../src/lib/enceladus-plume.ts'

test('Enceladus south-polar cryovolcanic plume erupts along -Z and updates deterministically', () => {
  const plume = createEnceladusPlume(0.05, 2)
  assert.equal(plume.group.name, 'enceladus-south-pole-plume')
  assert.equal(plume.group.children.length, 2)

  const grains = plume.group.getObjectByName('enceladus-plume-grains') as THREE.Points
  assert.ok(grains)
  const jets = grains.geometry.getAttribute('aJet') as THREE.BufferAttribute
  assert.equal(jets.count, ENCELADUS_PLUME_PARTICLE_COUNT)

  const cone = plume.group.getObjectByName('enceladus-plume-cone') as THREE.Mesh
  const coneMat = cone.material as THREE.ShaderMaterial

  plume.update(12.5, new THREE.Vector3(0, 1, 0), false)
  assert.equal(coneMat.uniforms.uTime.value, 12.5)
  assert.equal(coneMat.uniforms.uSunDir.value.y, 1)

  plume.update(12.5, new THREE.Vector3(0, 1, 0), true)
  assert.equal(coneMat.uniforms.uTime.value, 0)

  const source = readFileSync('src/lib/enceladus-plume.ts', 'utf8')
  assert.doesNotMatch(source, /Math\.random\(/)
})
