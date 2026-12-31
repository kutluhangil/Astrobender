import * as THREE from 'three'

export interface IoVolcanicCenter {
  id: string
  name: string
  nameTr: string
  /** Planetographic latitude in degrees (-90..90). */
  latDeg: number
  /** East-positive longitude in degrees (-180..180). */
  lonDeg: number
  /** Plume height in multiples of Io's radius (0 for lava caldera without tall umbrella plume). */
  plumeHeightRatio: number
  /** Relative thermal brightness at night (0.4..1.0). */
  thermalIntensity: number
}

/**
 * Active volcanic centers observed by NASA Voyager, Galileo, New Horizons, and Juno.
 * Coordinates converted from USGS IAU west-positive longitudes to Astrobender's
 * east-positive (-180..180) frame.
 */
export const IO_VOLCANIC_CENTERS: readonly IoVolcanicCenter[] = [
  {
    id: 'loki-patera',
    name: 'Loki Patera',
    nameTr: 'Loki Patera',
    latDeg: 13.0,
    lonDeg: 51.2,
    plumeHeightRatio: 0.0,
    thermalIntensity: 1.0,
  },
  {
    id: 'pele',
    name: 'Pele',
    nameTr: 'Pele',
    latDeg: -18.7,
    lonDeg: 104.7,
    plumeHeightRatio: 0.22,
    thermalIntensity: 0.92,
  },
  {
    id: 'tvashtar',
    name: 'Tvashtar Paterae',
    nameTr: 'Tvashtar Paterae',
    latDeg: 62.8,
    lonDeg: -123.5,
    plumeHeightRatio: 0.28,
    thermalIntensity: 0.88,
  },
  {
    id: 'prometheus',
    name: 'Prometheus',
    nameTr: 'Prometheus',
    latDeg: -1.5,
    lonDeg: -153.9,
    plumeHeightRatio: 0.14,
    thermalIntensity: 0.72,
  },
]

export const IO_PLUME_PARTICLES_PER_VENT = 72
/** Jupiter's magnetic dipole is tilted ~9.6° relative to its rotational axis. */
export const JUPITER_MAGNETIC_TILT_RAD = (9.6 * Math.PI) / 180

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function latLonUnit(latDeg: number, lonDeg: number): THREE.Vector3 {
  const lat = (latDeg * Math.PI) / 180
  const lon = (lonDeg * Math.PI) / 180
  return new THREE.Vector3(
    Math.cos(lat) * Math.cos(lon),
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
  )
}

export interface IoVolcanismRuntime {
  group: THREE.Group
  update: (
    timeS: number,
    sunDir: THREE.Vector3,
    inEclipse: number,
    reducedMotion: boolean,
  ) => void
}

const LAVA_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aIntensity;
attribute float aSize;
uniform float uPixelRatio;
uniform float uRadius;
varying float vIntensity;
varying vec3 vNormalW;

void main() {
  vIntensity = aIntensity;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normalize(position));
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.05);
  gl_PointSize = clamp(aSize * uPixelRatio * (uRadius * 16.0 / dist), 1.5, 16.0);
  #include <logdepthbuf_vertex>
}
`

/**
 * Incandescent silicate lava calderas (~1,600 K): subtle on Io's bright sunlit
 * hemisphere, glowing vivid orange-amber on the night side and during Jovian eclipses.
 */
const LAVA_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;
uniform float uTime;
uniform float uEclipse;
varying float vIntensity;
varying vec3 vNormalW;

void main() {
  #include <logdepthbuf_fragment>
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  float nightMask = smoothstep(0.20, -0.10, dot(normalize(vNormalW), uSunDir));
  float visibility = max(nightMask, uEclipse * 0.92);
  if (visibility < 0.02) discard;

  float core = exp(-r2 * 44.0);
  float glow = exp(-r2 * 10.5) * 0.58;
  float pulse = 0.88 + 0.12 * sin(uTime * 1.9 + vIntensity * 11.0);
  vec3 lavaCol = mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.86, 0.42), clamp(core * 1.25, 0.0, 1.0));
  float energy = (core * 1.45 + glow) * vIntensity * visibility * pulse;
  gl_FragColor = vec4(lavaCol * energy, clamp(energy, 0.0, 1.0));
}
`

const PLUME_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
// aOrigin = vent surface normal, aTangent = ballistic horizontal direction
// aParam = (plumeHeight, spreadRadius, speed, phase01)
attribute vec3 aOrigin;
attribute vec3 aTangent;
attribute vec4 aParam;
uniform float uTime;
uniform float uRadius;
uniform float uPixelRatio;
varying float vAge;
varying vec3 vPosW;
varying vec3 vNormalW;

