import * as THREE from 'three'

/**
 * IGRF-13/14 centered geomagnetic north pole coordinates on Earth.
 * Auroral ovals form symmetrically around this tilted magnetic axis (~9.3° off
 * the geographic pole).
 */
export const GEOMAGNETIC_NORTH_POLE = {
  latDeg: 80.7,
  lonDeg: -72.7,
} as const

/**
 * Empirically calibrated equatorward auroral oval latitude (degrees geomagnetic)
 * as a function of NOAA planetary Kp index (0..9).
 */
export function computeAuroraOvalLatDeg(kp: number): number {
  const clamped = Math.max(0, Math.min(9, Number.isFinite(kp) ? kp : 2.5))
  // Quiet Kp=0 -> ~70°, moderate Kp=3 -> ~65°, G1 storm Kp=5 -> ~60°, G5 Kp=9 -> ~48.5°.
  return 70.2 - clamped * 1.95 - Math.max(0, clamped - 4) * 0.85
}

/**
 * Maps GOES 0.1–0.8 nm X-ray peak flux (W/m²) into a 0..1 solar-activity
 * modulation index used by the photosphere faculae and Thomson K-corona.
 */
export function computeSolarActivityLevel(peakFluxWm2: number | null | undefined): number {
  if (typeof peakFluxWm2 !== 'number' || !Number.isFinite(peakFluxWm2) || peakFluxWm2 <= 0) {
    return 0.2
  }
  // log10(flux): B1 = -7 -> 0.15, C1 = -6 -> 0.40, M1 = -5 -> 0.65, X1 = -4 -> 0.90, X3+ -> 1.0
  const logF = Math.log10(peakFluxWm2)
  return Math.max(0.1, Math.min(1.0, (logF + 7.6) / 3.9))
}

export interface EarthAuroraRuntime {
  group: THREE.Group
  update: (
    timeS: number,
    sunDir: THREE.Vector3,
    kpIndex: number,
    boost: number,
    theme: 'dark' | 'light',
    reducedMotion: boolean,
  ) => void
}

const AURORA_CURTAIN_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
// position.x = azimuth [0..2pi], position.y = altitude fraction [0..1], position.z = hemisphere (+1 N, -1 S)
uniform float uTime;
uniform float uOvalColatRad;
uniform float uEarthRadius;
uniform float uStormEnergy;
varying vec2 vCurtainUv;
varying vec3 vWorldDir;

