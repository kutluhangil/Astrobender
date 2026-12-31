import * as THREE from 'three'
import { compressDistanceAu } from './orbital-mechanics.ts'

export const HELIOSPHERE_SOURCE_URL =
  'https://science.nasa.gov/mission/voyager/interstellar-mission/'

/** Observed Voyager 1 & 2 heliospheric boundary distances in AU. */
export const TERMINATION_SHOCK_AU = 90
export const HELIOPAUSE_AU = 122
/** Schematic inner Oort Cloud boundary marker (true Oort Cloud spans ~2,000–100,000 AU). */
export const OORT_SCHEMATIC_AU = 360
export const OORT_PARTICLE_COUNT = 2200

const DEG = Math.PI / 180
const OBLIQUITY_RAD = 23.4392911 * DEG

/**
 * Interstellar wind inflow ("heliosphere nose") direction measured by IBEX &
 * Ulysses (ecliptic λ ≈ 255.4°, β ≈ +5.1°), rotated into Astrobender's J2000
 * equatorial (+Z north) scene frame.
 */
export function getHeliosphereNoseEqj(): [number, number, number] {
  const lon = 255.4 * DEG
  const lat = 5.1 * DEG
  const ex = Math.cos(lat) * Math.cos(lon)
  const ey = Math.cos(lat) * Math.sin(lon)
  const ez = Math.sin(lat)
  const cosE = Math.cos(OBLIQUITY_RAD)
  const sinE = Math.sin(OBLIQUITY_RAD)
  return [ex, cosE * ey - sinE * ez, sinE * ey + cosE * ez]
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

const HELIO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormalW;
varying vec3 vPosW;
varying vec3 vLocalDir;

void main() {
  vLocalDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

const HELIO_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform vec3 uNoseDir;
uniform float uTime;
uniform float uOpacity;
varying vec3 vNormalW;
varying vec3 vPosW;
varying vec3 vLocalDir;

void main() {
  #include <logdepthbuf_fragment>
  vec3 viewDir = normalize(cameraPosition - vPosW);
  float rim = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 2.2);
  float noseAlign = dot(normalize(vLocalDir), uNoseDir);
  // Subtle compression glow along the interstellar bow / nose facing Ophiuchus
  float bowGlow = 0.72 + 0.42 * smoothstep(-0.3, 0.9, noseAlign);
  float wave = 0.85 + 0.15 * sin(noseAlign * 14.0 + uTime * 0.5);
  float alpha = (0.04 + 0.96 * rim) * bowGlow * wave * uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(uColor * bowGlow, clamp(alpha, 0.0, 0.55));
}
`

export interface HeliosphereRuntime {
  group: THREE.Group
  terminationShockRadius: number
  heliopauseRadius: number
  oortRadius: number
  setVisible: (visible: boolean) => void
  update: (timeS: number, sunPos: THREE.Vector3, reducedMotion: boolean) => void
}

/**
 * Builds the Sun-anchored Heliosphere layers on Astrobender's exact compressed
 * AU curve so Voyager 1 (~168 AU) and Voyager 2 (~141 AU) sit visibly outside
 * the 122 AU Heliopause while New Horizons (~65 AU) remains inside the
 * Termination Shock (90 AU).
 */
export function createHeliosphere(): HeliosphereRuntime {
  const group = new THREE.Group()
  group.name = 'solar-heliosphere-boundaries'
  group.visible = false

  const terminationShockRadius = compressDistanceAu(TERMINATION_SHOCK_AU)
  const heliopauseRadius = compressDistanceAu(HELIOPAUSE_AU)
  const oortRadius = compressDistanceAu(OORT_SCHEMATIC_AU)

  const [nx, ny, nz] = getHeliosphereNoseEqj()
  const noseVec = new THREE.Vector3(nx, ny, nz).normalize()
  const sharedTime = { value: 0 }

  // 1. Termination Shock (~90 AU)
  const shockMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(0.95, 0.76, 0.34) },
      uNoseDir: { value: noseVec.clone() },
      uTime: sharedTime,
      uOpacity: { value: 0.18 },
    },
    vertexShader: HELIO_VERT,
    fragmentShader: HELIO_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const shockMesh = new THREE.Mesh(
    new THREE.SphereGeometry(terminationShockRadius, 48, 32),
    shockMat,
  )
  shockMesh.name = 'termination-shock-90au'
  shockMesh.frustumCulled = false
  group.add(shockMesh)

  // 2. Heliopause (~122 AU) — subtly elongated along the heliotail opposite the IBEX nose
  const helioGeo = new THREE.SphereGeometry(heliopauseRadius, 56, 36)
  const posAttr = helioGeo.getAttribute('position') as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i)
    const dir = v.clone().normalize()
    const align = dir.dot(noseVec)
    // Compress nose slightly (~0.94x) and draw tail smoothly (~1.26x) away from interstellar inflow
    const stretch = align >= 0 ? 1 - align * 0.06 : 1 + Math.pow(-align, 1.5) * 0.28
    v.multiplyScalar(stretch)
    posAttr.setXYZ(i, v.x, v.y, v.z)
  }
  helioGeo.computeVertexNormals()

  const helioMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(0.24, 0.78, 0.96) },
      uNoseDir: { value: noseVec.clone() },
      uTime: sharedTime,
      uOpacity: { value: 0.24 },
    },
    vertexShader: HELIO_VERT,
    fragmentShader: HELIO_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const helioMesh = new THREE.Mesh(helioGeo, helioMat)
  helioMesh.name = 'heliopause-122au'
  helioMesh.frustumCulled = false
  group.add(helioMesh)

  // 3. Schematic Inner Oort Cloud icy shell (2,200 deterministic bodies)
  const rand = createMulberry32(90122360)
  const oortPositions = new Float32Array(OORT_PARTICLE_COUNT * 3)
  const oortColors = new Float32Array(OORT_PARTICLE_COUNT * 3)
  for (let i = 0; i < OORT_PARTICLE_COUNT; i++) {
    const u = rand() * 2 - 1
    const phi = rand() * Math.PI * 2
    const sinT = Math.sqrt(Math.max(0, 1 - u * u))
    const r = oortRadius * (0.88 + rand() * 0.34)
    oortPositions.set([r * sinT * Math.cos(phi), r * sinT * Math.sin(phi), r * u], i * 3)
    const shade = 0.55 + rand() * 0.45
    oortColors.set([0.62 * shade, 0.80 * shade, 0.98 * shade], i * 3)
  }
  const oortGeo = new THREE.BufferGeometry()
  oortGeo.setAttribute('position', new THREE.BufferAttribute(oortPositions, 3))
  oortGeo.setAttribute('color', new THREE.BufferAttribute(oortColors, 3))
  const oortPoints = new THREE.Points(
    oortGeo,
    new THREE.PointsMaterial({
      size: 2.2,
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  )
  oortPoints.name = 'oort-cloud-schematic'
  oortPoints.frustumCulled = false
  group.add(oortPoints)

  return {
    group,
    terminationShockRadius,
    heliopauseRadius,
    oortRadius,
    setVisible(visible: boolean) {
      group.visible = visible
    },
    update(timeS, sunPos, reducedMotion) {
      if (!group.visible) return
      group.position.copy(sunPos)
      sharedTime.value = reducedMotion ? 0 : timeS
    },
  }
}
