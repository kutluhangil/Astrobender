import * as THREE from 'three'

export const JUPITER_RING_ROCK_COUNT = 4200
export const JUPITER_RING_DUST_COUNT = 16000
export const JUPITER_RING_INNER_RATIO = 1.399
export const JUPITER_RING_OUTER_RATIO = 3.104
export const JUPITER_MAIN_RING_INNER = 1.712
export const JUPITER_MAIN_RING_OUTER = 1.806

export interface JupiterRingRockSample {
  radius: number
  angle: number
  zOffset: number
  size: number
  spinAxis: [number, number, number]
  spinRate: number
  scale: [number, number, number]
  tone: number
  color: [number, number, number]
}

export interface JupiterRingDustBuffers {
  orbit: Float32Array
  tones: Float32Array
}

export interface JupiterRingRuntime {
  group: THREE.Group
  update: (
    timeS: number,
    sunDir: THREE.Vector3,
    planetCenter: THREE.Vector3,
    planetSpinZ: number,
    reducedMotion: boolean,
  ) => void
  setPixelRatio: (dpr: number, viewportHeight?: number) => void
  setTheme: (theme: 'dark' | 'light') => void
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-6)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(edge1 - edge0, 1e-6))
  return t * t * (3 - 2 * t)
}

/**
 * Radial density across Jupiter's ring system (in units of Jupiter radii):
 * peaks strongly in the dense Main Ring (1.712–1.806 R) and tapers across the
 * Halo (1.399–1.712 R) and Amalthea/Thebe Gossamer rings (1.806–3.104 R).
 */
export function jupiterRingDensity(rRatio: number): number {
  if (rRatio < JUPITER_RING_INNER_RATIO || rRatio > JUPITER_RING_OUTER_RATIO) return 0
  const mainPeak =
    smoothstep(1.66, 1.715, rRatio) * (1 - smoothstep(1.802, 1.86, rRatio))
  const haloShoulder =
    0.34 * smoothstep(JUPITER_RING_INNER_RATIO, 1.56, rRatio) * (1 - smoothstep(1.69, 1.76, rRatio))
  const amaltheaBand =
    0.26 * smoothstep(1.79, 1.88, rRatio) * (1 - smoothstep(2.38, 2.58, rRatio))
  const thebeTail =
    0.11 * smoothstep(2.45, 2.65, rRatio) * (1 - smoothstep(2.94, JUPITER_RING_OUTER_RATIO, rRatio))
  return clamp01(mainPeak + haloShoulder + amaltheaBand + thebeTail)
}

function truncatedPowerLawSize(u: number, min: number, max: number, slope = 1.65): number {
  const k = 1 - Math.pow(max / min, -slope)
  return min * Math.pow(1 - u * k, -1 / slope)
}

function pickRockBandRatio(rand: () => number): { ratio: number; band: 'halo' | 'main' | 'amalthea' | 'thebe' } {
  const roll = rand()
  if (roll < 0.5) {
    // Dense Main Ring core + narrow Metis/Adrastea edge
    return {
      ratio: JUPITER_MAIN_RING_INNER + rand() * (JUPITER_MAIN_RING_OUTER - JUPITER_MAIN_RING_INNER),
      band: 'main',
    }
  }
  if (roll < 0.74) {
    // Inner Halo: broader vertical scatter
    return {
      ratio: JUPITER_RING_INNER_RATIO + rand() * (JUPITER_MAIN_RING_INNER - JUPITER_RING_INNER_RATIO),
      band: 'halo',
    }
  }
  if (roll < 0.92) {
    // Amalthea Gossamer
    return {
      ratio: JUPITER_MAIN_RING_OUTER + rand() * (2.537 - JUPITER_MAIN_RING_OUTER),
      band: 'amalthea',
    }
  }
  // Outer Thebe Gossamer
  return {
    ratio: 2.537 + rand() * (JUPITER_RING_OUTER_RATIO - 2.537),
    band: 'thebe',
  }
}

