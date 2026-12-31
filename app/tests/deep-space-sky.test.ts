import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import {
  MILKY_WAY_DOME_RADIUS,
  createDeepSpaceSkyDome,
  eqjToGalactic,
  galacticToEqj,
  getEclipticNorthEqj,
  getGalacticBasisEqj,
} from '../src/lib/deep-space-sky.ts'
import { DEEP_FIELD_SPHERE_RADIUS, buildDeepFieldStarBuffers } from '../src/lib/deep-field-stars.ts'
import { CELESTIAL_SPHERE_RADIUS, equatorialToScene } from '../src/lib/star-catalog.ts'

test('J2000 galactic basis is right-handed orthonormal and aligns with known constellations', () => {
  const { xAxis, yAxis, zAxis } = getGalacticBasisEqj()
  const dot = (a: [number, number, number], b: [number, number, number]) =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

  assert.ok(Math.abs(dot(xAxis, xAxis) - 1) < 1e-9)
  assert.ok(Math.abs(dot(yAxis, yAxis) - 1) < 1e-9)
  assert.ok(Math.abs(dot(zAxis, zAxis) - 1) < 1e-9)
  assert.ok(Math.abs(dot(xAxis, yAxis)) < 1e-9)
  assert.ok(Math.abs(dot(xAxis, zAxis)) < 1e-9)
  assert.ok(Math.abs(dot(yAxis, zAxis)) < 1e-9)

  // Deneb (Cygnus, RA=310.358, Dec=+45.280) lies near Galactic l=84.3 deg, b=+2.0 deg
  const deneb = equatorialToScene(310.358, 45.28, 1)
  const [gx, gy, gz] = eqjToGalactic(deneb.x, deneb.y, deneb.z)
  const lonDeg = ((Math.atan2(gy, gx) * 180) / Math.PI + 360) % 360
  const latDeg = (Math.asin(gz) * 180) / Math.PI
  assert.ok(Math.abs(lonDeg - 84.3) < 1.0, `Expected Deneb l~84.3 deg, got ${lonDeg}`)
  assert.ok(Math.abs(latDeg - 2.0) < 1.0, `Expected Deneb b~+2.0 deg, got ${latDeg}`)

  // Round-trip EQJ -> Galactic -> EQJ
  const [rx, ry, rz] = galacticToEqj(gx, gy, gz)
  assert.ok(Math.hypot(rx - deneb.x, ry - deneb.y, rz - deneb.z) < 1e-9)
})

test('ecliptic north pole in +Z-north EQJ is orthogonal to vernal equinox and summer solstice', () => {
  const nep = getEclipticNorthEqj()
  const equinox = equatorialToScene(0, 0, 1)
  const summerSolstice = equatorialToScene(90, 23.4392911, 1)

  const dotEq = nep[0] * equinox.x + nep[1] * equinox.y + nep[2] * equinox.z
  const dotSol = nep[0] * summerSolstice.x + nep[1] * summerSolstice.y + nep[2] * summerSolstice.z
  assert.ok(Math.abs(dotEq) < 1e-9)
  assert.ok(Math.abs(dotSol) < 1e-7)
  assert.ok(nep[2] > 0.9, 'North ecliptic pole must point predominantly toward +Z')
})

test('deep-field stars concentrate along the Galactic plane without oversized blobs', () => {
  const { positions, sizes } = buildDeepFieldStarBuffers()
  let nearPlane = 0
  let highLat = 0
  let maxSize = 0

  for (let i = 0; i < sizes.length; i++) {
    maxSize = Math.max(maxSize, sizes[i])
    const x = positions[i * 3] / DEEP_FIELD_SPHERE_RADIUS
    const y = positions[i * 3 + 1] / DEEP_FIELD_SPHERE_RADIUS
    const z = positions[i * 3 + 2] / DEEP_FIELD_SPHERE_RADIUS
    const [, , gz] = eqjToGalactic(x, y, z)
    if (Math.abs(gz) < 0.25) nearPlane++
    else if (Math.abs(gz) > 0.65) highLat++
  }

  assert.ok(
    nearPlane > highLat * 3,
    `Expected strong galactic plane concentration (near=${nearPlane}, highLat=${highLat})`,
  )
  assert.ok(
    maxSize <= 2.6,
    `Deep-field background stars should stay fine pinpoints (maxSize=${maxSize})`,
  )
})

test('deep-space Milky Way dome sits outside star shells and updates uniforms cleanly', () => {
  assert.ok(MILKY_WAY_DOME_RADIUS > DEEP_FIELD_SPHERE_RADIUS)
  assert.ok(MILKY_WAY_DOME_RADIUS > CELESTIAL_SPHERE_RADIUS)
  assert.ok(MILKY_WAY_DOME_RADIUS < 25000)

  const dome = createDeepSpaceSkyDome()
  assert.equal(dome.mesh.name, 'milky-way-sky-dome')
  assert.equal(dome.material.side, THREE.BackSide)
  assert.equal(dome.material.depthWrite, false)

  dome.update(new THREE.Vector3(0, 1, 0), 0.72)
  assert.equal(dome.material.uniforms.uExposure.value, 0.72)
  assert.equal(dome.material.uniforms.uSunDir.value.y, 1)
})