void main() {
  float age = fract(aParam.w + uTime * aParam.z);
  vAge = age;
  // Ballistic umbrella arc in vacuum: rises rapidly to apex at age = 0.5, falls back to surface.
  float h = 4.0 * age * (1.0 - age) * aParam.x;
  float spread = pow(age, 0.82) * aParam.y;
  vec3 localPos = aOrigin * (uRadius * 1.005 + h) + aTangent * spread;
  vec4 wp = modelMatrix * vec4(localPos, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * aOrigin);
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.04);
  float px = uPixelRatio * (uRadius * 18.0 / dist) * (0.6 + 0.8 * age);
  gl_PointSize = clamp(px, 0.8, 8.0);
  #include <logdepthbuf_vertex>
}
`

const PLUME_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;
varying float vAge;
varying vec3 vPosW;
varying vec3 vNormalW;

void main() {
  #include <logdepthbuf_fragment>
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;
  float soft = exp(-r2 * 18.0);
  float life = smoothstep(0.0, 0.14, vAge) * smoothstep(1.0, 0.72, vAge);

  vec3 viewDir = normalize(cameraPosition - vPosW);
  float forwardScatter = pow(max(dot(viewDir, -uSunDir), 0.0), 3.0);
  float sunLit = smoothstep(-0.22, 0.28, dot(normalize(vNormalW), uSunDir));
  float alpha = soft * life * (0.16 + 0.34 * sunLit + 0.38 * forwardScatter);
  if (alpha < 0.005) discard;

  // Blue-white SO2 frost canopy with warm amber vent core
  vec3 canopyCol = mix(vec3(0.55, 0.74, 1.0), vec3(1.0, 0.94, 0.80), smoothstep(0.45, 0.0, vAge));
  gl_FragColor = vec4(canopyCol * (0.7 + 0.65 * forwardScatter), alpha);
}
`

/**
 * Builds Io's night-side incandescent lava calderas and ballistic SO2 umbrella
 * plumes (Pele, Tvashtar, Prometheus), attached as a child of Io's mesh.
 */
export function createIoVolcanism(ioRadius: number, pixelRatio = 1): IoVolcanismRuntime {
  const group = new THREE.Group()
  group.name = 'io-volcanism'

  const sharedTime = { value: 0 }
  const sharedSun = { value: new THREE.Vector3(1, 0, 0) }
  const sharedEclipse = { value: 0 }

  // 1. Night-side thermal lava calderas
  const lavaPositions = new Float32Array(IO_VOLCANIC_CENTERS.length * 3)
  const lavaIntensities = new Float32Array(IO_VOLCANIC_CENTERS.length)
  const lavaSizes = new Float32Array(IO_VOLCANIC_CENTERS.length)

  IO_VOLCANIC_CENTERS.forEach((vent, idx) => {
    const dir = latLonUnit(vent.latDeg, vent.lonDeg)
    lavaPositions.set(
      [dir.x * ioRadius * 1.012, dir.y * ioRadius * 1.012, dir.z * ioRadius * 1.012],
      idx * 3,
    )
    lavaIntensities[idx] = vent.thermalIntensity
    lavaSizes[idx] = 2.0 + vent.thermalIntensity * 2.2
  })

  const lavaGeo = new THREE.BufferGeometry()
  lavaGeo.setAttribute('position', new THREE.BufferAttribute(lavaPositions, 3))
  lavaGeo.setAttribute('aIntensity', new THREE.BufferAttribute(lavaIntensities, 1))
  lavaGeo.setAttribute('aSize', new THREE.BufferAttribute(lavaSizes, 1))

  const lavaMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: sharedSun,
      uTime: sharedTime,
      uEclipse: sharedEclipse,
      uRadius: { value: ioRadius },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: LAVA_VERT,
    fragmentShader: LAVA_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const lavaPoints = new THREE.Points(lavaGeo, lavaMat)
  lavaPoints.name = 'io-lava-calderas'
  group.add(lavaPoints)

  // 2. Ballistic umbrella plumes (Tvashtar, Pele, Prometheus)
  const plumeVents = IO_VOLCANIC_CENTERS.filter((v) => v.plumeHeightRatio > 0)
  const totalParticles = plumeVents.length * IO_PLUME_PARTICLES_PER_VENT
  const origins = new Float32Array(totalParticles * 3)
  const tangents = new Float32Array(totalParticles * 3)
  const params = new Float32Array(totalParticles * 4)
  const dummyPos = new Float32Array(totalParticles * 3)

  const rand = createMulberry32(771531)
  const upRef = new THREE.Vector3(0, 0, 1)
  const altRef = new THREE.Vector3(1, 0, 0)
  let cursor = 0

  for (const vent of plumeVents) {
    const normal = latLonUnit(vent.latDeg, vent.lonDeg)
    const ref = Math.abs(normal.z) > 0.92 ? altRef : upRef
    const t1 = new THREE.Vector3().crossVectors(ref, normal).normalize()
    const t2 = new THREE.Vector3().crossVectors(normal, t1).normalize()

    for (let i = 0; i < IO_PLUME_PARTICLES_PER_VENT; i++) {
      const az = rand() * Math.PI * 2
      const dir = t1
        .clone()
        .multiplyScalar(Math.cos(az))
        .addScaledVector(t2, Math.sin(az))
        .normalize()
      const h = ioRadius * vent.plumeHeightRatio * (0.78 + rand() * 0.34)
      const spread = h * (0.85 + rand() * 0.65)
      const speed = 0.09 + rand() * 0.08
      const phase = rand()

      origins.set([normal.x, normal.y, normal.z], cursor * 3)
      tangents.set([dir.x, dir.y, dir.z], cursor * 3)
      params.set([h, spread, speed, phase], cursor * 4)
      dummyPos.set([normal.x * ioRadius, normal.y * ioRadius, normal.z * ioRadius], cursor * 3)
      cursor++
    }
  }

  const plumeGeo = new THREE.BufferGeometry()
  plumeGeo.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3))
  plumeGeo.setAttribute('aOrigin', new THREE.BufferAttribute(origins, 3))
  plumeGeo.setAttribute('aTangent', new THREE.BufferAttribute(tangents, 3))
  plumeGeo.setAttribute('aParam', new THREE.BufferAttribute(params, 4))

  const plumeMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: sharedSun,
      uTime: sharedTime,
      uRadius: { value: ioRadius },
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: PLUME_VERT,
    fragmentShader: PLUME_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const plumes = new THREE.Points(plumeGeo, plumeMat)
  plumes.name = 'io-umbrella-plumes'
  plumes.frustumCulled = false
  group.add(plumes)

  return {
    group,
    update(timeS, sunDir, inEclipse, reducedMotion) {
      sharedSun.value.copy(sunDir)
      sharedTime.value = reducedMotion ? 0 : timeS
      sharedEclipse.value = Math.max(0, Math.min(1, inEclipse))
    },
  }
}

