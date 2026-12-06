import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import { DEEP_SPACE_PROBES } from '../src/lib/probes.ts'
import { createSpacecraftModel } from '../src/lib/spacecraft-models.ts'

test('every rendered deep-space probe produces a multi-part 3D spacecraft group', () => {
  for (const probe of DEEP_SPACE_PROBES) {
    if (!probe.rendered) continue
    const group = createSpacecraftModel(probe, 0x38bdf8)
    assert.ok(group instanceof THREE.Group, `${probe.id} should return a Group`)
    assert.equal(group.userData.probe, probe)
    let meshCount = 0
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) meshCount++
    })
    assert.ok(meshCount >= 2, `${probe.id} should have multiple 3D meshes, got ${meshCount}`)
    const mats = group.userData.spacecraftMaterials as THREE.ShaderMaterial[]
    assert.ok(Array.isArray(mats) && mats.length > 0, `${probe.id} should expose shader materials`)
  }
})

test('spacecraft model builder stays deterministic without Math.random', () => {
  const source = readFileSync('src/lib/spacecraft-models.ts', 'utf8')
  assert.doesNotMatch(source, /Math\.random\(/)
})
