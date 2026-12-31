import * as THREE from 'three'
import { J2000_MS, compressDistanceAu } from './orbital-mechanics.ts'

/**
 * Deterministic schematic Asteroid & Kuiper Belt GPU-instanced swarm.
 * The belts communicate population regions and Keplerian speed ranges; their
 * individual instances are not cataloged JPL objects.
 *
 * All 3,600 Keplerian orbital positions and tumble rotations are evaluated
 * directly in the vertex shader from static per-instance attributes, so
 * per-frame updates only write three lightweight uniforms (0 CPU matrix work).
 */

export const MAIN_BELT_ASTEROID_COUNT = 2000
export const KUIPER_BELT_ASTEROID_COUNT = 1600

export interface AsteroidSwarm {
  mainBelt: THREE.Mesh
  kuiperBelt: THREE.Mesh
  update: (simS: number) => void
}

const J2000_S = J2000_MS / 1000
const TWO_PI = Math.PI * 2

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
    const a = rand() * TWO_PI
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
// aOrbit = (radius, angleOffsetRad, angularSpeedRadPerDay, inclinationRad)
attribute vec4 aOrbit;
// aMotion = (yOffset, spinMultX, spinMultY, spinPhase)
attribute vec4 aMotion;
attribute vec3 aScale;
attribute vec3 aTint;

uniform vec3 uSunPos;
uniform float uSimDays;
uniform float uSpinBase;

varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec3 vTint;

