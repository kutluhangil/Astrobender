import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as THREE from 'three'
import {
  KUIPER_BELT_ASTEROID_COUNT,
  MAIN_BELT_ASTEROID_COUNT,
  createAsteroidSwarm,
} from '../src/lib/asteroids.ts'

test('asteroid & Kuiper belts run purely on GPU instanced attributes without per-frame CPU matrix rebuilds', () => {
  const sunPos = new THREE.Vector3(10, 20, 30)
  const swarm = createAsteroidSwarm(sunPos)

  assert.equal(swarm.mainBelt.name, 'main-asteroid-belt')
  assert.equal(swarm.kuiperBelt.name, 'kuiper-belt')

  const mainGeo = swarm.mainBelt.geometry as THREE.InstancedBufferGeometry
  const kuiperGeo = swarm.kuiperBelt.geometry as THREE.InstancedBufferGeometry
  assert.equal(mainGeo.instanceCount, MAIN_BELT_ASTEROID_COUNT)
  assert.equal(kuiperGeo.instanceCount, KUIPER_BELT_ASTEROID_COUNT)

  for (const attr of ['aOrbit', 'aMotion', 'aScale', 'aTint']) {
    assert.ok(mainGeo.getAttribute(attr), `Main belt missing GPU attribute ${attr}`)
    assert.ok(kuiperGeo.getAttribute(attr), `Kuiper belt missing GPU attribute ${attr}`)
  }

  const mat = swarm.mainBelt.material as THREE.ShaderMaterial
  swarm.update(Date.UTC(2026, 6, 1) / 1000)
  assert.ok(Number.isFinite(mat.uniforms.uSimDays.value) && mat.uniforms.uSimDays.value > 9000)
  assert.ok(mat.uniforms.uSpinBase.value >= 0 && mat.uniforms.uSpinBase.value < Math.PI * 2)
  assert.equal(mat.uniforms.uSunPos.value.x, 10)

  const source = readFileSync('src/lib/asteroids.ts', 'utf8')
  assert.doesNotMatch(source, /setMatrixAt/)
  assert.doesNotMatch(source, /Math\.random\(/)
})
