import * as THREE from 'three'

export interface SunOccluder {
  center: THREE.Vector3
  radius: number
}

export interface SunEffectsRuntime {
  prominenceGroup: THREE.Group
  coronaBillboard: THREE.Mesh
  flareGroup: THREE.Group
  setSolarActivity: (activity: number) => void
  update: (
    timeS: number,
    camera: THREE.PerspectiveCamera,
    sunWorldPos: THREE.Vector3,
    occluders: readonly SunOccluder[],
    theme: 'dark' | 'light',
    reducedMotion: boolean,
  ) => void
}

/**
 * Physical G2V (5,772 K AM0) solar photosphere chromaticity in linear sRGB.
 * Seen from space without atmospheric Rayleigh scattering, sunlight is pure white.
 */
export const SOLAR_AM0_WHITE_RGB: readonly [number, number, number] = [1.0, 0.988, 0.97]

/**
 * Neckel & Labs (1994) wavelength-dependent limb-darkening coefficients for the
 * solar continuum (red, green, blue bands). Blue falls off faster toward the
 * limb than red, giving a pure incandescent white disc with a subtle warm rim.
 */
export const SOLAR_LIMB_DARKENING = {
  u1: [0.46, 0.60, 0.74] as const,
  u2: [0.14, 0.13, 0.12] as const,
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

const PHOTOSPHERE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vLocalDir;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  vUv = uv;
  vLocalDir = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

/**
 * True-colour G2V (5,772 K) solar photosphere shader:
 * - Seamless 3D spherical FBM convection granulation & supergranules (no pole/seam artifacts)
 * - Texture luminance only for large-scale active-region/sunspot contrast (discarding false orange tint)
 * - Neckel & Labs wavelength-dependent limb darkening (white core -> crisp warm ivory limb)
 * - Delicate Balmer H-alpha chromospheric rim at extreme grazing angles (mu < 0.08)
 * - True HDR output (~3.2) feeding AgX tone mapping and selective HDR bloom (> 1.15)
 */
const PHOTOSPHERE_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D uSunMap;
uniform float uTime;
uniform float uIsLight;
uniform float uActivity;
varying vec2 vUv;
varying vec3 vLocalDir;
varying vec3 vNormalW;
varying vec3 vPosW;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), u.x),
      mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x),
      u.y
    ),
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x),
      mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x),
      u.y
    ),
    u.z
  );
}

float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.05 + vec3(11.3, 7.1, 5.7);
    a *= 0.5;
  }
  return s;
}