void main() {
  vTint = aTint;
  vLocal = position * 6.0;

  // Keplerian heliocentric belt orbit evaluated directly on GPU.
  float angle = aOrbit.y + uSimDays * aOrbit.z;
  float ca = cos(angle);
  float sa = sin(angle);
  float ci = cos(aOrbit.w);
  float si = sin(aOrbit.w);
  vec3 center = uSunPos + vec3(
    ca * aOrbit.x,
    sa * ci * aOrbit.x + aMotion.x,
    sa * si * aOrbit.x
  );

  // Tumble rotation around X and Y using integer spin multipliers so uSpinBase wraps cleanly.
  float rx = uSpinBase * aMotion.y + aMotion.w;
  float ry = uSpinBase * aMotion.z + aMotion.w * 1.37;
  float crx = cos(rx);
  float srx = sin(rx);
  float cry = cos(ry);
  float sry = sin(ry);

  mat3 rotX = mat3(
    1.0, 0.0, 0.0,
    0.0, crx, srx,
    0.0, -srx, crx
  );
  mat3 rotY = mat3(
    cry, 0.0, -sry,
    0.0, 1.0, 0.0,
    sry, 0.0, cry
  );
  mat3 rot = rotY * rotX;

  vec3 localPos = rot * (position * aScale);
  vec3 localNorm = normalize(rot * (normal / max(aScale, vec3(1e-4))));

  vec4 world = modelMatrix * vec4(center + localPos, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * localNorm);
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
  float lenX = length(dpx);
  float lenY = length(dpy);
  if (lenX > 1e-10 && lenY > 1e-10) {
    vec3 vSigmaX = dpx / lenX;
    vec3 vSigmaY = dpy / lenY;
    vec3 r1 = cross(vSigmaY, n);
    vec3 r2 = cross(n, vSigmaX);
    float fFaceDir = gl_FrontFacing ? 1.0 : -1.0;
    float det = dot(vSigmaX, r1) * fFaceDir;
    if (abs(det) > 1e-6) {
      float dhx = clamp(dFdx(h) * 0.28, -0.35, 0.35);
      float dhy = clamp(dFdy(h) * 0.28, -0.35, 0.35);
      vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
      n = normalize(abs(det) * n - grad);
    }
  }
  vec3 sunDir = normalize(uSunPos - vWorld);
  float lit = max(dot(n, sunDir), 0.0);
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5) * 0.18;
  vec3 col = vTint * (1.22 * lit + 0.08 + rim);
  gl_FragColor = vec4(min(col, vec3(0.92)), 1.0);
}
`

function createAsteroidBeltMaterial(sunPos: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunPos: { value: sunPos.clone() },
      uSimDays: { value: 0 },
      uSpinBase: { value: 0 },
    },
    vertexShader: ASTEROID_VERT,
    fragmentShader: ASTEROID_FRAG,
  })
}

function buildBeltMesh(options: {
  name: string
  seed: number
  count: number
  minAu: number
  spanAu: number
  incRange: number
  yRange: number
  minScale: number
  spanScale: number
  palette: readonly [number, number, number][]
  material: THREE.ShaderMaterial
}): THREE.Mesh {
  const baseGeo = createChippedAsteroidGeometry(options.seed)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = baseGeo.index
  geometry.setAttribute('position', baseGeo.getAttribute('position'))
  geometry.setAttribute('normal', baseGeo.getAttribute('normal'))

  const rand = createSeededRandom(options.seed)
  const orbits = new Float32Array(options.count * 4)
  const motions = new Float32Array(options.count * 4)
  const scales = new Float32Array(options.count * 3)
  const tints = new Float32Array(options.count * 3)

  for (let i = 0; i < options.count; i++) {
    const distanceAu = options.minAu + rand() * options.spanAu
    const radius = compressDistanceAu(distanceAu)
    const angleOffset = rand() * TWO_PI
    // Angular velocity in radians per simulated day (Kepler's third law: P = a^1.5 years).
    const radPerDay = TWO_PI / (365.25 * Math.pow(distanceAu, 1.5))
    const inc = (rand() - 0.5) * options.incRange
    const yOffset = (rand() - 0.5) * options.yRange
    const s = options.minScale + rand() * options.spanScale

    orbits[i * 4] = radius
    orbits[i * 4 + 1] = angleOffset
    orbits[i * 4 + 2] = radPerDay
    orbits[i * 4 + 3] = inc

    motions[i * 4] = yOffset
    motions[i * 4 + 1] = (i % 3) + 1
    motions[i * 4 + 2] = (i % 2) + 1
    motions[i * 4 + 3] = angleOffset * 3.1

    scales[i * 3] = s * (0.85 + rand() * 0.45)
    scales[i * 3 + 1] = s * (0.65 + rand() * 0.4)
    scales[i * 3 + 2] = s * (0.8 + rand() * 0.4)

    const c = options.palette[Math.floor(rand() * options.palette.length)]
    const jitter = 0.85 + rand() * 0.3
    tints[i * 3] = c[0] * jitter
    tints[i * 3 + 1] = c[1] * jitter
    tints[i * 3 + 2] = c[2] * jitter
  }

  geometry.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbits, 4))
  geometry.setAttribute('aMotion', new THREE.InstancedBufferAttribute(motions, 4))
  geometry.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 3))
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3))
  geometry.instanceCount = options.count

  const mesh = new THREE.Mesh(geometry, options.material)
  mesh.name = options.name
  mesh.frustumCulled = false
  return mesh
}

export function createAsteroidSwarm(sunPos: THREE.Vector3): AsteroidSwarm {
  const sharedMat = createAsteroidBeltMaterial(sunPos)

  // 1. Main Asteroid Belt (roughly 2.1 to 3.3 AU) — carbonaceous & silicate stone
  const mainBelt = buildBeltMesh({
    name: 'main-asteroid-belt',
    seed: 0xa57b3e1,
    count: MAIN_BELT_ASTEROID_COUNT,
    minAu: 2.1,
    spanAu: 1.2,
    incRange: 0.18,
    yRange: 4.0,
    minScale: 0.22,
    spanScale: 0.24,
    palette: [
      [0.54, 0.48, 0.43],
      [0.64, 0.56, 0.47],
      [0.44, 0.42, 0.41],
      [0.72, 0.65, 0.56],
    ],
    material: sharedMat,
  })

  // 2. Kuiper Belt (roughly 30 to 50 AU) — icy slate & nitrogen-frost bodies
  const kuiperBelt = buildBeltMesh({
    name: 'kuiper-belt',
    seed: 0x4b015e2,
    count: KUIPER_BELT_ASTEROID_COUNT,
    minAu: 30,
    spanAu: 20,
    incRange: 0.22,
    yRange: 7.0,
    minScale: 0.28,
    spanScale: 0.28,
    palette: [
      [0.62, 0.68, 0.76],
      [0.54, 0.59, 0.67],
      [0.72, 0.75, 0.8],
      [0.48, 0.52, 0.58],
    ],
    material: sharedMat,
  })

  // Pure GPU uniform update — zero per-instance CPU loops or matrix buffer uploads.
  const update = (simS: number) => {
    sharedMat.uniforms.uSunPos.value.copy(sunPos)
    sharedMat.uniforms.uSimDays.value = (simS - J2000_S) / 86400
    sharedMat.uniforms.uSpinBase.value = (((simS * 0.0004) % TWO_PI) + TWO_PI) % TWO_PI
  }

  return { mainBelt, kuiperBelt, update }
}
