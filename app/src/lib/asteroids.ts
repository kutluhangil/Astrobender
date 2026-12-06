import * as THREE from 'three'
import { compressDistanceAu } from './orbital-mechanics'

/**
 * Deterministic schematic Asteroid & Kuiper Belt instanced swarm.
 * The belts communicate population regions and Keplerian speed ranges; their
 * individual instances are not cataloged JPL objects.
 */

export interface AsteroidSwarm {
  mainBelt: THREE.InstancedMesh
  kuiperBelt: THREE.InstancedMesh
  update: (simS: number) => void
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function createChippedAsteroidGeometry(seed: number): THREE.BufferGeometry {
  const t = (1 + Math.sqrt(5)) / 2
  const verts: [number, number, number][] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z)
    return [x / l, y / l, z / l] as [number, number, number]
  })
  const baseFaces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ]

  const cache = new Map<string, number>()
  const mid = (a: number, b: number) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`
    const hit = cache.get(key)
    if (hit !== undefined) return hit
    const x = (verts[a][0] + verts[b][0]) / 2
    const y = (verts[a][1] + verts[b][1]) / 2
    const z = (verts[a][2] + verts[b][2]) / 2
    const l = Math.hypot(x, y, z)
    verts.push([x / l, y / l, z / l])
    cache.set(key, verts.length - 1)
    return verts.length - 1
  }
  const faces: number[][] = []
  for (const [a, b, c] of baseFaces) {
    const ab = mid(a, b)
    const bc = mid(b, c)
    const ca = mid(c, a)
    faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
  }

  const rand = createSeededRandom(seed)
  const planes: [number, number, number, number][] = []
  for (let i = 0; i < 5; i++) {
    const z = rand() * 2 - 1
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(Math.max(0, 1 - z * z))
    planes.push([r * Math.cos(a), r * Math.sin(a), z, 0.56 + rand() * 0.28])
  }

  const pos = new Float32Array(verts.length * 3)
  verts.forEach(([x, y, z], i) => {
    const disp = 0.86 + rand() * 0.36
    let px = x * disp * 0.36
    let py = y * disp * 0.36
    let pz = z * disp * 0.36
    for (const [nx, ny, nz, off] of planes) {
      const s = (px / 0.36) * nx + (py / 0.36) * ny + (pz / 0.36) * nz
      if (s > off) {
        const k = (s - off) * 0.32
        px -= nx * k
        py -= ny * k
        pz -= nz * k
      }
    }
    pos[i * 3] = px
    pos[i * 3 + 1] = py
    pos[i * 3 + 2] = pz
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geometry.setIndex(faces.flat())
  geometry.computeVertexNormals()
  return geometry
}

const ASTEROID_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aTint;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec3 vTint;

void main() {
  vTint = aTint;
  vLocal = position * 6.0;
  mat4 M = modelMatrix * instanceMatrix;
  vec4 world = M * vec4(position, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(M) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`

const ASTEROID_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunPos;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec3 vTint;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x),
        mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
    mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x),
        mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
    u.z
  );
}

