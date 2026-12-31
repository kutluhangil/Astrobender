import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import {
  IO_PLUME_PARTICLES_PER_VENT,
  IO_VOLCANIC_CENTERS,
  JUPITER_MAGNETIC_TILT_RAD,
  createIoPlasmaTorus,
  createIoVolcanism,
} from '../src/lib/io-volcanism.ts'

test('Io volcanism renders 4 named calderas and deterministic ballistic umbrella plumes', () => {
  assert.equal(IO_VOLCANIC_CENTERS.length, 4)
  const runtime = createIoVolcanism(0.286, 2)
  assert.equal(runtime.group.name, 'io-volcanism')

  const lava = runtime.group.getObjectByName('io-lava-calderas') as THREE.Points
  const plumes = runtime.group.getObjectByName('io-umbrella-plumes') as THREE.Points
  assert.ok(lava && plumes)

  const lavaPos = lava.geometry.getAttribute('position') as THREE.BufferAttribute
  assert.equal(lavaPos.count, 4)

  const plumeVents = IO_VOLCANIC_CENTERS.filter((v) => v.plumeHeightRatio > 0).length
  const plumePos = plumes.geometry.getAttribute('position') as THREE.BufferAttribute
  assert.equal(plumePos.count, plumeVents * IO_PLUME_PARTICLES_PER_VENT)

  runtime.update(10, new THREE.Vector3(1, 0, 0), 0.85, false)
  assert.equal((lava.material as THREE.ShaderMaterial).uniforms.uEclipse.value, 0.85)
  assert.equal((lava.material as THREE.ShaderMaterial).uniforms.uTime.value, 10)

  runtime.update(10, new THREE.Vector3(1, 0, 0), 0, true)
  assert.equal((lava.material as THREE.ShaderMaterial).uniforms.uTime.value, 0)

  const source = readFileSync('src/lib/io-volcanism.ts', 'utf8')
  assert.doesNotMatch(source, /Math\.random\(/)
})

test('Jupiter Io plasma torus is hidden by default, tilts to magnetic equator, and fades at distance when enabled', () => {
  const torus = createIoPlasmaTorus(52.6, 10.97)
  assert.ok(Math.abs(torus.mesh.rotation.x - JUPITER_MAGNETIC_TILT_RAD) < 1e-6)
  assert.equal(torus.mesh.visible, false)

  // Stays hidden in default natural-light view
  torus.update(5, 80, 'dark', false, false)
  assert.equal(torus.mesh.visible, false)

  // Visible with soft volumetric glow when Magnetosphere & Plasma overlay is enabled
  torus.update(5, 80, 'dark', false, true)
  assert.equal(torus.mesh.visible, true)
  const nearOpacity = (torus.mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value as number
  assert.ok(nearOpacity > 0.05)

  torus.update(5, 800, 'dark', false, true)
  assert.equal(torus.mesh.visible, false)
})