void main() {
  #include <logdepthbuf_fragment>
  vec3 dir = normalize(vLocalDir);
  float t = uTime * 0.04;

  // Two-scale boiling solar granulation + broader supergranule network in 3D
  float superGran = fbm(dir * 10.5 + vec3(t * 0.7, -t * 0.5, t * 0.4));
  float gran = fbm(dir * 42.0 + vec3(-t * 1.9, t * 1.4, -t * 1.1) + superGran * 1.2);
  float fine = vnoise(dir * 105.0 + vec3(t * 3.1, t * 2.2, -t * 1.8));

  // Extract structure luminance only from the map so false orange colour never tints the photosphere
  vec2 warpedUv = vec2(
    fract(vUv.x + (superGran - 0.5) * 0.014),
    clamp(vUv.y + (gran - 0.5) * 0.012, 0.002, 0.998)
  );
  float mapLum = dot(texture2D(uSunMap, warpedUv).rgb, vec3(0.299, 0.587, 0.114));
  // Smooth out map pole pinching and longitude seam
  float poleFade = smoothstep(0.75, 0.96, abs(dir.z));
  float seamFade = 1.0 - smoothstep(0.0, 0.04, min(vUv.x, 1.0 - vUv.x));
  float structure = mix(mapLum, 0.52 + (superGran - 0.5) * 0.4, max(poleFade * 0.85, seamFade));

  // Active-belt sunspots (dark umbra/penumbra) and bright magnetic faculae
  // Driven live by GOES X-ray solar activity (0.1 quiet .. 1.0 X-class storm)
  float latBelt = exp(-pow((abs(dir.z) - 0.24) / 0.18, 2.0));
  float spotField = fbm(dir * 6.5 + vec3(2.1, -3.4, 1.7));
  float spotThreshold = mix(0.79, 0.67, clamp(uActivity, 0.0, 1.0));
  float spotMask = smoothstep(spotThreshold, spotThreshold + 0.11, spotField) * latBelt;
  float faculaeMask = smoothstep(spotThreshold - 0.16, spotThreshold, spotField) * (1.0 - spotMask) * latBelt;

  vec3 viewDir = normalize(cameraPosition - vPosW);
  float mu = clamp(dot(normalize(vNormalW), viewDir), 0.0, 1.0);
  float oneMinusMu = 1.0 - mu;

  // Neckel & Labs (1994) wavelength-dependent limb darkening (R, G, B)
  vec3 u1 = vec3(0.46, 0.60, 0.74);
  vec3 u2 = vec3(0.14, 0.13, 0.12);
  vec3 limb = max(vec3(1.0) - u1 * oneMinusMu - u2 * oneMinusMu * oneMinusMu, vec3(0.18, 0.13, 0.09));

  // Base AM0 pure white photosphere modulated by granulation & magnetic faculae
  float granContrast = 0.90 + 0.18 * gran + 0.07 * fine + (structure - 0.5) * 0.14;
  // Faculae brighten preferentially near the solar limb (real white-light observation)
  float faculaeLift = faculaeMask * (0.08 + 0.34 * oneMinusMu) * (0.75 + 0.85 * clamp(uActivity, 0.0, 1.0));

  vec3 whiteCore = vec3(1.0, 0.988, 0.970);
  vec3 spotCol = vec3(0.32, 0.22, 0.15);
  vec3 photosphere = mix(whiteCore * (granContrast + faculaeLift), spotCol, spotMask * 0.78);
  photosphere *= limb;

  // Thin H-alpha / Ca II chromospheric rim only at extreme grazing angle
  float chromoRim = pow(oneMinusMu, 8.5);
  photosphere += vec3(1.0, 0.78, 0.76) * chromoRim * 0.55;

  // True HDR radiance for dark space; toned down slightly in light-space theme
  float hdrExposure = mix(3.25, 1.55, uIsLight);
  gl_FragColor = vec4(photosphere * hdrExposure, 1.0);
}
`

const INNER_CORONA_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

/**
 * Thomson K-corona inner atmospheric envelope: pearlescent silver-white light
 * scattered by free coronal electrons (wavelength-independent scattering).
 */
const INNER_CORONA_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uOpacity;
varying vec3 vNormalW;
varying vec3 vPosW;

void main() {
  #include <logdepthbuf_fragment>
  vec3 v = normalize(cameraPosition - vPosW);
  float rim = max(0.62 - dot(normalize(vNormalW), v), 0.0);
  float intensity = pow(rim, 3.2) * 2.4;
  float shimmer = 0.96 + 0.04 * sin(uTime * 0.45 + vNormalW.z * 5.0);
  vec3 coronaCol = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.99, 0.98), clamp(rim * 1.8, 0.0, 1.0));
  gl_FragColor = vec4(coronaCol * intensity * shimmer * uOpacity, clamp(intensity * uOpacity, 0.0, 1.0));
}
`

