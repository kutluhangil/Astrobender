import * as THREE from 'three'
import { RING_BAND_MIN_WIDTH_RATIO, type RingSystem } from './planets.ts'

export const SATURN_ICE_COUNT = 2600
export const SATURN_RING_INNER = 1.35
export const SATURN_RING_OUTER = 2.45
export const SATURN_CASSINI_INNER = 1.95
export const SATURN_CASSINI_OUTER = 2.02
export const SATURN_ENCKE_INNER = 2.21
export const SATURN_ENCKE_OUTER = 2.22

export interface SaturnIceSample {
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

export interface SaturnRingRuntime {
  group: THREE.Group
  update: (
    timeS: number,
    sunDir: THREE.Vector3,
    planetCenter: THREE.Vector3,
    planetSpinZ: number,
    reducedMotion: boolean,
  ) => void
  setTheme: (theme: 'dark' | 'light') => void
}

export interface ShadowedBandRingRuntime {
  group: THREE.Group
  update: (sunDir: THREE.Vector3, planetCenter: THREE.Vector3, planetSpinZ: number) => void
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

function truncatedPowerLawSize(u: number, min: number, max: number, slope = 1.7): number {
  const k = 1 - Math.pow(max / min, -slope)
  return min * Math.pow(1 - u * k, -1 / slope)
}

function pickSaturnBandRatio(rand: () => number): number {
  const roll = rand()
  if (roll < 0.15) {
    // Inner C Ring
    return SATURN_RING_INNER + rand() * (1.525 - SATURN_RING_INNER)
  }
  if (roll < 0.65) {
    // Dense B Ring
    return 1.525 + rand() * (SATURN_CASSINI_INNER - 1.525)
  }
  if (roll < 0.88) {
    // Inner A Ring (between Cassini and Encke)
    return SATURN_CASSINI_OUTER + rand() * (SATURN_ENCKE_INNER - SATURN_CASSINI_OUTER)
  }
  // Outer A Ring (beyond Encke Gap)
  return SATURN_ENCKE_OUTER + rand() * (SATURN_RING_OUTER - SATURN_ENCKE_OUTER)
}

export function buildSaturnIceSamples(
  planetRadius: number,
  count = SATURN_ICE_COUNT,
): SaturnIceSample[] {
  const rand = createMulberry32(618033)
  const samples: SaturnIceSample[] = []
  const sizeUnit = planetRadius / 9.14

  const palette: [number, number, number][] = [
    [0.92, 0.87, 0.77], // Warm cream ice
    [0.86, 0.79, 0.66], // Pale gold-silicate ice
    [0.95, 0.93, 0.88], // Frost white
    [0.74, 0.68, 0.59], // Dusted water ice
  ]

  for (let i = 0; i < count; i++) {
    const ratio = pickSaturnBandRatio(rand)
    const angle = rand() * Math.PI * 2
    const baseSize = truncatedPowerLawSize(rand(), 0.028, 0.15, 1.7) * sizeUnit
    const zOffset = gaussian(rand) * planetRadius * 0.008

    const az = rand() * Math.PI * 2
    const zAxis = rand() * 2 - 1
    const q = Math.sqrt(Math.max(0, 1 - zAxis * zAxis))
    const spinRate = (0.2 + rand() * 0.9) * (rand() < 0.5 ? -1 : 1)

    const tint = palette[Math.floor(rand() * palette.length)]
    const shadeJitter = 0.88 + rand() * 0.24

    samples.push({
      radius: ratio * planetRadius,
      angle,
      zOffset,
      size: baseSize,
      spinAxis: [q * Math.cos(az), q * Math.sin(az), zAxis],
      spinRate,
      scale: [0.88 + rand() * 0.55, 0.55 + rand() * 0.42, 0.72 + rand() * 0.4],
      tone: 0.72 + rand() * 0.36,
      color: [
        clamp01(tint[0] * shadeJitter),
        clamp01(tint[1] * shadeJitter),
        clamp01(tint[2] * shadeJitter),
      ],
    })
  }

  return samples
}

function createChippedIceGeometry(shapeSeed: number): THREE.BufferGeometry {
  const t = (1 + Math.sqrt(5)) / 2
  const baseVerts: [number, number, number][] = [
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
    const x = (baseVerts[a][0] + baseVerts[b][0]) / 2
    const y = (baseVerts[a][1] + baseVerts[b][1]) / 2
    const z = (baseVerts[a][2] + baseVerts[b][2]) / 2
    const l = Math.hypot(x, y, z)
    baseVerts.push([x / l, y / l, z / l])
    cache.set(key, baseVerts.length - 1)
    return baseVerts.length - 1
  }
  const faces: number[][] = []
  for (const [a, b, c] of baseFaces) {
    const ab = mid(a, b)
    const bc = mid(b, c)
    const ca = mid(c, a)
    faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca])
  }

