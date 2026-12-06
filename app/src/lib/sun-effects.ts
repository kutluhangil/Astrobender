import * as THREE from 'three'

export interface SunOccluder {
  center: THREE.Vector3
  radius: number
}

export interface SunEffectsRuntime {
  prominenceGroup: THREE.Group
  flareGroup: THREE.Group
  update: (
    timeS: number,
    camera: THREE.PerspectiveCamera,
    sunWorldPos: THREE.Vector3,
    occluders: readonly SunOccluder[],
    theme: 'dark' | 'light',
    reducedMotion: boolean,
  ) => void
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

const PROMINENCE_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  #include <logdepthbuf_fragment>
  // Smooth fade at both footpoints embedded in the solar photosphere
  float arch = sin(vUv.x * 3.14159265);
  float coreProfile = sin(vUv.y * 3.14159265);
  float flow = 0.55 + 0.45 * sin(vUv.x * 16.0 - uTime * 1.8 + uSeed * 6.2831);
  float ripple = 0.72 + 0.28 * cos(vUv.x * 29.0 + uTime * 1.15 - uSeed * 11.0);
  float intensity = pow(max(arch, 0.0), 1.35) * pow(max(coreProfile, 0.0), 1.4) * flow * ripple;
  vec3 col = mix(vec3(0.95, 0.34, 0.06), vec3(1.0, 0.78, 0.32), arch * 0.85);
  float alpha = intensity * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * alpha * 1.35, alpha);
}
`

function makeRadialFlareTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255, 250, 235, 1.0)')
  grad.addColorStop(0.18, 'rgba(255, 215, 145, 0.72)')
  grad.addColorStop(0.45, 'rgba(255, 165, 70, 0.22)')
  grad.addColorStop(1, 'rgba(255, 120, 30, 0.0)')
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
  hGrad.addColorStop(0, 'rgba(130, 210, 255, 0.0)')
  hGrad.addColorStop(0.32, 'rgba(180, 225, 255, 0.28)')
  hGrad.addColorStop(0.5, 'rgba(255, 240, 200, 0.85)')
  hGrad.addColorStop(0.68, 'rgba(180, 225, 255, 0.28)')
  hGrad.addColorStop(1, 'rgba(130, 210, 255, 0.0)')
  ctx.fillStyle = hGrad
  ctx.fillRect(0, 0, 512, 64)

  // Soft vertical falloff so the streak is razor-thin in the middle
  ctx.globalCompositeOperation = 'destination-in'
  const vGrad = ctx.createLinearGradient(0, 0, 0, 64)
  vGrad.addColorStop(0, 'rgba(255, 255, 255, 0.0)')
  vGrad.addColorStop(0.38, 'rgba(255, 255, 255, 0.25)')
  vGrad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)')
  vGrad.addColorStop(0.62, 'rgba(255, 255, 255, 0.25)')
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
  const sharedOpacity = { value: 0.78 }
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
    const geo = new THREE.TubeGeometry(curve, 24, sunRadius * (0.016 + rand() * 0.012), 6, false)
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

  // Occlusion-aware optical flare
  const flareGroup = new THREE.Group()
  flareGroup.name = 'sun-optical-flare'

  const radialTex = makeRadialFlareTexture()
  const streakTex = makeAnamorphicStreakTexture()

  const coreMat = new THREE.SpriteMaterial({
    map: radialTex,
    color: 0xffdfaa,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
  })
  const coreSprite = new THREE.Sprite(coreMat)

  const streakMat = new THREE.SpriteMaterial({
    map: streakTex,
    color: 0xcbe8ff,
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
    sharedOpacity.value = isDark ? 0.78 : 0.25

    flareGroup.position.copy(sunWorldPos)
    if (!isDark || !radialTex || !streakTex) {
      flareGroup.visible = false
      return
    }

    rayDir.copy(sunWorldPos).sub(camera.position)
    const sunDist = rayDir.length()
    if (sunDist < 1e-3) {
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
    const size = Math.max(sunRadius * 4.5, sunDist * 0.16)
    coreSprite.scale.set(size, size, 1)
    streakSprite.scale.set(size * 2.5, size * 0.28, 1)
    coreMat.opacity = currentFlare * 0.42
    streakMat.opacity = currentFlare * 0.34
  }

  return { prominenceGroup, flareGroup, update }
}