const CORONA_BILLBOARD_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`

/**
 * Outer Thomson K-corona billboard with radial helmet streamers and fine polar
 * plumes. Pure pearlescent white with faint icy-blue outer scattering — never yellow.
 */
const CORONA_BILLBOARD_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uOpacity;
uniform float uFarFade;
uniform float uActivity;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  #include <logdepthbuf_fragment>
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r >= 1.0) discard;

  vec2 dir = p / max(r, 1e-4);
  float t = uTime * 0.055;
  // Seamless azimuthal streamer rays (helmet streamers + delicate polar plumes)
  float s1 = vnoise2(dir * 3.6 + vec2(t, -t * 0.55));
  float s2 = vnoise2(dir * 9.2 + vec2(-t * 1.1, t * 0.75));
  float s3 = vnoise2(dir * 20.0 + vec2(t * 0.4, t * 0.9));
  float streamers = 0.68 + 0.36 * s1 + 0.24 * s2 + 0.14 * s3;

  // Slightly broader equatorial helmet-streamer envelope
  float eqWeight = 0.82 + 0.28 * pow(abs(dir.x), 1.4);
  float edgeFade = smoothstep(1.0, 0.52, r);

  float activityBoost = 0.88 + 0.42 * clamp(uActivity, 0.0, 1.0);
  float innerGlow = exp(-r * 9.5) * 1.45;
  float midCorona = exp(-r * 4.2) * 0.42 * streamers * eqWeight * activityBoost;
  float outerVeil = exp(-r * 1.9) * 0.10 * streamers * uFarFade * activityBoost;

  float energy = (innerGlow + midCorona + outerVeil) * edgeFade * uOpacity;
  if (energy < 0.002) discard;

  vec3 innerWhite = vec3(1.0, 0.992, 0.982);
  vec3 midPearl = vec3(0.91, 0.955, 1.0);
  vec3 outerIce = vec3(0.74, 0.85, 1.0);

  vec3 col = mix(midPearl, innerWhite, exp(-r * 5.8));
  col = mix(outerIce, col, exp(-r * 2.2));
  gl_FragColor = vec4(col * energy, clamp(energy, 0.0, 1.0));
}
`

const PROMINENCE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`

/**
 * Solar magnetic prominences glowing in Balmer H-alpha (656.3 nm):
 * ruby-rose plasma arches with an incandescent white-pink spine.
 */
const PROMINENCE_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  #include <logdepthbuf_fragment>
  float arch = sin(vUv.x * 3.14159265);
  float coreProfile = sin(vUv.y * 3.14159265);
  float flow = 0.58 + 0.42 * sin(vUv.x * 16.0 - uTime * 1.4 + uSeed * 6.2831);
  float ripple = 0.74 + 0.26 * cos(vUv.x * 29.0 + uTime * 0.95 - uSeed * 11.0);
  float intensity = pow(max(arch, 0.0), 1.35) * pow(max(coreProfile, 0.0), 1.4) * flow * ripple;
  vec3 hAlphaPink = vec3(0.96, 0.30, 0.40);
  vec3 hotCore = vec3(1.0, 0.88, 0.90);
  vec3 col = mix(hAlphaPink, hotCore, pow(max(coreProfile, 0.0), 2.2) * 0.8 + arch * 0.2);
  float alpha = intensity * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * alpha * 1.45, alpha);
}
`

export function createSunPhotosphereMaterial(sunMapTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunMap: { value: sunMapTex },
      uTime: { value: 0 },
      uIsLight: { value: 0 },
      uActivity: { value: 0.25 },
    },
    vertexShader: PHOTOSPHERE_VERT,
    fragmentShader: PHOTOSPHERE_FRAG,
  })
}

export function createSunInnerCoronaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: INNER_CORONA_VERT,
    fragmentShader: INNER_CORONA_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
  })
}

function makeRadialFlareTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)')
  grad.addColorStop(0.16, 'rgba(244, 249, 255, 0.72)')
  grad.addColorStop(0.42, 'rgba(198, 224, 255, 0.20)')
  grad.addColorStop(1, 'rgba(148, 195, 255, 0.0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeAnamorphicStreakTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const hGrad = ctx.createLinearGradient(0, 32, 512, 32)
  hGrad.addColorStop(0, 'rgba(160, 212, 255, 0.0)')
  hGrad.addColorStop(0.32, 'rgba(205, 232, 255, 0.24)')
  hGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.90)')
  hGrad.addColorStop(0.68, 'rgba(205, 232, 255, 0.24)')
  hGrad.addColorStop(1, 'rgba(160, 212, 255, 0.0)')
  ctx.fillStyle = hGrad
  ctx.fillRect(0, 0, 512, 64)

  ctx.globalCompositeOperation = 'destination-in'
  const vGrad = ctx.createLinearGradient(0, 0, 0, 64)
  vGrad.addColorStop(0, 'rgba(255, 255, 255, 0.0)')
  vGrad.addColorStop(0.40, 'rgba(255, 255, 255, 0.22)')
  vGrad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)')
  vGrad.addColorStop(0.60, 'rgba(255, 255, 255, 0.22)')
  vGrad.addColorStop(1, 'rgba(255, 255, 255, 0.0)')
  ctx.fillStyle = vGrad
  ctx.fillRect(0, 0, 512, 64)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function isSunOccluded(
  camPos: THREE.Vector3,
  rayDir: THREE.Vector3,
  sunDist: number,
  occluders: readonly SunOccluder[],
  relTmp: THREE.Vector3,
): boolean {
  for (const occ of occluders) {
    if (occ.radius <= 0) continue
    relTmp.copy(occ.center).sub(camPos)
    const proj = relTmp.dot(rayDir)
    if (proj <= 0 || proj >= sunDist) continue
    const perpSq = relTmp.lengthSq() - proj * proj
    if (perpSq < occ.radius * occ.radius * 0.96) return true
  }
  return false
}

