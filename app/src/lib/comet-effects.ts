import * as THREE from 'three'
import { COMET_MARKER_RADIUS, type CometDefinition } from './comets.ts'

export interface CometTailActivity {
  /** Normalized outgassing activity driven by heliocentric distance (0.15..2.4). */
  activity: number
  /** Ion plasma tail length in scene units. */
  ionLength: number
  /** Broader curved dust tail length in scene units. */
  dustLength: number
  /** Coma halo diameter in scene units. */
  comaScale: number
}

/**
 * Computes physical distance-dependent comet outgassing geometry:
 * sublimation surges sharply inside ~3 AU (~r^-1.35), producing a vivid
 * anti-solar CO+ ion tail and a shorter, broader silicate dust tail.
 */
export function computeCometActivity(heliocentricAu: number): CometTailActivity {
  const r = Math.max(0.22, Number.isFinite(heliocentricAu) ? heliocentricAu : 5.0)
  const raw = Math.pow(1.45 / r, 1.35)
  const activity = Math.max(0.14, Math.min(2.35, raw))
  return {
    activity,
    ionLength: 0.75 + activity * 3.1,
    dustLength: 0.55 + activity * 2.15,
    comaScale: COMET_MARKER_RADIUS * (5.2 + activity * 5.6),
  }
}

export interface CometVisualRuntime {
  group: THREE.Group
  nucleus: THREE.Mesh
  coma: THREE.Mesh
  ionTail: THREE.Mesh
  dustTail: THREE.Mesh
  update: (options: {
    worldPos: THREE.Vector3
    sunPos: THREE.Vector3
    velocityDir: THREE.Vector3 | null
    heliocentricAu: number
    timeS: number
    reducedMotion: boolean
  }) => void
}

const COMA_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  // Camera-facing billboard around the comet nucleus origin.
  vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec2 offset = (uv - 0.5) * 2.0;
  float scaleX = length(vec3(modelMatrix[0].xyz));
  mvCenter.xy += offset * scaleX;
  gl_Position = projectionMatrix * mvCenter;
  #include <logdepthbuf_vertex>
}
`

const COMA_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uActivity;
varying vec2 vUv;

void main() {
  #include <logdepthbuf_fragment>
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float core = exp(-r * r * 14.0);
  float innerComa = exp(-r * r * 4.2) * 0.55;
  float outerComa = exp(-r * 2.6) * (1.0 - smoothstep(0.65, 1.0, r)) * 0.25;
  float intensity = (core + innerComa + outerComa) * clamp(0.45 + uActivity * 0.55, 0.35, 1.45);
  vec3 col = mix(vec3(0.42, 0.80, 1.0), vec3(0.95, 0.99, 1.0), clamp(core * 1.15, 0.0, 1.0));
  gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
}
`

const TAIL_VERT = /* glsl */ `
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

const ION_TAIL_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uActivity;
varying vec2 vUv;
varying vec3 vNormalV;

void main() {
  #include <logdepthbuf_fragment>
  // vUv.y = 0 at nucleus tip, 1 at far anti-solar end.
  float along = vUv.y;
  float fadeStart = smoothstep(0.0, 0.08, along);
  float fadeEnd = pow(max(0.0, 1.0 - along), 1.65);
  float edgeSoft = pow(abs(vNormalV.z), 1.15);

  // Delicate magnetized plasma streamers swept outward by the solar wind.
  float rays = 0.72 + 0.28 * sin(vUv.x * 37.699 + along * 5.0 - uTime * 1.35)
             * cos(vUv.x * 18.849 - along * 8.0 + uTime * 0.85);

  float alpha = fadeStart * fadeEnd * edgeSoft * rays * clamp(0.18 + uActivity * 0.38, 0.14, 0.78);
  if (alpha < 0.003) discard;
  vec3 col = mix(vec3(0.68, 0.92, 1.0), vec3(0.22, 0.56, 0.98), smoothstep(0.05, 0.72, along));
  gl_FragColor = vec4(col * (0.9 + 0.45 * (1.0 - along)), alpha);
}
`

const DUST_TAIL_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uActivity;
varying vec2 vUv;
varying vec3 vNormalV;