  const rand = createMulberry32(shapeSeed * 197 + 11)
  const planes: [number, number, number, number][] = []
  for (let i = 0; i < 4; i++) {
    const z = rand() * 2 - 1
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(Math.max(0, 1 - z * z))
    planes.push([r * Math.cos(a), r * Math.sin(a), z, 0.56 + rand() * 0.28])
  }

  const pos = new Float32Array(baseVerts.length * 3)
  baseVerts.forEach(([x, y, z], i) => {
    const d = 0.85 + rand() * 0.35
    let px = x * d
    let py = y * d
    let pz = z * d
    for (const [nx, ny, nz, off] of planes) {
      const s = px * nx + py * ny + pz * nz
      if (s > off) {
        const k = (s - off) * 0.9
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

const SHADOW_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uPlanetCenter;
uniform float uPlanetRadius;

float planetEclipseShadow(vec3 worldPos) {
  vec3 rel = worldPos - uPlanetCenter;
  float b = dot(rel, uSunDir);
  if (b > 0.0) return 1.0;
  float d = sqrt(max(dot(rel, rel) - b * b, 0.0)) / max(uPlanetRadius, 1e-4);
  return smoothstep(0.96, 1.04, d);
}
`

const SATURN_DISC_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vLocalPos;
varying vec3 vWorld;

void main() {
  vLocalPos = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`

const SATURN_DISC_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
${SHADOW_GLSL}
uniform sampler2D uRingTex;
uniform float uInnerR;
uniform float uOuterR;
uniform float uOpacity;
uniform float uThemeDim;
varying vec3 vLocalPos;
varying vec3 vWorld;

void main() {
  #include <logdepthbuf_fragment>
  float r = length(vLocalPos.xy);
  float t = clamp((r - uInnerR) / max(uOuterR - uInnerR, 1e-4), 0.0, 1.0);
  vec4 ringCol = texture2D(uRingTex, vec2(t, 0.5));
  float ringlets = 0.92 + 0.08 * sin(t * 260.0) * cos(t * 73.0);
  float edgeFade = smoothstep(0.0, 0.035, t) * (1.0 - smoothstep(0.965, 1.0, t));
  float sun = 0.05 + 0.95 * planetEclipseShadow(vWorld);
  vec3 litCol = min(ringCol.rgb * ringlets * sun * uThemeDim, vec3(0.92));
  float alpha = ringCol.a * edgeFade * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(litCol, alpha);
}
`

const ICE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${SHADOW_GLSL}
attribute vec4 aOrbit;
attribute vec4 aSpin;
attribute vec4 aShape;
attribute vec3 aColor;
uniform float uTime;
uniform float uOmega;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vColor;
varying float vTone;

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
  vec3 c = vec3(cos(ang) * r, sin(ang) * r, aOrbit.z);
  mat3 R = axisAngle(normalize(aSpin.xyz), aSpin.w * uTime + aOrbit.y * 7.0);
  vec3 lp = R * (position * aShape.xyz) * aOrbit.w;
  vec3 ln = normalize(R * (normal / aShape.xyz));
  vec4 world = modelMatrix * vec4(c + lp, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * ln);
  vColor = aColor;
  vTone = aShape.w;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`

const ICE_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
${SHADOW_GLSL}
uniform float uThemeDim;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vColor;
varying float vTone;

void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vNormalW);
  float sun = planetEclipseShadow(vWorld);
  float lit = max(dot(n, uSunDir), 0.0) * sun;
  vec3 toPlanet = normalize(uPlanetCenter - vWorld);
  float shine = max(dot(n, toPlanet), 0.0) * max(dot(-toPlanet, uSunDir), 0.0) * 0.22;
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 2.5) * (0.15 + 0.85 * sun) * 0.24;
  vec3 col = vColor * (1.05 * lit + 0.055 + shine + rim) * vTone * uThemeDim;
  gl_FragColor = vec4(min(col, vec3(0.92)), 1.0);
}
`

const MAX_RING_BANDS = 16

const BAND_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vLocalPos;
varying vec3 vWorld;

void main() {
  vLocalPos = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`

const BAND_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
${SHADOW_GLSL}
uniform vec3 uColor;
uniform vec4 uBands[${MAX_RING_BANDS}];
uniform int uBandCount;
varying vec3 vLocalPos;
varying vec3 vWorld;

void main() {
  #include <logdepthbuf_fragment>
  float r = length(vLocalPos.xy);
  float aa = max(fwidth(r), 0.0025);
  float alpha = 0.0;
  for (int i = 0; i < ${MAX_RING_BANDS}; i++) {
    if (i >= uBandCount) break;
    vec4 b = uBands[i];
    float innerEdge = smoothstep(b.x - aa, b.x + aa, r);
    float outerEdge = 1.0 - smoothstep(b.y - aa, b.y + aa, r);
    alpha = max(alpha, innerEdge * outerEdge * b.z);
  }
  if (alpha < 0.003) discard;
  float sun = 0.06 + 0.94 * planetEclipseShadow(vWorld);
  vec3 col = min(uColor * sun, vec3(0.92));
  gl_FragColor = vec4(col, alpha);
}
`

export function createSaturnRing(
  planetRadius: number,
  ringTex: THREE.Texture,
  innerRatio = SATURN_RING_INNER,
  outerRatio = SATURN_RING_OUTER,
): SaturnRingRuntime {
  const group = new THREE.Group()
  group.name = 'saturn-equatorial-ring'

  const innerR = planetRadius * innerRatio
  const outerR = planetRadius * outerRatio

  const sharedUniforms = {
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uPlanetCenter: { value: new THREE.Vector3() },
    uPlanetRadius: { value: planetRadius },
    uThemeDim: { value: 1.0 },
  }

  // Layer A: Textured equatorial ring disc with Saturn shadow
  const discGeo = new THREE.RingGeometry(innerR, outerR, 192, 4)
  const discMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uRingTex: { value: ringTex },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uOpacity: { value: 0.92 },
    },
    vertexShader: SATURN_DISC_VERT,
    fragmentShader: SATURN_DISC_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  })
  const discMesh = new THREE.Mesh(discGeo, discMat)
  discMesh.name = 'saturn-ring-disc'
  group.add(discMesh)

  // Layer B: 2,600 3D ice chunks orbiting in equatorial XY plane
  const samples = buildSaturnIceSamples(planetRadius, SATURN_ICE_COUNT)
  const iceTimeUniform = { value: 12 }
  const iceMat = new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uTime: iceTimeUniform,
      uOmega: { value: 0.045 },
    },
    vertexShader: ICE_VERT,
    fragmentShader: ICE_FRAG,
  })

  const shapeCount = 2
  for (let s = 0; s < shapeCount; s++) {
    const list = samples.filter((_, idx) => idx % shapeCount === s)
    if (list.length === 0) continue

    const base = createChippedIceGeometry(120 + s * 31)
    const geometry = new THREE.InstancedBufferGeometry()
    geometry.index = base.index
    geometry.setAttribute('position', base.getAttribute('position'))
    geometry.setAttribute('normal', base.getAttribute('normal'))

    const orbit = new Float32Array(list.length * 4)
    const spin = new Float32Array(list.length * 4)
    const form = new Float32Array(list.length * 4)
    const color = new Float32Array(list.length * 3)

    list.forEach((ice, idx) => {
      orbit.set([ice.radius, ice.angle, ice.zOffset, ice.size], idx * 4)
      spin.set([...ice.spinAxis, ice.spinRate], idx * 4)
      form.set([...ice.scale, ice.tone], idx * 4)
      color.set(ice.color, idx * 3)
    })

    geometry.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(orbit, 4))
    geometry.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spin, 4))
    geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(form, 4))
    geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(color, 3))
    geometry.instanceCount = list.length

    const iceMesh = new THREE.Mesh(geometry, iceMat)
    iceMesh.frustumCulled = false
    group.add(iceMesh)
  }

  const setTheme = (theme: 'dark' | 'light') => {
    sharedUniforms.uThemeDim.value = theme === 'light' ? 0.85 : 1.0
  }

  const update = (
    timeS: number,
    sunDir: THREE.Vector3,
    planetCenter: THREE.Vector3,
    planetSpinZ: number,
    reducedMotion: boolean,
  ) => {
    group.rotation.z = -planetSpinZ
    iceTimeUniform.value = reducedMotion ? 12 : timeS
    sharedUniforms.uSunDir.value.copy(sunDir)
    sharedUniforms.uPlanetCenter.value.copy(planetCenter)
  }

  return { group, update, setTheme }
}

export function createShadowedBandRing(
  planetRadius: number,
  ringDef: RingSystem,
): ShadowedBandRingRuntime {
  const group = new THREE.Group()
  group.name = 'shadowed-band-ring'

  const sharedSun = { value: new THREE.Vector3(1, 0, 0) }
  const sharedCenter = { value: new THREE.Vector3() }
  const sharedRadius = { value: planetRadius }
  const ringColor = new THREE.Color(ringDef.color)

  const bands = (ringDef.bands ?? []).slice(0, MAX_RING_BANDS)
  if (bands.length > 0) {
    const bandUniforms = Array.from({ length: MAX_RING_BANDS }, () => new THREE.Vector4())
    let minInnerR = Infinity
    let maxOuterR = 0

    bands.forEach((band, index) => {
      const centre = (band.innerRadius + band.outerRadius) / 2
      const halfWidth = Math.max(
        (band.outerRadius - band.innerRadius) / 2,
        RING_BAND_MIN_WIDTH_RATIO / 2,
      )
      const innerR = planetRadius * (centre - halfWidth)
      const outerR = planetRadius * (centre + halfWidth)
      minInnerR = Math.min(minInnerR, innerR)
      maxOuterR = Math.max(maxOuterR, outerR)
      bandUniforms[index].set(innerR, outerR, band.opacity, 0)
    })

    // Single analytic disc renders all ring bands (13 for Uranus, 5 for Neptune) in one draw call.
    const mergedGeo = new THREE.RingGeometry(
      Math.max(planetRadius * 1.02, minInnerR - planetRadius * 0.02),
      maxOuterR + planetRadius * 0.02,
      160,
    )
    const mergedMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: sharedSun,
        uPlanetCenter: sharedCenter,
        uPlanetRadius: sharedRadius,
        uColor: { value: ringColor },
        uBands: { value: bandUniforms },
        uBandCount: { value: bands.length },
      },
      vertexShader: BAND_VERT,
      fragmentShader: BAND_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mergedMesh = new THREE.Mesh(mergedGeo, mergedMat)
    mergedMesh.name = 'merged-band-ring-disc'
    group.add(mergedMesh)
  }

  const update = (sunDir: THREE.Vector3, planetCenter: THREE.Vector3, planetSpinZ: number) => {
    group.rotation.z = -planetSpinZ
    sharedSun.value.copy(sunDir)
    sharedCenter.value.copy(planetCenter)
  }

  return { group, update }
}