export function buildJupiterRingRockSamples(
  planetRadius: number,
  count = JUPITER_RING_ROCK_COUNT,
): JupiterRingRockSample[] {
  const rand = createMulberry32(947123)
  const samples: JupiterRingRockSample[] = []
  const sizeUnit = planetRadius / 10.97

  const clumps = Array.from({ length: 22 }, () => ({
    ratio: JUPITER_MAIN_RING_INNER + rand() * (JUPITER_MAIN_RING_OUTER - JUPITER_MAIN_RING_INNER),
    angle: rand() * Math.PI * 2,
  }))

  const palette: [number, number, number][] = [
    [0.9, 0.83, 0.73], // Dusty silicate cream
    [0.8, 0.69, 0.57], // Warm Jovian ochre
    [0.68, 0.6, 0.52], // Weathered basalt
    [0.95, 0.89, 0.8], // Pale frost-dusted stone
    [0.58, 0.5, 0.44], // Dark carbonaceous fragment
  ]

  for (let i = 0; i < count; i++) {
    let ratio: number
    let angle: number
    let band: 'halo' | 'main' | 'amalthea' | 'thebe'

    if (rand() < 0.24) {
      const clump = clumps[Math.floor(rand() * clumps.length)]
      ratio = Math.max(
        JUPITER_RING_INNER_RATIO,
        Math.min(JUPITER_RING_OUTER_RATIO, clump.ratio + gaussian(rand) * 0.028),
      )
      angle = clump.angle + gaussian(rand) * 0.18
      band = 'main'
    } else {
      const picked = pickRockBandRatio(rand)
      ratio = picked.ratio
      angle = rand() * Math.PI * 2
      band = picked.band
    }

    const baseSize = truncatedPowerLawSize(rand(), 0.018, 0.11, 1.8) * sizeUnit
    const verticalScale =
      band === 'halo' ? 0.055 : band === 'main' ? 0.016 : band === 'amalthea' ? 0.032 : 0.042
    const zOffset = gaussian(rand) * planetRadius * verticalScale * (baseSize > 0.06 * sizeUnit ? 0.65 : 1)

    const az = rand() * Math.PI * 2
    const zAxis = rand() * 2 - 1
    const q = Math.sqrt(Math.max(0, 1 - zAxis * zAxis))
    const spinRate =
      (0.25 + rand() * 1.15) * (baseSize > 0.18 * sizeUnit ? 0.45 : 1) * (rand() < 0.5 ? -1 : 1)

    const tint = palette[Math.floor(rand() * palette.length)]
    const shadeJitter = 0.84 + rand() * 0.32

    samples.push({
      radius: ratio * planetRadius,
      angle,
      zOffset,
      size: baseSize,
      spinAxis: [q * Math.cos(az), q * Math.sin(az), zAxis],
      spinRate,
      scale: [0.9 + rand() * 0.65, 0.52 + rand() * 0.46, 0.72 + rand() * 0.42],
      tone: 0.78 + rand() * 0.42,
      color: [
        clamp01(tint[0] * shadeJitter),
        clamp01(tint[1] * shadeJitter),
        clamp01(tint[2] * shadeJitter),
      ],
    })
  }

  return samples
}

export function buildJupiterRingDustBuffers(
  planetRadius: number,
  count = JUPITER_RING_DUST_COUNT,
): JupiterRingDustBuffers {
  const rand = createMulberry32(731809)
  const orbit = new Float32Array(count * 4)
  const tones = new Float32Array(count)
  const sizeUnit = planetRadius / 10.97

  for (let i = 0; i < count; i++) {
    let ratio = JUPITER_MAIN_RING_INNER
    for (let attempt = 0; attempt < 28; attempt++) {
      ratio =
        JUPITER_RING_INNER_RATIO + rand() * (JUPITER_RING_OUTER_RATIO - JUPITER_RING_INNER_RATIO)
      if (rand() < Math.max(jupiterRingDensity(ratio), 0.08)) break
    }
    const zScale = ratio < JUPITER_MAIN_RING_INNER ? 0.055 : ratio < JUPITER_MAIN_RING_OUTER ? 0.024 : 0.036
    const zOffset = gaussian(rand) * planetRadius * zScale
    const grainSize = (0.014 + rand() * rand() * 0.042) * sizeUnit
    orbit.set([ratio * planetRadius, rand() * Math.PI * 2, zOffset, grainSize], i * 4)
    tones[i] = 0.32 + rand() * 0.68
  }

  return { orbit, tones }
}