export function createSunEffects(sunRadius: number): SunEffectsRuntime {
  const prominenceGroup = new THREE.Group()
  prominenceGroup.name = 'sun-prominences'

  const rand = createMulberry32(99173)
  const sharedTime = { value: 0 }
  const sharedOpacity = { value: 0.72 }
  const mats: THREE.ShaderMaterial[] = []

  const archCount = 7
  for (let i = 0; i < archCount; i++) {
    const lon = (i / archCount) * Math.PI * 2 + (rand() - 0.5) * 0.45
    const lat = (rand() - 0.5) * 1.1
    const span = 0.26 + rand() * 0.22
    const tilt = (rand() - 0.5) * 0.7
    const peakScale = 1.14 + rand() * 0.16

    const dir0 = new THREE.Vector3(
      Math.cos(lat) * Math.cos(lon - span * 0.5),
      Math.cos(lat) * Math.sin(lon - span * 0.5),
      Math.sin(lat - tilt * 0.2),
    ).normalize()
    const dir1 = new THREE.Vector3(
      Math.cos(lat) * Math.cos(lon + span * 0.5),
      Math.cos(lat) * Math.sin(lon + span * 0.5),
      Math.sin(lat + tilt * 0.2),
    ).normalize()
    const midDir = dir0.clone().add(dir1).normalize()

    const p0 = dir0.multiplyScalar(sunRadius * 0.98)
    const p3 = dir1.multiplyScalar(sunRadius * 0.98)
    const p1 = p0.clone().lerp(midDir.clone().multiplyScalar(sunRadius * peakScale), 0.72)
    const p2 = p3.clone().lerp(midDir.clone().multiplyScalar(sunRadius * peakScale), 0.72)

    const curve = new THREE.CubicBezierCurve3(p0, p1, p2, p3)
    const geo = new THREE.TubeGeometry(curve, 24, sunRadius * (0.015 + rand() * 0.011), 6, false)
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedTime,
        uSeed: { value: rand() },
        uOpacity: sharedOpacity,
      },
      vertexShader: PROMINENCE_VERT,
      fragmentShader: PROMINENCE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    mats.push(mat)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = `solar-prominence-${i}`
    prominenceGroup.add(mesh)
  }

  // Outer Thomson K-corona billboard (pearlescent white streamers)
  const coronaBillboardMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedTime,
      uOpacity: { value: 1.0 },
      uFarFade: { value: 1.0 },
      uActivity: { value: 0.25 },
    },
    vertexShader: CORONA_BILLBOARD_VERT,
    fragmentShader: CORONA_BILLBOARD_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  })
  const coronaQuadSize = sunRadius * 9.5
  const coronaBillboard = new THREE.Mesh(
    new THREE.PlaneGeometry(coronaQuadSize, coronaQuadSize),
    coronaBillboardMat,
  )
  coronaBillboard.name = 'sun-k-corona-billboard'

  // Occlusion-aware white optical flare
  const flareGroup = new THREE.Group()
  flareGroup.name = 'sun-optical-flare'

  const radialTex = makeRadialFlareTexture()
  const streakTex = makeAnamorphicStreakTexture()

  const coreMat = new THREE.SpriteMaterial({
    map: radialTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  })
  const coreSprite = new THREE.Sprite(coreMat)

  const streakMat = new THREE.SpriteMaterial({
    map: streakTex,
    color: 0xdceeff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  })
  const streakSprite = new THREE.Sprite(streakMat)

  flareGroup.add(coreSprite)
  flareGroup.add(streakSprite)

  const rayDir = new THREE.Vector3()
  const camFwd = new THREE.Vector3()
  const relTmp = new THREE.Vector3()
  let currentFlare = 0

  let solarActivity = 0.25
  const setSolarActivity = (activity: number) => {
    solarActivity = Math.max(0.1, Math.min(1.0, Number.isFinite(activity) ? activity : 0.25))
    coronaBillboardMat.uniforms.uActivity.value = solarActivity
  }

  const update: SunEffectsRuntime['update'] = (
    timeS,
    camera,
    sunWorldPos,
    occluders,
    theme,
    reducedMotion,
  ) => {
    sharedTime.value = reducedMotion ? 0 : timeS
    const isDark = theme === 'dark'
    sharedOpacity.value = (isDark ? 0.68 : 0.22) * (0.85 + 0.45 * solarActivity)

    // Orient K-corona billboard toward the camera at the Sun's world position
    coronaBillboard.position.copy(sunWorldPos)
    coronaBillboard.quaternion.copy(camera.quaternion)
    coronaBillboard.visible = isDark

    flareGroup.position.copy(sunWorldPos)
    rayDir.copy(sunWorldPos).sub(camera.position)
    const sunDist = rayDir.length()
    if (sunDist < 1e-3) {
      flareGroup.visible = false
      coronaBillboard.visible = false
      return
    }

    const farField = Math.max(0, Math.min(1, (sunDist / sunRadius - 2.2) / 6.0))
    coronaBillboardMat.uniforms.uFarFade.value = 0.42 + farField * 0.58
    coronaBillboardMat.uniforms.uOpacity.value = isDark ? 1.0 : 0.0

    if (!isDark || !radialTex || !streakTex) {
      flareGroup.visible = false
      return
    }

    rayDir.divideScalar(sunDist)
    camera.getWorldDirection(camFwd)
    const align = rayDir.dot(camFwd)

    const occluded =
      align <= 0.1 || isSunOccluded(camera.position, rayDir, sunDist, occluders, relTmp)
    const distFade = Math.max(0, Math.min(1, (sunDist - sunRadius * 4.5) / (sunRadius * 10)))
    const targetFlare = occluded
      ? 0
      : Math.pow(Math.max(0, (align - 0.1) / 0.9), 0.7) * distFade
    currentFlare += (targetFlare - currentFlare) * (reducedMotion ? 1 : 0.16)

    if (currentFlare < 0.01) {
      flareGroup.visible = false
      return
    }

    flareGroup.visible = true
    const size = Math.max(sunRadius * 4.5, sunDist * 0.15)
    coreSprite.scale.set(size, size, 1)
    streakSprite.scale.set(size * 2.6, size * 0.24, 1)
    coreMat.opacity = currentFlare * 0.45
    streakMat.opacity = currentFlare * 0.36
  }

  return { prominenceGroup, coronaBillboard, flareGroup, setSolarActivity, update }
}