void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vNormalW);
  float h = noise3(vLocal * 3.0) * 0.6 + noise3(vLocal * 7.5) * 0.4;
  vec3 dpx = dFdx(vWorld);
  vec3 dpy = dFdy(vWorld);
  vec3 r1 = cross(dpy, n);
  vec3 r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  if (abs(det) > 1e-10) {
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    n = normalize(abs(det) * n - grad * 0.12);
  }
  vec3 sunDir = normalize(uSunPos - vWorld);
  float lit = max(dot(n, sunDir), 0.0);
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5) * 0.18;
  vec3 col = vTint * (1.25 * lit + 0.09 + rim);
  gl_FragColor = vec4(min(col, vec3(0.88)), 1.0);
}
`

function createAsteroidBeltMaterial(sunPos: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPos: { value: sunPos },
    },
    vertexShader: ASTEROID_VERT,
    fragmentShader: ASTEROID_FRAG,
  })
}

export function createAsteroidSwarm(sunPos: THREE.Vector3): AsteroidSwarm {
  const mainGeo = createChippedAsteroidGeometry(0xa57b3e1)
  const kuiperGeo = createChippedAsteroidGeometry(0x4b015e2)
  const sharedMat = createAsteroidBeltMaterial(sunPos)

  // 1. Main Asteroid Belt (roughly 2.1 to 3.3 AU) — carbonaceous & silicate stone
  const mainCount = 2000
  const mainTints = new Float32Array(mainCount * 3)
  const mainRandom = createSeededRandom(0xa57b3e1)
  const mainPalette: [number, number, number][] = [
    [0.54, 0.48, 0.43],
    [0.64, 0.56, 0.47],
    [0.44, 0.42, 0.41],
    [0.72, 0.65, 0.56],
  ]

  const mainData: {
    radius: number
    angleOffset: number
    speed: number
    inc: number
    yOffset: number
    scale: [number, number, number]
  }[] = []

  for (let i = 0; i < mainCount; i++) {
    const distanceAu = 2.1 + mainRandom() * 1.2
    const radius = compressDistanceAu(distanceAu)
    const angleOffset = mainRandom() * Math.PI * 2
    const speed = (2 * Math.PI) / (365.25 * Math.pow(distanceAu, 1.5) * 86400)
    const inc = (mainRandom() - 0.5) * 0.18
    const yOffset = (mainRandom() - 0.5) * 4.0
    const s = 0.22 + mainRandom() * 0.24
    mainData.push({
      radius,
      angleOffset,
      speed,
      inc,
      yOffset,
      scale: [s * (0.85 + mainRandom() * 0.45), s * (0.65 + mainRandom() * 0.4), s * (0.8 + mainRandom() * 0.4)],
    })
    const c = mainPalette[Math.floor(mainRandom() * mainPalette.length)]
    const jitter = 0.85 + mainRandom() * 0.3
    mainTints[i * 3] = c[0] * jitter
    mainTints[i * 3 + 1] = c[1] * jitter
    mainTints[i * 3 + 2] = c[2] * jitter
  }
  mainGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(mainTints, 3))
  const mainBelt = new THREE.InstancedMesh(mainGeo, sharedMat, mainCount)

  // 2. Kuiper Belt (roughly 30 to 50 AU) — icy slate & nitrogen-frost bodies
  const kuiperCount = 1600
  const kuiperTints = new Float32Array(kuiperCount * 3)
  const kuiperRandom = createSeededRandom(0x4b015e2)
  const kuiperPalette: [number, number, number][] = [
    [0.62, 0.68, 0.76],
    [0.54, 0.59, 0.67],
    [0.72, 0.75, 0.8],
    [0.48, 0.52, 0.58],
  ]

  const kuiperData: {
    radius: number
    angleOffset: number
    speed: number
    inc: number
    yOffset: number
    scale: [number, number, number]
  }[] = []

  for (let i = 0; i < kuiperCount; i++) {
    const distanceAu = 30 + kuiperRandom() * 20
    const radius = compressDistanceAu(distanceAu)
    const angleOffset = kuiperRandom() * Math.PI * 2
    const speed = (2 * Math.PI) / (365.25 * Math.pow(distanceAu, 1.5) * 86400)
    const inc = (kuiperRandom() - 0.5) * 0.22
    const yOffset = (kuiperRandom() - 0.5) * 7.0
    const s = 0.28 + kuiperRandom() * 0.28
    kuiperData.push({
      radius,
      angleOffset,
      speed,
      inc,
      yOffset,
      scale: [s * (0.85 + kuiperRandom() * 0.45), s * (0.65 + kuiperRandom() * 0.4), s * (0.8 + kuiperRandom() * 0.4)],
    })
    const c = kuiperPalette[Math.floor(kuiperRandom() * kuiperPalette.length)]
    const jitter = 0.85 + kuiperRandom() * 0.3
    kuiperTints[i * 3] = c[0] * jitter
    kuiperTints[i * 3 + 1] = c[1] * jitter
    kuiperTints[i * 3 + 2] = c[2] * jitter
  }
  kuiperGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(kuiperTints, 3))
  const kuiperBelt = new THREE.InstancedMesh(kuiperGeo, sharedMat, kuiperCount)

  const dummy = new THREE.Object3D()

  // Update function to animate 3D asteroid rotation & Keplerian orbits
  const update = (simS: number) => {
    sharedMat.uniforms.uSunPos.value.copy(sunPos)

    for (let i = 0; i < mainCount; i++) {
      const d = mainData[i]
      const angle = d.angleOffset + simS * d.speed
      const x = sunPos.x + Math.cos(angle) * d.radius
      const y = sunPos.y + Math.sin(angle) * Math.cos(d.inc) * d.radius + d.yOffset
      const z = sunPos.z + Math.sin(angle) * Math.sin(d.inc) * d.radius

      dummy.position.set(x, y, z)
      dummy.scale.set(d.scale[0], d.scale[1], d.scale[2])
      dummy.rotation.set(simS * 0.0004 * ((i % 3) + 1), simS * 0.0007 * ((i % 2) + 1), 0)
      dummy.updateMatrix()
      mainBelt.setMatrixAt(i, dummy.matrix)
    }
    mainBelt.instanceMatrix.needsUpdate = true

    for (let i = 0; i < kuiperCount; i++) {
      const d = kuiperData[i]
      const angle = d.angleOffset + simS * d.speed
      const x = sunPos.x + Math.cos(angle) * d.radius
      const y = sunPos.y + Math.sin(angle) * Math.cos(d.inc) * d.radius + d.yOffset
      const z = sunPos.z + Math.sin(angle) * Math.sin(d.inc) * d.radius

      dummy.position.set(x, y, z)
      dummy.scale.set(d.scale[0], d.scale[1], d.scale[2])
      dummy.rotation.set(simS * 0.0003 * ((i % 3) + 1), simS * 0.0005 * ((i % 2) + 1), 0)
      dummy.updateMatrix()
      kuiperBelt.setMatrixAt(i, dummy.matrix)
    }
    kuiperBelt.instanceMatrix.needsUpdate = true
  }

  return { mainBelt, kuiperBelt, update }
}