void main() {
  #include <logdepthbuf_fragment>
  float along = vUv.y;
  float fadeStart = smoothstep(0.0, 0.10, along);
  float fadeEnd = pow(max(0.0, 1.0 - along), 1.9);
  float edgeSoft = pow(abs(vNormalV.z), 1.35);

  // Warm sunlit micron silicate grains fanning softly behind the orbital path.
  float alpha = fadeStart * fadeEnd * edgeSoft * clamp(0.14 + uActivity * 0.28, 0.10, 0.56);
  if (alpha < 0.003) discard;
  vec3 col = mix(vec3(1.0, 0.96, 0.88), vec3(0.88, 0.76, 0.58), smoothstep(0.08, 0.85, along));
  gl_FragColor = vec4(col * (0.78 + 0.32 * (1.0 - along)), alpha);
}
`

/**
 * Builds an open tapered cone along local +Z starting at z = 0 (apex at the
 * comet nucleus) and expanding out to z = 1, with UV.y running 0 -> 1 along +Z.
 */
function createTailConeGeometry(startRadius: number, endRadius: number, radialSegments = 20): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(endRadius, startRadius, 1, radialSegments, 1, true)
  // CylinderGeometry runs along Y from -0.5 to +0.5; rotate to +Z and shift to 0..1.
  geo.rotateX(Math.PI / 2)
  geo.translate(0, 0, 0.5)
  return geo
}

const LOCAL_PLUS_Z = new THREE.Vector3(0, 0, 1)

/**
 * Builds a physical comet visual node (nucleus marker + solar-distance-scaled
 * coma halo + anti-solar blue ion tail + trailing warm dust tail).
 */
export function createCometVisual(comet: CometDefinition): CometVisualRuntime {
  const group = new THREE.Group()
  group.name = 'marker'
  group.userData.comet = comet

  const nucleus = new THREE.Mesh(
    new THREE.SphereGeometry(COMET_MARKER_RADIUS, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xe6f8ff }),
  )
  nucleus.name = 'nucleus'
  group.add(nucleus)

  const comaMat = new THREE.ShaderMaterial({
    uniforms: {
      uActivity: { value: 1.0 },
    },
    vertexShader: COMA_VERT,
    fragmentShader: COMA_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const coma = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), comaMat)
  coma.name = 'coma'
  coma.frustumCulled = false
  group.add(coma)

  const ionMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uActivity: { value: 1.0 },
    },
    vertexShader: TAIL_VERT,
    fragmentShader: ION_TAIL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const ionTail = new THREE.Mesh(createTailConeGeometry(COMET_MARKER_RADIUS * 0.75, 0.14), ionMat)
  ionTail.name = 'ion-tail'
  ionTail.frustumCulled = false
  group.add(ionTail)

  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uActivity: { value: 1.0 },
    },
    vertexShader: TAIL_VERT,
    fragmentShader: DUST_TAIL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const dustTail = new THREE.Mesh(createTailConeGeometry(COMET_MARKER_RADIUS * 0.9, 0.34), dustMat)
  dustTail.name = 'dust-tail'
  dustTail.frustumCulled = false
  group.add(dustTail)

  const antiSun = new THREE.Vector3()
  const dustDir = new THREE.Vector3()
  const tmpQuat = new THREE.Quaternion()

  return {
    group,
    nucleus,
    coma,
    ionTail,
    dustTail,
    update({ worldPos, sunPos, velocityDir, heliocentricAu, timeS, reducedMotion }) {
      group.position.copy(worldPos)
      const { activity, ionLength, dustLength, comaScale } = computeCometActivity(heliocentricAu)

      comaMat.uniforms.uActivity.value = activity
      coma.scale.setScalar(comaScale)

      antiSun.copy(worldPos).sub(sunPos)
      if (antiSun.lengthSq() > 1e-8) {
        antiSun.normalize()
      } else {
        antiSun.set(0, 0, 1)
      }

      // Ion (plasma) tail points strictly anti-solar under solar wind pressure.
      tmpQuat.setFromUnitVectors(LOCAL_PLUS_Z, antiSun)
      ionTail.quaternion.copy(tmpQuat)
      ionTail.scale.set(1, 1, ionLength)
      ionMat.uniforms.uActivity.value = activity
      ionMat.uniforms.uTime.value = reducedMotion ? 0 : timeS

      // Dust tail lags behind the comet's orbital velocity vector while still pushed outward.
      dustDir.copy(antiSun)
      if (velocityDir && velocityDir.lengthSq() > 1e-8) {
        dustDir.addScaledVector(velocityDir, -0.46)
        if (dustDir.lengthSq() > 1e-8) dustDir.normalize()
        else dustDir.copy(antiSun)
      }
      tmpQuat.setFromUnitVectors(LOCAL_PLUS_Z, dustDir)
      dustTail.quaternion.copy(tmpQuat)
      dustTail.scale.set(1, 1, dustLength)
      dustMat.uniforms.uActivity.value = activity
    },
  }
}