export interface IoPlasmaTorusRuntime {
  mesh: THREE.Mesh
  update: (
    timeS: number,
    cameraDistance: number,
    theme: 'dark' | 'light',
    reducedMotion: boolean,
    enabled?: boolean,
  ) => void
}

const TORUS_VERT = /* glsl */ `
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

/**
 * Volumetric ionized sulfur/oxygen plasma torus along Io's orbit around
 * Jupiter's 9.6°-tilted magnetic equator. Fades cleanly to zero at silhouette
 * edges (soft gaseous core, never a hard-edged glass tube) and stays hidden by
 * default until the Magnetosphere & Plasma overlay is enabled.
 */
const TORUS_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  #include <logdepthbuf_fragment>
  if (uOpacity < 0.002) discard;
  vec3 viewDir = normalize(cameraPosition - vPosW);
  // Soft volumetric density: brightest through the plasma tube core, fading to 0 at edges.
  float ndotv = abs(dot(normalize(vNormalW), viewDir));
  float softCore = pow(ndotv, 2.6);
  float innerGlow = pow(ndotv, 5.2) * 0.45;
  float wave1 = 0.72 + 0.28 * sin(vUv.x * 18.8495 - uTime * 0.22 + sin(vUv.y * 6.2831) * 0.8);
  float wave2 = 0.82 + 0.18 * cos(vUv.x * 37.699 + vUv.y * 12.566 - uTime * 0.31);
  float alpha = (softCore + innerGlow) * wave1 * wave2 * uOpacity;
  if (alpha < 0.002) discard;
  vec3 uvViolet = vec3(0.46, 0.30, 0.96);
  vec3 sulfurCyan = vec3(0.32, 0.74, 1.0);
  vec3 col = mix(uvViolet, sulfurCyan, 0.35 + 0.35 * sin(vUv.x * 6.2831 + vUv.y * 3.1415));
  gl_FragColor = vec4(col * (0.85 + 0.35 * innerGlow), alpha);
}
`

export function createIoPlasmaTorus(
  ioOrbitSceneRadius: number,
  jupiterRadius: number,
): IoPlasmaTorusRuntime {
  const tubeRadius = Math.max(jupiterRadius * 0.55, ioOrbitSceneRadius * 0.115)
  const geometry = new THREE.TorusGeometry(ioOrbitSceneRadius, tubeRadius, 24, 112)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
    },
    vertexShader: TORUS_VERT,
    fragmentShader: TORUS_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'jupiter-io-plasma-torus'
  // Tilted to Jupiter's magnetic dipole equator (~9.6° relative to spin equator).
  mesh.rotation.x = JUPITER_MAGNETIC_TILT_RAD
  mesh.visible = false
  mesh.frustumCulled = false

  return {
    mesh,
    update(timeS, cameraDistance, theme, reducedMotion, enabled = false) {
      if (!enabled) {
        material.uniforms.uOpacity.value = 0
        mesh.visible = false
        return
      }
      material.uniforms.uTime.value = reducedMotion ? 0 : timeS
      // Fade gracefully so the UV plasma cloud only appears in the Jovian system.
      const nearFactor =
        1 -
        THREE.MathUtils.smoothstep(
          cameraDistance,
          ioOrbitSceneRadius * 3.5,
          ioOrbitSceneRadius * 9.5,
        )
      const themeScale = theme === 'light' ? 0.35 : 1.0
      material.uniforms.uOpacity.value = nearFactor * 0.14 * themeScale
      mesh.visible = material.uniforms.uOpacity.value > 0.002
    },
  }
}
