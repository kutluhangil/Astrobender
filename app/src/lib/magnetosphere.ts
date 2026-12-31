import * as THREE from 'three'
import { GEOMAGNETIC_NORTH_POLE } from './space-weather-effects.ts'

export const VAN_ALLEN_SOURCE_URL = 'https://science.nasa.gov/mission/van-allen-probes/'

/**
 * Empirically calibrated Earth subsolar magnetopause standoff distance (R_E)
 * as a function of NOAA geomagnetic Kp index (Shue et al. 1998 trend).
 * Quiet solar wind sits near ~10.8 R_E; extreme G5 storms compress it near GEO (~6.8 R_E).
 */
export function computeMagnetopauseStandoffRe(kp: number): number {
  const clamped = Math.max(0, Math.min(9, Number.isFinite(kp) ? kp : 2.5))
  return 11.4 - clamped * 0.48
}

/**
 * Shue et al. (1998) axisymmetric magnetopause profile r(theta) in Earth radii,
 * where theta = 0 points straight toward the Sun and theta -> pi extends down the magnetotail.
 */
export function shueMagnetopauseRadius(
  thetaRad: number,
  standoffRe: number,
  flaringAlpha = 0.58,
): number {
  const cosT = Math.cos(thetaRad)
  const denom = Math.max(0.06, 1 + cosT)
  return Math.min(standoffRe * 3.4, standoffRe * Math.pow(2 / denom, flaringAlpha))
}

const SHELL_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

const SHELL_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  #include <logdepthbuf_fragment>
  vec3 viewDir = normalize(cameraPosition - vPosW);
  float rim = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 1.9);
  // Subtle solar-wind plasma ripples streaming anti-sunward along vUv.y
  float stream = 0.72 + 0.28 * sin(vUv.y * 28.0 - uTime * 2.1 + vUv.x * 12.566);
  float tailFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.74, 1.0, vUv.y));
  float alpha = (0.14 + 0.86 * rim) * stream * tailFade * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * (0.9 + 0.5 * rim), clamp(alpha, 0.0, 0.72));
}
`

const BELT_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  #include <logdepthbuf_fragment>
  vec3 viewDir = normalize(cameraPosition - vPosW);
  float rim = pow(1.0 - abs(dot(normalize(vNormalW), viewDir)), 1.45);
  float drift = 0.78 + 0.22 * sin(vUv.x * 18.8495 + uTime * 0.9) * cos(vUv.y * 12.566);
  float alpha = (0.28 + 0.72 * rim) * drift * uOpacity;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(uColor * (0.95 + 0.4 * rim), clamp(alpha, 0.0, 0.75));
}
`

/**
 * Builds a revolution surface along +X (sunward nose at +standoff, tail toward -X)
 * following the Shue (1998) profile so compression only requires uniform scaling.
 */