void main() {
  float az = position.x;
  float altFrac = position.y;
  float hemi = position.z;
  vCurtainUv = vec2(az / 6.2831853, altFrac);

  // Traveling magnetospheric substorm folds along the auroral oval
  float fold =
    sin(az * 5.0 - uTime * 0.45 + hemi * 1.4) * 0.026 +
    sin(az * 11.0 + uTime * 0.82) * 0.014 +
    cos(az * 19.0 - uTime * 1.25) * 0.007;
  float colat = clamp(uOvalColatRad + fold * (0.8 + 0.7 * uStormEnergy), 0.18, 0.82);

  // Radial altitude: 100 km (1.016 R_E) to ~320 km (1.055 R_E) scaled gently during G3+ storms
  float r = uEarthRadius * (1.016 + altFrac * (0.036 + 0.018 * uStormEnergy));
  float sinC = sin(colat);
  float cosC = cos(colat) * hemi;
  vec3 localPos = vec3(r * sinC * cos(az), r * sinC * sin(az), r * cosC);

  vec4 wp = modelMatrix * vec4(localPos, 1.0);
  vWorldDir = normalize(wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

/**
 * Volumetric 3D polar aurora curtains:
 * - Lower edge (100–150 km): vivid atomic oxygen 557.7 nm emerald green
 * - Upper curtain (200–320 km): atomic oxygen 630.0 nm crimson & N2+ violet
 * - Naturally strongest on Earth's night hemisphere and intensified by NOAA Kp.
 */
const AURORA_CURTAIN_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform vec3 uSunDir;
uniform float uIntensity;
varying vec2 vCurtainUv;
varying vec3 vWorldDir;

void main() {
  #include <logdepthbuf_fragment>
  if (uIntensity < 0.01) discard;

  float az = vCurtainUv.x * 6.2831853;
  float h = vCurtainUv.y;

  // Vertical envelope: crisp bright base, silky fading crown
  float baseRise = smoothstep(0.0, 0.14, h);
  float topFade = pow(max(0.0, 1.0 - h), 1.65);

  // Vertical field-aligned magnetic striations shimmering along the curtain
  float ray1 = 0.5 + 0.5 * sin(az * 28.0 + uTime * 1.1 + sin(az * 6.0) * 2.2);
  float ray2 = 0.5 + 0.5 * sin(az * 53.0 - uTime * 1.65 + h * 2.5);
  float rays = pow(ray1 * 0.62 + ray2 * 0.38, 1.55);

  // Prefer Earth's night/twilight side where optical aurora stands out dramatically
  float sunDot = dot(normalize(vWorldDir), uSunDir);
  float nightMask = smoothstep(0.24, -0.16, sunDot);
  float alpha = baseRise * topFade * (0.28 + 0.72 * rays) * (0.12 + 0.88 * nightMask) * uIntensity;
  if (alpha < 0.005) discard;

  vec3 emerald557 = vec3(0.14, 0.98, 0.54);
  vec3 cyanMid = vec3(0.16, 0.86, 0.78);
  vec3 violet630 = vec3(0.68, 0.22, 0.95);
  vec3 crimsonTop = vec3(0.92, 0.22, 0.44);

  vec3 col = mix(emerald557, cyanMid, smoothstep(0.18, 0.52, h));
  col = mix(col, mix(violet630, crimsonTop, ray2), smoothstep(0.42, 0.88, h));
  gl_FragColor = vec4(col * (1.15 + 0.45 * rays), clamp(alpha, 0.0, 0.92));
}
`

function createGeomagneticOrientation(): THREE.Quaternion {
  const lat = (GEOMAGNETIC_NORTH_POLE.latDeg * Math.PI) / 180
  const lon = (GEOMAGNETIC_NORTH_POLE.lonDeg * Math.PI) / 180
  const magNorth = new THREE.Vector3(
    Math.cos(lat) * Math.cos(lon),
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
  ).normalize()
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), magNorth)
}

function createCurtainRibbonGeometry(hemisphere: 1 | -1, segments = 144): THREE.BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3)
  const indices: number[] = []
  for (let i = 0; i <= segments; i++) {
    const az = (i / segments) * Math.PI * 2
    const base = i * 2
    positions.set([az, 0, hemisphere], base * 3)
    positions.set([az, 1, hemisphere], (base + 1) * 3)
    if (i < segments) {
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return geo
}

/**
 * Builds dual North/South volumetric 3D aurora curtains aligned with Earth's
 * tilted geomagnetic dipole axis, reacting live to NOAA Kp and CME impacts.
 */
export function createEarthAuroraCurtains(earthRadius = 1.0): EarthAuroraRuntime {
  const group = new THREE.Group()
  group.name = 'earth-3d-aurora-curtains'
  group.quaternion.copy(createGeomagneticOrientation())

  const uniforms = {
    uTime: { value: 0 },
    uOvalColatRad: { value: ((90 - computeAuroraOvalLatDeg(2.5)) * Math.PI) / 180 },
    uEarthRadius: { value: earthRadius },
    uStormEnergy: { value: 0.25 },
    uSunDir: { value: new THREE.Vector3(1, 0, 0) },
    uIntensity: { value: 0.45 },
  }

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: AURORA_CURTAIN_VERT,
    fragmentShader: AURORA_CURTAIN_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })

  const north = new THREE.Mesh(createCurtainRibbonGeometry(1), mat)
  north.name = 'aurora-borealis-curtain'
  north.frustumCulled = false
  group.add(north)

  const south = new THREE.Mesh(createCurtainRibbonGeometry(-1), mat)
  south.name = 'aurora-australis-curtain'
  south.frustumCulled = false
  group.add(south)

  return {
    group,
    update(timeS, sunDir, kpIndex, boost, theme, reducedMotion) {
      const effectiveKp = Math.min(9, Math.max(0, kpIndex) + boost * 3.5)
      const ovalLatDeg = computeAuroraOvalLatDeg(effectiveKp)
      uniforms.uTime.value = reducedMotion ? 0 : timeS
      uniforms.uOvalColatRad.value = ((90 - ovalLatDeg) * Math.PI) / 180
      uniforms.uStormEnergy.value = Math.min(1, effectiveKp / 7.5)
      uniforms.uSunDir.value.copy(sunDir)
      const baseIntensity = 0.24 + (effectiveKp / 9) * 0.62 + boost * 0.30
      uniforms.uIntensity.value = theme === 'light' ? baseIntensity * 0.3 : baseIntensity
    },
  }
}

export interface SolarCmeWaveRuntime {
  group: THREE.Group
  /** Launches a coronal mass ejection shockwave traveling from Sun toward Earth. */
  trigger: (strength?: number) => void
  isActive: () => boolean
  /** Updates wave propagation; returns geomagnetic impact boost (0..1) when reaching Earth. */
  update: (
    dtS: number,
    timeS: number,
    sunPos: THREE.Vector3,
    earthPos: THREE.Vector3,
    sunRadius: number,
    reducedMotion: boolean,
  ) => number
}

const CME_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalV;

void main() {
  vUv = uv;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`

const CME_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uProgress;
uniform float uStrength;
varying vec2 vUv;
varying vec3 vNormalV;

void main() {
  #include <logdepthbuf_fragment>
  // Leading bow front sits near vUv.y = 1 (apex of hemisphere cap pointing toward Earth)
  float capFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
  float filament =
    0.58 +
    0.26 * sin(vUv.x * 31.4159 + uTime * 2.2) +
    0.16 * cos(vUv.y * 24.0 - uTime * 3.1 + vUv.x * 12.566);
  float limb = 0.45 + 0.55 * pow(1.0 - abs(vNormalV.z), 1.4);
  float lifeFade = smoothstep(0.0, 0.08, uProgress) * (1.0 - smoothstep(0.76, 1.0, uProgress));
  float alpha = capFade * filament * limb * lifeFade * (0.34 + 0.34 * uStrength);
  if (alpha < 0.004) discard;

  vec3 hotCore = vec3(1.0, 0.86, 0.62);
  vec3 shockFront = vec3(0.42, 0.82, 1.0);
  vec3 col = mix(hotCore, shockFront, smoothstep(0.15, 0.88, uProgress));
  gl_FragColor = vec4(col * (1.15 + 0.4 * uStrength), clamp(alpha, 0.0, 0.85));
}
`

const CME_DURATION_S = 9.0
const LOCAL_PLUS_Y = new THREE.Vector3(0, 1, 0)

/**
 * 3D expanding Coronal Mass Ejection (CME) magnetic shock shell propagating
 * from the Sun toward Earth and triggering a transient auroral intensification
 * as the plasma front sweeps past 1 AU.
 */
export function createSolarCmeWave(): SolarCmeWaveRuntime {
  const group = new THREE.Group()
  group.name = 'solar-cme-wave'
  group.visible = false

  // Front-facing spherical cap (phiLength = 2pi, thetaStart = 0..0.92 rad around +Y axis)
  const capGeo = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, 0.92)
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uStrength: { value: 0.75 },
    },
    vertexShader: CME_VERT,
    fragmentShader: CME_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const shell = new THREE.Mesh(capGeo, mat)
  shell.name = 'solar-cme-shock-shell'
  shell.frustumCulled = false
  group.add(shell)

  let active = false
  let progress = 0
  let strength = 0.75
  const dir = new THREE.Vector3()
  const quat = new THREE.Quaternion()

  return {
    group,
    trigger(nextStrength = 0.8) {
      active = true
      progress = 0
      strength = Math.max(0.25, Math.min(1.0, nextStrength))
      group.visible = true
      mat.uniforms.uStrength.value = strength
      mat.uniforms.uProgress.value = 0
    },
    isActive() {
      return active
    },
    update(dtS, timeS, sunPos, earthPos, sunRadius, reducedMotion) {
      if (!active) return 0
      const step = reducedMotion ? 0.04 : Math.max(0, Math.min(0.15, dtS)) / CME_DURATION_S
      progress += step
      if (progress >= 1.0) {
        active = false
        group.visible = false
        return 0
      }

      dir.copy(earthPos).sub(sunPos)
      const sunEarthDist = dir.length()
      if (sunEarthDist < 1e-3) return 0
      dir.divideScalar(sunEarthDist)

      // Expand from solar corona past Earth (1.18 AU scene span)
      const radius = sunRadius * 1.15 + progress * (sunEarthDist * 1.18 - sunRadius * 1.15)
      group.position.copy(sunPos)
      quat.setFromUnitVectors(LOCAL_PLUS_Y, dir)
      group.quaternion.copy(quat)
      shell.scale.setScalar(radius)

      mat.uniforms.uTime.value = reducedMotion ? 0 : timeS
      mat.uniforms.uProgress.value = progress

      // Return peak geomagnetic impact boost as the shock crosses Earth (progress ~0.78..0.96)
      const distFromImpact = Math.abs(progress - 0.84)
      return distFromImpact < 0.14 ? (1 - distFromImpact / 0.14) * strength : 0
    },
  }
}