function icosphere(detail: number) {
  const t = (1 + Math.sqrt(5)) / 2
  const verts: number[][] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z)
    return [x / l, y / l, z / l]
  })
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ]
  for (let d = 0; d < detail; d++) {
    const cache = new Map<string, number>()
    const mid = (a: number, b: number) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`
      const hit = cache.get(key)
      if (hit !== undefined) return hit
      const [x, y, z] = [0, 1, 2].map((idx) => (verts[a][idx] + verts[b][idx]) / 2)
      const l = Math.hypot(x, y, z)
      verts.push([x / l, y / l, z / l])
      cache.set(key, verts.length - 1)
      return verts.length - 1
    }
    const next: number[][] = []
    for (const [a, b, c] of faces) {
      const ab = mid(a, b)
      const bc = mid(b, c)
      const ca = mid(c, a)
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
    }
    faces = next
  }
  return { verts, faces }
}

function valueNoise3(seed: number) {
  const h = (x: number, y: number, z: number) => {
    let n = (x * 374761393 + y * 668265263 + z * 1274126177 + seed * 69069) | 0
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }
  const s = (u: number) => u * u * (3 - 2 * u)
  return (x: number, y: number, z: number) => {
    const X = Math.floor(x)
    const Y = Math.floor(y)
    const Z = Math.floor(z)
    const u = s(x - X)
    const v = s(y - Y)
    const w = s(z - Z)
    const lerp = (a: number, b: number, k: number) => a + (b - a) * k
    return lerp(
      lerp(lerp(h(X, Y, Z), h(X + 1, Y, Z), u), lerp(h(X, Y + 1, Z), h(X + 1, Y + 1, Z), u), v),
      lerp(lerp(h(X, Y, Z + 1), h(X + 1, Y, Z + 1), u), lerp(h(X, Y + 1, Z + 1), h(X + 1, Y + 1, Z + 1), u), v),
      w,
    )
  }
}

function createChippedRockGeometry(detail: number, shapeSeed: number): THREE.BufferGeometry {
  const { verts, faces } = icosphere(detail)
  const noise = valueNoise3(shapeSeed * 131 + 17)
  const rand = createMulberry32(shapeSeed * 97 + 13)
  const planes: [number, number, number, number][] = []
  const chips = 4 + Math.floor(rand() * 4)
  for (let i = 0; i < chips; i++) {
    const z = rand() * 2 - 1
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(Math.max(0, 1 - z * z))
    planes.push([r * Math.cos(a), r * Math.sin(a), z, 0.58 + rand() * 0.28])
  }
  const pos = new Float32Array(verts.length * 3)
  verts.forEach(([x, y, z], i) => {
    const f = (k: number, o: number) => noise(x * k + o, y * k + o * 1.7, z * k - o)
    const d = 1 + 0.44 * (f(1.2, 3) - 0.5) + 0.22 * (f(2.7, 9) - 0.5) + 0.09 * (f(6.2, 21) - 0.5)
    let px = x * d
    let py = y * d
    let pz = z * d
    for (const [nx, ny, nz, off] of planes) {
      const s = px * nx + py * ny + pz * nz
      if (s > off) {
        const k = (s - off) * 0.92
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

const COMMON_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(
    mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x),
    mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x),
    u.y
  );
  float b = mix(
    mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x),
    mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x),
    u.y
  );
  return mix(a, b, u.z);
}

float jupiterShadow(vec3 worldPos) {
  vec3 rel = worldPos - uPlanetCenter;
  float b = dot(rel, uSunDir);
  if (b > 0.0) return 1.0;
  float d = sqrt(max(dot(rel, rel) - b * b, 0.0)) / max(uPlanetRadius, 1e-4);
  return smoothstep(0.95, 1.05, d);
}

float ringDensityCurve(float rRatio) {
  if (rRatio < 1.399 || rRatio > 3.104) return 0.0;
  float mainPeak = smoothstep(1.66, 1.715, rRatio) * (1.0 - smoothstep(1.802, 1.86, rRatio));
  float halo = 0.34 * smoothstep(1.399, 1.56, rRatio) * (1.0 - smoothstep(1.69, 1.76, rRatio));
  float amalthea = 0.26 * smoothstep(1.79, 1.88, rRatio) * (1.0 - smoothstep(2.38, 2.58, rRatio));
  float thebe = 0.11 * smoothstep(2.45, 2.65, rRatio) * (1.0 - smoothstep(2.94, 3.104, rRatio));
  return clamp(mainPeak + halo + amalthea + thebe, 0.0, 1.0);
}
`

const ROCK_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aOrbit;
attribute vec4 aSpin;
attribute vec4 aShape;
attribute vec3 aColor;
uniform float uTime;
uniform float uOmega;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec3 vColor;
varying float vTone;
varying float vSize;

mat3 axisAngle(vec3 a, float t) {
  float c = cos(t);
  float s = sin(t);
  float k = 1.0 - c;
  return mat3(
    c + a.x * a.x * k, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s,
    a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.z * a.y * k + a.x * s,
    a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k
  );
}

void main() {
  float r = aOrbit.x;
  float rRatio = max(r / max(uPlanetRadius, 1e-4), 1.05);
  float ang = aOrbit.y + uTime * uOmega * pow(rRatio, -1.5);
  // Equatorial XY orbit plane around +Z pole
  vec3 c = vec3(cos(ang) * r, sin(ang) * r, aOrbit.z);
  mat3 R = axisAngle(normalize(aSpin.xyz), aSpin.w * uTime + aOrbit.y * 7.0);
  vec3 lp = R * (position * aShape.xyz) * aOrbit.w;
  vec3 ln = normalize(R * (normal / aShape.xyz));
  vec4 world = modelMatrix * vec4(c + lp, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * ln);
  vLocal = position * aShape.xyz * 2.5 + aOrbit.y * 13.0;
  vColor = aColor;
  vTone = aShape.w;
  vSize = aOrbit.w;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`

const ROCK_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uThemeDim;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vLocal;
varying vec3 vColor;
varying float vTone;
varying float vSize;

void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vNormalW);
  float h = (noise3(vLocal * 3.0) * 0.6 + noise3(vLocal * 8.0) * 0.4) * vSize * 0.14;
  vec3 dpx = dFdx(vWorld);
  vec3 dpy = dFdy(vWorld);
  vec3 r1 = cross(dpy, n);
  vec3 r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  if (abs(det) > 1e-10) {
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    n = normalize(abs(det) * n - grad);
  }
  float sun = jupiterShadow(vWorld);
  float lit = max(dot(n, uSunDir), 0.0) * sun;
  vec3 toPlanet = normalize(uPlanetCenter - vWorld);
  float shine = max(dot(n, toPlanet), 0.0) * max(dot(-toPlanet, uSunDir), 0.0) * 0.2;
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5) * (0.2 + 0.8 * sun) * 0.24;
  vec3 rockCol = vColor * (0.78 * lit + 0.035 + shine + rim) * vTone * uThemeDim * 0.72;
  gl_FragColor = vec4(min(rockCol, vec3(0.68)), 1.0);
}
`

const DUST_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aOrbit;
attribute float aTone;
uniform float uTime;
uniform float uOmega;
uniform float uPx;
varying float vLum;

void main() {
  float r = aOrbit.x;
  float rRatio = max(r / max(uPlanetRadius, 1e-4), 1.05);
  float ang = aOrbit.y + uTime * uOmega * pow(rRatio, -1.5);
  vec4 world = modelMatrix * vec4(cos(ang) * r, sin(ang) * r, aOrbit.z, 1.0);
  vec4 mv = viewMatrix * world;
  float px = aOrbit.w * uPx / max(-mv.z, 0.1);
  vLum = aTone * (0.06 + 0.94 * jupiterShadow(world.xyz)) * min(px * px, 1.0);
  gl_PointSize = clamp(px, 1.1, 4.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`

const DUST_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uDustColor;
uniform float uDustOpacity;
varying float vLum;

void main() {
  #include <logdepthbuf_fragment>
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.15, length(c));
  float alpha = vLum * a * uDustOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(min(uDustColor * alpha, vec3(0.82)), alpha);
}
`

const HAZE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vLocal;
varying vec3 vWorld;

void main() {
  vLocal = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`

const HAZE_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uOmega;
uniform float uHazeOpacity;
uniform vec3 uHazeColor;
varying vec3 vLocal;
varying vec3 vWorld;

void main() {
  #include <logdepthbuf_fragment>
  float r = length(vLocal.xy);
  float rRatio = r / max(uPlanetRadius, 1e-4);
  float ang = atan(vLocal.y, vLocal.x) - uTime * uOmega * 0.25;
  vec3 q = vec3(cos(ang) * rRatio, sin(ang) * rRatio, 0.35) * 3.4;
  float n = noise3(q) * 0.6 + noise3(q * 2.8 + 4.3) * 0.4;
  float density = ringDensityCurve(rRatio) * smoothstep(0.18, 0.85, n);
  float sun = 0.08 + 0.92 * jupiterShadow(vWorld);
  float alpha = density * uHazeOpacity * sun;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(uHazeColor * (0.55 + 0.45 * sun), alpha);
}
`

export function createJupiterRing(planetRadius: number, pixelRatio: number): JupiterRingRuntime {
  const group = new THREE.Group()
  group.name = 'jupiter-rocky-ring'

  const sharedUniforms = {
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uPlanetCenter: { value: new THREE.Vector3() },
    uPlanetRadius: { value: planetRadius },
    uTime: { value: 12 },
    uOmega: { value: 0.055 },
  }

  const samples = buildJupiterRingRockSamples(planetRadius, JUPITER_RING_ROCK_COUNT)
  const sizeUnit = planetRadius / 10.97
  const detailThreshold = 0.14 * sizeUnit

  const rockMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uThemeDim: { value: 1.0 },
    },
    vertexShader: COMMON_GLSL + ROCK_VERT,
    fragmentShader: COMMON_GLSL + ROCK_FRAG,
  })

  const shapesPerTier = 3
  const tiers = [
    { detail: 1, test: (s: number) => s < detailThreshold },
    { detail: 2, test: (s: number) => s >= detailThreshold },
  ]

  for (const tier of tiers) {
    const members = samples.filter((sample) => tier.test(sample.size))
    for (let shape = 0; shape < shapesPerTier; shape++) {
      const list = members.filter((_, idx) => idx % shapesPerTier === shape)
      if (list.length === 0) continue

      const base = createChippedRockGeometry(tier.detail, 40 + tier.detail * 17 + shape)
      const geometry = new THREE.InstancedBufferGeometry()
      geometry.index = base.index
      geometry.setAttribute('position', base.getAttribute('position'))
      geometry.setAttribute('normal', base.getAttribute('normal'))

      const orbit = new Float32Array(list.length * 4)
      const spin = new Float32Array(list.length * 4)
      const form = new Float32Array(list.length * 4)
      const color = new Float32Array(list.length * 3)

      list.forEach((rock, idx) => {
        orbit.set([rock.radius, rock.angle, rock.zOffset, rock.size], idx * 4)
        spin.set([...rock.spinAxis, rock.spinRate], idx * 4)
        form.set([...rock.scale, rock.tone], idx * 4)
        color.set(rock.color, idx * 3)
      })

      geometry.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbit, 4))
      geometry.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spin, 4))
      geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(form, 4))
      geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(color, 3))
      geometry.instanceCount = list.length

      const rocksMesh = new THREE.Mesh(geometry, rockMat)
      rocksMesh.frustumCulled = false
      group.add(rocksMesh)
    }
  }

  // Orbiting micro-dust points
  const dust = buildJupiterRingDustBuffers(planetRadius, JUPITER_RING_DUST_COUNT)
  const dustGeo = new THREE.BufferGeometry()
  dustGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(JUPITER_RING_DUST_COUNT * 3), 3))
  dustGeo.setAttribute('aOrbit', new THREE.BufferAttribute(dust.orbit, 4))
  dustGeo.setAttribute('aTone', new THREE.BufferAttribute(dust.tones, 1))

  const fovTanHalf = Math.tan((42 * Math.PI) / 360)
  let currentDpr = pixelRatio
  let currentViewportH = 900

  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uPx: { value: (currentViewportH * currentDpr) / (2 * fovTanHalf) },
      uDustColor: { value: new THREE.Color(0xc2aa8e) },
      uDustOpacity: { value: 0.24 },
    },
    vertexShader: COMMON_GLSL + DUST_VERT,
    fragmentShader: COMMON_GLSL + DUST_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const dustPoints = new THREE.Points(dustGeo, dustMat)
  dustPoints.frustumCulled = false
  group.add(dustPoints)

  // Subtle volumetric-like XY gossamer haze sheet
  const hazeGeo = new THREE.RingGeometry(planetRadius * 1.38, planetRadius * 3.12, 192, 8)
  const hazeMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uHazeOpacity: { value: 0.085 },
      uHazeColor: { value: new THREE.Color(0x9b8268) },
    },
    vertexShader: COMMON_GLSL + HAZE_VERT,
    fragmentShader: COMMON_GLSL + HAZE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const hazeMesh = new THREE.Mesh(hazeGeo, hazeMat)
  hazeMesh.name = 'Main Ring'
  group.add(hazeMesh)

  const setPixelRatio = (dpr: number, viewportHeight = currentViewportH) => {
    currentDpr = dpr
    currentViewportH = Math.max(1, viewportHeight)
    dustMat.uniforms.uPx.value = (currentViewportH * currentDpr) / (2 * fovTanHalf)
  }

  const setTheme = (theme: 'dark' | 'light') => {
    if (theme === 'light') {
      rockMat.uniforms.uThemeDim.value = 0.85
      dustMat.uniforms.uDustColor.value.setHex(0x6e5945)
      dustMat.uniforms.uDustOpacity.value = 0.32
      if (dustMat.blending !== THREE.NormalBlending) {
        dustMat.blending = THREE.NormalBlending
        dustMat.needsUpdate = true
      }
      hazeMat.uniforms.uHazeColor.value.setHex(0x7c6753)
      hazeMat.uniforms.uHazeOpacity.value = 0.07
    } else {
      rockMat.uniforms.uThemeDim.value = 1.0
      dustMat.uniforms.uDustColor.value.setHex(0xc2aa8e)
      dustMat.uniforms.uDustOpacity.value = 0.24
      if (dustMat.blending !== THREE.AdditiveBlending) {
        dustMat.blending = THREE.AdditiveBlending
        dustMat.needsUpdate = true
      }
      hazeMat.uniforms.uHazeColor.value.setHex(0x9b8268)
      hazeMat.uniforms.uHazeOpacity.value = 0.075
    }
  }

  const update = (
    timeS: number,
    sunDir: THREE.Vector3,
    planetCenter: THREE.Vector3,
    planetSpinZ: number,
    reducedMotion: boolean,
  ) => {
    // Keep ring in Jupiter's tilted equatorial XY plane without rigidly spinning at Jupiter's 9.9h rotation.
    group.rotation.z = -planetSpinZ
    sharedUniforms.uTime.value = reducedMotion ? 12 : timeS
    sharedUniforms.uSunDir.value.copy(sunDir)
    sharedUniforms.uPlanetCenter.value.copy(planetCenter)
  }

  return { group, update, setPixelRatio, setTheme }
}