function createShueSurfaceGeometry(
  baseStandoff: number,
  flaringAlpha: number,
  maxThetaRad: number,
  radialSteps = 44,
  thetaSteps = 32,
): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let i = 0; i <= thetaSteps; i++) {
    const v = i / thetaSteps
    const theta = v * maxThetaRad
    const r = shueMagnetopauseRadius(theta, baseStandoff, flaringAlpha)
    const x = r * Math.cos(theta)
    const rho = r * Math.sin(theta)
    for (let j = 0; j <= radialSteps; j++) {
      const u = j / radialSteps
      const phi = u * Math.PI * 2
      positions.push(x, rho * Math.cos(phi), rho * Math.sin(phi))
      uvs.push(u, v)
    }
  }

  const stride = radialSteps + 1
  for (let i = 0; i < thetaSteps; i++) {
    for (let j = 0; j < radialSteps; j++) {
      const a = i * stride + j
      const b = a + 1
      const c = (i + 1) * stride + j
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/**
 * Builds merged dipole + solar-wind-swept magnetospheric field lines in a single
 * LineSegments draw call (local +X = sunward, +Z = north).
 */
function createMagnetosphereFieldLines(earthRadius: number): THREE.LineSegments {
  const verts: number[] = []
  const colors: number[] = []
  const azimuthCount = 12
  const lShells = [3.6, 6.6] // inner dipole + GEO-crossing outer shell
  const steps = 36

  const pushSegment = (
    a: [number, number, number],
    b: [number, number, number],
    col: [number, number, number],
  ) => {
    verts.push(a[0], a[1], a[2], b[0], b[1], b[2])
    colors.push(col[0], col[1], col[2], col[0], col[1], col[2])
  }

  for (let aIdx = 0; aIdx < azimuthCount; aIdx++) {
    const phi = (aIdx / azimuthCount) * Math.PI * 2
    const cosPhi = Math.cos(phi)
    const sinPhi = Math.sin(phi)
    // Compress dayside (+X) and stretch nightside (-X) under solar wind dynamic pressure
    const windStretch = cosPhi < 0 ? 1 + Math.abs(cosPhi) * 1.45 : 1 - cosPhi * 0.16

    for (const L of lShells) {
      let prev: [number, number, number] | null = null
      const isOuter = L > 5
      const col: [number, number, number] = isOuter ? [0.24, 0.72, 1.0] : [0.46, 0.86, 0.96]
      for (let s = 0; s <= steps; s++) {
        // Magnetic latitude from -72 deg to +72 deg
        const lat = ((-72 + (144 * s) / steps) * Math.PI) / 180
        const cosLat = Math.cos(lat)
        const r = earthRadius * L * cosLat * cosLat * (0.25 + 0.75 * windStretch)
        if (r < earthRadius * 1.02) {
          prev = null
          continue
        }
        const rho = r * cosLat
        const x = rho * cosPhi
        const y = rho * sinPhi
        const z = r * Math.sin(lat)
        const cur: [number, number, number] = [x, y, z]
        if (prev) pushSegment(prev, cur, col)
        prev = cur
      }
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const mat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const lines = new THREE.LineSegments(geo, mat)
  lines.name = 'magnetosphere-field-lines'
  return lines
}

function createDipoleQuaternion(): THREE.Quaternion {
  const lat = (GEOMAGNETIC_NORTH_POLE.latDeg * Math.PI) / 180
  const lon = (GEOMAGNETIC_NORTH_POLE.lonDeg * Math.PI) / 180
  const axis = new THREE.Vector3(
    Math.cos(lat) * Math.cos(lon),
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
  ).normalize()
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis)
}

export interface MagnetosphereRuntime {
  /** Sun-aligned bow shock + magnetopause + swept field lines (attached to scene origin). */
  windGroup: THREE.Group
  /** Earth-dipole-aligned Inner & Outer Van Allen radiation belts (attached to Earth mesh). */
  beltsGroup: THREE.Group
  setVisible: (visible: boolean) => void
  update: (
    timeS: number,
    sunDir: THREE.Vector3,
    kpIndex: number,
    reducedMotion: boolean,
  ) => void
}

/**
 * Builds Earth's physical 1:1-scaled Magnetosphere (Bow Shock, Magnetopause,
 * Magnetotail, dipole field lines) and Inner/Outer Van Allen radiation belts.
 * Satellite orbits (LEO ~1.06 R_E, GPS ~4.17 R_E, GEO ~6.61 R_E) align directly
 * with these physical shells.
 */
export function createMagnetosphere(earthRadius = 1.0): MagnetosphereRuntime {
  const windGroup = new THREE.Group()
  windGroup.name = 'earth-magnetosphere'
  windGroup.visible = false

  const sharedTime = { value: 0 }

  // 1. Bow shock (~13.5 R_E nose at quiet Kp=2.5)
  const bowShockMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(0.32, 0.78, 1.0) },
      uTime: sharedTime,
      uOpacity: { value: 0.22 },
    },
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const bowShock = new THREE.Mesh(
    createShueSurfaceGeometry(earthRadius * 13.5, 0.66, 2.38),
    bowShockMat,
  )
  bowShock.name = 'magnetosphere-bow-shock'
  bowShock.frustumCulled = false
  windGroup.add(bowShock)

  // 2. Magnetopause & Magnetotail (~10.2 R_E nose at quiet Kp=2.5)
  const magnetopauseMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(0.54, 0.42, 0.98) },
      uTime: sharedTime,
      uOpacity: { value: 0.18 },
    },
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const magnetopause = new THREE.Mesh(
    createShueSurfaceGeometry(earthRadius * 10.2, 0.58, 2.58),
    magnetopauseMat,
  )
  magnetopause.name = 'magnetosphere-magnetopause'
  magnetopause.frustumCulled = false
  windGroup.add(magnetopause)

  // 3. Swept magnetic field lines
  const fieldLines = createMagnetosphereFieldLines(earthRadius)
  windGroup.add(fieldLines)

  // 4. Inner & Outer Van Allen Radiation Belts (attached to Earth dipole axis)
  const beltsGroup = new THREE.Group()
  beltsGroup.name = 'earth-van-allen-belts'
  beltsGroup.quaternion.copy(createDipoleQuaternion())
  beltsGroup.visible = false

  // Inner Proton Belt: 1.25..2.5 R_E (center ~1.88 R_E, tube ~0.58 R_E)
  const innerBeltMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(1.0, 0.42, 0.18) },
      uTime: sharedTime,
      uOpacity: { value: 0.24 },
    },
    vertexShader: SHELL_VERT,
    fragmentShader: BELT_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const innerBelt = new THREE.Mesh(
    new THREE.TorusGeometry(earthRadius * 1.88, earthRadius * 0.56, 20, 72),
    innerBeltMat,
  )
  innerBelt.name = 'van-allen-inner-proton-belt'
  innerBelt.scale.set(1, 1, 1.22)
  beltsGroup.add(innerBelt)

  // Outer Electron Belt: 3.4..6.2 R_E (center ~4.75 R_E, tube ~1.22 R_E)
  const outerBeltMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(0.18, 0.76, 1.0) },
      uTime: sharedTime,
      uOpacity: { value: 0.17 },
    },
    vertexShader: SHELL_VERT,
    fragmentShader: BELT_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const outerBelt = new THREE.Mesh(
    new THREE.TorusGeometry(earthRadius * 4.75, earthRadius * 1.18, 22, 84),
    outerBeltMat,
  )
  outerBelt.name = 'van-allen-outer-electron-belt'
  outerBelt.scale.set(1, 1, 1.32)
  beltsGroup.add(outerBelt)

  const xAxis = new THREE.Vector3()
  const yAxis = new THREE.Vector3()
  const zAxis = new THREE.Vector3()
  const basisMat = new THREE.Matrix4()
  const refUp = new THREE.Vector3(0, 0, 1)

  return {
    windGroup,
    beltsGroup,
    setVisible(visible: boolean) {
      windGroup.visible = visible
      beltsGroup.visible = visible
    },
    update(timeS, sunDir, kpIndex, reducedMotion) {
      if (!windGroup.visible) return
      sharedTime.value = reducedMotion ? 0 : timeS

      // Orient local +X straight toward the Sun so bow shock faces incoming solar wind
      xAxis.copy(sunDir).normalize()
      yAxis.crossVectors(refUp, xAxis)
      if (yAxis.lengthSq() < 1e-6) yAxis.set(0, 1, 0)
      else yAxis.normalize()
      zAxis.crossVectors(xAxis, yAxis).normalize()
      basisMat.makeBasis(xAxis, yAxis, zAxis)
      windGroup.quaternion.setFromRotationMatrix(basisMat)

      // Dynamically compress magnetopause & bow shock during live NOAA Kp storms
      const standoff = computeMagnetopauseStandoffRe(kpIndex)
      const scaleFactor = standoff / 10.2
      bowShock.scale.setScalar(scaleFactor)
      magnetopause.scale.setScalar(scaleFactor)
    },
  }
}
