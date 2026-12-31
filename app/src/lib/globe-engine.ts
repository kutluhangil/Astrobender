// GlobeEngine: imperative three.js scene for the live satellite globe.
//
// Scene frame = ECI (z = north pole). The Earth mesh rotates by GMST, so ECI
// satellite positions from SGP4 line up with the ground directly.
//
// Satellite motion: the worker supplies TWO exact SGP4 samples per interval
// (p0,v0 @ t0, p1,v1 @ t1) and the vertex shader cubic-Hermite-interpolates
// between them — curved orbits stay correct at any time warp. Interpolation
// is clamped to the sample interval, so satellites can never fly off their
// orbits along straight lines when the worker falls behind.

import * as THREE from 'three'
import * as satellite from 'satellite.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import {
  PLANETS,
  type CelestialBodyId,
  type PlanetDef,
} from './planets'
import {
  getCinematicTourCueIndex,
  getCinematicTourCueWindow,
  TOUR_SEQUENCE,
} from './cinematic-tour'
import {
  J2000_MS,
  compressHeliocentricPosition,
  getBodyEquatorialBasis,
  getGeocentricScenePositions,
  getSatelliteOrbitSceneRadius,
  getSatelliteScenePosition,
  heliocentricPositionAu,
  samplePlanetOrbitScene,
  sampleSatelliteOrbitScene,
  type CartesianPosition,
  type PlanetaryBodyId,
  type SatelliteBodyId,
} from './orbital-mechanics'
import { COMETS, type CometDefinition } from './comets'
import { createCometVisual, type CometVisualRuntime } from './comet-effects'
import { createEnceladusPlume, type EnceladusPlumeRuntime } from './enceladus-plume'
import {
  createIoPlasmaTorus,
  createIoVolcanism,
  type IoPlasmaTorusRuntime,
  type IoVolcanismRuntime,
} from './io-volcanism'
import {
  computeSolarActivityLevel,
  createEarthAuroraCurtains,
  createSolarCmeWave,
  type EarthAuroraRuntime,
  type SolarCmeWaveRuntime,
} from './space-weather-effects'
import {
  createMagnetosphere,
  type MagnetosphereRuntime,
} from './magnetosphere'
import {
  createHeliosphere,
  type HeliosphereRuntime,
} from './heliosphere'
import {
  createInterstellarLayer,
  type InterstellarLayerRuntime,
} from './interstellar-visitors'
import {
  createNearbyStarsSkyLayer,
  type NearbyStarsSkyRuntime,
} from './exoplanet-systems'
import {
  createLightPulseRuntime,
  type LightPulseEndpointId,
  type LightPulseRuntime,
  type LightPulseState,
} from './light-pulse'
import {
  getLagrangePoints,
  getLagrangeScenePosition,
  sampleTrojanCloud,
  type LagrangeScenePoint,
} from './lagrange'
import { getProbeHeliocentricAu, getProbeTrajectoryAu } from './probe-ephemeris'
import { MOON_SCENE_RADIUS, SUN_SCENE_RADIUS } from './scene-scale'
import { DEEP_SPACE_PROBES, type DeepSpaceProbe } from './probes'
import { CONSTELLATIONS } from './constellations'
import { buildStarFieldBuffers, starMagnitude } from './star-catalog'
import { buildDeepFieldStarBuffers } from './deep-field-stars'
import { createDeepSpaceSkyDome, type DeepSpaceSkyDome } from './deep-space-sky'
import {
  createMessierSkyLayer,
  type MessierSkyLayerRuntime,
} from './messier-catalog'
import {
  getSurfaceFeaturesForBody,
  type SurfaceFeature,
} from './surface-features'
import {
  createSurfaceSkyDome,
  type LocalSkyPhase,
  type SurfaceSkyDomeRuntime,
} from './surface-sky'
import { createJupiterRing, type JupiterRingRuntime } from './jupiter-ring'
import {
  createSunEffects,
  createSunInnerCoronaMaterial,
  createSunPhotosphereMaterial,
  type SunEffectsRuntime,
} from './sun-effects'
import {
  GLSL_ECLIPSE_OCCLUSION_FN,
  GLSL_OREN_NAYAR_FN,
  GLSL_SATURN_RING_SHADOW_FN,
  MAX_SURFACE_OCCLUDERS,
  PARENT_PLANETSHINE,
  PLANET_REGOLITH_PROFILES,
  PLANET_RELIEF_STRENGTH,
  PLANET_SUNSET_COLORS,
  PLANET_TRANSIT_CASTERS,
  PLANET_ZONAL_DRIFT_RATES,
  solarAngularRadiusRad,
} from './surface-shading'
import { createSpacecraftModel } from './spacecraft-models'
import {
  createSaturnRing,
  createShadowedBandRing,
  type SaturnRingRuntime,
  type ShadowedBandRingRuntime,
} from './saturn-ring'
import {
  estimateTextureBytes,
  textureLodAction,
  type TextureLodAction,
} from './texture-lod'
import {
  GRAPHICS_QUALITY_PROFILES,
  computeEffectiveDpr,
  type GraphicsQuality,
} from './graphics-quality'
import { LANDING_SITES, findLandingSiteNear, type LandingSite } from './landing-sites'
import { createAsteroidSwarm, type AsteroidSwarm } from './asteroids'
import {
  GIBS_LAYERS,
  buildGibsSnapshotUrl,
  type AuroraPoint,
  type EarthEvent,
  type GibsLayerId,
} from './earth-observatory'
import type { Fireball } from './nasa-feeds'
import { lunarDistances, type CloseApproachHighlight } from './jpl-small-bodies'
import { computeEclipseShadow, sampleEclipseGroundTrack } from './eclipse-shadow'
import { sampleHohmannArcScene } from './interplanetary-transfer'

export { TOUR_SEQUENCE } from './cinematic-tour'

export interface BodyScreenAnchor {
  x: number
  y: number
  radius: number
}

/**
 * Builds the detail-texture state for one body. The texture is fetched on the
 * first request and disposed on release, so a body only costs GPU memory while
 * the camera is near it.
 */
function createTextureLod(options: {
  bodyId: string
  textureUrl: string
  radius: number
  preview: THREE.Texture
  loader: THREE.TextureLoader
  apply: (texture: THREE.Texture) => void
  isDisposed: () => boolean
  /** Anisotropic filtering for the detail texture; the surface default is 8. */
  anisotropy?: number
}): TextureLodRuntime {
  const runtime: TextureLodRuntime = {
    preview: options.preview,
    detail: null,
    loading: false,
    radius: options.radius,
    residentBytes: 0,
    apply: options.apply,
    request: () => {
      if (runtime.detail || runtime.loading) return
      runtime.loading = true
      options.loader.load(
        options.textureUrl,
        (loaded) => {
          runtime.loading = false
          if (options.isDisposed()) {
            loaded.dispose()
            return
          }
          loaded.colorSpace = THREE.SRGBColorSpace
          loaded.anisotropy = options.anisotropy ?? 8
          loaded.minFilter = THREE.LinearMipmapLinearFilter
          loaded.magFilter = THREE.LinearFilter
          runtime.detail = loaded
          runtime.residentBytes = estimateTextureBytes(loaded.image.width, loaded.image.height)
          runtime.apply(loaded)
        },
        undefined,
        () => {
          runtime.loading = false
          throw new Error(
            `Failed to load texture for ${options.bodyId}: ${options.textureUrl}`,
          )
        },
      )
    },
    release: () => {
      if (!runtime.detail) return
      runtime.apply(runtime.preview)
      runtime.detail.dispose()
      runtime.detail = null
      runtime.residentBytes = 0
    },
  }
  return runtime
}

/** How often the texture LOD pass reconsiders every body, in milliseconds. */
const TEXTURE_LOD_INTERVAL_MS = 400

/** Moon radius in Earth radii, the scene's unit for the Earth system. */
const MOON_RADIUS = MOON_SCENE_RADIUS

const EARTH_RADIUS_KM = 6371.0084

const Z_AXIS = new THREE.Vector3(0, 0, 1)

/**
 * Builds the fixed J2000 equatorial orientation quaternion placing a body's
 * local +Z axis along its IAU north pole, paired with the physical spin sign.
 */
function createBodyPoleOrientation(
  bodyId: string,
  fallbackTiltDeg: number,
  fallbackRetrograde: boolean,
  parentId?: string,
): { poleQuat: THREE.Quaternion; spinSign: 1 | -1 } {
  const basis = getBodyEquatorialBasis(bodyId) ?? (parentId ? getBodyEquatorialBasis(parentId) : null)
  if (basis) {
    const xAxis = new THREE.Vector3(basis.xAxis.x, basis.xAxis.y, basis.xAxis.z)
    const yAxis = new THREE.Vector3(basis.yAxis.x, basis.yAxis.y, basis.yAxis.z)
    const zAxis = new THREE.Vector3(basis.zAxis.x, basis.zAxis.y, basis.zAxis.z)
    const mat4 = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis)
    const poleQuat = new THREE.Quaternion().setFromRotationMatrix(mat4)
    const spinSign = getBodyEquatorialBasis(bodyId)
      ? basis.spinSign
      : fallbackRetrograde
        ? -1
        : 1
    return { poleQuat, spinSign }
  }
  const poleQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    fallbackTiltDeg * (Math.PI / 180),
  )
  return { poleQuat, spinSign: fallbackRetrograde ? -1 : 1 }
}

/** Body-local z-up coordinates matching SphereGeometry.rotateX(Math.PI / 2) UV mapping. */
function latLonToBodyLocal(latDeg: number, lonDeg: number, radius: number): THREE.Vector3 {
  const latRad = latDeg * (Math.PI / 180)
  const lonRad = lonDeg * (Math.PI / 180)
  return new THREE.Vector3(
    radius * Math.cos(latRad) * Math.cos(lonRad),
    radius * Math.cos(latRad) * Math.sin(lonRad),
    radius * Math.sin(latRad),
  )
}

const PROBE_TRAJECTORY_COLORS: Record<string, number> = {
  voyager1: 0x38bdf8,
  voyager2: 0x22d3ee,
  jwst: 0x34d399,
  newhorizons: 0xc084fc,
  'europa-clipper': 0xfbbf24,
  juno: 0xfb923c,
  'parker-solar-probe': 0xf97316,
  bepicolombo: 0xf472b6,
  psyche: 0xa78bfa,
  juice: 0x2dd4bf,
  lucy: 0xfacc15,
}

export interface SurfaceObserverState {
  bodyId: CelestialBodyId
  lat: number
  lon: number
  label: string
  sunElevationDeg?: number
  skyPhase?: LocalSkyPhase
  hasAtmosphere?: boolean
}

export interface CupolaObserverState {
  satIndex: number
  norad: number
  label: string
}

export interface ProjectedSurfaceFeature {
  feature: SurfaceFeature
  x: number
  y: number
}

interface ActiveSurfaceView extends SurfaceObserverState {
  azimuth: number
  elevation: number
}

interface ActiveCupolaView extends CupolaObserverState {
  yaw: number
  pitch: number
}

/** Runtime state for a rendered planet or moon */
interface PlanetRuntime {
  def: PlanetDef
  mesh: THREE.Mesh
  mat: THREE.ShaderMaterial
  poleQuat: THREE.Quaternion
  spinSign: 1 | -1
  atmo?: THREE.Mesh
  orbitLine?: THREE.Line
  ring?: THREE.Mesh | THREE.Group
  jupiterRing?: JupiterRingRuntime
  saturnRing?: SaturnRingRuntime
  bandRing?: ShadowedBandRingRuntime
  enceladusPlume?: EnceladusPlumeRuntime
  ioVolcanism?: IoVolcanismRuntime
  ioPlasmaTorus?: IoPlasmaTorusRuntime
  extraCloudsMat?: THREE.ShaderMaterial
  minorMoonPoints?: THREE.Points
  moons: PlanetRuntime[]
  transitCasters: PlanetRuntime[]
  ensureLoaded?: () => void
  /** Detail-texture state, present only for bodies that ship a texture file. */
  lod?: TextureLodRuntime
}

/** One body's detail texture and what the LOD pass needs to decide about it. */
interface TextureLodRuntime {
  /** Procedural stand-in, kept for the session — releasing detail falls back to it. */
  preview: THREE.Texture
  detail: THREE.Texture | null
  loading: boolean
  radius: number
  /** Applies a texture to the body's material. */
  apply: (texture: THREE.Texture) => void
  /** Requests the detail texture; a no-op while one is already in flight. */
  request: () => void
  /** Drops the detail texture and returns the body to its preview. */
  release: () => void
  /** Decoded GPU cost of the resident detail texture, in bytes. */
  residentBytes: number
}

export interface EngineCallbacks {
  getSimTime: () => number // ms epoch (simulated)
  onSelect: (index: number | null) => void
  onHover: (index: number | null, clientX: number, clientY: number) => void
  onContextLost: () => void
  onContextRestored: () => void
  /** reported ~once per second */
  onFps?: (fps: number) => void
  /** Fill `past` (t-P/2..t) and `future` (t..t+P/2) with unit ECI points. */
  orbitProvider: (
    index: number,
    simMs: number,
    past: Float32Array,
    future: Float32Array,
  ) => void
  footprintProvider: (
    index: number,
    simMs: number,
  ) => { x: number; y: number; z: number; ang: number } | null
  onPinSelected?: (pin: { lat: number; lon: number; text: string; landingSite?: LandingSite | null } | null) => void
  onSelectBody?: (bodyId: CelestialBodyId) => void
  onSelectProbe?: (probe: DeepSpaceProbe) => void
  onTargetChanged?: (bodyId: CelestialBodyId) => void
  onSurfaceViewChanged?: (view: SurfaceObserverState | null) => void
  onCupolaViewChanged?: (view: CupolaObserverState | null) => void
  onTourEnded?: () => void
}

interface GroupRuntime {
  points: THREE.Points
  mat: THREE.ShaderMaterial
  offset: number
  count: number
  p0: Float32Array
  v0: Float32Array
  p1: Float32Array
  v1: Float32Array
  sizes: Float32Array
}

const SAT_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
attribute vec3 aV0;
attribute vec3 aP1;
attribute vec3 aV1;
attribute vec3 aColor;
attribute float aSize;
uniform float uS;    // seconds since t0 (CPU float64 -> float32)
uniform float uDur;  // interval duration in seconds
uniform float uScale;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float s = clamp(uS / uDur, 0.0, 1.0);
  float s2 = s * s;
  float s3 = s2 * s;
  float h00 = 2.0 * s3 - 3.0 * s2 + 1.0;
  float h10 = s3 - 2.0 * s2 + s;
  float h01 = -2.0 * s3 + 3.0 * s2;
  float h11 = s3 - s2;
  vec3 p = h00 * position + h10 * uDur * aV0 + h01 * aP1 + h11 * uDur * aV1;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
  float dist = -mv.z;
  // Fade satellite opacity & size smoothly when camera zooms out past Earth orbit (dist > 15.0)
  float distFade = smoothstep(120.0, 15.0, dist);
  vAlpha = clamp(distFade, 0.0, 1.0);
  float ps = aSize * uScale * uPixelRatio * (3.1 / dist) * distFade;
  gl_PointSize = clamp(ps, 0.0, 48.0);
}
`

const SAT_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;
varying float vAlpha;
uniform float uIntensity;
void main() {
#include <logdepthbuf_fragment>
  if (vAlpha < 0.01) discard;
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = smoothstep(0.30, 0.10, d);
  float halo = smoothstep(0.5, 0.12, d) * 0.5;
  vec3 col = vColor * (0.5 + uIntensity * core);
  float alpha = max(halo, core) * vAlpha;
  gl_FragColor = vec4(col, alpha);
}
`

const EARTH_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPoleW;
varying vec3 vPosW;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vPoleW = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

const EARTH_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D uDay;
uniform sampler2D uNight;
uniform sampler2D uSpec;
uniform sampler2D uBump;
uniform sampler2D uCloudsTex;
uniform float uCloudOffset;
uniform vec3 uSunDir;
uniform float uSunAngularRadius;
uniform vec4 uOccluders[${MAX_SURFACE_OCCLUDERS}];
uniform int uOccluderCount;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPoleW;
varying vec3 vPosW;

${GLSL_ECLIPSE_OCCLUSION_FN}

void main() {
#include <logdepthbuf_fragment>
  vec3 baseN = normalize(vNormalW);
  float specMask = texture2D(uSpec, vUv).r;

  // Analytical spherical TBN bump perturbation on +Z-pole Earth sphere:
  // T aligns strictly +u (East), B aligns strictly +v (North), masked off oceans.
  vec3 n = baseN;
  vec3 rawT = cross(normalize(vPoleW), baseN);
  float tLen = length(rawT);
  if (tLen > 0.02) {
    vec3 T = rawT / tLen;
    vec3 B = normalize(cross(baseN, T));
    float du = 0.00045;
    float dv = 0.00090;
    float bEast  = texture2D(uBump, vec2(fract(vUv.x + du), vUv.y)).r;
    float bWest  = texture2D(uBump, vec2(fract(vUv.x - du), vUv.y)).r;
    float bNorth = texture2D(uBump, vec2(vUv.x, clamp(vUv.y + dv, 0.001, 0.999))).r;
    float bSouth = texture2D(uBump, vec2(vUv.x, clamp(vUv.y - dv, 0.001, 0.999))).r;
    float landMask = (1.0 - specMask * 0.92) * smoothstep(0.02, 0.14, tLen);
    float dHdu = clamp((bEast - bWest) * 2.8 * landMask, -0.52, 0.52);
    float dHdv = clamp((bNorth - bSouth) * 2.8 * landMask, -0.52, 0.52);
    n = normalize(baseN - T * dHdu - B * dHdv);
  }

  float sdGeom = dot(baseN, uSunDir);
  float sd = dot(n, uSunDir);
  float dayMix = smoothstep(-0.05, 0.15, sdGeom);
  float eclipseLight = evaluateEclipseSunlight(vPosW, uSunDir, uSunAngularRadius, uOccluders, uOccluderCount);
  float solarVis = mix(0.05, 1.0, eclipseLight);

  // Day & Night textures
  vec3 dayT = texture2D(uDay, vUv).rgb;
  float luma = dot(dayT, vec3(0.299, 0.587, 0.114));
  dayT = clamp(mix(vec3(luma), dayT, 1.22), 0.0, 1.0);
  vec3 nightT = texture2D(uNight, vUv).rgb * 1.15;

  // Soft cloud shadows projected onto land and oceans
  vec2 shadowUv = vec2(fract(vUv.x - uCloudOffset + 0.0022), clamp(vUv.y + 0.0012, 0.0, 1.0));
  float cloudDensity = texture2D(uCloudsTex, shadowUv).r;
  float cloudShadow = 1.0 - smoothstep(0.18, 0.85, cloudDensity) * 0.34 * dayMix;

  float lit = clamp(sd * 1.08, 0.0, 1.0) * smoothstep(-0.08, 0.06, sdGeom) * solarVis;
  vec3 col = dayT * lit * 0.80 * cloudShadow + dayT * 0.02;
  // Subtle warm atmospheric scatter inside solar eclipse penumbra/umbra
  float eclipseTint = (1.0 - eclipseLight) * dayMix;
  col += dayT * vec3(0.16, 0.09, 0.05) * eclipseTint * 0.25;
  col += nightT * (1.0 - dayMix) * 0.85;

  // Specular Ocean Sun Reflection (AM0 pure white sunlight, reddened only at twilight grazing angles)
  vec3 v = normalize(cameraPosition - vPosW);
  vec3 h = normalize(uSunDir + v);
  float specAmount = pow(max(dot(n, h), 0.0), 42.0) * specMask * dayMix * cloudShadow * solarVis;
  float controlledSpec = min(specAmount, 0.35);
  float twilightSpec = exp(-pow((sdGeom - 0.025) / 0.13, 2.0));
  vec3 sunSpecColor = mix(vec3(1.0, 0.99, 0.97), vec3(1.0, 0.72, 0.45), twilightSpec * 0.65) * controlledSpec * 0.48;
  col += sunSpecColor;

  // Rayleigh sunset twilight along terminator + aerial atmosphere limb
  float rim = pow(1.0 - max(dot(baseN, v), 0.0), 3.4);
  float twilight = exp(-pow((sdGeom - 0.025) / 0.13, 2.0)) * solarVis;
  col += vec3(0.95, 0.42, 0.15) * twilight * 0.22 * (0.4 + 0.6 * rim);
  col += vec3(0.20, 0.42, 0.76) * rim * (0.14 + 0.86 * dayMix * solarVis) * 0.42;

  // Soft clamp below HDR bloom threshold (1.15) so bright clouds/oceans stay crisp under AgX without blooming
  gl_FragColor = vec4(min(col, vec3(1.06)), 1.0);
}
`

const ATMO_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
varying vec3 vN;
varying vec3 vWorldN;
void main() {
  vN = normalize(normalMatrix * normal);
  vWorldN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`

const ATMO_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;
varying vec3 vN;
varying vec3 vWorldN;
void main() {
#include <logdepthbuf_fragment>
  float intensity = pow(max(0.60 - dot(normalize(vN), vec3(0.0, 0.0, 1.0)), 0.0), 4.5);
  float sunDot = dot(normalize(vWorldN), uSunDir);
  float sunSide = smoothstep(-0.28, 0.45, sunDot);
  float twilight = exp(-pow((sunDot - 0.02) / 0.18, 2.0));
  vec3 atmoCol = mix(vec3(0.35, 0.65, 1.15), vec3(0.95, 0.48, 0.22), twilight * 0.45);
  gl_FragColor = vec4(atmoCol, 1.0) * intensity * (0.12 + 0.98 * sunSide);
}
`

const CLOUD_VERT = /* glsl */ `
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

const CLOUD_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D uCloudsTex;
uniform vec3 uSunDir;
uniform float uSunAngularRadius;
uniform vec4 uOccluders[${MAX_SURFACE_OCCLUDERS}];
uniform int uOccluderCount;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPosW;

${GLSL_ECLIPSE_OCCLUSION_FN}

void main() {
#include <logdepthbuf_fragment>
  vec3 n = normalize(vNormalW);
  float sd = dot(n, uSunDir);
  float dayMix = smoothstep(-0.08, 0.12, sd);
  float cloudDensity = texture2D(uCloudsTex, vUv).r;
  
  if (cloudDensity < 0.05) discard;

  float eclipseLight = evaluateEclipseSunlight(vPosW, uSunDir, uSunAngularRadius, uOccluders, uOccluderCount);
  float solarVis = mix(0.06, 1.0, eclipseLight);

  float twilight = exp(-pow((sd - 0.01) / 0.13, 2.0)) * solarVis;
  vec3 cloudDay = vec3(0.98, 0.985, 0.995) * (0.32 + 0.68 * clamp(sd, 0.0, 1.0)) * solarVis;
  cloudDay += vec3(0.95, 0.45, 0.18) * twilight * 0.28;
  vec3 cloudNight = vec3(0.04, 0.06, 0.12);
  vec3 col = mix(cloudNight, cloudDay, dayMix);

  float alpha = smoothstep(0.05, 0.85, cloudDensity) * 0.78;
  gl_FragColor = vec4(min(col, vec3(1.06)), alpha);
}
`

/** Star alpha per theme: bright enough to read, below the bloom threshold. */
const DARK_SKY_STAR_OPACITY = 0.96
const LIGHT_SKY_STAR_OPACITY = 0.82

// The sky is drawn as one point per catalogued star, so point size has to vary
// per vertex with the star's magnitude. PointsMaterial only carries a single
// size for the whole cloud, which is why this is a ShaderMaterial.
const STAR_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
attribute float aSize;
attribute float aPhase;
attribute float aSpike;
attribute float aGain;
uniform float uPixelRatio;
uniform float uSizeScale;
uniform float uIsLight;
varying vec3 vColour;
varying float vPhase;
varying float vSpike;
varying float vGain;
void main() {
  vColour = color;
  vPhase = aPhase;
  vSpike = aSpike;
  vGain = aGain;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // No size attenuation: the celestial sphere is a fixed shell around the
  // camera, so a star must not swell as the camera drifts toward it.
  // First-magnitude stars expand slightly in dark mode so optical diffraction
  // spikes taper smoothly to zero inside the sprite quad.
  float darkPx = clamp((aSize * uSizeScale + aSpike * 10.0) * uPixelRatio, 1.0, 44.0);
  float lightPx = aSize * uSizeScale * uPixelRatio;
  gl_PointSize = mix(darkPx, lightPx, step(0.5, uIsLight));
  #include <logdepthbuf_vertex>
}
`

const STAR_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uTint;
uniform float uOpacity;
uniform float uTime;
uniform float uTwinkle;
uniform float uExposure;
uniform float uIsLight;
varying vec3 vColour;
varying float vPhase;
varying float vSpike;
varying float vGain;
void main() {
#include <logdepthbuf_fragment>
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d2 = dot(uv, uv);
  if (d2 > 0.25) discard;
  if (uIsLight > 0.5) {
    float radius = sqrt(d2);
    float edge = 1.0 - smoothstep(0.32, 0.5, radius);
    gl_FragColor = vec4(vColour * uTint, uOpacity * edge);
    return;
  }
  float r = sqrt(d2);
  // Crisp Airy PSF core + delicate optical halo; steady in vacuum (uTwinkle = 0).
  float core = exp(-d2 * 78.0);
  float halo = exp(-d2 * 16.0) * 0.24;
  float outer = exp(-r * 10.0) * 0.06;
  // Delicate 4-axis optical diffraction spikes reserved for brightest 1st-mag stars.
  float spikeH = exp(-abs(uv.y) * 58.0) * exp(-abs(uv.x) * 7.2);
  float spikeV = exp(-abs(uv.x) * 58.0) * exp(-abs(uv.y) * 7.2);
  float spikes = (spikeH + spikeV) * vSpike * 0.42;

  float twinkle = mix(1.0, 0.88 + 0.12 * sin(uTime * (0.9 + vPhase * 1.4) + vPhase * 62.8318), uTwinkle);
  float psf = (core + halo + outer + spikes) * twinkle;
  float energy = psf * vGain * uExposure * uOpacity;
  if (energy < 0.0025) discard;

  // Bright star cores desaturate naturally toward white while outer halo & spikes
  // retain their physical Johnson B-V spectral chromaticity.
  vec3 col = mix(vColour, vec3(1.0), clamp(core * 0.65, 0.0, 0.80)) * uTint;
  gl_FragColor = vec4(col * energy, clamp(energy, 0.0, 1.0));
}
`

const DEEP_STAR_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
attribute float aSize;
attribute float aPhase;
uniform float uPixelRatio;
varying vec3 vColour;
varying float vPhase;
void main() {
  vColour = color;
  vPhase = aPhase;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPixelRatio, 1.0, 6.0);
  #include <logdepthbuf_vertex>
}
`

const DEEP_STAR_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uTwinkle;
uniform float uExposure;
varying vec3 vColour;
varying float vPhase;
void main() {
#include <logdepthbuf_fragment>
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d2 = dot(uv, uv);
  if (d2 > 0.25) discard;
  float core = exp(-d2 * 84.0);
  float halo = exp(-d2 * 22.0) * 0.18;
  float twinkle = mix(1.0, 0.88 + 0.12 * sin(uTime * (0.85 + vPhase * 1.5) + vPhase * 62.8318), uTwinkle);
  vec3 col = mix(vColour, vec3(1.0), core * 0.55);
  float intensity = (core + halo) * twinkle * uExposure * 0.90;
  gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
}
`

const MOON_VERT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPoleW;
varying vec3 vPosW;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vPoleW = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`

const MOON_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D uMoonTex;
uniform sampler2D uMoonBump;
uniform sampler2D uMoonSpec;
uniform vec3 uSunDir;
uniform float uSunAngularRadius;
uniform vec4 uOccluders[${MAX_SURFACE_OCCLUDERS}];
uniform int uOccluderCount;
uniform float uEarthshineGain;
uniform float uTime;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vPoleW;
varying vec3 vPosW;

${GLSL_ECLIPSE_OCCLUSION_FN}
${GLSL_OREN_NAYAR_FN}

void main() {
#include <logdepthbuf_fragment>
  vec3 baseN = normalize(vNormalW);

  // Analytical spherical TBN crater relief on +Z-pole lunar sphere.
  vec3 n = baseN;
  vec3 rawT = cross(normalize(vPoleW), baseN);
  float tLen = length(rawT);
  if (tLen > 0.02) {
    vec3 T = rawT / tLen;
    vec3 B = normalize(cross(baseN, T));
    float du = 0.00045;
    float dv = 0.00090;
    float bEast  = texture2D(uMoonBump, vec2(fract(vUv.x + du), vUv.y)).r;
    float bWest  = texture2D(uMoonBump, vec2(fract(vUv.x - du), vUv.y)).r;
    float bNorth = texture2D(uMoonBump, vec2(vUv.x, clamp(vUv.y + dv, 0.001, 0.999))).r;
    float bSouth = texture2D(uMoonBump, vec2(vUv.x, clamp(vUv.y - dv, 0.001, 0.999))).r;
    float poleFade = smoothstep(0.02, 0.14, tLen);
    float dHdu = clamp((bEast - bWest) * 3.4 * poleFade, -0.60, 0.60);
    float dHdv = clamp((bNorth - bSouth) * 3.4 * poleFade, -0.60, 0.60);
    n = normalize(baseN - T * dHdu - B * dHdv);
  }

  vec3 v = normalize(cameraPosition - vPosW);
  float sdGeom = dot(baseN, uSunDir);
  float dayGeom = smoothstep(-0.06, 0.08, sdGeom);
  float eclipseLight = evaluateEclipseSunlight(vPosW, uSunDir, uSunAngularRadius, uOccluders, uOccluderCount);

  vec3 texCol = texture2D(uMoonTex, vUv).rgb;
  // Physical Oren-Nayar + Lommel-Seeliger porous lunar regolith photometry.
  float regolithDiff = orenNayarRegolith(n, uSunDir, v, 0.88, 0.92) * dayGeom;
  vec3 col = texCol * regolithDiff * 0.94 * eclipseLight + texCol * 0.018;

  // Physical Danjon Blood Moon refraction + subtle Chappuis ozone turquoise fringe near umbra border.
  float umbraAmount = (1.0 - eclipseLight) * dayGeom;
  float copperDepth = pow(umbraAmount, 1.35);
  float ozoneFringe = exp(-pow((eclipseLight - 0.24) / 0.13, 2.0)) * dayGeom;
  vec3 eclipseRefract =
    vec3(0.50, 0.115, 0.04) * copperDepth +
    vec3(0.04, 0.15, 0.24) * ozoneFringe;
  col += texCol * eclipseRefract * 0.82;

  // Phase-dependent Earthshine: blue-white Earth reflection onto the Moon's night hemisphere.
  vec3 earthDir = normalize(-vPosW);
  float earthLit = max(dot(baseN, earthDir), 0.0);
  float nightMask = 1.0 - dayGeom * eclipseLight;
  col += texCol * vec3(0.28, 0.54, 0.88) * earthLit * nightMask * uEarthshineGain;

  // Subtle crystalline micro-glint from lunar regolith/impact glass (non-plastic).
  float specMask = texture2D(uMoonSpec, vUv).r;
  vec3 h = normalize(uSunDir + v);
  float specAmount = pow(max(dot(n, h), 0.0), 22.0) * specMask * dayGeom * eclipseLight;
  col += vec3(0.98, 0.98, 1.0) * specAmount * 0.09;

  gl_FragColor = vec4(min(col, vec3(1.06)), 1.0);
}
`

const ORBIT_SIDE = 96
const FOOT_POINTS = 96
const EARTH_R_SCENE = 1.0

const PLANET_BASE_COLORS: Record<string, string> = {
  mercury: '#9ea0a5',
  venus: '#e3bb73',
  mars: '#c85a32',
  phobos: '#786b5e',
  deimos: '#80766b',
  jupiter: '#b8946e',
  io: '#c9a946',
  europa: '#c8c5b9',
  ganymede: '#827d74',
  callisto: '#655d53',
  saturn: '#cfb584',
  titan: '#a56627',
  enceladus: '#dce7ee',
  mimas: '#c7c9ca',
  tethys: '#d9dcdf',
  dione: '#b6bec5',
  rhea: '#a9acae',
  iapetus: '#756a60',
  uranus: '#64b4c8',
  miranda: '#a6afb5',
  ariel: '#c1c9cd',
  umbriel: '#71777d',
  titania: '#7d8c94',
  oberon: '#6d7479',
  neptune: '#3e6bb5',
  proteus: '#6d7177',
  nereid: '#8a8f96',
  triton: '#a98d91',
  pluto: '#a49889',
  charon: '#a7a19d',
}

function createPlanetBaseTexture(planetId: string): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 4
  const ctx = c.getContext('2d')!
  ctx.fillStyle = PLANET_BASE_COLORS[planetId] || '#666666'
  ctx.fillRect(0, 0, 4, 4)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function deterministicUnit(index: number, salt: number): number {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return value - Math.floor(value)
}

function createMinorMoonPoints(def: PlanetDef, count: number): THREE.Points {
  const positions = new Float32Array(count * 3)
  const innerRadius = def.radius * ((def.ring?.outerRadius ?? 2.2) + 0.5)
  const outerRadius = def.radius * (6.2 + Math.log10(count + 1))
  for (let index = 0; index < count; index++) {
    const angle = deterministicUnit(index, 1) * Math.PI * 2
    const distance = innerRadius + (outerRadius - innerRadius) * deterministicUnit(index, 2)
    const inclination = (deterministicUnit(index, 3) - 0.5) * 0.28
    positions[index * 3] = Math.cos(angle) * distance
    positions[index * 3 + 1] = Math.sin(angle) * distance
    positions[index * 3 + 2] = Math.sin(inclination) * distance
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: 0xb9c9d8,
      size: Math.max(0.012, def.radius * 0.018),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  )
}

function makeRingTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const ctx = c.getContext('2d')!
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 7
  ctx.beginPath()
  ctx.arc(48, 48, 32, 0, Math.PI * 2)
  ctx.stroke()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Camera transition budget. A hop between neighbouring moons should not take
 * as long as a hop to Neptune, so the duration is interpolated by how far the
 * camera actually travels and collapses to nothing under reduced motion.
 */
const FLY_TO_MIN_MS = 260
const FLY_TO_MAX_MS = 1400
const FLY_TO_FULL_DISTANCE = 240

/**
 * Close to a body the full 18,000-point satellite shell projects across the
 * surface and hides it. Each group's draw range is thinned toward
 * SATELLITE_MIN_KEEP as the camera closes in; the HUD reports the fraction so
 * the reduction is visible rather than silent.
 */
/** Wall-clock gap between Trojan-cloud rebuilds. */
const TROJAN_REBUILD_INTERVAL_MS = 500

const SATELLITE_MIN_KEEP = 0.28
const SATELLITE_THIN_NEAR = 1.8
const SATELLITE_THIN_FAR = 7

export class GlobeEngine {
  private container: HTMLElement
  private cb: EngineCallbacks
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private composer: EffectComposer
  private bloom: UnrealBloomPass
  private earth: THREE.Mesh
  private earthMat: THREE.ShaderMaterial
  private earthAtmoMat: THREE.ShaderMaterial
  private clouds: THREE.Mesh
  private cloudsMat: THREE.ShaderMaterial
  private pinMarker: THREE.Sprite
  private sun: THREE.Mesh
  private sunMat: THREE.ShaderMaterial
  private sunCorona: THREE.Mesh
  private sunPoleQuat: THREE.Quaternion
  private sunEffects: SunEffectsRuntime
  private sunOccluders = [
    { center: new THREE.Vector3(), radius: 1 },
    { center: new THREE.Vector3(), radius: MOON_RADIUS },
    { center: new THREE.Vector3(), radius: 0 },
  ]
  private signalCone: THREE.Mesh
  private moon: THREE.Mesh
  private moonMat: THREE.ShaderMaterial
  private tmpLodPos = new THREE.Vector3()
  private lodFrustum = new THREE.Frustum()
  private lodSphere = new THREE.Sphere()
  private lodProjection = new THREE.Matrix4()
  private moonPreviewTex: THREE.Texture
  private moonLod: TextureLodRuntime | null = null
  private lastTextureLodReal = 0
  private moonOrbitLine: THREE.Line
  private earthLandmarks: THREE.Group
  private earthObservatoryMarkers: THREE.Group
  private fireballMarkers: THREE.Group
  private auroraOverlay: THREE.Points
  private earthAuroraCurtains: EarthAuroraRuntime
  private magnetosphere: MagnetosphereRuntime
  private magnetosphereEnabled = false
  private heliosphere: HeliosphereRuntime
  private interstellarLayer: InterstellarLayerRuntime
  private nearbyStarsSky: NearbyStarsSkyRuntime | null = null
  private lightPulse: LightPulseRuntime
  private solarCmeWave: SolarCmeWaveRuntime
  private liveKpIndex = 2.5
  private cmeImpactBoost = 0
  private lastLoopS = 0
  private gibsMesh: THREE.Mesh
  private gibsMat: THREE.MeshBasicMaterial
  private gibsTexture: THREE.Texture | null = null
  private gibsRequestId = 0
  private closeApproachGroup: THREE.Group
  private eclipseShadowGroup: THREE.Group
  private eclipseTrackLine: THREE.Line | null = null
  private eclipseUmbraMesh: THREE.Mesh
  private eclipsePenumbraMesh: THREE.Mesh
  private eclipseConeMesh: THREE.Mesh
  private eclipseShadowEnabled = false
  private lastEclipseTrackDay: number | null = null
  private transferArcGroup: THREE.Group
  private transferPair: { from: PlanetaryBodyId; to: PlanetaryBodyId } | null = null
  private lastTransferBuildMs = Number.NaN
  private focusTarget: CelestialBodyId = 'earth'
  private planetRuntimes: PlanetRuntime[] = []
  private probeGroup: THREE.Group | null = null
  private probeTrajectoriesGroup: THREE.Group | null = null
  private cometGroup: THREE.Group | null = null
  private lagrangeGroup: THREE.Group | null = null
  private lastTrojanUpdateReal = 0
  private constellationGroup: THREE.Group | null = null
  private asteroidSwarm: AsteroidSwarm | null = null
  /** Preallocated — mutated via .copy() every frame, never reassigned. Validity tracked by hasLastFocusPos. */
  private lastFocusPos = new THREE.Vector3()
  private hasLastFocusPos = false
  private starsMat: THREE.ShaderMaterial | null = null
  private deepFieldStars: THREE.Points | null = null
  private deepFieldStarsMat: THREE.ShaderMaterial | null = null
  private deepSpaceSky: DeepSpaceSkyDome | null = null
  private messierSkyLayer: MessierSkyLayerRuntime | null = null
  private surfaceSkyDome: SurfaceSkyDomeRuntime | null = null
  private surfaceStarVisibility = 1.0
  private surfaceTwinkle = 0.0
  private skyExposure = 1.0
  private starExposure = 1.0
  private lastExposureReal = 0
  private skyGroup: THREE.Group | null = null
  public currentTheme: 'dark' | 'light' = 'dark'
  public isCinematicTourActive: boolean = false
  public tourTargetIndex: number = 0
  private tourStartTime: number = 0
  private tourAudioDurationS = 0
  private flyToActive = false
  private flyToStartTime = 0
  private flyToDurationMs = FLY_TO_MAX_MS
  private surfaceView: ActiveSurfaceView | null = null
  private cupolaView: ActiveCupolaView | null = null
  private lastSurfaceDragPos = { x: 0, y: 0 }
  private deferredCompileTimer: number | null = null
  private reducedMotion = false
  private reducedMotionQuery: MediaQueryList | null = null
  /** Fraction of each satellite group currently drawn; 1 means no thinning. */
  private satelliteThinning = 1
  private flyToStartCam = new THREE.Vector3()
  private flyToStartTarget = new THREE.Vector3()
  private tmpVec1 = new THREE.Vector3()
  private tmpVec2 = new THREE.Vector3()
  private tmpVec3 = new THREE.Vector3()
  private tmpVec4 = new THREE.Vector3()
  private tmpSpinQuat = new THREE.Quaternion()
  private reusableDate = new Date()
  private groups: GroupRuntime[] = []
  /** hidden replacement set during a dataset swap (old groups keep rendering) */
  private replacement: GroupRuntime[] | null = null
  private desiredVisible: boolean[] = []
  private qualityPreset: GraphicsQuality = 'auto'
  private appliedW = 0
  private appliedH = 0
  private appliedDpr = 0
  private resizeObserver: ResizeObserver | null = null
  private raf = 0
  private hidden = false
  private contextLost = false
  private t0 = 0 // interval start, s
  private t1 = 1 // interval end, s
  private selected: number | null = null
  private hoverIdx: number | null = null
  private marker: THREE.Sprite
  private orbitPast: THREE.Line
  private orbitFuture: THREE.Line
  private pastGeo: THREE.BufferGeometry
  private futureGeo: THREE.BufferGeometry
  private footLine: THREE.Line
  private footGeo: THREE.BufferGeometry
  private showOrbit = true
  private showFoot = true
  private follow = false
  private lastOrbitReal = 0
  private lastOrbitSim = -1e15
  private lastFootReal = 0
  private disposed = false
  private tmpV = new THREE.Vector3()
  private tmpV2 = new THREE.Vector3()
  /**
   * Cached canvas bounding rect, refreshed in applySize() (resize/DPR changes).
   * The canvas is `absolute inset-0` inside a `relative` root that itself fills
   * html/body/#root (all `overflow: hidden`, no page scroll possible) — so the
   * only thing that can move or resize this rect is a viewport/container size
   * change, which ResizeObserver already routes through applySize(). No scroll
   * listener is needed.
   */
  private canvasRect: DOMRect = new DOMRect()
  private isPointerDown = false
  private downPos = { x: 0, y: 0 }
  private lastHoverCheck = 0
  private frameTimes: number[] = []
  private dprReduced = false
  private lastFrameT = 0
  private fpsCount = 0
  private fpsWindowStart = 0

  constructor(container: HTMLElement, cb: EngineCallbacks) {
    this.container = container
    this.cb = cb

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
    })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.AgXToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x000000, 1)
    container.appendChild(this.renderer.domElement)

    const initW = Math.max(1, container.clientWidth)
    const initH = Math.max(1, container.clientHeight)
    this.camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 25000.0)
    this.camera.up.set(0, 0, 1)
    // large, dominant Earth; lower edge may bleed off the viewport
    this.camera.position.set(1.0, -2.75, 1.35)
    this.applyViewOffset()

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.minDistance = 1.35
    this.controls.maxDistance = 8000.0
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.reducedMotion = this.reducedMotionQuery.matches
    this.reducedMotionQuery.addEventListener('change', this.onReducedMotionChange)
    this.controls.autoRotate = !this.reducedMotion
    this.controls.autoRotateSpeed = 0.25

    // --- Earth ---
    const loader = new THREE.TextureLoader()
    const dayTex = loader.load(`${import.meta.env.BASE_URL}textures/earth-day-8k.jpg`)
    const nightTex = loader.load(`${import.meta.env.BASE_URL}textures/earth-night-4k.webp`)
    const specTex = loader.load(`${import.meta.env.BASE_URL}textures/earth-specular-2k.webp`)
    const bumpTex = loader.load(`${import.meta.env.BASE_URL}textures/earth-bump-2k.webp`)

    dayTex.colorSpace = THREE.SRGBColorSpace
    nightTex.colorSpace = THREE.SRGBColorSpace
    dayTex.anisotropy = 16
    nightTex.anisotropy = 16
    // scalar masks (land/ocean, height field) sampled for a finite-difference gradient —
    // anisotropic filtering is wasted work here
    specTex.anisotropy = 1
    bumpTex.anisotropy = 1
    dayTex.minFilter = THREE.LinearMipmapLinearFilter
    dayTex.magFilter = THREE.LinearFilter

    const geo = new THREE.SphereGeometry(1, 128, 128)
    geo.rotateX(Math.PI / 2) // poles -> +z, lon0 -> +x
    this.earthMat = new THREE.ShaderMaterial({
      uniforms: {
        uDay: { value: dayTex },
        uNight: { value: nightTex },
        uSpec: { value: specTex },
        uBump: { value: bumpTex },
        uCloudsTex: { value: dayTex },
        uCloudOffset: { value: 0 },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uSunAngularRadius: { value: solarAngularRadiusRad('earth') },
        uOccluders: {
          value: Array.from({ length: MAX_SURFACE_OCCLUDERS }, () => new THREE.Vector4()),
        },
        uOccluderCount: { value: 1 },
        uTime: { value: 0 },
      },
      vertexShader: EARTH_VERT,
      fragmentShader: EARTH_FRAG,
    })
    this.earth = new THREE.Mesh(geo, this.earthMat)
    // Scene frame is ECI/J2000 equatorial (+Z = Earth north pole); the ecliptic
    // already carries the 23.44° obliquity, so Earth must not be tilted twice.
    this.scene.add(this.earth)

    // --- Major World City Markers ---
    this.earthLandmarks = new THREE.Group()
    const MAJOR_CITIES = [
      { name: 'Istanbul', lat: 41.01, lon: 28.98 },
      { name: 'Tokyo', lat: 35.67, lon: 139.65 },
      { name: 'London', lat: 51.51, lon: -0.13 },
      { name: 'New York', lat: 40.71, lon: -74.01 },
      { name: 'Sydney', lat: -33.87, lon: 151.21 },
      { name: 'Rio de Janeiro', lat: -22.91, lon: -43.17 },
    ]
    const cityMarkTex = makeRingTexture()
    for (const c of MAJOR_CITIES) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: cityMarkTex,
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.8,
        }),
      )
      sprite.position.copy(latLonToBodyLocal(c.lat, c.lon, 1.008))
      sprite.scale.setScalar(0.022)
      this.earthLandmarks.add(sprite)
    }
    this.earth.add(this.earthLandmarks)
    this.earthObservatoryMarkers = new THREE.Group()
    this.earthObservatoryMarkers.visible = false
    this.earth.add(this.earthObservatoryMarkers)
    this.fireballMarkers = new THREE.Group()
    this.fireballMarkers.visible = false
    this.earth.add(this.fireballMarkers)

    // NASA GIBS live daily Earth overlay (MODIS Clouds / VIIRS Thermal / VIIRS TrueColor)
    const gibsGeo = new THREE.SphereGeometry(1.018, 96, 96)
    gibsGeo.rotateX(Math.PI / 2)
    this.gibsMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    this.gibsMesh = new THREE.Mesh(gibsGeo, this.gibsMat)
    this.gibsMesh.visible = false
    this.earth.add(this.gibsMesh)

    // Solar eclipse shadow projection (umbra + penumbra discs on Earth + lunar shadow cone)
    this.eclipseShadowGroup = new THREE.Group()
    this.eclipseShadowGroup.visible = false
    this.eclipsePenumbraMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({
        color: 0x050814,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    this.eclipseUmbraMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    this.eclipseShadowGroup.add(this.eclipsePenumbraMesh)
    this.eclipseShadowGroup.add(this.eclipseUmbraMesh)
    this.earth.add(this.eclipseShadowGroup)

    this.eclipseConeMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, MOON_RADIUS * 0.92, 1, 32, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x0b1020,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    )
    this.eclipseConeMesh.visible = false
    this.scene.add(this.eclipseConeMesh)

    // JPL CAD close-approach lunar-distance ring & markers around Earth
    this.closeApproachGroup = new THREE.Group()
    this.closeApproachGroup.visible = false
    this.scene.add(this.closeApproachGroup)

    // Interplanetary Hohmann transfer trajectory arc (anchored to the Sun)
    this.transferArcGroup = new THREE.Group()
    this.transferArcGroup.visible = false
    this.scene.add(this.transferArcGroup)
    this.auroraOverlay = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({
        size: 0.018,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    this.auroraOverlay.visible = false
    this.earth.add(this.auroraOverlay)

    // Volumetric 3D polar aurora curtains aligned with Earth's geomagnetic dipole
    this.earthAuroraCurtains = createEarthAuroraCurtains(EARTH_R_SCENE)
    this.earth.add(this.earthAuroraCurtains.group)

    // Earth Magnetosphere (bow shock, magnetopause, tail) & 1:1 Van Allen radiation belts
    this.magnetosphere = createMagnetosphere(EARTH_R_SCENE)
    this.scene.add(this.magnetosphere.windGroup)
    this.earth.add(this.magnetosphere.beltsGroup)

    // Sun-anchored Heliosphere (90 AU Termination Shock, 122 AU Heliopause, schematic Oort Cloud)
    this.heliosphere = createHeliosphere()
    this.scene.add(this.heliosphere.group)

    // Expanding 3D solar coronal mass ejection (CME) shockwave shell
    this.solarCmeWave = createSolarCmeWave()
    this.scene.add(this.solarCmeWave.group)

    // --- Cloud Layer — 96×96 sphere (vs old 256×256 = 86% fewer vertices, no visible diff) ---
    const cloudsTex = loader.load(`${import.meta.env.BASE_URL}textures/earth-clouds-4k.webp`)
    cloudsTex.colorSpace = THREE.SRGBColorSpace
    cloudsTex.wrapS = THREE.RepeatWrapping
    cloudsTex.anisotropy = 8  // 8 is imperceptible vs 16 on clouds; saves GPU bandwidth
    const cloudGeo = new THREE.SphereGeometry(1.015, 96, 96)
    cloudGeo.rotateX(Math.PI / 2)
    this.cloudsMat = new THREE.ShaderMaterial({
      uniforms: {
        uCloudsTex: { value: cloudsTex },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uSunAngularRadius: { value: solarAngularRadiusRad('earth') },
        uOccluders: {
          value: Array.from({ length: MAX_SURFACE_OCCLUDERS }, () => new THREE.Vector4()),
        },
        uOccluderCount: { value: 1 },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
    })
    this.clouds = new THREE.Mesh(cloudGeo, this.cloudsMat)
    this.scene.add(this.clouds)

    // Bind Earth's cloud texture into earthMat for soft surface cloud shadows
    this.earthMat.uniforms.uCloudsTex.value = cloudsTex

    // --- narrow atmospheric rim (may bloom; Earth must not) ---
    this.earthAtmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      },
      vertexShader: ATMO_VERT,
      fragmentShader: ATMO_FRAG,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    })
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(1.09, 128, 128),
      this.earthAtmoMat,
    )
    this.scene.add(atmo)

    // --- Moon (colour upgrades to 8K on focus; bump/specular stay at 2K — see loadMoonHighResolution) ---
    const moonTex = loader.load(`${import.meta.env.BASE_URL}textures/moon-4k.webp`)
    const moonBumpTex = loader.load(`${import.meta.env.BASE_URL}textures/moon-bump-2k.webp`)
    const moonSpecTex = loader.load(`${import.meta.env.BASE_URL}textures/moon-specular-2k.webp`)

    moonTex.colorSpace = THREE.SRGBColorSpace
    moonTex.anisotropy = 16
    // scalar masks (height field, specular mask) — anisotropic filtering is wasted work here
    moonBumpTex.anisotropy = 1
    moonSpecTex.anisotropy = 1
    moonTex.minFilter = THREE.LinearMipmapLinearFilter
    moonTex.magFilter = THREE.LinearFilter

    const moonGeo = new THREE.SphereGeometry(MOON_RADIUS, 64, 64)
    moonGeo.rotateX(Math.PI / 2)
    this.moonMat = new THREE.ShaderMaterial({
      uniforms: {
        uMoonTex: { value: moonTex },
        uMoonBump: { value: moonBumpTex },
        uMoonSpec: { value: moonSpecTex },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uSunAngularRadius: { value: solarAngularRadiusRad('moon') },
        uOccluders: {
          value: Array.from({ length: MAX_SURFACE_OCCLUDERS }, () => new THREE.Vector4()),
        },
        uOccluderCount: { value: 1 },
        uEarthshineGain: { value: 0.16 },
        uTime: { value: 0 },
      },
      vertexShader: MOON_VERT,
      fragmentShader: MOON_FRAG,
    })
    this.moonPreviewTex = moonTex
    this.moon = new THREE.Mesh(moonGeo, this.moonMat)
    this.scene.add(this.moon)



    // Moon Orbit Path
    const moonSegs = 128
    const orbitPts = sampleSatelliteOrbitScene('moon', moonSegs, this.cb.getSimTime()).map(
      ({ x, y, z }) => new THREE.Vector3(x, y, z),
    )
    const moonOrbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts)
    this.moonOrbitLine = new THREE.Line(
      moonOrbitGeo,
      new THREE.LineBasicMaterial({
        color: 0x88bbff,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
      }),
    )
    // Matches createPlanet()'s orbitLine and Home.tsx's planetaryOrbitsVisible
    // default (both false) — setPlanetaryOrbitsVisible() already governs this
    // line alongside every planet orbit line, so it should start in sync with them.
    this.moonOrbitLine.visible = false
    this.scene.add(this.moonOrbitLine)

    // --- Physical G2V (5,772 K AM0) White Sun Photosphere & Thomson K-Corona ---
    const sunMapTex = loader.load(`${import.meta.env.BASE_URL}textures/sun-map.jpg`)
    sunMapTex.colorSpace = THREE.SRGBColorSpace
    sunMapTex.anisotropy = 16
    const sunGeo = new THREE.SphereGeometry(SUN_SCENE_RADIUS, 64, 64)
    sunGeo.rotateX(Math.PI / 2)

    this.sunMat = createSunPhotosphereMaterial(sunMapTex)
    this.sun = new THREE.Mesh(sunGeo, this.sunMat)
    this.sunPoleQuat = createBodyPoleOrientation('sun', 7.25, false).poleQuat
    this.sun.quaternion.copy(this.sunPoleQuat)
    this.scene.add(this.sun)

    // Pearlescent white Thomson K-Corona inner envelope
    const coronaGeo = new THREE.SphereGeometry(SUN_SCENE_RADIUS * 1.18, 64, 64)
    const coronaMat = createSunInnerCoronaMaterial()
    this.sunCorona = new THREE.Mesh(coronaGeo, coronaMat)
    this.sun.add(this.sunCorona)

    this.sunEffects = createSunEffects(SUN_SCENE_RADIUS)
    this.sun.add(this.sunEffects.prominenceGroup)
    this.scene.add(this.sunEffects.coronaBillboard)
    this.scene.add(this.sunEffects.flareGroup)

    // ═══════════════════════════════════════════════════════════════════════
    // SOLAR SYSTEM PLANETS & MOONS — dynamic from PLANETS config
    // ═══════════════════════════════════════════════════════════════════════
    this.planetRuntimes = PLANETS.map((def) => this.createPlanet(def, loader))
    // Detailed planet and moon textures are loaded on focus. Loading every 2K–8K
    // source in the background exhausts the WebGL texture budget on long sessions;
    // distant bodies keep their lightweight procedural preview until selected.

    // Stars, Milky Way sky dome, and constellation figures share one celestial
    // shell that rides with the camera at infinity without parallax.
    this.skyGroup = new THREE.Group()
    this.deepSpaceSky = createDeepSpaceSkyDome()
    this.skyGroup.add(this.deepSpaceSky.mesh)
    this.skyGroup.add(this.makeStars())
    this.deepFieldStars = this.makeDeepFieldStars()
    this.skyGroup.add(this.deepFieldStars)
    this.messierSkyLayer = createMessierSkyLayer(undefined, this.renderer.getPixelRatio())
    this.skyGroup.add(this.messierSkyLayer.points)
    this.nearbyStarsSky = createNearbyStarsSkyLayer(this.renderer.getPixelRatio())
    this.skyGroup.add(this.nearbyStarsSky.points)
    this.surfaceSkyDome = createSurfaceSkyDome()
    this.skyGroup.add(this.surfaceSkyDome.mesh)
    this.scene.add(this.skyGroup)

    // ═══════════════════════════════════════════════════════════════════════
    // COSMIC ENVIRONMENTS — Deep Space Probes, Constellations
    // ═══════════════════════════════════════════════════════════════════════
    this.probeGroup = this.makeProbes()
    this.probeTrajectoriesGroup = this.makeProbeTrajectories()
    this.cometGroup = this.makeComets()
    this.cometGroup.visible = false
    this.scene.add(this.cometGroup)
    this.interstellarLayer = createInterstellarLayer()
    this.scene.add(this.interstellarLayer.group)
    this.lightPulse = createLightPulseRuntime()
    this.scene.add(this.lightPulse.group)
    this.lagrangeGroup = this.makeLagrangePoints()
    this.lagrangeGroup.visible = false
    this.scene.add(this.lagrangeGroup)
    this.constellationGroup = this.makeConstellations()

    // --- 3D Asteroid & Kuiper Belts (Instanced Swarm) ---
    this.asteroidSwarm = createAsteroidSwarm(this.sun.position)
    this.scene.add(this.asteroidSwarm.mainBelt)
    this.scene.add(this.asteroidSwarm.kuiperBelt)
    this.asteroidSwarm.mainBelt.visible = false
    this.asteroidSwarm.kuiperBelt.visible = false

    if (this.probeGroup) {
      this.probeGroup.visible = false
      this.scene.add(this.probeGroup)
    }
    if (this.probeTrajectoriesGroup) {
      this.probeTrajectoriesGroup.visible = false
      this.scene.add(this.probeTrajectoriesGroup)
    }
    if (this.constellationGroup && this.skyGroup) {
      this.constellationGroup.visible = false
      this.skyGroup.add(this.constellationGroup)
    }

    // --- selection marker ---
    this.marker = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeRingTexture(),
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
      }),
    )
    this.marker.scale.setScalar(0.05)
    this.marker.visible = false
    this.scene.add(this.marker)

    // --- Lat-Lon Click Pin Marker ---
    this.pinMarker = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeRingTexture(),
        color: 0x38bdf8,
        transparent: true,
        depthWrite: false,
      }),
    )
    this.pinMarker.scale.setScalar(0.07)
    this.pinMarker.visible = false
    this.scene.add(this.pinMarker)

    // --- orbit path: past (red) + future (blue) ---
    this.pastGeo = new THREE.BufferGeometry()
    this.pastGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(ORBIT_SIDE * 3), 3),
    )
    this.pastGeo.setDrawRange(0, 0)
    this.orbitPast = new THREE.Line(
      this.pastGeo,
      new THREE.LineBasicMaterial({
        color: 0xff6b6b,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    this.orbitPast.frustumCulled = false
    this.scene.add(this.orbitPast)

    this.futureGeo = new THREE.BufferGeometry()
    this.futureGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(ORBIT_SIDE * 3), 3),
    )
    this.futureGeo.setDrawRange(0, 0)
    this.orbitFuture = new THREE.Line(
      this.futureGeo,
      new THREE.LineBasicMaterial({
        color: 0x63b3ff,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    this.orbitFuture.frustumCulled = false
    this.scene.add(this.orbitFuture)

    // --- ground footprint circle ---
    this.footGeo = new THREE.BufferGeometry()
    this.footGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array((FOOT_POINTS + 1) * 3), 3),
    )
    this.footGeo.setDrawRange(0, 0)
    this.footLine = new THREE.Line(
      this.footGeo,
      new THREE.LineBasicMaterial({
        color: 0x9fd8ff,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true, // occluded on the far side
      }),
    )
    this.footLine.frustumCulled = false
    this.scene.add(this.footLine)

    // --- 3D Satellite Signal Cone ---
    const coneGeo = new THREE.CylinderGeometry(0.005, 0.25, 1, 32, 1, true)
    coneGeo.translate(0, 0.5, 0)
    coneGeo.rotateX(Math.PI / 2)
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.signalCone = new THREE.Mesh(coneGeo, coneMat)
    this.signalCone.visible = false
    this.scene.add(this.signalCone)

    // --- 16-bit HalfFloat HDR + WebGL2 hardware MSAA EffectComposer ---
    // Running the composer on a HalfFloatType multisampled target preserves true
    // HDR dynamic range for the Sun/stars (> 1.15) while eliminating jagged edges
    // on planetary limbs and orbit arcs; OutputPass applies AgXToneMapping once.
    const gl = this.renderer.getContext()
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info')
    const rendererInfo = String(
      (debugExt ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) : null) ??
        gl.getParameter(gl.RENDERER) ??
        '',
    )
    const isSoftwareRenderer =
      /swiftshader|llvmpipe|softpipe|software|mesa offscreen|basic render driver/i.test(
        rendererInfo,
      )
    const msaaSamples =
      this.renderer.capabilities.isWebGL2 && !isSoftwareRenderer
        ? Math.min(4, this.renderer.capabilities.maxSamples || 4)
        : 0
    const hdrRenderTarget = new THREE.WebGLRenderTarget(initW, initH, {
      type: isSoftwareRenderer ? THREE.UnsignedByteType : THREE.HalfFloatType,
      samples: msaaSamples,
    })
    this.composer = new EffectComposer(this.renderer, hdrRenderTarget)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.36, 0.42, 1.15)
    if (isSoftwareRenderer) {
      this.bloom.enabled = false
    }
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.applySize()

    // --- events ---
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onPointerDown)
    el.addEventListener('pointerup', this.onPointerUp)
    el.addEventListener('pointercancel', this.onPointerCancel)
    el.addEventListener('pointermove', this.onPointerMove)
    el.addEventListener('webglcontextlost', this.onContextLost, false)
    el.addEventListener('webglcontextrestored', this.onContextRestored, false)
    // the container may resize without a window resize event
    this.resizeObserver = new ResizeObserver(() => this.applySize())
    this.resizeObserver.observe(container)
    document.addEventListener('visibilitychange', this.onVisibility)
    // Defer offscreen shader pre-warming until after initial paint, and only on
    // hardware GPUs that support non-blocking parallel shader compilation.
    if (
      !isSoftwareRenderer &&
      typeof this.renderer.compileAsync === 'function' &&
      gl.getExtension('KHR_parallel_shader_compile')
    ) {
      this.deferredCompileTimer = window.setTimeout(() => {
        this.deferredCompileTimer = null
        if (this.disposed) return
        void this.renderer.compileAsync(this.scene, this.camera).catch(() => {})
      }, 1500)
    }

    this.raf = requestAnimationFrame(this.loop)
  }

  // ─── Planet Factory ─────────────────────────────────────────────────────
  private createPlanet(def: PlanetDef, loader: THREE.TextureLoader): PlanetRuntime {
    const tex = createPlanetBaseTexture(def.id)
    const saturnRingTex =
      def.id === 'saturn' && def.ring?.texture
        ? loader.load(`${import.meta.env.BASE_URL}textures/${def.ring.texture}`)
        : null
    const isGasOrCloudWorld = ['jupiter', 'saturn', 'uranus', 'neptune', 'venus', 'titan'].includes(def.id)
    const regolithProfile = PLANET_REGOLITH_PROFILES[def.id] ?? { sigma: 0, regolith: 0 }
    const reliefStrength = isGasOrCloudWorld ? 0.0 : (PLANET_RELIEF_STRENGTH[def.id] ?? 0.24)
    const zonalRate = PLANET_ZONAL_DRIFT_RATES[def.id] ?? 0.0
    const sunsetColor = PLANET_SUNSET_COLORS[def.id] ?? [0, 0, 0]
    const hasSunset = PLANET_SUNSET_COLORS[def.id] !== undefined

    const geo = new THREE.SphereGeometry(def.radius, def.segments, def.segments)
    geo.rotateX(Math.PI / 2) // poles -> +z
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: tex },
        uTint: {
          value: new THREE.Vector3(...(def.surfaceTint ?? [1, 1, 1])),
        },
        uAmbient: { value: def.parent ? 0.10 : 0.045 },
        uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        uSunAngularRadius: { value: solarAngularRadiusRad(def.id, def.parent) },
        uOccluders: {
          value: Array.from({ length: MAX_SURFACE_OCCLUDERS }, () => new THREE.Vector4()),
        },
        uOccluderCount: { value: 0 },
        uTime: { value: 0 },
        uDriftHours: { value: 0 },
        uZonalRate: { value: zonalRate },
        uBumpStrength: { value: reliefStrength },
        uRoughness: { value: regolithProfile.sigma },
        uRegolith: { value: regolithProfile.regolith },
        uLimbDarkening: { value: isGasOrCloudWorld ? 0.36 : 0.0 },
        uAtmoScatterColor: { value: new THREE.Vector3(...(def.atmosphereColor ?? [0, 0, 0])) },
        uAtmoScatterStrength: { value: def.atmosphereColor ? 0.28 : 0.0 },
        uSunsetColor: { value: new THREE.Vector3(...sunsetColor) },
        uSunsetStrength: { value: hasSunset ? 0.26 : 0.0 },
        uPlanetshineDir: { value: new THREE.Vector3(0, 0, 1) },
        uPlanetshineColor: { value: new THREE.Vector3(0, 0, 0) },
        uShapeScale: { value: new THREE.Vector3(...(def.shapeScale ?? [1, 1, 1])) },
        uPlanetRadius: { value: def.radius },
        uRingshine: { value: def.id === 'saturn' ? 0.042 : 0.0 },
        uRingShadowEnabled: { value: saturnRingTex ? 1.0 : 0.0 },
        uRingShadowTex: { value: saturnRingTex ?? tex },
        uRingInner: { value: def.ring ? def.radius * def.ring.innerRadius : 1.0 },
        uRingOuter: { value: def.ring ? def.radius * def.ring.outerRadius : 2.0 },
        uRingNormal: { value: new THREE.Vector3(0, 0, 1) },
        uPlanetCenter: { value: new THREE.Vector3() },
      },
      vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
        uniform vec3 uShapeScale;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vPosW;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPosW = wp.xyz;
          // True ellipsoid surface normal under non-uniform oblateness scaling (inverse-transpose).
          vec3 invScaleN = normal / max(uShapeScale, vec3(0.001));
          vNormalW = normalize(mat3(modelMatrix) * invScaleN);
          gl_Position = projectionMatrix * viewMatrix * wp;
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uTex;
        uniform vec3 uTint;
        uniform float uAmbient;
        uniform vec3 uSunDir;
        uniform float uSunAngularRadius;
        uniform vec4 uOccluders[${MAX_SURFACE_OCCLUDERS}];
        uniform int uOccluderCount;
        uniform float uTime;
        uniform float uDriftHours;
        uniform float uZonalRate;
        uniform float uBumpStrength;
        uniform float uRoughness;
        uniform float uRegolith;
        uniform float uLimbDarkening;
        uniform vec3 uAtmoScatterColor;
        uniform float uAtmoScatterStrength;
        uniform vec3 uSunsetColor;
        uniform float uSunsetStrength;
        uniform vec3 uPlanetshineDir;
        uniform vec3 uPlanetshineColor;
        uniform float uPlanetRadius;
        uniform float uRingshine;
        uniform float uRingShadowEnabled;
        uniform sampler2D uRingShadowTex;
        uniform float uRingInner;
        uniform float uRingOuter;
        uniform vec3 uRingNormal;
        uniform vec3 uPlanetCenter;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vPosW;

        ${GLSL_ECLIPSE_OCCLUSION_FN}
        ${GLSL_SATURN_RING_SHADOW_FN}
        ${GLSL_OREN_NAYAR_FN}

        void main() {
        #include <logdepthbuf_fragment>
          vec2 sampleUv = vUv;
          if (abs(uZonalRate) > 1e-6) {
            // Latitude-dependent equatorial super-rotation & alternating zonal jets.
            float latNorm = vUv.y * 2.0 - 1.0;
            float jetProfile = (1.0 - latNorm * latNorm) + 0.16 * sin(latNorm * 14.0);
            sampleUv.x = fract(vUv.x + jetProfile * uZonalRate * uDriftHours);
          }

          vec3 sampled = texture2D(uTex, sampleUv).rgb;
          vec3 texCol = clamp(sampled * uTint, 0.0, 1.0);
          vec3 baseN = normalize(vNormalW);
          vec3 n = baseN;

          // Scale-invariant normalized screen-space Mikkelsen micro-relief (zero extra texture reads).
          if (uBumpStrength > 0.01) {
            vec3 dpx = dFdx(vPosW);
            vec3 dpy = dFdy(vPosW);
            float lenX = length(dpx);
            float lenY = length(dpy);
            if (lenX > 1e-10 && lenY > 1e-10) {
              vec3 vSigmaX = dpx / lenX;
              vec3 vSigmaY = dpy / lenY;
              vec3 r1 = cross(vSigmaY, baseN);
              vec3 r2 = cross(baseN, vSigmaX);
              float fFaceDir = gl_FrontFacing ? 1.0 : -1.0;
              float det = dot(vSigmaX, r1) * fFaceDir;
              if (abs(det) > 1e-6) {
                float lum = dot(sampled, vec3(0.299, 0.587, 0.114));
                float dHx = clamp(dFdx(lum) * uBumpStrength, -0.35, 0.35);
                float dHy = clamp(dFdy(lum) * uBumpStrength, -0.35, 0.35);
                vec3 grad = sign(det) * (dHx * r1 + dHy * r2);
                n = normalize(abs(det) * baseN - grad);
              }
            }
          }

          vec3 viewDir = normalize(cameraPosition - vPosW);
          float litGeom = dot(baseN, uSunDir);
          float dayGeom = smoothstep(-0.12, 0.12, litGeom);

          // Mutual moon-planet eclipse shadows (umbra & penumbra).
          float eclipseLight = evaluateEclipseSunlight(
            vPosW,
            uSunDir,
            uSunAngularRadius,
            uOccluders,
            uOccluderCount
          );

          // Diffuse illumination: Oren-Nayar + Lommel-Seeliger regolith on solid worlds,
          // soft atmospheric cosine scatter on gas giants and cloud-shrouded worlds.
          float directDiff;
          if (uRoughness > 0.01 || uRegolith > 0.01) {
            directDiff = orenNayarRegolith(n, uSunDir, viewDir, uRoughness, uRegolith) * dayGeom;
          } else {
            directDiff = smoothstep(-0.14, 0.34, dot(n, uSunDir)) * dayGeom;
          }

          float ringShade = 1.0;
          if (uRingShadowEnabled > 0.5 && litGeom > -0.05) {
            float den = dot(uSunDir, uRingNormal);
            if (abs(den) > 1e-3) {
              float tHit = dot(uPlanetCenter - vPosW, uRingNormal) / den;
              if (tHit > 0.0) {
                float rHit = length((vPosW + uSunDir * tHit) - uPlanetCenter);
                float ratio = rHit / max(uPlanetRadius, 1e-4);
                if (ratio >= 1.20 && ratio <= 2.48) {
                  // 3-tap solar-disc penumbra across analytical C/B/Cassini/A/Encke bands + ring texture
                  float penumbraDr = max(0.004, tHit * uSunAngularRadius / max(uPlanetRadius, 1e-4));
                  float a0 = saturnAnalyticRingOpacity(ratio);
                  float a1 = saturnAnalyticRingOpacity(ratio - penumbraDr);
                  float a2 = saturnAnalyticRingOpacity(ratio + penumbraDr);
                  float analyticAlpha = a0 * 0.5 + (a1 + a2) * 0.25;
                  float rt = clamp((rHit - uRingInner) / max(uRingOuter - uRingInner, 1e-4), 0.0, 1.0);
                  float texAlpha = texture2D(uRingShadowTex, vec2(rt, 0.5)).a;
                  float combinedAlpha = mix(texAlpha, analyticAlpha, 0.72);
                  ringShade = 1.0 - combinedAlpha * 0.86;
                }
              }
            }
          }

          float ndv = max(dot(baseN, viewDir), 0.0);
          float limb = uLimbDarkening > 0.01 ? pow(max(ndv, 0.08), uLimbDarkening) : 1.0;
          float rim = pow(1.0 - ndv, 3.0);
          float twilight = exp(-pow((litGeom - 0.02) / 0.14, 2.0)) * eclipseLight;

          // Aerial atmospheric perspective & terminator twilight scatter.
          vec3 aerialTint = mix(uAtmoScatterColor, uSunsetColor, twilight * 0.55);
          float fresnel = rim * smoothstep(-0.12, 0.42, litGeom) * eclipseLight * uAtmoScatterStrength;

          float directShadow = ringShade * mix(0.035, 1.0, eclipseLight);
          vec3 col = texCol * (uAmbient + (1.0 - uAmbient) * directDiff * directShadow) * limb;
          col += texCol * uSunsetColor * twilight * uSunsetStrength * 0.45;
          col += aerialTint * fresnel;

          // Secondary reflected planetshine onto moons (Jupitershine / Saturnshine / etc.).
          float pDot = max(dot(baseN, uPlanetshineDir), 0.0);
          if (pDot > 0.0) {
            float nightMask = 1.0 - dayGeom * eclipseLight * 0.85;
            col += texCol * uPlanetshineColor * pDot * nightMask;
          }

          // Warm ringshine bouncing onto Saturn's night hemisphere from the sunlit face of the rings.
          if (uRingshine > 0.001) {
            float nightHem = smoothstep(0.08, -0.32, litGeom);
            float sunSide = dot(uSunDir, uRingNormal);
            float surfSide = dot(baseN, uRingNormal);
            // Brightest on the hemisphere facing the sunlit side of the ring plane
            float litFaceMatch = smoothstep(-0.08, 0.25, sign(sunSide) * surfSide);
            float ringElev = abs(surfSide);
            float midLat = smoothstep(0.04, 0.26, ringElev) * (1.0 - smoothstep(0.72, 0.98, ringElev));
            col += texCol * vec3(0.96, 0.90, 0.78) * (uRingshine * nightHem * midLat * (0.25 + 1.15 * litFaceMatch));
          }

          gl_FragColor = vec4(min(col, vec3(1.06)), 1.0);
        }
      `,
    })

    const lod = def.texture
      ? createTextureLod({
          bodyId: def.id,
          textureUrl: `${import.meta.env.BASE_URL}textures/${def.texture}`,
          radius: def.radius,
          preview: tex,
          loader,
          apply: (texture) => {
            mat.uniforms.uTex.value = texture
            mat.needsUpdate = true
          },
          isDisposed: () => this.disposed,
        })
      : undefined
    const ensureLoaded = () => lod?.request()
    const mesh = new THREE.Mesh(geo, mat)
    const { poleQuat, spinSign } = createBodyPoleOrientation(
      def.id,
      def.axialTilt,
      def.retrograde === true,
      def.parent,
    )
    mesh.quaternion.copy(poleQuat)
    if (def.shapeScale) mesh.scale.set(...def.shapeScale)
    this.scene.add(mesh)

    // Atmosphere rim glow — physical Rayleigh/Mie limb + terminator twilight scatter
    let atmo: THREE.Mesh | undefined
    if (def.atmosphereColor) {
      const [ar, ag, ab] = def.atmosphereColor
      const [sr, sg, sb] = hasSunset ? sunsetColor : def.atmosphereColor
      const atmoScale = def.id === 'titan' ? 1.055 : def.id === 'venus' ? 1.035 : 1.028
      const atmoGeo = new THREE.SphereGeometry(def.radius * atmoScale, 64, 64)
      const atmoMat = new THREE.ShaderMaterial({
        uniforms: {
          uSunDir: { value: new THREE.Vector3(1, 0, 0) },
        },
        vertexShader: /* glsl */ `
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
        `,
        fragmentShader: /* glsl */ `
          #include <logdepthbuf_pars_fragment>
          uniform vec3 uSunDir;
          varying vec3 vNormalW;
          varying vec3 vPosW;
          void main() {
          #include <logdepthbuf_fragment>
            vec3 n = normalize(vNormalW);
            vec3 v = normalize(cameraPosition - vPosW);
            // BackSide normals point outward; limb peaks near grazing dot(n, v) ~ 0.
            float rim = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), 3.2);
            float sunDot = dot(n, uSunDir);
            float sunLit = smoothstep(-0.28, 0.42, sunDot);
            float twilight = exp(-pow((sunDot - 0.02) / 0.17, 2.0));
            vec3 dayCol = vec3(${ar.toFixed(2)}, ${ag.toFixed(2)}, ${ab.toFixed(2)});
            vec3 twCol = vec3(${sr.toFixed(2)}, ${sg.toFixed(2)}, ${sb.toFixed(2)});
            vec3 col = mix(dayCol, twCol, twilight * 0.52);
            float alpha = rim * (0.06 + 0.44 * sunLit + 0.22 * twilight);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false,
      })
      atmo = new THREE.Mesh(atmoGeo, atmoMat)
      mesh.add(atmo)
    }

    const orbSegs = 128
    const orbitPts = (
      def.parent
        ? sampleSatelliteOrbitScene(def.id as SatelliteBodyId, orbSegs)
        : samplePlanetOrbitScene(
            def.id as PlanetaryBodyId,
            this.cb.getSimTime(),
            orbSegs,
          )
    ).map(({ x, y, z }) => new THREE.Vector3(x, y, z))
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPts)
    const orbitLine = new THREE.Line(
      orbitGeo,
      new THREE.LineBasicMaterial({
        color: 0x556688,
        transparent: true,
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
      }),
    )
    orbitLine.visible = false
    this.scene.add(orbitLine)

    // Venus super-rotating sulfuric acid upper cloud deck
    let extraCloudsMat: THREE.ShaderMaterial | undefined
    if (def.id === 'venus') {
      const vCloudGeo = new THREE.SphereGeometry(def.radius * 1.013, 72, 72)
      vCloudGeo.rotateX(Math.PI / 2)
      extraCloudsMat = new THREE.ShaderMaterial({
        uniforms: {
          uSunDir: { value: new THREE.Vector3(1, 0, 0) },
          uTime: { value: 0 },
        },
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vPosW;
          void main() {
            vLocal = normalize(position);
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vPosW = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
            #include <logdepthbuf_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          #include <logdepthbuf_pars_fragment>
          uniform vec3 uSunDir;
          uniform float uTime;
          varying vec3 vLocal;
          varying vec3 vNormalW;
          varying vec3 vPosW;

          float hash3(vec3 p) {
            p = fract(p * 0.1031);
            p += dot(p, p.zyx + 31.32);
            return fract((p.x + p.y) * p.z);
          }

          float vNoise(vec3 p) {
            vec3 i = floor(p);
            vec3 f = fract(p);
            vec3 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), u.x),
                  mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
              mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), u.x),
                  mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
              u.z
            );
          }

          void main() {
          #include <logdepthbuf_fragment>
            float drift = uTime * 0.035;
            float ca = cos(drift);
            float sa = sin(drift);
            vec3 q = vec3(vLocal.x * ca - vLocal.y * sa, vLocal.x * sa + vLocal.y * ca, vLocal.z * 2.2);
            float band = vNoise(q * 3.5) * 0.6 + vNoise(q * 7.5 + vec3(4.1, 1.7, 2.3)) * 0.4;
            float streak = 0.5 + 0.5 * sin(vLocal.z * 9.0 + band * 4.5);
            float density = smoothstep(0.28, 0.84, band * 0.72 + streak * 0.28);
            float sd = dot(normalize(vNormalW), uSunDir);
            float day = smoothstep(-0.16, 0.36, sd);
            vec3 viewDir = normalize(cameraPosition - vPosW);
            float limb = pow(max(dot(normalize(vNormalW), viewDir), 0.1), 0.32);
            vec3 col = mix(vec3(0.84, 0.69, 0.43), vec3(0.95, 0.87, 0.68), streak) * (0.06 + 0.94 * day) * limb;
            gl_FragColor = vec4(min(col, vec3(0.92)), density * 0.46);
          }
        `,
        transparent: true,
        depthWrite: false,
      })
      const vClouds = new THREE.Mesh(vCloudGeo, extraCloudsMat)
      vClouds.name = 'venus-clouds'
      mesh.add(vClouds)
    }

    // Planetary ring systems: Jupiter gets 3D rocky debris, Saturn gets a
    // shadowed disc + 3D ice chunks, and Uranus/Neptune get shadowed XY bands.
    let ring: THREE.Mesh | THREE.Group | undefined
    let jupiterRing: JupiterRingRuntime | undefined
    let saturnRing: SaturnRingRuntime | undefined
    let bandRing: ShadowedBandRingRuntime | undefined
    if (def.id === 'jupiter' && def.ring) {
      jupiterRing = createJupiterRing(def.radius, this.renderer.getPixelRatio())
      jupiterRing.setPixelRatio(
        this.renderer.getPixelRatio(),
        Math.max(1, this.container.clientHeight),
      )
      mesh.add(jupiterRing.group)
      ring = jupiterRing.group
    } else if (def.id === 'saturn' && def.ring && saturnRingTex) {
      saturnRing = createSaturnRing(
        def.radius,
        saturnRingTex,
        def.ring.innerRadius,
        def.ring.outerRadius,
      )
      mesh.add(saturnRing.group)
      ring = saturnRing.group
    } else if (def.ring?.bands) {
      bandRing = createShadowedBandRing(def.radius, def.ring)
      mesh.add(bandRing.group)
      ring = bandRing.group
    } else if (def.ring) {
      const innerR = def.radius * def.ring.innerRadius
      const outerR = def.radius * def.ring.outerRadius
      const ringGeo = new THREE.RingGeometry(innerR, outerR, 128)
      const ringMat = new THREE.MeshBasicMaterial({
        color: def.ring.color,
        opacity: def.ring.opacity,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      ring = new THREE.Mesh(ringGeo, ringMat)
      mesh.add(ring)
    }

    // Keep ring plane vertical thickness undistorted by planetary oblateness Z-scale
    const invPolarZ = def.shapeScale?.[2] ? 1 / def.shapeScale[2] : 1
    if (ring && invPolarZ !== 1) {
      ring.scale.set(1, 1, invPolarZ)
    }

    // Enceladus south-polar cryovolcanic water-ice geyser plume
    let enceladusPlume: EnceladusPlumeRuntime | undefined
    if (def.id === 'enceladus') {
      enceladusPlume = createEnceladusPlume(def.radius, this.renderer.getPixelRatio())
      mesh.add(enceladusPlume.group)
    }

    // Io incandescent night-side lava calderas + ballistic SO2 umbrella plumes
    let ioVolcanism: IoVolcanismRuntime | undefined
    if (def.id === 'io') {
      ioVolcanism = createIoVolcanism(def.radius, this.renderer.getPixelRatio())
      mesh.add(ioVolcanism.group)
    }

    // Jupiter's ionized sulfur/oxygen plasma torus carved along Io's orbit
    let ioPlasmaTorus: IoPlasmaTorusRuntime | undefined
    if (def.id === 'jupiter') {
      ioPlasmaTorus = createIoPlasmaTorus(getSatelliteOrbitSceneRadius('io'), def.radius)
      if (invPolarZ !== 1) ioPlasmaTorus.mesh.scale.set(1, 1, invPolarZ)
      mesh.add(ioPlasmaTorus.mesh)
    }

    // Add historic landing sites to planet/moon surface (hidden by default to keep surfaces clean)
    const sites = LANDING_SITES.filter((s) => s.bodyId === def.id)
    if (sites.length > 0) {
      const landmarkGroup = new THREE.Group()
      landmarkGroup.visible = false // Remove orange ring markers from planet surfaces
      const markTex = makeRingTexture()
      for (const s of sites) {
        const sprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: markTex,
            color: 0xf59e0b, // Amber gold landmark ring
            transparent: true,
            depthWrite: false,
          }),
        )
        sprite.position.copy(latLonToBodyLocal(s.lat, s.lon, def.radius * 1.01))
        sprite.scale.setScalar(Math.max(0.04, def.radius * 0.05))
        sprite.userData = { site: s }
        landmarkGroup.add(sprite)
      }
      mesh.add(landmarkGroup)
    }

    // Moons (recursive, orbit around parent planet)
    const moonRTs: PlanetRuntime[] = []
    for (const moonDef of def.moons ?? []) {
      const moonRT = this.createPlanet(moonDef, loader)
      // Keep moonRT.mesh in scene so moon renders in 3D world space
      moonRTs.push(moonRT)
    }

    const casterIds = PLANET_TRANSIT_CASTERS[def.id] ?? []
    const transitCasters: PlanetRuntime[] = []
    for (const casterId of casterIds) {
      const match = moonRTs.find((m) => m.def.id === casterId)
      if (match && transitCasters.length < MAX_SURFACE_OCCLUDERS) {
        transitCasters.push(match)
      }
    }

    const remainingMoonCount = Math.max(
      0,
      (def.knownMoonCount ?? moonRTs.length) - moonRTs.length,
    )
    const minorMoonPoints =
      remainingMoonCount > 0 ? createMinorMoonPoints(def, remainingMoonCount) : undefined
    if (minorMoonPoints) mesh.add(minorMoonPoints)

    return {
      def,
      mesh,
      mat,
      poleQuat,
      spinSign,
      atmo,
      orbitLine,
      ring,
      jupiterRing,
      saturnRing,
      bandRing,
      enceladusPlume,
      ioVolcanism,
      ioPlasmaTorus,
      extraCloudsMat,
      minorMoonPoints,
      moons: moonRTs,
      transitCasters,
      ensureLoaded,
      lod,
    }
  }

  /**
   * The real sky: every star in the bright-star catalogue, placed by its J2000
   * equatorial coordinates on the celestial sphere, coloured by its B-V index
   * and sized by its visual magnitude. The whole shell rides with the camera
   * each frame (see `anchorSky`), because naked-eye stars are far enough away
   * that no Solar System viewpoint shifts them measurably.
   */
  private makeStars(): THREE.Points {
    const { positions, colours, sizes } = buildStarFieldBuffers()
    const count = sizes.length
    const phases = new Float32Array(count)
    const spikes = new Float32Array(count)
    const gains = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      phases[i] = (i * 0.61803398875) % 1
      const mag = starMagnitude(i)
      spikes[i] = mag < 1.65 ? Math.min(1, Math.max(0.12, (1.65 - mag) / 3.1)) : 0
      const flux = Math.pow(2.512, 2.4 - mag)
      gains[i] = Math.min(1.85, Math.max(0.42, 0.38 + Math.log1p(flux * 0.48) * 0.48))
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geometry.setAttribute('aSpike', new THREE.BufferAttribute(spikes, 1))
    geometry.setAttribute('aGain', new THREE.BufferAttribute(gains, 1))

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uTint: { value: new THREE.Color(0xffffff) },
        uOpacity: { value: DARK_SKY_STAR_OPACITY },
        uTime: { value: 0 },
        // Stars do not twinkle in the vacuum of space (no atmospheric scintillation).
        uTwinkle: { value: 0 },
        uExposure: { value: 1 },
        uSizeScale: { value: 2.1 },
        uIsLight: { value: 0 },
      },
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    this.starsMat = material

    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    return points
  }

  private makeDeepFieldStars(): THREE.Points {
    const { positions, colours, sizes, phases } = buildDeepFieldStarBuffers()
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))

    const material = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: this.renderer.getPixelRatio() },
        uTime: { value: 0 },
        uTwinkle: { value: 0 },
        uExposure: { value: 1 },
      },
      vertexShader: DEEP_STAR_VERT,
      fragmentShader: DEEP_STAR_FRAG,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    this.deepFieldStarsMat = material

    const points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    return points
  }

  /**
   * Photographic camera auto-exposure for the deep-space background: looking
   * near the bright AM0 Sun or tightly framing a sunlit planet gently lowers
   * Milky Way & starlight gain, matching real orbital photography while keeping
   * stars crisp and legible throughout deep space.
   */
  private updateDeepSpaceExposure(realNowMs: number) {
    const dt =
      this.lastExposureReal > 0
        ? Math.min(0.1, Math.max(0.001, (realNowMs - this.lastExposureReal) * 0.001))
        : 0.016
    this.lastExposureReal = realNowMs

    // Sun direction from camera (also drives ecliptic Zodiacal Light on sky dome).
    this.tmpVec1.copy(this.sun.position).sub(this.camera.position)
    const sunDist = this.tmpVec1.length()
    let glare = 0
    if (sunDist > 1e-3) {
      this.tmpVec1.divideScalar(sunDist)
      this.camera.getWorldDirection(this.tmpVec2)
      const sunAlign = Math.max(0, this.tmpVec2.dot(this.tmpVec1))
      const sunProximity = Math.min(1.35, Math.max(0.4, 150 / Math.max(sunDist, 25)))
      glare = Math.pow(sunAlign, 5.0) * 0.56 * sunProximity
    } else {
      this.tmpVec1.set(1, 0, 0)
    }

    // Close sunlit planetary disc subtly compresses faint background sky.
    if (this.focusTarget !== 'sun') {
      const targetInfo = this.getTargetBodyInfo(this.focusTarget)
      if (targetInfo) {
        targetInfo.mesh.getWorldPosition(this.tmpVec3)
        this.tmpVec4.copy(this.tmpVec3).sub(this.camera.position)
        const bodyDist = this.tmpVec4.length()
        if (bodyDist > 1e-3) {
          const angularFill = Math.min(0.68, targetInfo.radius / Math.max(bodyDist, targetInfo.radius))
          // Stronger exposure compression on the sunlit hemisphere than the night side.
          this.tmpVec2.copy(this.sun.position).sub(this.tmpVec3)
          const sunBodyLen = this.tmpVec2.length()
          let dayView = 0.45
          if (sunBodyLen > 1e-3) {
            const sunDotCam =
              (this.tmpVec2.x * -this.tmpVec4.x +
                this.tmpVec2.y * -this.tmpVec4.y +
                this.tmpVec2.z * -this.tmpVec4.z) /
              (sunBodyLen * bodyDist)
            dayView = Math.min(1, Math.max(0, (sunDotCam + 0.35) / 1.0))
          }
          glare = Math.max(glare, angularFill * 0.62 * dayView)
        }
      }
    }

    const targetStarExp =
      Math.min(1.0, Math.max(0.54, 1.0 - glare * 0.48)) * this.surfaceStarVisibility
    const targetSkyExp =
      Math.min(1.0, Math.max(0.26, 1.0 - glare * 0.72)) * this.surfaceStarVisibility
    const damp = this.reducedMotion ? 1.0 : 1.0 - Math.exp(-3.4 * dt)
    this.starExposure += (targetStarExp - this.starExposure) * damp
    this.skyExposure += (targetSkyExp - this.skyExposure) * damp

    this.deepSpaceSky?.update(this.tmpVec1, this.skyExposure)
    if (this.starsMat) {
      this.starsMat.uniforms.uExposure.value = this.starExposure
      this.starsMat.uniforms.uTwinkle.value = this.surfaceTwinkle
    }
    if (this.deepFieldStarsMat) {
      this.deepFieldStarsMat.uniforms.uExposure.value = this.skyExposure
      this.deepFieldStarsMat.uniforms.uTwinkle.value = this.surfaceTwinkle
    }
  }

  /**
   * Walks every body with a detail texture and loads or releases it by camera
   * distance. Runs a few times a second rather than every frame: the decision
   * only changes when the camera travels a body radius or more, and a texture
   * load is orders of magnitude slower than the check itself.
   */
  private updateTextureLod() {
    const now = performance.now()
    if (now - this.lastTextureLodReal < TEXTURE_LOD_INTERVAL_MS) return
    this.lastTextureLodReal = now

    this.camera.updateMatrixWorld()
    this.lodProjection.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    )
    this.lodFrustum.setFromProjectionMatrix(this.lodProjection)

    const apply = (
      lod: TextureLodRuntime,
      mesh: THREE.Object3D,
      focused: boolean,
    ) => {
      mesh.getWorldPosition(this.tmpLodPos)
      const action: TextureLodAction = textureLodAction({
        distance: this.camera.position.distanceTo(this.tmpLodPos),
        radius: lod.radius,
        focused,
        resident: lod.detail !== null,
        loading: lod.loading,
        // The body's own sphere, not just its centre, so a planet filling the
        // frame from just off-axis still counts as on screen.
        visible: this.lodFrustum.intersectsSphere(
          this.lodSphere.set(this.tmpLodPos, lod.radius),
        ),
      })
      if (action === 'load') lod.request()
      else if (action === 'release') lod.release()
    }

    const walk = (runtimes: PlanetRuntime[]) => {
      for (const runtime of runtimes) {
        if (runtime.lod) apply(runtime.lod, runtime.mesh, this.focusTarget === runtime.def.id)
        walk(runtime.moons)
      }
    }
    walk(this.planetRuntimes)
    if (this.moonLod) apply(this.moonLod, this.moon, this.focusTarget === 'moon')
  }

  /** Decoded GPU cost of every detail texture currently resident, in bytes. */
  getResidentTextureBytes(): number {
    let bytes = this.moonLod?.residentBytes ?? 0
    const walk = (runtimes: PlanetRuntime[]) => {
      for (const runtime of runtimes) {
        bytes += runtime.lod?.residentBytes ?? 0
        walk(runtime.moons)
      }
    }
    walk(this.planetRuntimes)
    return bytes
  }

  /**
   * Keeps the celestial sphere centred on the camera. Without this the shell
   * has a fixed centre, and flying past its radius would put the camera
   * outside its own sky.
   */
  private anchorSky() {
    if (this.skyGroup) this.skyGroup.position.copy(this.camera.position)
  }

  /** Shift Earth right of center on wide layouts to make room for the panel. */
  private applyViewOffset() {
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    if (w >= 1024 && w > h) {
      // shift Earth right and slightly down, keeping it clear of the HUD
      this.camera.setViewOffset(
        w,
        h,
        -Math.round(w * 0.09),
        -Math.round(h * 0.05),
        w,
        h,
      )
    } else {
      this.camera.clearViewOffset()
    }
  }

  /**
   * Pixel-budget DPR control: honours the user's graphics quality preset while
   * bounding total framebuffer pixels so integrated GPUs never lose context.
   */
  private computeDpr(w: number, h: number): number {
    return computeEffectiveDpr(
      w,
      h,
      window.devicePixelRatio || 1,
      this.qualityPreset,
      this.dprReduced,
    )
  }

  /** Applies the selected graphics quality preset and refreshes pixel ratio + HDR bloom. */
  setGraphicsQuality(preset: GraphicsQuality) {
    this.qualityPreset = preset
    this.dprReduced = false
    this.frameTimes.length = 0
    this.applySize()
    this.syncBloomStrength()
  }

  getEffectiveDpr(): number {
    return this.appliedDpr || 1
  }

  private syncBloomStrength() {
    const scale = GRAPHICS_QUALITY_PROFILES[this.qualityPreset].bloomScale
    this.bloom.strength = (this.currentTheme === 'light' ? 0.2 : 0.36) * scale
  }

  /** Apply container size + DPR; a no-op when neither actually changed. */
  private applySize = () => {
    this.canvasRect = this.renderer.domElement.getBoundingClientRect()
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    const dpr = this.computeDpr(w, h)
    if (w === this.appliedW && h === this.appliedH && dpr === this.appliedDpr) return
    this.appliedW = w
    this.appliedH = h
    this.appliedDpr = dpr
    this.camera.aspect = w / h
    this.applyViewOffset()
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h)
    this.composer.setPixelRatio(dpr)
    this.composer.setSize(w, h)
    for (const g of this.groups) g.mat.uniforms.uPixelRatio.value = dpr
    if (this.starsMat) this.starsMat.uniforms.uPixelRatio.value = dpr
    if (this.deepFieldStarsMat) this.deepFieldStarsMat.uniforms.uPixelRatio.value = dpr
    this.messierSkyLayer?.setPixelRatio(dpr)
    this.nearbyStarsSky?.setPixelRatio(dpr)
    for (const rt of this.planetRuntimes) rt.jupiterRing?.setPixelRatio(dpr, h)
    if (this.replacement) {
      for (const g of this.replacement) g.mat.uniforms.uPixelRatio.value = dpr
    }
  }

  /** Track set currently receiving propagation buffers. */
  private newestGroups(): GroupRuntime[] {
    return this.replacement ?? this.groups
  }

  private disposeGroups(list: GroupRuntime[]) {
    for (const g of list) {
      this.scene.remove(g.points)
      g.points.geometry.dispose()
      g.mat.dispose()
    }
  }

  /**
   * Atomic dataset replacement: the old groups (retiredGroups) stay visible
   * while the replacement is built HIDDEN and its worker warms up. Only when
   * the replacement's first valid interval arrives does `revealReplacement`
   * swap visibility — satellites never disappear during a data upgrade.
   */
  buildSatellites(defs: { color: string; size: number; count: number }[]) {
    // discard a previous never-revealed replacement, keep the visible set
    if (this.replacement) {
      this.disposeGroups(this.replacement)
      this.replacement = null
    }
    const list: GroupRuntime[] = []
    let offset = 0
    for (const def of defs) {
      const n = Math.max(def.count, 1)
      const geo = new THREE.BufferGeometry()
      const p0 = new Float32Array(n * 3)
      const v0 = new Float32Array(n * 3)
      const p1 = new Float32Array(n * 3)
      const v1 = new Float32Array(n * 3)
      const col = new Float32Array(n * 3)
      const siz = new Float32Array(n)
      const c = new THREE.Color(def.color)
      for (let i = 0; i < n; i++) {
        col.set([c.r, c.g, c.b], i * 3)
        siz[i] = def.size
      }
      geo.setAttribute('position', new THREE.BufferAttribute(p0, 3))
      geo.setAttribute('aV0', new THREE.BufferAttribute(v0, 3))
      geo.setAttribute('aP1', new THREE.BufferAttribute(p1, 3))
      geo.setAttribute('aV1', new THREE.BufferAttribute(v1, 3))
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
      geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1))
      const mat = new THREE.ShaderMaterial({
        vertexShader: SAT_VERT,
        fragmentShader: SAT_FRAG,
        uniforms: {
          uS: { value: 0 },
          uDur: { value: 1 },
          uScale: { value: 1 },
          uPixelRatio: { value: this.appliedDpr || 1 },
          uIntensity: { value: 2.1 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true, // Earth hides far-side satellites
      })
      const points = new THREE.Points(geo, mat)
      points.frustumCulled = false
      points.visible = false // hidden until first valid interval arrives
      this.scene.add(points)
      list.push({
        points,
        mat,
        offset,
        count: def.count,
        p0,
        v0,
        p1,
        v1,
        sizes: siz,
      })
      offset += def.count
    }
    this.replacement = list
  }

  /** Swap the hidden replacement in and dispose of the retired groups. */
  revealReplacement() {
    if (!this.replacement) return
    const retired = this.groups
    this.groups = this.replacement
    this.replacement = null
    // restore each group's enabled/disabled state
    for (let i = 0; i < this.groups.length; i++) {
      this.groups[i].points.visible = this.desiredVisible[i] !== false
    }
    this.disposeGroups(retired)
  }

  setGroupVisible(i: number, v: boolean) {
    this.desiredVisible[i] = v
    if (this.groups[i] && !this.replacement) this.groups[i].points.visible = v
  }

  /** Receive a new two-sample SGP4 interval (flat arrays across all groups). */
  updateInterval(
    t0Ms: number,
    t1Ms: number,
    p0: Float32Array,
    v0: Float32Array,
    p1: Float32Array,
    v1: Float32Array,
  ) {
    for (const g of this.newestGroups()) {
      const o = g.offset * 3
      const n = g.count * 3
      g.p0.set(p0.subarray(o, o + n))
      g.v0.set(v0.subarray(o, o + n))
      g.p1.set(p1.subarray(o, o + n))
      g.v1.set(v1.subarray(o, o + n))
      const at = g.points.geometry.attributes
      ;(at.position as THREE.BufferAttribute).needsUpdate = true
      ;(at.aV0 as THREE.BufferAttribute).needsUpdate = true
      ;(at.aP1 as THREE.BufferAttribute).needsUpdate = true
      ;(at.aV1 as THREE.BufferAttribute).needsUpdate = true
      g.mat.uniforms.uDur.value = Math.max((t1Ms - t0Ms) / 1000, 0.001)
    }
    this.t0 = t0Ms / 1000
    this.t1 = t1Ms / 1000
  }

  setShowOrbit(v: boolean) {
    this.showOrbit = v
    this.orbitPast.visible = v && this.selected !== null
    this.orbitFuture.visible = v && this.selected !== null
    this.lastOrbitSim = -1e15
  }

  setShowFootprint(v: boolean) {
    this.showFoot = v
    this.footLine.visible = v && this.selected !== null
  }

  setFollow(v: boolean) {
    this.follow = v
  }

  setSelected(index: number | null, color?: string) {
    this.selected = index
    this.marker.visible = index !== null
    if (color) this.marker.material.color.set(color)
    this.orbitPast.visible = index !== null && this.showOrbit
    this.orbitFuture.visible = index !== null && this.showOrbit
    this.footLine.visible = index !== null && this.showFoot
    this.signalCone.visible = index !== null && this.showFoot
    this.lastOrbitSim = -1e15
    if (index === null) {
      this.pastGeo.setDrawRange(0, 0)
      this.futureGeo.setDrawRange(0, 0)
      this.footGeo.setDrawRange(0, 0)
      this.signalCone.visible = false
      this.controls.target.set(0, 0, 0)
    }
  }

  /** Zero the size of satellites that failed to propagate (dead/decayed). */
  markDead(globalIndices: number[]) {
    for (const g of this.groups) {
      const attr = g.points.geometry.getAttribute('aSize') as THREE.BufferAttribute
      let dirty = false
      for (const idx of globalIndices) {
        if (idx >= g.offset && idx < g.offset + g.count) {
          attr.setX(idx - g.offset, 0)
          g.sizes[idx - g.offset] = 0
          dirty = true
        }
      }
      if (dirty) attr.needsUpdate = true
    }
  }

  /** Current interpolated ECI position of a satellite (unit space). */
  eciPosition(index: number, out: THREE.Vector3): THREE.Vector3 | null {
    const simS = this.cb.getSimTime() / 1000
    const dur = Math.max(this.t1 - this.t0, 0.001)
    const s = Math.min(Math.max((simS - this.t0) / dur, 0), 1)
    const s2 = s * s
    const s3 = s2 * s
    const h00 = 2 * s3 - 3 * s2 + 1
    const h10 = s3 - 2 * s2 + s
    const h01 = -2 * s3 + 3 * s2
    const h11 = s3 - s2
    for (const g of this.groups) {
      if (index >= g.offset && index < g.offset + g.count) {
        const i = (index - g.offset) * 3
        out.set(
          h00 * g.p0[i] + h10 * dur * g.v0[i] + h01 * g.p1[i] + h11 * dur * g.v1[i],
          h00 * g.p0[i + 1] + h10 * dur * g.v0[i + 1] + h01 * g.p1[i + 1] + h11 * dur * g.v1[i + 1],
          h00 * g.p0[i + 2] + h10 * dur * g.v0[i + 2] + h01 * g.p1[i + 2] + h11 * dur * g.v1[i + 2],
        )
        return out
      }
    }
    return null
  }

  /** Current interpolated ECI velocity of a satellite (unit space / sec). */
  eciVelocity(index: number, out: THREE.Vector3): THREE.Vector3 | null {
    const simS = this.cb.getSimTime() / 1000
    const dur = Math.max(this.t1 - this.t0, 0.001)
    const s = Math.min(Math.max((simS - this.t0) / dur, 0), 1)
    const s2 = s * s
    const dh00 = (6 * s2 - 6 * s) / dur
    const dh10 = 3 * s2 - 4 * s + 1
    const dh01 = (-6 * s2 + 6 * s) / dur
    const dh11 = 3 * s2 - 2 * s
    for (const g of this.groups) {
      if (index >= g.offset && index < g.offset + g.count) {
        const i = (index - g.offset) * 3
        out.set(
          dh00 * g.p0[i] + dh10 * g.v0[i] + dh01 * g.p1[i] + dh11 * g.v1[i],
          dh00 * g.p0[i + 1] + dh10 * g.v0[i + 1] + dh01 * g.p1[i + 1] + dh11 * g.v1[i + 1],
          dh00 * g.p0[i + 2] + dh10 * g.v0[i + 2] + dh01 * g.p1[i + 2] + dh11 * g.v1[i + 2],
        )
        return out
      }
    }
    return null
  }

  /** Segment camera->satellite versus Earth sphere. */
  private isOccluded(p: THREE.Vector3): boolean {
    const c = this.camera.position
    // visible hemisphere test
    if (p.dot(this.tmpV2.copy(c).normalize()) < -0.05) {
      // still might be visible near the limb; fall through to precise test
    }
    const dx = p.x - c.x
    const dy = p.y - c.y
    const dz = p.z - c.z
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (len < 1e-6) return false
    const b = (c.x * dx + c.y * dy + c.z * dz) / len // C . dir
    const cc = c.x * c.x + c.y * c.y + c.z * c.z - EARTH_R_SCENE * EARTH_R_SCENE
    const disc = b * b - cc
    if (disc <= 0) return false
    const t = -b - Math.sqrt(disc)
    return t > 0 && t < len - 1e-3
  }

  /** Nearest selectable satellite to a screen point (client coords). */
  private pick(clientX: number, clientY: number, thresholdPx: number): number | null {
    if (this.replacement) return null
    if (this.focusTarget !== 'earth') return null // only pick Earth satellites when active target is Earth
    const rect = this.canvasRect
    const x = clientX - rect.left
    const y = clientY - rect.top

    // Hoisted once per call instead of once per satellite (was: this.eciPosition()
    // recomputing this on every one of ~9,400 satellites, calling getSimTime() each time).
    const simS = this.cb.getSimTime() / 1000
    const dur = Math.max(this.t1 - this.t0, 0.001)
    const s = Math.min(Math.max((simS - this.t0) / dur, 0), 1)
    const s2 = s * s
    const s3 = s2 * s
    const h00 = 2 * s3 - 3 * s2 + 1
    const h10 = s3 - 2 * s2 + s
    const h01 = -2 * s3 + 3 * s2
    const h11 = s3 - s2

    const v = this.tmpV // holds the unprojected ECI position of the candidate under test
    const vp = this.tmpV2 // scratch for the projected (NDC) copy — v must stay unprojected for isOccluded()
    let best: number | null = null
    let bestD = thresholdPx
    for (const g of this.groups) {
      if (!g.points.visible) continue
      for (let i = 0; i < g.count; i++) {
        if (g.sizes[i] === 0) continue // dead/decayed
        const i3 = i * 3
        v.set(
          h00 * g.p0[i3] + h10 * dur * g.v0[i3] + h01 * g.p1[i3] + h11 * dur * g.v1[i3],
          h00 * g.p0[i3 + 1] + h10 * dur * g.v0[i3 + 1] + h01 * g.p1[i3 + 1] + h11 * dur * g.v1[i3 + 1],
          h00 * g.p0[i3 + 2] + h10 * dur * g.v0[i3 + 2] + h01 * g.p1[i3 + 2] + h11 * dur * g.v1[i3 + 2],
        )
        if (v.lengthSq() < 1) continue // inside Earth
        vp.copy(v).project(this.camera)
        if (vp.z > 1) continue
        const sx = (vp.x * 0.5 + 0.5) * rect.width
        const sy = (-vp.y * 0.5 + 0.5) * rect.height
        if (sx < -20 || sx > rect.width + 20 || sy < -20 || sy > rect.height + 20) continue
        const d = Math.hypot(sx - x, sy - y)
        if (d < bestD) {
          // v still holds the unprojected position computed above — no need to recompute it
          if (this.isOccluded(v)) continue
          bestD = d
          best = g.offset + i
        }
      }
    }
    return best
  }

  private onPointerDown = (e: PointerEvent) => {
    this.downPos = { x: e.clientX, y: e.clientY }
    this.lastSurfaceDragPos = { x: e.clientX, y: e.clientY }
    this.isPointerDown = true
    this.controls.autoRotate = false
  }

  // A cancelled pointer session (interrupted touch gesture, OS-level gesture
  // takeover, multi-touch) fires pointercancel instead of pointerup. Without
  // this the drag flag would stay set and onPointerMove's guard would skip
  // hover picking for the rest of the session, with no way to recover.
  private onPointerCancel = () => {
    this.isPointerDown = false
  }

  private onPointerUp = (e: PointerEvent) => {
    this.isPointerDown = false
    if (this.surfaceView || this.cupolaView) return
    const moved = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y)
    if (moved > 5) return // globe drag — never a selection
    const idx = this.pick(e.clientX, e.clientY, 12)
    this.cb.onSelect(idx)
    if (idx === null) {
      const rect = this.canvasRect
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
      const raycaster = new THREE.Raycaster()
      raycaster.setFromCamera(mouse, this.camera)

      // Check clickable deep-space probe markers first when the probes layer is active
      if (this.probeGroup?.visible) {
        const probeHits = raycaster.intersectObjects(this.probeGroup.children, true)
        if (probeHits.length > 0) {
          let curr: THREE.Object3D | null = probeHits[0].object
          let probe: DeepSpaceProbe | undefined
          while (curr) {
            if (curr.userData.probe) {
              probe = curr.userData.probe as DeepSpaceProbe
              break
            }
            curr = curr.parent
          }
          if (probe) {
            this.cb.onSelectProbe?.(probe)
            return
          }
        }
      }

      // Test all celestial bodies in 3D scene (Earth, Moon, Sun, Planets, Moons)
      const pickables: { mesh: THREE.Mesh; id: CelestialBodyId; name: string }[] = [
        { mesh: this.earth, id: 'earth', name: '🌍 EARTH' },
        { mesh: this.moon, id: 'moon', name: '🌕 MOON' },
        { mesh: this.sun, id: 'sun', name: '☀️ SUN' },
      ]
      const collectPrt = (list: PlanetRuntime[]) => {
        for (const prt of list) {
          pickables.push({
            mesh: prt.mesh,
            id: prt.def.id,
            name: `${prt.def.emoji} ${prt.def.name.toUpperCase()}`,
          })
          collectPrt(prt.moons)
        }
      }
      collectPrt(this.planetRuntimes)

      const meshesToTest = pickables.map((p) => p.mesh)
      const hits = raycaster.intersectObjects(meshesToTest, true)

      if (hits.length > 0) {
        const hit = hits[0]
        const hitObject = hit.object
        const siteFromSprite: LandingSite | null = (hitObject.userData as { site?: LandingSite })?.site ?? null

        let topMesh: THREE.Mesh | null = null
        let match: { mesh: THREE.Mesh; id: CelestialBodyId; name: string } | undefined
        let curr: THREE.Object3D | null = hitObject
        while (curr) {
          match = pickables.find((p) => p.mesh === curr)
          if (match) {
            topMesh = match.mesh
            break
          }
          curr = curr.parent
        }

        if (match && topMesh) {
          const pt = hit.point
          // worldToLocal applies the full inverse world matrix once; subtracting
          // the mesh position first would remove its translation twice.
          const localPt = topMesh.worldToLocal(pt.clone()).normalize()
          const lat = Math.asin(Math.min(Math.max(localPt.z, -1), 1)) * (180 / Math.PI)
          const lon = Math.atan2(localPt.y, localPt.x) * (180 / Math.PI)
          const site = siteFromSprite ?? findLandingSiteNear(match.id, lat, lon)
          if (site) {
            this.pinMarker.position.copy(pt.clone().add(pt.clone().sub(topMesh.position).normalize().multiplyScalar(0.01)))
            this.pinMarker.visible = true
          } else {
            this.pinMarker.visible = false
          }
          const latStr = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`
          const lonStr = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`

          this.cb.onSelectBody?.(match.id)
          this.cb.onPinSelected?.({ lat, lon, text: `${match.name}: ${latStr}, ${lonStr}`, landingSite: site })
          return
        }
      }
    } else {
      this.pinMarker.visible = false
      this.cb.onPinSelected?.(null)
    }
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.cupolaView) {
      if (this.isPointerDown) {
        if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
          this.isPointerDown = false
          return
        }
        const dx = e.clientX - this.lastSurfaceDragPos.x
        const dy = e.clientY - this.lastSurfaceDragPos.y
        this.lastSurfaceDragPos = { x: e.clientX, y: e.clientY }
        this.cupolaView.yaw -= dx * 0.0042
        this.cupolaView.pitch = Math.max(
          -1.45,
          Math.min(0.85, this.cupolaView.pitch + dy * 0.0038),
        )
      }
      return
    }
    if (this.surfaceView) {
      if (this.isPointerDown) {
        if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
          this.isPointerDown = false
          return
        }
        const dx = e.clientX - this.lastSurfaceDragPos.x
        const dy = e.clientY - this.lastSurfaceDragPos.y
        this.lastSurfaceDragPos = { x: e.clientX, y: e.clientY }
        this.surfaceView.azimuth -= dx * 0.0042
        this.surfaceView.elevation = Math.max(
          -0.22,
          Math.min(1.48, this.surfaceView.elevation + dy * 0.0038),
        )
      }
      return
    }
    if (this.isPointerDown) return // dragging (OrbitControls rotate) — skip picking
    const now = performance.now()
    if (now - this.lastHoverCheck < 120) return
    this.lastHoverCheck = now
    const idx = this.pick(e.clientX, e.clientY, 8)
    if (idx !== this.hoverIdx) {
      this.hoverIdx = idx
      this.renderer.domElement.style.cursor = idx !== null ? 'pointer' : 'grab'
    }
    this.cb.onHover(idx, e.clientX, e.clientY)
  }

  private onContextLost = (e: Event) => {
    e.preventDefault()
    this.contextLost = true
    cancelAnimationFrame(this.raf)
    this.cb.onContextLost()
  }

  private onContextRestored = () => {
    this.contextLost = false
    this.cb.onContextRestored()
    this.loop()
  }

  private onReducedMotionChange = (event: MediaQueryListEvent) => {
    this.reducedMotion = event.matches
    this.controls.autoRotate = !event.matches
  }

  private onVisibility = () => {
    this.hidden = document.hidden
    if (!this.hidden && !this.contextLost && !this.disposed) {
      cancelAnimationFrame(this.raf)
      this.loop()
    }
  }

  private updateSun(simMs: number, sunPosition: CartesianPosition) {
    this.sun.position.set(sunPosition.x, sunPosition.y, sunPosition.z)
    this.tmpVec1.copy(this.sun.position).normalize()
    ;(this.earthMat.uniforms.uSunDir.value as THREE.Vector3).copy(this.tmpVec1)
    ;(this.earthAtmoMat.uniforms.uSunDir.value as THREE.Vector3).copy(this.tmpVec1)
    if (this.moonMat.uniforms.uSunDir) {
      ;(this.moonMat.uniforms.uSunDir.value as THREE.Vector3).copy(this.tmpVec1)
    }
    const sunSpin = ((simMs - J2000_MS) / (25.38 * 86_400_000)) * Math.PI * 2
    this.tmpSpinQuat.setFromAxisAngle(Z_AXIS, sunSpin % (Math.PI * 2))
    this.sun.quaternion.copy(this.sunPoleQuat).multiply(this.tmpSpinQuat)
  }

  /** FPS meter + quality cap reduction if the device cannot keep up. */
  private monitorPerf(now: number) {
    // fps meter, reported ~once per second
    this.fpsCount++
    if (this.fpsWindowStart === 0) this.fpsWindowStart = now
    const windowMs = now - this.fpsWindowStart
    if (windowMs >= 1000) {
      this.cb.onFps?.(Math.round((this.fpsCount * 1000) / windowMs))
      this.fpsCount = 0
      this.fpsWindowStart = now
    }
    if (this.dprReduced) return
    if (this.lastFrameT) this.frameTimes.push(now - this.lastFrameT)
    if (this.frameTimes.length >= 120) {
      const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length
      this.frameTimes.length = 0
      const profile = GRAPHICS_QUALITY_PROFILES[this.qualityPreset]
      if (avg > profile.degradeFrameMs && this.appliedDpr > 1) {
        this.dprReduced = true
        this.applySize()
      }
    }
    this.lastFrameT = now
  }

  private loop = () => {
    if (this.disposed || this.contextLost) return
    if (this.hidden) return // paused while the tab is hidden
    this.raf = requestAnimationFrame(this.loop)
    const simMs = this.cb.getSimTime()
    const simS = simMs / 1000

    this.reusableDate.setTime(simMs)
    this.earth.rotation.z = satellite.gstime(this.reusableDate)
    const cloudDriftRad = simS * 2.4e-6 + (this.reducedMotion ? 0 : performance.now() * 1.5e-6)
    this.clouds.rotation.z = this.earth.rotation.z + cloudDriftRad
    this.earthMat.uniforms.uCloudOffset.value =
      (((this.clouds.rotation.z - this.earth.rotation.z) / (Math.PI * 2)) % 1 + 1) % 1
    const nowS = performance.now() * 0.001
    const dtS = this.lastLoopS > 0 ? Math.min(0.1, Math.max(0, nowS - this.lastLoopS)) : 0.016
    this.lastLoopS = nowS
    this.earthMat.uniforms.uTime.value = nowS
    this.moonMat.uniforms.uTime.value = nowS
    this.sunMat.uniforms.uTime.value = nowS
    ;(this.sunCorona.material as THREE.ShaderMaterial).uniforms.uTime.value = nowS
    if (this.starsMat) {
      this.starsMat.uniforms.uTime.value = nowS
    }
    if (this.deepFieldStarsMat) {
      this.deepFieldStarsMat.uniforms.uTime.value = nowS
    }
    const planetPositions = getGeocentricScenePositions(simMs)
    this.updateSun(simMs, planetPositions.sun)
    this.updateComets(simMs, nowS, planetPositions)
    this.updateLagrangePoints(simMs, performance.now())
    if (this.probeGroup?.visible) {
      for (const probe of this.probeGroup.children) {
        const definition = probe.userData.probe as DeepSpaceProbe | undefined
        if (!definition) {
          throw new Error(`Invalid probe scene metadata: ${probe.name || 'unnamed probe'}`)
        }
        // Spacecraft trajectories are not conic sections, so a simulation time
        // outside the baked Horizons window hides the marker rather than
        // extrapolating a position the mission never had.
        const heliocentric = getProbeHeliocentricAu(definition.id, simMs)
        probe.visible = heliocentric !== null
        if (!heliocentric) continue
        const scene = compressHeliocentricPosition(heliocentric)
        probe.position.set(scene.x, scene.y, scene.z).add(this.sun.position)
        probe.lookAt(this.sun.position)
        const mats = probe.userData.spacecraftMaterials as THREE.ShaderMaterial[] | undefined
        if (mats) {
          this.tmpVec1.copy(this.sun.position).sub(probe.position).normalize()
          for (const m of mats) {
            ;(m.uniforms.uSunDir.value as THREE.Vector3).copy(this.tmpVec1)
          }
        }
      }
      if (this.probeTrajectoriesGroup) {
        this.probeTrajectoriesGroup.position.copy(this.sun.position)
      }
    }
    if (this.transferArcGroup.visible && this.transferPair) {
      this.transferArcGroup.position.copy(this.sun.position)
      if (!Number.isFinite(this.lastTransferBuildMs) || Math.abs(simMs - this.lastTransferBuildMs) > 6 * 3_600_000) {
        this.rebuildTransferArc(simMs)
      }
    }
    this.updateEclipseShadow(simMs)
    ;(this.cloudsMat.uniforms.uSunDir.value as THREE.Vector3).copy(
      this.earthMat.uniforms.uSunDir.value as THREE.Vector3,
    )

    // --- Moon animation & orbit positioning ---
    // Tidal locking keeps the Moon's prime meridian (+X local) facing Earth.
    const moonPosition = getSatelliteScenePosition('moon', simMs)
    this.moon.position.set(moonPosition.x, moonPosition.y, moonPosition.z)
    this.moon.rotation.z = Math.atan2(-moonPosition.y, -moonPosition.x)
    const earthSunDir = this.earthMat.uniforms.uSunDir.value as THREE.Vector3
    ;(this.moonMat.uniforms.uSunDir.value as THREE.Vector3).copy(earthSunDir)
    this.cmeImpactBoost = this.solarCmeWave.update(
      dtS,
      nowS,
      this.sun.position,
      this.earth.position,
      SUN_SCENE_RADIUS,
      this.reducedMotion,
    )
    this.earthAuroraCurtains.update(
      nowS,
      earthSunDir,
      this.liveKpIndex,
      this.cmeImpactBoost,
      this.currentTheme,
      this.reducedMotion,
    )
    this.magnetosphere.update(
      nowS,
      earthSunDir,
      this.liveKpIndex + this.cmeImpactBoost * 3.5,
      this.reducedMotion,
    )
    this.heliosphere.update(nowS, this.sun.position, this.reducedMotion)
    this.interstellarLayer.update(simMs, this.sun.position, nowS, this.reducedMotion)
    this.lightPulse.update(dtS, (id, out) => this.resolveLightPulseEndpoint(id, simMs, out))

    // Mutual Earth–Moon angular-disc eclipse occluders + phase-dependent Earthshine.
    ;(this.earthMat.uniforms.uOccluders.value as THREE.Vector4[])[0].set(
      moonPosition.x,
      moonPosition.y,
      moonPosition.z,
      MOON_RADIUS,
    )
    ;(this.cloudsMat.uniforms.uOccluders.value as THREE.Vector4[])[0].set(
      moonPosition.x,
      moonPosition.y,
      moonPosition.z,
      MOON_RADIUS,
    )
    ;(this.moonMat.uniforms.uOccluders.value as THREE.Vector4[])[0].set(0, 0, 0, EARTH_R_SCENE)
    const moonDist = Math.hypot(moonPosition.x, moonPosition.y, moonPosition.z) || 1
    const earthPhaseFromMoon =
      0.5 +
      0.5 *
        ((moonPosition.x * earthSunDir.x +
          moonPosition.y * earthSunDir.y +
          moonPosition.z * earthSunDir.z) /
          moonDist)
    this.moonMat.uniforms.uEarthshineGain.value = 0.04 + 0.24 * Math.max(0, earthPhaseFromMoon)

    // ── Planet Orbit Animation ────────────────────────────────────────────
    const sunPos = this.sun.position
    for (const prt of this.planetRuntimes) {
      this.animatePlanet(prt, simMs, sunPos, null, 0, planetPositions)
    }

    if (this.asteroidSwarm && (this.asteroidSwarm.mainBelt.visible || this.asteroidSwarm.kuiperBelt.visible)) {
      // Pure GPU shader uniforms — zero CPU matrix math or buffer uploads.
      this.asteroidSwarm.update(simS)
    }

    // Camera Fly-To, ISS Cupola, Surface Observer & Up-Close Focus Lerping
    if (this.cupolaView) {
      this.applyCupolaCamera()
    } else if (this.surfaceView) {
      this.applySurfaceObserverCamera()
    } else if (this.isCinematicTourActive) {
      const now = performance.now()
      const audioElapsedS = (now - this.tourStartTime) / 1000
      if (audioElapsedS >= this.tourAudioDurationS) {
        this.stopCinematicTour()
        this.cb.onTourEnded?.()
        return
      }

      const nextCueIndex = getCinematicTourCueIndex(audioElapsedS, this.tourAudioDurationS)
      if (nextCueIndex !== this.tourTargetIndex) {
        this.tourTargetIndex = nextCueIndex
        const nextBody = TOUR_SEQUENCE[this.tourTargetIndex]
        this.setFocusTarget(nextBody)
        this.cb.onTargetChanged?.(nextBody)
      }

      const tourBodyId = TOUR_SEQUENCE[this.tourTargetIndex]
      const targetInfo = this.getTargetBodyInfo(tourBodyId)
      if (targetInfo) {
        const bodyPos = this.tmpVec2
        targetInfo.mesh.getWorldPosition(bodyPos)
        const cueWindow = getCinematicTourCueWindow(this.tourTargetIndex, this.tourAudioDurationS)
        const cueProgress = Math.min(
          1,
          Math.max(0, (audioElapsedS - cueWindow.startS) / cueWindow.durationS),
        )

        const r = Math.max(0.4, targetInfo.radius * 3.4)
        const orbitAngle = 0.45 + cueProgress * Math.PI * 1.25
        const heightWave = Math.sin(cueProgress * Math.PI) * (r * 0.35)

        const camTargetPos = this.tmpVec4.set(
          bodyPos.x + Math.cos(orbitAngle) * r,
          bodyPos.y + heightWave,
          bodyPos.z + Math.sin(orbitAngle) * r,
        )

        this.controls.target.lerp(bodyPos, 0.08)
        this.camera.position.lerp(camTargetPos, 0.06)
        this.controls.update()
      }
    } else if (this.flyToActive) {
      const targetInfo = this.getTargetBodyInfo(this.focusTarget)
      if (targetInfo) {
        const currentTargetPos = this.tmpVec2
        targetInfo.mesh.getWorldPosition(currentTargetPos)
        const targetRadius = targetInfo.radius

        const elapsed = performance.now() - this.flyToStartTime
        const progress = this.flyToDurationMs <= 0
          ? 1
          : Math.min(1, elapsed / this.flyToDurationMs)
        const ease = 1 - Math.pow(1 - progress, 3)

        const dir = this.tmpVec3.copy(this.flyToStartCam).sub(this.flyToStartTarget).normalize()
        if (dir.lengthSq() < 0.01 || !isFinite(dir.x)) dir.set(0, -1, 0.5).normalize()
        const focusMultiplier =
          this.focusTarget === 'jupiter' ? 4.25 : this.focusTarget === 'saturn' ? 4.15 : 3.4
        const endCamPos = this.tmpVec4.copy(currentTargetPos).add(dir.multiplyScalar(Math.max(0.20, targetRadius * focusMultiplier)))

        this.controls.target.lerpVectors(this.flyToStartTarget, currentTargetPos, ease)
        this.camera.position.lerpVectors(this.flyToStartCam, endCamPos, ease)
        this.controls.update()

        if (progress >= 1) {
          this.flyToActive = false
          this.lastFocusPos.copy(currentTargetPos)
          this.hasLastFocusPos = true
        }
      }
    } else {
      // Lock-on tracking for moving celestial bodies
      const targetInfo = this.getTargetBodyInfo(this.focusTarget)
      if (targetInfo) {
        const currentTargetPos = this.tmpVec2
        targetInfo.mesh.getWorldPosition(currentTargetPos)
        if (this.hasLastFocusPos) {
          const delta = this.tmpVec3.copy(currentTargetPos).sub(this.lastFocusPos)
          this.camera.position.add(delta)
          this.controls.target.add(delta)
        } else {
          this.controls.target.copy(currentTargetPos)
        }
        this.lastFocusPos.copy(currentTargetPos)
        this.hasLastFocusPos = true
      } else if (this.selected === null && !this.follow) {
        this.controls.target.lerp(this.tmpVec1.set(0, 0, 0), 0.08)
        this.hasLastFocusPos = false
      }
    }

    const uS = Math.min(Math.max(simS - this.t0, 0), Math.max(this.t1 - this.t0, 0.001))
    for (const g of this.groups) g.mat.uniforms.uS.value = uS
    this.updateSatelliteThinning()

    if (this.selected !== null) {
      const p = this.eciPosition(this.selected, this.tmpV)
      if (p) {
        this.marker.position.copy(p)
        const pulse = 0.045 + 0.01 * Math.sin(performance.now() * 0.005)
        this.marker.scale.setScalar(pulse)

        // Permanently hide signalCone to ensure Earth stays clean without giant cyan circles
        this.signalCone.visible = false

        if (this.follow) {
          this.controls.target.lerp(p, 0.15)
          const camOffset = this.tmpVec2.copy(p).normalize().multiplyScalar(2.2)
          this.camera.position.lerp(this.tmpVec4.copy(p).add(camOffset), 0.08)
        }
      }
      const nowReal = performance.now()
      if (
        this.showOrbit &&
        nowReal - this.lastOrbitReal > 400 &&
        Math.abs(simMs - this.lastOrbitSim) > 6000
      ) {
        const pa = this.pastGeo.getAttribute('position') as THREE.BufferAttribute
        const fu = this.futureGeo.getAttribute('position') as THREE.BufferAttribute
        this.cb.orbitProvider(
          this.selected,
          simMs,
          pa.array as Float32Array,
          fu.array as Float32Array,
        )
        this.pastGeo.setDrawRange(0, ORBIT_SIDE)
        this.futureGeo.setDrawRange(0, ORBIT_SIDE)
        pa.needsUpdate = true
        fu.needsUpdate = true
        this.lastOrbitReal = nowReal
        this.lastOrbitSim = simMs
      }
      if (this.showFoot && nowReal - this.lastFootReal > 250) {
        this.lastFootReal = nowReal
        const f = this.cb.footprintProvider(this.selected, simMs)
        if (f) {
          const attr = this.footGeo.getAttribute('position') as THREE.BufferAttribute
          const arr = attr.array as Float32Array
          const c = new THREE.Vector3(f.x, f.y, f.z).normalize()
          const up = Math.abs(c.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)
          const t1v = new THREE.Vector3().crossVectors(c, up).normalize()
          const t2v = new THREE.Vector3().crossVectors(c, t1v).normalize()
          const R = 1.0028
          const cosA = Math.cos(f.ang)
          const sinA = Math.sin(f.ang)
          for (let i = 0; i <= FOOT_POINTS; i++) {
            const a = (i / FOOT_POINTS) * Math.PI * 2
            const dx = Math.cos(a) * sinA
            const dy = Math.sin(a) * sinA
            arr.set(
              [
                (c.x * cosA + t1v.x * dx + t2v.x * dy) * R,
                (c.y * cosA + t1v.y * dx + t2v.y * dy) * R,
                (c.z * cosA + t1v.z * dx + t2v.z * dy) * R,
              ],
              i * 3,
            )
          }
          this.footGeo.setDrawRange(0, FOOT_POINTS + 1)
          attr.needsUpdate = true
        } else {
          this.footGeo.setDrawRange(0, 0)
        }
      }
    }

    if (!this.surfaceView && !this.cupolaView) {
      this.controls.update()
    }
    this.updateTextureLod()
    this.sunOccluders[0].center.copy(this.earth.position)
    this.sunOccluders[1].center.copy(this.moon.position)
    const focusedOcc =
      this.focusTarget !== 'earth' && this.focusTarget !== 'moon' && this.focusTarget !== 'sun'
        ? this.getTargetBodyInfo(this.focusTarget)
        : null
    if (focusedOcc) {
      focusedOcc.mesh.getWorldPosition(this.sunOccluders[2].center)
      this.sunOccluders[2].radius = focusedOcc.radius
    } else {
      this.sunOccluders[2].radius = 0
    }
    this.sunEffects.update(
      nowS,
      this.camera,
      this.sun.position,
      this.sunOccluders,
      this.currentTheme,
      this.reducedMotion,
    )
    this.updateDeepSpaceExposure(performance.now())
    this.anchorSky()
    this.composer.render()
    this.monitorPerf(performance.now())
  }

  private animatePlanet(
    prt: PlanetRuntime,
    simMs: number,
    sunPos: THREE.Vector3,
    parentPos: THREE.Vector3 | null,
    parentRadius: number,
    planetPositions: ReturnType<typeof getGeocentricScenePositions>,
  ) {
    const { def, mesh, mat, moons } = prt
    const position = def.parent
      ? getSatelliteScenePosition(def.id as SatelliteBodyId, simMs)
      : planetPositions[def.id as PlanetaryBodyId]
    if (!position) {
      throw new Error(`Missing scene position for celestial body: ${def.id}`)
    }
    if (parentPos) {
      mesh.position.set(
        parentPos.x + position.x,
        parentPos.y + position.y,
        parentPos.z + position.z,
      )
    } else {
      mesh.position.set(position.x, position.y, position.z)
    }
    if (def.id === 'pluto') {
      // JPL's heliocentric Pluto approximation represents the system barycenter.
      // Shift Pluto opposite Charon so both bodies orbit their shared center.
      const charon = getSatelliteScenePosition('charon', simMs)
      const charonMassFraction = 0.1085
      mesh.position.x -= charon.x * charonMassFraction
      mesh.position.y -= charon.y * charonMassFraction
      mesh.position.z -= charon.z * charonMassFraction
    }
    if (prt.orbitLine) prt.orbitLine.position.copy(parentPos ?? sunPos)

    const rotSpeed = (2 * Math.PI) / (def.rotationPeriodHours * 3600)
    const spinZ = ((simMs / 1000) * rotSpeed * prt.spinSign) % (Math.PI * 2)
    this.tmpSpinQuat.setFromAxisAngle(Z_AXIS, spinZ)
    mesh.quaternion.copy(prt.poleQuat).multiply(this.tmpSpinQuat)

    // Calculate vector pointing from planet to Sun for accurate 3D lighting without garbage collection
    const bodySunDir = this.tmpVec1.copy(sunPos).sub(mesh.position).normalize()
    if (bodySunDir.lengthSq() < 0.001) bodySunDir.set(1, 0, 0)
    const nowS = performance.now() * 0.001
    mat.uniforms.uTime.value = nowS
    mat.uniforms.uDriftHours.value = this.reducedMotion ? 0 : (simMs - J2000_MS) / 3_600_000
    ;(mat.uniforms.uSunDir.value as THREE.Vector3).copy(bodySunDir)
    ;(mat.uniforms.uPlanetCenter.value as THREE.Vector3).copy(mesh.position)
    const ringNormal = (mat.uniforms.uRingNormal.value as THREE.Vector3)
      .set(0, 0, 1)
      .applyQuaternion(prt.poleQuat)
      .normalize()
    if (def.id === 'saturn') {
      const sunRingElev = Math.abs(bodySunDir.dot(ringNormal))
      mat.uniforms.uRingshine.value = 0.018 + 0.036 * sunRingElev
    }
    if (prt.atmo) {
      const atmoMat = prt.atmo.material as THREE.ShaderMaterial
      ;(atmoMat.uniforms.uSunDir.value as THREE.Vector3).copy(bodySunDir)
    }
    if (prt.extraCloudsMat) {
      prt.extraCloudsMat.uniforms.uTime.value = this.reducedMotion ? 0 : nowS
      ;(prt.extraCloudsMat.uniforms.uSunDir.value as THREE.Vector3).copy(bodySunDir)
    }
    if (prt.jupiterRing) {
      prt.jupiterRing.update(
        nowS,
        bodySunDir,
        mesh.position,
        spinZ,
        this.reducedMotion,
      )
    }
    if (prt.saturnRing) {
      prt.saturnRing.update(
        nowS,
        bodySunDir,
        mesh.position,
        spinZ,
        this.reducedMotion,
      )
    }
    if (prt.bandRing) {
      prt.bandRing.update(bodySunDir, mesh.position, spinZ)
    }
    if (prt.enceladusPlume) {
      prt.enceladusPlume.update(nowS, bodySunDir, this.reducedMotion)
    }
    if (prt.ioVolcanism) {
      // Detect Jovian eclipse so Io's lava calderas blaze during parent-planet shadow transit
      let inEclipse = 0
      if (parentPos && parentRadius > 0) {
        const toParent = this.tmpVec2.copy(parentPos).sub(mesh.position)
        const proj = toParent.dot(bodySunDir)
        if (proj > 0) {
          const perpSq = Math.max(0, toParent.lengthSq() - proj * proj)
          inEclipse = perpSq < parentRadius * parentRadius ? 1 : 0
        }
      }
      prt.ioVolcanism.update(nowS, bodySunDir, inEclipse, this.reducedMotion)
    }
    if (prt.ioPlasmaTorus) {
      prt.ioPlasmaTorus.update(
        nowS,
        this.camera.position.distanceTo(mesh.position),
        this.currentTheme,
        this.reducedMotion,
        this.magnetosphereEnabled,
      )
    }

    // Moon receives parent-planet eclipse umbra + phase-dependent parent planetshine.
    if (def.parent && parentPos && parentRadius > 0) {
      const occluders = mat.uniforms.uOccluders.value as THREE.Vector4[]
      occluders[0].set(parentPos.x, parentPos.y, parentPos.z, parentRadius)
      mat.uniforms.uOccluderCount.value = 1

      const shine = PARENT_PLANETSHINE[def.parent]
      if (shine) {
        const toParent = this.tmpVec2.copy(parentPos).sub(mesh.position)
        const dist = toParent.length()
        if (dist > 1e-4) {
          toParent.divideScalar(dist)
          ;(mat.uniforms.uPlanetshineDir.value as THREE.Vector3).copy(toParent)
          // Parent phase as seen from moon: +1 when moon lies toward Sun from parent.
          const parentPhase = Math.max(0, 0.5 - 0.5 * toParent.dot(bodySunDir))
          const gain = shine.intensity * (0.14 + 0.86 * parentPhase)
          ;(mat.uniforms.uPlanetshineColor.value as THREE.Vector3).set(
            shine.color[0] * gain,
            shine.color[1] * gain,
            shine.color[2] * gain,
          )
        }
      }
    }

    for (const m of moons) {
      this.animatePlanet(m, simMs, sunPos, mesh.position, def.radius, planetPositions)
    }

    // Host planet receives real-time transit eclipse shadows from its major moons
    // (evaluated after moons update above, so transit discs have zero frame lag).
    if (!def.parent && prt.transitCasters.length > 0) {
      const occluders = mat.uniforms.uOccluders.value as THREE.Vector4[]
      for (let i = 0; i < prt.transitCasters.length; i++) {
        const caster = prt.transitCasters[i]
        occluders[i].set(
          caster.mesh.position.x,
          caster.mesh.position.y,
          caster.mesh.position.z,
          caster.def.radius,
        )
      }
      mat.uniforms.uOccluderCount.value = prt.transitCasters.length
    }
  }

  private getTargetBodyInfo(id: CelestialBodyId): { mesh: THREE.Mesh; radius: number; name: string; ensureLoaded?: () => void } | null {
    if (id === 'earth') return { mesh: this.earth, radius: 1.0, name: '🌍 EARTH' }
    if (id === 'moon') return { mesh: this.moon, radius: MOON_RADIUS, name: '🌕 MOON' }
    if (id === 'sun') return { mesh: this.sun, radius: SUN_SCENE_RADIUS, name: '☀️ SUN' }

    const findInRuntimes = (list: PlanetRuntime[]): { mesh: THREE.Mesh; radius: number; name: string; ensureLoaded?: () => void } | null => {
      for (const prt of list) {
        if (prt.def.id === id) {
          return { mesh: prt.mesh, radius: prt.def.radius, name: `${prt.def.emoji} ${prt.def.name.toUpperCase()}`, ensureLoaded: prt.ensureLoaded }
        }
        const sub = findInRuntimes(prt.moons)
        if (sub) return sub
      }
      return null
    }
    return findInRuntimes(this.planetRuntimes)
  }

  /** Current viewport anchor for an in-scene celestial body. */
  getBodyScreenAnchor(id: CelestialBodyId): BodyScreenAnchor | null {
    const info = this.getTargetBodyInfo(id)
    if (!info) return null

    const rect = this.canvasRect
    if (rect.width === 0 || rect.height === 0) return null

    const center = this.tmpVec1
    const projected = this.tmpVec2
    const scale = this.tmpVec3
    info.mesh.getWorldPosition(center)
    const distance = this.camera.position.distanceTo(center)
    if (!Number.isFinite(distance) || distance <= 0) return null

    projected.copy(center).project(this.camera)
    if (projected.z < -1 || projected.z > 1) return null

    info.mesh.getWorldScale(scale)
    const worldRadius = info.radius * Math.max(scale.x, scale.y, scale.z)
    const radius = Math.max(
      12,
      (worldRadius / (distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2))) * (rect.height / 2),
    )

    return {
      x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-projected.y * 0.5 + 0.5) * rect.height,
      radius,
    }
  }

  startCinematicTour(audioDurationS: number) {
    if (!Number.isFinite(audioDurationS) || audioDurationS <= 0) {
      throw new Error(`Cinematic tour requires a valid narration duration, received ${audioDurationS}`)
    }
    if (this.surfaceView) this.exitSurfaceView(false)
    if (this.cupolaView) this.exitCupolaView(false)
    this.isCinematicTourActive = true
    this.tourTargetIndex = 0
    this.tourAudioDurationS = audioDurationS
    this.tourStartTime = performance.now()
    const firstBody = TOUR_SEQUENCE[0]
    this.setFocusTarget(firstBody)
    this.cb.onTargetChanged?.(firstBody)
  }

  stopCinematicTour() {
    this.isCinematicTourActive = false
  }

  setEarthObservatoryEvents(events: EarthEvent[]) {
    let previousTexture: THREE.Texture | null = null
    for (const child of this.earthObservatoryMarkers.children) {
      if (child instanceof THREE.Sprite) {
        previousTexture ??= child.material.map
        child.material.dispose()
      }
    }
    previousTexture?.dispose()
    this.earthObservatoryMarkers.clear()
    if (events.length === 0) return

    const markerTexture = makeRingTexture()
    for (const event of events.slice(0, 48)) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: markerTexture,
          color: event.kind === 'earthquake' ? 0xfb923c : 0x34d399,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        }),
      )
      sprite.position.copy(latLonToBodyLocal(event.lat, event.lon, 1.022))
      sprite.scale.setScalar(event.kind === 'earthquake' ? 0.038 : 0.032)
      sprite.userData = { earthEvent: event }
      this.earthObservatoryMarkers.add(sprite)
    }
    this.earthObservatoryMarkers.visible = this.focusTarget === 'earth'
  }

  setAuroraOverlay(points: AuroraPoint[]) {
    this.auroraOverlay.geometry.dispose()
    if (points.length === 0) {
      this.auroraOverlay.geometry = new THREE.BufferGeometry()
      this.auroraOverlay.visible = false
      return
    }
    const stride = Math.max(1, Math.ceil(points.length / 1200))
    const sampled = points.filter((_, index) => index % stride === 0)
    const positions = new Float32Array(sampled.length * 3)
    const colors = new Float32Array(sampled.length * 3)
    sampled.forEach((point, index) => {
      const p = latLonToBodyLocal(point.lat, point.lon, 1.027)
      positions.set([p.x, p.y, p.z], index * 3)
      const intensity = THREE.MathUtils.clamp(point.probability / 100, 0.1, 1)
      colors.set([0.22 + intensity * 0.35, 0.25 + intensity * 0.25, 0.75 + intensity * 0.25], index * 3)
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.auroraOverlay.geometry = geometry
    this.auroraOverlay.visible = this.focusTarget === 'earth'
  }

  showBodyCoordinate(bodyId: CelestialBodyId, lat: number, lon: number) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new Error(`Invalid ${bodyId} coordinate: lat=${lat}, lon=${lon}`)
    }
    const body = this.getTargetBodyInfo(bodyId)
    if (!body) throw new Error(`Cannot show coordinate for unknown body: ${bodyId}`)
    const localPosition = latLonToBodyLocal(lat, lon, body.radius * 1.032)
    body.mesh.updateMatrixWorld(true)
    this.pinMarker.position.copy(localPosition.applyMatrix4(body.mesh.matrixWorld))
    this.pinMarker.visible = true
  }

  showEarthCoordinate(lat: number, lon: number) {
    this.showBodyCoordinate('earth', lat, lon)
  }

  // Upgrades only the colour texture to 8K on focus. Bump/specular are scalar
  // masks (height field, specular mask) sampled at a coarse UV offset for a
  // finite-difference gradient — the 2K versions loaded at startup are already
  // plenty of resolution, so there is no 8K bump/specular upgrade.
  /**
   * The Moon's colour map upgrades to 8K on focus and drops back to the 4K
   * preview once the camera leaves, like every other body. The 8K level costs
   * about 179 MiB decoded, which is too much to hold for a whole session after
   * one visit.
   */
  private loadMoonHighResolution() {
    if (!this.moonLod) {
      this.moonLod = createTextureLod({
        bodyId: 'moon',
        textureUrl: `${import.meta.env.BASE_URL}textures/moon-8k.jpg`,
        radius: MOON_RADIUS,
        preview: this.moonPreviewTex,
        loader: new THREE.TextureLoader(),
        anisotropy: 16,
        apply: (texture) => {
          this.moonMat.uniforms.uMoonTex.value = texture
        },
        isDisposed: () => this.disposed,
      })
    }
    this.moonLod.request()
  }

  /**
   * Places the observer camera directly above a surface coordinate on any
   * planet or moon so the user can pan 360° across the local sky, rings,
   * moons, Milky Way, and AM0 white Sun while riding with the rotating world.
   */
  enterSurfaceView(bodyId: CelestialBodyId, lat: number, lon: number, label: string): boolean {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return false
    }
    const info = this.getTargetBodyInfo(bodyId)
    if (!info) return false

    if (this.cupolaView) this.exitCupolaView(false)
    this.isCinematicTourActive = false
    this.flyToActive = false
    this.focusTarget = bodyId
    if (bodyId === 'moon') this.loadMoonHighResolution()
    info.ensureLoaded?.()
    this.pinMarker.visible = false
    this.controls.enabled = false
    this.controls.autoRotate = false

    // Tight near plane keeps the curved local horizon clean without clipping nearby terrain.
    this.camera.near = Math.max(0.00015, Math.min(0.02, info.radius * 0.0012))
    this.camera.updateProjectionMatrix()

    // Compute smart initial sky gaze: prefer host planet (for moons), else Sun, else East horizon.
    info.mesh.updateMatrixWorld(true)
    const localPos = latLonToBodyLocal(lat, lon, info.radius * 1.0045)
    const localUp = localPos.clone().normalize()
    const rawEast = new THREE.Vector3().crossVectors(Z_AXIS, localUp)
    const localEast = rawEast.lengthSq() > 1e-6 ? rawEast.normalize() : new THREE.Vector3(0, 1, 0)
    const localNorth = new THREE.Vector3().crossVectors(localUp, localEast).normalize()

    const worldPos = localPos.clone().applyMatrix4(info.mesh.matrixWorld)
    const worldUp = localUp.clone().transformDirection(info.mesh.matrixWorld).normalize()
    const worldEast = localEast.clone().transformDirection(info.mesh.matrixWorld).normalize()
    const worldNorth = localNorth.clone().transformDirection(info.mesh.matrixWorld).normalize()

    let azimuth = Math.PI * 0.5
    let elevation = 0.24

    const aimTarget = (targetWorld: THREE.Vector3): boolean => {
      const toTarget = this.tmpVec1.copy(targetWorld).sub(worldPos)
      if (toTarget.lengthSq() < 1e-8) return false
      toTarget.normalize()
      const upDot = toTarget.dot(worldUp)
      if (upDot < -0.04) return false
      const nDot = toTarget.dot(worldNorth)
      const eDot = toTarget.dot(worldEast)
      azimuth = Math.atan2(eDot, nDot)
      elevation = Math.max(0.08, Math.min(1.25, Math.asin(Math.max(-1, Math.min(1, upDot)))))
      return true
    }

    const parentPos = this.findParentWorldPosition(bodyId)
    const aimedAtParent = parentPos ? aimTarget(parentPos) : false
    if (!aimedAtParent) {
      aimTarget(this.sun.position)
    }

    this.surfaceView = { bodyId, lat, lon, label, azimuth, elevation }
    this.applySurfaceObserverCamera()
    this.cb.onSurfaceViewChanged?.({
      bodyId,
      lat,
      lon,
      label,
      sunElevationDeg: this.surfaceView.sunElevationDeg,
      skyPhase: this.surfaceView.skyPhase,
      hasAtmosphere: this.surfaceView.hasAtmosphere,
    })
    return true
  }

  /** Leaves surface observer mode and smoothly returns camera controls to orbital view. */
  exitSurfaceView(flyBackToOrbit = true) {
    if (!this.surfaceView) return
    const bodyId = this.surfaceView.bodyId
    this.surfaceView = null
    this.surfaceStarVisibility = 1.0
    this.surfaceTwinkle = 0.0
    this.surfaceSkyDome?.update({
      bodyId: null,
      localUp: Z_AXIS,
      sunDir: this.earthMat.uniforms.uSunDir.value as THREE.Vector3,
    })
    this.camera.up.set(0, 0, 1)
    this.controls.enabled = true
    this.controls.autoRotate = !this.reducedMotion

    const info = this.getTargetBodyInfo(bodyId)
    if (info) {
      this.camera.near = Math.max(0.001, Math.min(0.1, info.radius * 0.08))
      this.camera.updateProjectionMatrix()
      this.controls.minDistance = Math.max(0.005, info.radius * 1.1)
      this.controls.maxDistance = 8000.0
      if (flyBackToOrbit) {
        info.mesh.getWorldPosition(this.tmpVec1)
        const outward = this.camera.position.clone().sub(this.tmpVec1)
        if (outward.lengthSq() < 1e-6) outward.set(0, -1, 0.4)
        outward.normalize()
        this.flyToStartCam.copy(this.tmpVec1).addScaledVector(outward, info.radius * 1.55)
        this.flyToStartTarget.copy(this.tmpVec1)
        this.controls.target.copy(this.tmpVec1)
        this.camera.position.copy(this.flyToStartCam)
        this.flyToActive = true
        this.flyToStartTime = performance.now()
        this.flyToDurationMs = this.reducedMotion ? 0 : 750
        this.hasLastFocusPos = false
      }
    }
    this.cb.onSurfaceViewChanged?.(null)
  }

  isSurfaceViewActive(): boolean {
    return this.surfaceView !== null
  }

  private findParentWorldPosition(bodyId: CelestialBodyId): THREE.Vector3 | null {
    if (bodyId === 'moon') {
      return this.earth.getWorldPosition(this.tmpVec4)
    }
    for (const prt of this.planetRuntimes) {
      for (const m of prt.moons) {
        if (m.def.id === bodyId) {
          return prt.mesh.getWorldPosition(this.tmpVec4)
        }
      }
    }
    return null
  }

  private applySurfaceObserverCamera() {
    if (!this.surfaceView) return
    const info = this.getTargetBodyInfo(this.surfaceView.bodyId)
    if (!info) {
      this.exitSurfaceView(false)
      return
    }
    info.mesh.updateMatrixWorld(true)
    const localPos = latLonToBodyLocal(
      this.surfaceView.lat,
      this.surfaceView.lon,
      info.radius * 1.0045,
    )
    const localUp = this.tmpVec1.copy(localPos).normalize()
    const rawEast = this.tmpVec2.crossVectors(Z_AXIS, localUp)
    if (rawEast.lengthSq() > 1e-6) rawEast.normalize()
    else rawEast.set(0, 1, 0)
    const localNorth = this.tmpVec3.crossVectors(localUp, rawEast).normalize()

    const worldPos = localPos.applyMatrix4(info.mesh.matrixWorld)
    const worldUp = localUp.transformDirection(info.mesh.matrixWorld).normalize()
    const worldEast = rawEast.transformDirection(info.mesh.matrixWorld).normalize()
    const worldNorth = localNorth.transformDirection(info.mesh.matrixWorld).normalize()

    const cosEl = Math.cos(this.surfaceView.elevation)
    const sinEl = Math.sin(this.surfaceView.elevation)
    const cosAz = Math.cos(this.surfaceView.azimuth)
    const sinAz = Math.sin(this.surfaceView.azimuth)

    const lookOffset = Math.max(0.5, info.radius * 2.0)
    const lookTarget = this.tmpVec4
      .copy(worldPos)
      .addScaledVector(worldNorth, cosEl * cosAz * lookOffset)
      .addScaledVector(worldEast, cosEl * sinAz * lookOffset)
      .addScaledVector(worldUp, sinEl * lookOffset)

    this.camera.position.copy(worldPos)
    this.camera.up.copy(worldUp)
    this.camera.lookAt(lookTarget)
    this.controls.target.copy(lookTarget)

    // Update physical surface atmospheric sky dome (Earth blue/sunset, Mars dusty/blue sunset, vacuum on airless moons)
    if (this.surfaceSkyDome) {
      const sunFromObs = this.tmpVec4.copy(this.sun.position).sub(worldPos)
      if (sunFromObs.lengthSq() > 1e-6) sunFromObs.normalize()
      else sunFromObs.set(1, 0, 0)
      const sky = this.surfaceSkyDome.update({
        bodyId: this.surfaceView.bodyId,
        localUp: worldUp,
        sunDir: sunFromObs,
      })
      this.surfaceStarVisibility = sky.starVisibility
      this.surfaceTwinkle = sky.twinkle
      if (
        this.surfaceView.skyPhase !== sky.skyPhase ||
        this.surfaceView.hasAtmosphere !== sky.hasAtmosphere ||
        Math.abs((this.surfaceView.sunElevationDeg ?? 999) - sky.sunElevationDeg) >= 2
      ) {
        this.surfaceView.skyPhase = sky.skyPhase
        this.surfaceView.hasAtmosphere = sky.hasAtmosphere
        this.surfaceView.sunElevationDeg = sky.sunElevationDeg
        this.cb.onSurfaceViewChanged?.({
          bodyId: this.surfaceView.bodyId,
          lat: this.surfaceView.lat,
          lon: this.surfaceView.lon,
          label: this.surfaceView.label,
          skyPhase: sky.skyPhase,
          hasAtmosphere: sky.hasAtmosphere,
          sunElevationDeg: sky.sunElevationDeg,
        })
      }
    }
  }

  /**
   * Locks the camera inside an orbiting spacecraft's LVLH (Local Vertical,
   * Local Horizontal) frame — designed for the ISS Cupola window overlooking
   * Earth's curved horizon, city lights, clouds, and 3D polar auroras.
   */
  enterCupolaView(satIndex: number, norad: number, label: string): boolean {
    const pos = this.eciPosition(satIndex, this.tmpVec1)
    if (!pos || pos.lengthSq() < 0.9) return false
    if (this.surfaceView) this.exitSurfaceView(false)

    this.isCinematicTourActive = false
    this.flyToActive = false
    this.focusTarget = 'earth'
    this.controls.enabled = false
    this.controls.autoRotate = false
    this.pinMarker.visible = false

    this.camera.near = 0.002
    this.camera.updateProjectionMatrix()

    this.cupolaView = {
      satIndex,
      norad,
      label,
      yaw: 0,
      pitch: -0.58, // natural downward Cupola vista across Earth's horizon
    }
    this.applyCupolaCamera()
    this.cb.onCupolaViewChanged?.({ satIndex, norad, label })
    return true
  }

  exitCupolaView(flyBackToOrbit = true) {
    if (!this.cupolaView) return
    this.cupolaView = null
    this.camera.up.set(0, 0, 1)
    this.camera.near = 0.08
    this.camera.updateProjectionMatrix()
    this.controls.enabled = true
    this.controls.autoRotate = !this.reducedMotion
    if (flyBackToOrbit) {
      this.focusTarget = 'earth'
      this.controls.target.set(0, 0, 0)
      this.camera.position.set(1.0, -2.75, 1.35)
      this.hasLastFocusPos = false
    }
    this.cb.onCupolaViewChanged?.(null)
  }

  isCupolaViewActive(): boolean {
    return this.cupolaView !== null
  }

  private applyCupolaCamera() {
    if (!this.cupolaView) return
    const pos = this.eciPosition(this.cupolaView.satIndex, this.tmpVec1)
    if (!pos || pos.lengthSq() < 0.9) {
      this.exitCupolaView(true)
      return
    }
    const radialUp = this.tmpVec2.copy(pos).normalize()
    const vel = this.eciVelocity(this.cupolaView.satIndex, this.tmpVec3)
    let prograde = this.tmpVec3
    if (vel && vel.lengthSq() > 1e-12) {
      // Project velocity orthogonal to radialUp to obtain local horizontal orbital forward
      prograde.addScaledVector(radialUp, -vel.dot(radialUp))
      if (prograde.lengthSq() > 1e-12) prograde.normalize()
      else prograde.set(0, 1, 0)
    } else {
      prograde = this.tmpVec3.crossVectors(Z_AXIS, radialUp)
      if (prograde.lengthSq() > 1e-6) prograde.normalize()
      else prograde.set(1, 0, 0)
    }
    const right = this.tmpVec4.crossVectors(prograde, radialUp).normalize()

    const cosP = Math.cos(this.cupolaView.pitch)
    const sinP = Math.sin(this.cupolaView.pitch)
    const cosY = Math.cos(this.cupolaView.yaw)
    const sinY = Math.sin(this.cupolaView.yaw)

    const lookDirX =
      prograde.x * (cosP * cosY) + right.x * (cosP * sinY) + radialUp.x * sinP
    const lookDirY =
      prograde.y * (cosP * cosY) + right.y * (cosP * sinY) + radialUp.y * sinP
    const lookDirZ =
      prograde.z * (cosP * cosY) + right.z * (cosP * sinY) + radialUp.z * sinP

    this.camera.position.copy(pos)
    this.camera.up.copy(radialUp)
    this.controls.target.set(pos.x + lookDirX, pos.y + lookDirY, pos.z + lookDirZ)
    this.camera.lookAt(this.controls.target)
  }

  setFocusTarget(target: CelestialBodyId) {
    if (this.surfaceView) this.exitSurfaceView(false)
    if (this.cupolaView) this.exitCupolaView(false)
    const isSameTarget = this.focusTarget === target
    this.focusTarget = target
    this.pinMarker.visible = false
    this.marker.visible = false
    this.signalCone.visible = false
    this.earthObservatoryMarkers.visible = target === 'earth'
    this.fireballMarkers.visible = target === 'earth' && this.fireballMarkers.children.length > 0
    this.auroraOverlay.visible =
      target === 'earth' && this.auroraOverlay.geometry.getAttribute('position') !== undefined
    const info = this.getTargetBodyInfo(target)
    if (!info) return
    if (target === 'moon') this.loadMoonHighResolution()
    info.ensureLoaded?.()

    // Dynamically adjust camera near clipping plane so small moons are never sliced off
    this.camera.near = Math.max(0.001, Math.min(0.1, info.radius * 0.08))
    this.camera.updateProjectionMatrix()

    this.controls.minDistance = Math.max(0.005, info.radius * 1.1)
    this.controls.maxDistance = 8000.0

    if (!isSameTarget || !this.flyToActive) {
      this.flyToActive = true
      this.flyToStartTime = performance.now()
      this.flyToStartCam.copy(this.camera.position)
      this.flyToStartTarget.copy(this.controls.target)
      this.flyToDurationMs = this.flyToDuration(info.mesh)
      this.hasLastFocusPos = false
    }
  }

  /** Transition length scaled by travel distance; zero under reduced motion. */
  private flyToDuration(targetMesh: THREE.Object3D): number {
    if (this.reducedMotion) return 0
    const destination = targetMesh.getWorldPosition(this.tmpVec1)
    const travel = destination.distanceTo(this.flyToStartTarget)
    if (!Number.isFinite(travel)) return FLY_TO_MAX_MS
    const span = Math.min(1, travel / FLY_TO_FULL_DISTANCE)
    return FLY_TO_MIN_MS + (FLY_TO_MAX_MS - FLY_TO_MIN_MS) * Math.sqrt(span)
  }

  /**
   * Thins the satellite shell as the camera closes on the focused body. The
   * feed order is unrelated to orbital position, so a draw-range prefix is an
   * unbiased spatial sample and costs nothing per frame.
   */
  private updateSatelliteThinning() {
    const distance = this.camera.position.distanceTo(this.controls.target)
    const openness = Math.min(
      1,
      Math.max(0, (distance - SATELLITE_THIN_NEAR) / (SATELLITE_THIN_FAR - SATELLITE_THIN_NEAR)),
    )
    const keep = SATELLITE_MIN_KEEP + (1 - SATELLITE_MIN_KEEP) * openness
    if (Math.abs(keep - this.satelliteThinning) < 0.01) return
    this.satelliteThinning = keep
    for (const group of this.groups) {
      group.points.geometry.setDrawRange(0, Math.max(1, Math.ceil(group.count * keep)))
    }
  }

  /** Fraction of the satellite shell currently drawn, for the HUD status port. */
  getSatelliteThinning(): number {
    return this.satelliteThinning
  }

  setTheme(theme: 'dark' | 'light') {
    this.currentTheme = theme
    if (theme === 'light') {
      // Cool daylight space keeps planet texture contrast while making the scene readable.
      this.scene.background = new THREE.Color(0xe8f1f6)
      this.renderer.setClearColor(0xe8f1f6, 1)
      if (this.deepSpaceSky) this.deepSpaceSky.mesh.visible = false
      if (this.deepFieldStars) this.deepFieldStars.visible = false
      if (this.starsMat) {
        // Star colours are multiplied down to a dark slate so the real sky
        // stays visible against a bright background.
        this.starsMat.uniforms.uTint.value.setHex(0x173a52)
        this.starsMat.uniforms.uOpacity.value = LIGHT_SKY_STAR_OPACITY
        this.starsMat.uniforms.uIsLight.value = 1
        this.starsMat.uniforms.uSizeScale.value = 1
        if (this.starsMat.blending !== THREE.NormalBlending) {
          this.starsMat.blending = THREE.NormalBlending
          this.starsMat.needsUpdate = true
        }
      }
      this.sunMat.uniforms.uIsLight.value = 1
      ;(this.sunCorona.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.22
      this.renderer.toneMappingExposure = 1.12
      this.bloom.radius = 0.16
      this.bloom.threshold = 1.35
      this.syncBloomStrength()
    } else {
      // Deep Dark Space Theme
      this.scene.background = null
      this.renderer.setClearColor(0x000000, 1)
      if (this.deepSpaceSky) this.deepSpaceSky.mesh.visible = true
      if (this.deepFieldStars) this.deepFieldStars.visible = true
      if (this.starsMat) {
        this.starsMat.uniforms.uTint.value.setHex(0xffffff)
        this.starsMat.uniforms.uOpacity.value = DARK_SKY_STAR_OPACITY
        this.starsMat.uniforms.uIsLight.value = 0
        this.starsMat.uniforms.uSizeScale.value = 2.1
        if (this.starsMat.blending !== THREE.AdditiveBlending) {
          this.starsMat.blending = THREE.AdditiveBlending
          this.starsMat.needsUpdate = true
        }
      }
      this.sunMat.uniforms.uIsLight.value = 0
      ;(this.sunCorona.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 1.0
      this.renderer.toneMappingExposure = 1.05
      this.bloom.radius = 0.42
      this.bloom.threshold = 1.15
      this.syncBloomStrength()
    }
    for (const rt of this.planetRuntimes) {
      rt.jupiterRing?.setTheme(theme)
      rt.saturnRing?.setTheme(theme)
    }
  }

  setPlanetaryOrbitsVisible(v: boolean) {
    if (this.moonOrbitLine) this.moonOrbitLine.visible = v
    for (const rt of this.planetRuntimes) {
      if (rt.orbitLine) rt.orbitLine.visible = v
      for (const m of rt.moons) {
        if (m.orbitLine) m.orbitLine.visible = v
      }
    }
  }

  setProbesVisible(v: boolean) {
    if (this.probeGroup) this.probeGroup.visible = v
    if (this.probeTrajectoriesGroup) this.probeTrajectoriesGroup.visible = v
  }

  /** Smoothly aims the camera at a deep-space probe's current Horizons scene position. */
  focusProbe(probeId: string): boolean {
    if (this.surfaceView) this.exitSurfaceView(false)
    if (this.cupolaView) this.exitCupolaView(false)
    const simMs = this.cb.getSimTime()
    const heliocentric = getProbeHeliocentricAu(probeId, simMs)
    if (!heliocentric) return false
    this.setProbesVisible(true)
    const scenePos = compressHeliocentricPosition(heliocentric)
    const targetWorld = new THREE.Vector3(scenePos.x, scenePos.y, scenePos.z).add(this.sun.position)
    this.flyToActive = false
    this.controls.target.copy(targetWorld)
    const offset = targetWorld.clone().normalize().multiplyScalar(2.2)
    if (offset.lengthSq() < 0.5) offset.set(1.5, 1.1, 1.5)
    this.camera.position.copy(targetWorld).add(offset)
    this.controls.update()
    return true
  }

  /** Energy-scaled NASA CNEOS fireball entry markers on Earth's surface. */
  setFireballMarkers(fireballs: Fireball[]) {
    let previousTexture: THREE.Texture | null = null
    for (const child of this.fireballMarkers.children) {
      if (child instanceof THREE.Sprite) {
        previousTexture ??= child.material.map
        child.material.dispose()
      }
    }
    previousTexture?.dispose()
    this.fireballMarkers.clear()

    const located = fireballs.filter(
      (item): item is Fireball & { latitude: number; longitude: number } =>
        item.latitude !== null && item.longitude !== null,
    )
    if (located.length === 0) {
      this.fireballMarkers.visible = false
      return
    }

    const ringTex = makeRingTexture()
    for (const item of located.slice(0, 32)) {
      const kt = item.impactEnergyKt ?? 0.1
      const size = THREE.MathUtils.clamp(0.026 + Math.log10(Math.max(0.05, kt) + 1) * 0.032, 0.028, 0.09)
      const color = kt >= 1 ? 0xf43f5e : kt >= 0.3 ? 0xf97316 : 0xfbbf24
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: ringTex,
          color,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      )
      sprite.position.copy(latLonToBodyLocal(item.latitude, item.longitude, 1.032))
      sprite.scale.setScalar(size)
      sprite.userData = { fireball: item }
      this.fireballMarkers.add(sprite)
    }
    this.fireballMarkers.visible = this.focusTarget === 'earth'
  }

  /**
   * 3D JPL CAD close-approach layer around Earth: a 1 LD lunar-distance reference
   * ring plus approach markers scaled logarithmically by lunar distance.
   */
  setCloseApproachOverlay(
    approaches: CloseApproachHighlight[],
    highlighted: CloseApproachHighlight | null = null,
  ) {
    for (const child of this.closeApproachGroup.children) {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        child.geometry.dispose()
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose())
        else child.material.dispose()
      }
    }
    this.closeApproachGroup.clear()

    if (approaches.length === 0) {
      this.closeApproachGroup.visible = false
      return
    }

    // 1 LD reference ring matches the Moon's mean scene radius (~9.5 Earth radii).
    const ldSceneRadius = 384_400 / 40_463.15789473684
    const ringPts: THREE.Vector3[] = []
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2
      ringPts.push(new THREE.Vector3(Math.cos(a) * ldSceneRadius, Math.sin(a) * ldSceneRadius, 0))
    }
    const ring = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.32,
      }),
    )
    this.closeApproachGroup.add(ring)

    const visibleItems = approaches.slice(0, 24)
    visibleItems.forEach((item, index) => {
      const ld = Math.max(0.05, lunarDistances(item.approach.distanceAu))
      // Inside 1 LD stays linear to the Moon ring; beyond 1 LD compresses logarithmically
      const sceneDist =
        ld <= 1
          ? Math.max(1.35, ld * ldSceneRadius)
          : ldSceneRadius * (1 + Math.log2(ld) * 0.45)
      // Deterministic azimuth/inclination derived from designation hash so markers never stack
      let hash = index * 2654435761
      for (let c = 0; c < item.approach.designation.length; c++) {
        hash = ((hash << 5) - hash + item.approach.designation.charCodeAt(c)) | 0
      }
      const az = (((hash >>> 0) % 360) * Math.PI) / 180
      const el = ((((hash >>> 8) % 60) - 30) * Math.PI) / 180
      const pos = new THREE.Vector3(
        sceneDist * Math.cos(el) * Math.cos(az),
        sceneDist * Math.cos(el) * Math.sin(az),
        sceneDist * Math.sin(el),
      )

      const isActive =
        highlighted !== null &&
        highlighted.approach.designation === item.approach.designation &&
        highlighted.approach.closeApproachDate === item.approach.closeApproachDate
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(isActive ? 0.2 : 0.11, 14, 14),
        new THREE.MeshBasicMaterial({ color: isActive ? 0xf43f5e : ld < 1 ? 0xf97316 : 0xfbbf24 }),
      )
      marker.position.copy(pos)
      this.closeApproachGroup.add(marker)

      if (isActive) {
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), pos]),
          new THREE.LineBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.75 }),
        )
        this.closeApproachGroup.add(line)
      }
    })

    this.closeApproachGroup.visible = true
  }

  /** Feeds live NOAA Kp geomagnetic index & GOES X-ray flare flux into 3D space-weather visuals. */
  setSpaceWeather(kpIndex: number | null, peakFlareFluxWm2: number | null) {
    if (typeof kpIndex === 'number' && Number.isFinite(kpIndex)) {
      this.liveKpIndex = Math.max(0, Math.min(9, kpIndex))
    }
    const activity = computeSolarActivityLevel(peakFlareFluxWm2)
    this.sunMat.uniforms.uActivity.value = activity
    this.sunEffects.setSolarActivity(activity)
  }

  /** Launches a 3D coronal mass ejection shockwave traveling from the Sun to Earth. */
  triggerSolarCmeWave(strength?: number) {
    const effectiveStrength =
      typeof strength === 'number' && Number.isFinite(strength)
        ? strength
        : Math.max(0.55, this.sunMat.uniforms.uActivity.value as number)
    this.solarCmeWave.trigger(effectiveStrength)
  }

  /** Enables or disables the real-time 3D solar eclipse umbra/penumbra shadow & ground track. */
  setEclipseShadowVisible(visible: boolean, referenceTimeMs?: number) {
    this.eclipseShadowEnabled = visible
    if (!visible) {
      this.eclipseShadowGroup.visible = false
      this.eclipseConeMesh.visible = false
      this.clearEclipseTrack()
      return
    }
    const targetMs = referenceTimeMs ?? this.cb.getSimTime()
    this.rebuildEclipseTrack(targetMs)
    this.updateEclipseShadow(targetMs)
  }

  private clearEclipseTrack() {
    if (this.eclipseTrackLine) {
      this.eclipseShadowGroup.remove(this.eclipseTrackLine)
      this.eclipseTrackLine.geometry.dispose()
      ;(this.eclipseTrackLine.material as THREE.Material).dispose()
      this.eclipseTrackLine = null
    }
    this.lastEclipseTrackDay = null
  }

  private rebuildEclipseTrack(centerTimeMs: number) {
    this.clearEclipseTrack()
    const track = sampleEclipseGroundTrack(centerTimeMs, 3.5, 3)
    this.lastEclipseTrackDay = Math.floor(centerTimeMs / 86_400_000)
    if (track.length < 2) return
    const pts = track.map((p) => latLonToBodyLocal(p.lat, p.lon, 1.022))
    this.eclipseTrackLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.85,
      }),
    )
    this.eclipseShadowGroup.add(this.eclipseTrackLine)
  }

  private updateEclipseShadow(simMs: number) {
    if (!this.eclipseShadowEnabled) return
    const dayKey = Math.floor(simMs / 86_400_000)
    if (this.lastEclipseTrackDay !== dayKey) {
      this.rebuildEclipseTrack(simMs)
    }
    const shadow = computeEclipseShadow(simMs)
    if (!shadow) {
      this.eclipseShadowGroup.visible = this.eclipseTrackLine !== null
      this.eclipseUmbraMesh.visible = false
      this.eclipsePenumbraMesh.visible = false
      this.eclipseConeMesh.visible = false
      return
    }

    this.eclipseShadowGroup.visible = true
    const normal = latLonToBodyLocal(shadow.lat, shadow.lon, 1).normalize()
    const surfacePos = normal.clone().multiplyScalar(1.019)
    const umbraPos = normal.clone().multiplyScalar(1.021)

    const penumbraSceneR = THREE.MathUtils.clamp(shadow.penumbraRadiusKm / EARTH_RADIUS_KM, 0.05, 0.55)
    const umbraSceneR = shadow.centralHit
      ? THREE.MathUtils.clamp(Math.max(shadow.umbraRadiusKm, 90) / EARTH_RADIUS_KM, 0.025, 0.14)
      : 0

    this.eclipsePenumbraMesh.visible = true
    this.eclipsePenumbraMesh.position.copy(surfacePos)
    this.eclipsePenumbraMesh.scale.setScalar(penumbraSceneR)
    this.eclipsePenumbraMesh.lookAt(normal.clone().multiplyScalar(2))

    this.eclipseUmbraMesh.visible = shadow.centralHit && umbraSceneR > 0
    if (this.eclipseUmbraMesh.visible) {
      this.eclipseUmbraMesh.position.copy(umbraPos)
      this.eclipseUmbraMesh.scale.setScalar(umbraSceneR)
      this.eclipseUmbraMesh.lookAt(normal.clone().multiplyScalar(2))
    }

    // Shadow cone connecting Moon to Earth's sub-shadow point in world space
    this.earth.updateMatrixWorld(true)
    const worldSurface = surfacePos.clone().applyMatrix4(this.earth.matrixWorld)
    const moonPos = this.moon.position
    const span = moonPos.distanceTo(worldSurface)
    if (Number.isFinite(span) && span > 0.2) {
      this.eclipseConeMesh.visible = true
      this.eclipseConeMesh.position.copy(worldSurface).add(moonPos).multiplyScalar(0.5)
      this.eclipseConeMesh.scale.set(1, span, 1)
      const dir = moonPos.clone().sub(worldSurface).normalize()
      this.eclipseConeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    } else {
      this.eclipseConeMesh.visible = false
    }
  }

  /** Draws or clears a Sun-anchored 3D Hohmann transfer arc between two planets. */
  setTransferArc(from: PlanetaryBodyId | null, to: PlanetaryBodyId | null) {
    if (!from || !to || from === to) {
      this.transferPair = null
      this.transferArcGroup.visible = false
      this.clearTransferArc()
      return
    }
    this.transferPair = { from, to }
    this.rebuildTransferArc(this.cb.getSimTime())
    this.transferArcGroup.position.copy(this.sun.position)
    this.transferArcGroup.visible = true
  }

  private clearTransferArc() {
    for (const child of this.transferArcGroup.children) {
      if (child instanceof THREE.Line || child instanceof THREE.Mesh) {
        child.geometry.dispose()
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose())
        else child.material.dispose()
      }
    }
    this.transferArcGroup.clear()
  }

  private rebuildTransferArc(simMs: number) {
    this.clearTransferArc()
    if (!this.transferPair) return
    this.lastTransferBuildMs = simMs
    const pts = sampleHohmannArcScene(this.transferPair.from, this.transferPair.to, simMs, 96).map(
      ({ x, y, z }) => new THREE.Vector3(x, y, z),
    )
    if (pts.length < 2) return
    const arc = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.9,
      }),
    )
    this.transferArcGroup.add(arc)

    const startMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0x34d399 }),
    )
    startMarker.position.copy(pts[0])
    this.transferArcGroup.add(startMarker)

    const endMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
    )
    endMarker.position.copy(pts[pts.length - 1])
    this.transferArcGroup.add(endMarker)
  }

  /**
   * Loads a daily NASA GIBS equirectangular satellite layer (MODIS Clouds,
   * VIIRS Thermal, or VIIRS True Color) onto the Earth globe overlay sphere.
   */
  setGibsLayer(
    layer: GibsLayerId | null,
    dateIso: string,
    callbacks?: { onLoaded?: () => void; onError?: (message: string) => void },
  ) {
    const requestId = ++this.gibsRequestId
    if (!layer) {
      this.gibsMesh.visible = false
      if (this.gibsTexture) {
        this.gibsTexture.dispose()
        this.gibsTexture = null
        this.gibsMat.map = null
        this.gibsMat.needsUpdate = true
      }
      return
    }
    let url: string
    try {
      url = buildGibsSnapshotUrl(layer, dateIso)
    } catch (error) {
      callbacks?.onError?.(error instanceof Error ? error.message : String(error))
      return
    }
    const spec = GIBS_LAYERS[layer]
    const loader = new THREE.TextureLoader()
    loader.setCrossOrigin('anonymous')
    loader.load(
      url,
      (texture) => {
        if (this.disposed || this.gibsRequestId !== requestId) {
          texture.dispose()
          return
        }
        texture.colorSpace = THREE.SRGBColorSpace
        texture.anisotropy = 4
        this.gibsTexture?.dispose()
        this.gibsTexture = texture
        this.gibsMat.map = texture
        this.gibsMat.opacity = spec.opacity
        this.gibsMat.needsUpdate = true
        this.gibsMesh.visible = true
        callbacks?.onLoaded?.()
      },
      undefined,
      () => {
        if (this.disposed || this.gibsRequestId !== requestId) return
        callbacks?.onError?.(`NASA GIBS layer "${spec.layerName}" failed to load for ${dateIso}`)
      },
    )
  }

  setConstellationsVisible(vis: boolean) {
    if (this.constellationGroup) this.constellationGroup.visible = vis
  }

  setMessierVisible(vis: boolean) {
    if (this.messierSkyLayer) this.messierSkyLayer.points.visible = vis
  }

  setMagnetosphereVisible(vis: boolean) {
    this.magnetosphereEnabled = vis
    this.magnetosphere.setVisible(vis)
  }

  setHeliosphereVisible(vis: boolean) {
    this.heliosphere.setVisible(vis)
  }

  setInterstellarVisible(vis: boolean) {
    this.interstellarLayer.group.visible = vis
  }

  setNearbyStarsVisible(vis: boolean) {
    if (this.nearbyStarsSky) this.nearbyStarsSky.points.visible = vis
  }

  /**
   * Frames Earth together with the 1:1 GEO ring (6.62 R_E) and Apophis's
   * April 13, 2029 close-approach hyperbolic flyby trajectory (~5.97 R_E).
   */
  focusApophis2029Flyby() {
    if (this.surfaceView) this.exitSurfaceView(false)
    if (this.cupolaView) this.exitCupolaView(false)
    this.interstellarLayer.group.visible = true
    this.focusTarget = 'earth'
    this.flyToActive = false
    this.hasLastFocusPos = true
    this.lastFocusPos.set(0, 0, 0)
    this.controls.target.set(0, 0, 0)
    this.camera.position.set(-8.5, -10.5, 8.2)
    this.controls.update()
  }

  private resolveLightPulseEndpoint(
    id: LightPulseEndpointId,
    simMs: number,
    out: THREE.Vector3,
  ): boolean {
    if (id === 'earth') {
      out.set(0, 0, 0)
      return true
    }
    if (id === 'sun') {
      out.copy(this.sun.position)
      return true
    }
    if (id === 'moon') {
      out.copy(this.moon.position)
      return true
    }
    if (id === 'voyager1') {
      const helioAu = getProbeHeliocentricAu('voyager1', simMs)
      if (helioAu) {
        const c = compressHeliocentricPosition(helioAu)
        out.set(this.sun.position.x + c.x, this.sun.position.y + c.y, this.sun.position.z + c.z)
        return true
      }
      const c = compressHeliocentricPosition({ x: -45, y: -152, z: 48 })
      out.set(this.sun.position.x + c.x, this.sun.position.y + c.y, this.sun.position.z + c.z)
      return true
    }
    const info = this.getTargetBodyInfo(id)
    if (!info) return false
    info.mesh.getWorldPosition(out)
    return true
  }

  startLightPulse(
    from: LightPulseEndpointId,
    to: LightPulseEndpointId,
    simMs: number,
    timeScale = 1,
  ): LightPulseState {
    if (this.surfaceView) this.exitSurfaceView(false)
    if (this.cupolaView) this.exitCupolaView(false)
    if (from === 'voyager1' || to === 'voyager1') {
      this.setProbesVisible(true)
    }
    const state = this.lightPulse.start(from, to, simMs, timeScale)

    // Frame the midpoint between both bodies so the pulse flight is immediately visible
    const pA = new THREE.Vector3()
    const pB = new THREE.Vector3()
    if (
      this.resolveLightPulseEndpoint(from, simMs, pA) &&
      this.resolveLightPulseEndpoint(to, simMs, pB)
    ) {
      const mid = pA.clone().add(pB).multiplyScalar(0.5)
      const span = Math.max(8, pA.distanceTo(pB))
      const axis = pB.clone().sub(pA).normalize()
      const side = new THREE.Vector3().crossVectors(axis, Z_AXIS)
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
      else side.normalize()
      this.flyToActive = false
      this.hasLastFocusPos = false
      this.controls.target.copy(mid)
      this.camera.position
        .copy(mid)
        .addScaledVector(side, span * 0.95)
        .addScaledVector(Z_AXIS, span * 0.45)
      this.controls.update()
    }
    return state
  }

  setLightPulseTimeScale(scale: number) {
    this.lightPulse.setTimeScale(scale)
  }

  stopLightPulse() {
    this.lightPulse.stop()
  }

  getLightPulseState(): LightPulseState | null {
    return this.lightPulse.getState()
  }

  /**
   * Points the orbital camera outward toward an infinite J2000 equatorial
   * celestial direction (RA/Dec) so the user can inspect a Messier DSO or
   * nearby exoplanet host star directly on the celestial sphere.
   */
  lookAtEquatorialDirection(raDeg: number, decDeg: number) {
    if (this.surfaceView) this.exitSurfaceView(false)
    if (this.cupolaView) this.exitCupolaView(false)
    this.flyToActive = false
    const ra = (raDeg * Math.PI) / 180
    const dec = (decDeg * Math.PI) / 180
    const dir = new THREE.Vector3(
      Math.cos(dec) * Math.cos(ra),
      Math.cos(dec) * Math.sin(ra),
      Math.sin(dec),
    ).normalize()
    const targetInfo = this.getTargetBodyInfo(this.focusTarget)
    const anchor = targetInfo
      ? targetInfo.mesh.getWorldPosition(new THREE.Vector3())
      : new THREE.Vector3(0, 0, 0)
    const dist = targetInfo ? Math.max(2.6, targetInfo.radius * 3.8) : 4.2
    // Place camera on the opposite side of the anchor looking directly toward the J2000 direction
    this.controls.target.copy(anchor)
    this.camera.position.copy(anchor).addScaledVector(dir, -dist)
    this.controls.update()
  }

  /**
   * Projects front-hemisphere USGS/IAU geological features on `bodyId` into
   * viewport pixel coordinates for lightweight 2D screen-space labels.
   */
  getProjectedSurfaceFeatures(bodyId: CelestialBodyId): ProjectedSurfaceFeature[] {
    const features = getSurfaceFeaturesForBody(bodyId)
    if (features.length === 0) return []
    const info = this.getTargetBodyInfo(bodyId)
    if (!info) return []
    const rect = this.canvasRect
    if (rect.width <= 0 || rect.height <= 0) return []

    info.mesh.updateMatrixWorld(true)
    const center = info.mesh.getWorldPosition(new THREE.Vector3())
    const camPos = this.camera.position
    // Only show surface feature labels once the body fills a readable fraction of the viewport
    const camDist = camPos.distanceTo(center)
    if (camDist > info.radius * 16) return []

    const projected: ProjectedSurfaceFeature[] = []
    const worldPt = new THREE.Vector3()
    const normalW = new THREE.Vector3()
    const toCam = new THREE.Vector3()
    const ndc = new THREE.Vector3()

    for (const feature of features) {
      const localPt = latLonToBodyLocal(feature.lat, feature.lon, info.radius * 1.008)
      worldPt.copy(localPt).applyMatrix4(info.mesh.matrixWorld)
      normalW.copy(worldPt).sub(center).normalize()
      toCam.copy(camPos).sub(worldPt).normalize()
      // Cull back-hemisphere landmarks cleanly
      if (normalW.dot(toCam) < 0.16) continue

      ndc.copy(worldPt).project(this.camera)
      if (ndc.z < -1 || ndc.z > 1) continue
      const x = (ndc.x * 0.5 + 0.5) * rect.width
      const y = (-ndc.y * 0.5 + 0.5) * rect.height
      if (x < 40 || x > rect.width - 40 || y < 56 || y > rect.height - 96) continue
      projected.push({ feature, x, y })
    }
    return projected
  }

  setAsteroidsVisible(vis: boolean) {
    if (this.asteroidSwarm) {
      this.asteroidSwarm.mainBelt.visible = vis
      this.asteroidSwarm.kuiperBelt.visible = vis
    }
  }

  private makeProbes(): THREE.Group {
    const group = new THREE.Group()
    for (const p of DEEP_SPACE_PROBES) {
      if (!p.rendered) continue
      const color = PROBE_TRAJECTORY_COLORS[p.id] ?? 0x38bdf8
      group.add(createSpacecraftModel(p, color))
    }
    return group
  }

  /** Builds 2024–2032 compressed heliocentric trajectory arcs from the baked JPL Horizons table. */
  private makeProbeTrajectories(): THREE.Group {
    const group = new THREE.Group()
    for (const p of DEEP_SPACE_PROBES) {
      if (!p.rendered) continue
      const samples = getProbeTrajectoryAu(p.id)
      if (samples.length < 2) continue
      const pts = samples.map((au) => {
        const s = compressHeliocentricPosition(au)
        return new THREE.Vector3(s.x, s.y, s.z)
      })
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({
          color: PROBE_TRAJECTORY_COLORS[p.id] ?? 0x38bdf8,
          transparent: true,
          opacity: 0.48,
          blending: THREE.AdditiveBlending,
        }),
      )
      line.name = `${p.id}-trajectory`
      group.add(line)
    }
    return group
  }

  /**
   * Comets are drawn as an orbit outline plus a solar-distance-scaled coma,
   * straight anti-solar CO+ ion tail, and orbital-lagging warm dust tail.
   */
  private makeComets(): THREE.Group {
    const group = new THREE.Group()
    for (const comet of COMETS) {
      const cometNode = new THREE.Group()
      cometNode.name = comet.designation
      cometNode.userData.comet = comet

      const points = samplePlanetOrbitScene(comet.id, this.cb.getSimTime(), 320).map(
        ({ x, y, z }) => new THREE.Vector3(x, y, z),
      )
      const orbit = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({
          color: 0x8fd6ff,
          transparent: true,
          opacity: 0.32,
          blending: THREE.AdditiveBlending,
        }),
      )
      orbit.name = 'orbit'
      cometNode.add(orbit)

      const visual = createCometVisual(comet)
      cometNode.userData.cometVisual = visual
      cometNode.add(visual.group)

      group.add(cometNode)
    }
    return group
  }

  setCometsVisible(v: boolean) {
    if (this.cometGroup) this.cometGroup.visible = v
  }

  private updateComets(
    simMs: number,
    nowS: number,
    planetPositions: ReturnType<typeof getGeocentricScenePositions>,
  ) {
    if (!this.cometGroup?.visible) return
    const velocityStepMs = 6 * 3_600_000
    for (const cometNode of this.cometGroup.children) {
      const comet = cometNode.userData.comet as CometDefinition | undefined
      const visual = cometNode.userData.cometVisual as CometVisualRuntime | undefined
      if (!comet || !visual) {
        throw new Error(`Comet scene node is missing its definition: ${cometNode.name}`)
      }
      const position = planetPositions[comet.id]
      const orbit = cometNode.getObjectByName('orbit')
      if (!position || !orbit) {
        throw new Error(`Incomplete comet scene node for ${comet.designation}`)
      }

      const helioNow = heliocentricPositionAu(comet.id, simMs)
      const helioNext = heliocentricPositionAu(comet.id, simMs + velocityStepMs)
      const heliocentricAu = Math.hypot(helioNow.x, helioNow.y, helioNow.z)

      this.tmpVec1.set(position.x, position.y, position.z)
      this.tmpVec2
        .set(helioNext.x - helioNow.x, helioNext.y - helioNow.y, helioNext.z - helioNow.z)
      const velDir = this.tmpVec2.lengthSq() > 1e-14 ? this.tmpVec2.normalize() : null

      visual.update({
        worldPos: this.tmpVec1,
        sunPos: this.sun.position,
        velocityDir: velDir,
        heliocentricAu,
        timeS: nowS,
        reducedMotion: this.reducedMotion,
      })

      // The sampled orbit is heliocentric while the scene is Earth-centred, so
      // it rides with the Sun instead of staying pinned to the origin.
      orbit.position.copy(this.sun.position)
    }
  }

  /**
   * Lagrange markers plus the two Jupiter Trojan camps. The camps are a
   * schematic of the libration and inclination spread, not catalogued positions,
   * and the layer note in the interface says so.
   */
  private makeLagrangePoints(): THREE.Group {
    const group = new THREE.Group()
    const simMs = this.cb.getSimTime()
    for (const point of getLagrangePoints(simMs)) {
      const node = new THREE.Group()
      node.name = `${point.secondary}-${point.id}`
      node.userData.lagrange = point

      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 10, 10),
        new THREE.MeshBasicMaterial({
          color: point.secondary === 'jupiter' ? 0xf0b429 : 0x7ee0ff,
        }),
      )
      marker.name = 'marker'
      node.add(marker)

      if (point.secondary === 'jupiter') {
        const samples = sampleTrojanCloud(point, simMs)
        const positions = new Float32Array(samples.length * 3)
        samples.forEach((sample, index) => {
          positions.set([sample.x, sample.y, sample.z], index * 3)
        })
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        const cloud = new THREE.Points(
          geometry,
          new THREE.PointsMaterial({
            color: 0xf0b429,
            size: 1.6,
            sizeAttenuation: false,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
          }),
        )
        cloud.name = 'cloud'
        cloud.frustumCulled = false
        node.add(cloud)
      }

      group.add(node)
    }
    return group
  }

  setLagrangeVisible(v: boolean) {
    if (this.lagrangeGroup) this.lagrangeGroup.visible = v
  }

  private updateLagrangePoints(simMs: number, realNow: number) {
    if (!this.lagrangeGroup?.visible) return
    const points = getLagrangePoints(simMs)
    // Jupiter crosses a Trojan camp's own width over months, so re-sampling the
    // 240-point cloud every frame would burn allocations for no visible motion.
    const rebuildClouds = realNow - this.lastTrojanUpdateReal > TROJAN_REBUILD_INTERVAL_MS
    if (rebuildClouds) this.lastTrojanUpdateReal = realNow

    this.lagrangeGroup.children.forEach((node, index) => {
      const point = points[index]
      const stored = node.userData.lagrange as LagrangeScenePoint | undefined
      if (!point || !stored || point.id !== stored.id || point.secondary !== stored.secondary) {
        throw new Error(`Lagrange scene node is out of step with the model: ${node.name}`)
      }
      const marker = node.getObjectByName('marker')
      if (!marker) throw new Error(`Lagrange node has no marker: ${node.name}`)
      const scene = getLagrangeScenePosition(point, simMs)
      marker.position.set(scene.x, scene.y, scene.z)

      const cloud = node.getObjectByName('cloud')
      if (rebuildClouds && cloud instanceof THREE.Points) {
        const samples = sampleTrojanCloud(point, simMs)
        const attribute = cloud.geometry.getAttribute('position') as THREE.BufferAttribute
        samples.forEach((sample, sampleIndex) => {
          attribute.setXYZ(sampleIndex, sample.x, sample.y, sample.z)
        })
        attribute.needsUpdate = true
      }
    })
  }

  private makeConstellations(): THREE.Group {
    const group = new THREE.Group()
    let totalVertices = 0
    for (const c of CONSTELLATIONS) totalVertices += c.points.length

    const positions = new Float32Array(totalVertices * 3)
    let cursor = 0
    for (const c of CONSTELLATIONS) {
      for (const p of c.points) {
        positions[cursor++] = p[0]
        positions[cursor++] = p[1]
        positions[cursor++] = p[2]
      }
    }

    // All 88 IAU constellation stick figures merged into one LineSegments draw call.
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    const mat = new THREE.LineBasicMaterial({
      color: 0x4477aa,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
    })
    const lines = new THREE.LineSegments(geo, mat)
    lines.name = 'iau-constellations-merged'
    lines.frustumCulled = false
    group.add(lines)
    return group
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    // Detail textures live in shader uniforms, which the scene traversal below
    // does not reach, so they are released explicitly.
    this.moonLod?.release()
    this.gibsTexture?.dispose()
    if (this.deferredCompileTimer !== null) {
      window.clearTimeout(this.deferredCompileTimer)
      this.deferredCompileTimer = null
    }
    this.gibsTexture = null
    const releaseLods = (runtimes: PlanetRuntime[]) => {
      for (const runtime of runtimes) {
        runtime.lod?.release()
        releaseLods(runtime.moons)
      }
    }
    releaseLods(this.planetRuntimes)
    const el = this.renderer.domElement
    el.removeEventListener('pointerdown', this.onPointerDown)
    el.removeEventListener('pointerup', this.onPointerUp)
    el.removeEventListener('pointercancel', this.onPointerCancel)
    el.removeEventListener('pointermove', this.onPointerMove)
    el.removeEventListener('webglcontextlost', this.onContextLost)
    el.removeEventListener('webglcontextrestored', this.onContextRestored)
    this.resizeObserver?.disconnect()
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.reducedMotionQuery?.removeEventListener('change', this.onReducedMotionChange)
    this.controls.dispose()
    this.disposeGroups(this.groups)
    if (this.replacement) this.disposeGroups(this.replacement)
    this.groups = []
    this.replacement = null
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose()
        const mat = obj.material as THREE.Material | THREE.Material[] | undefined
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose())
        else if (mat) {
          const withMap = mat as THREE.Material & { map?: THREE.Texture }
          withMap.map?.dispose()
          mat.dispose()
        }
      }
    })
    for (const pass of this.composer.passes) {
      ;(pass as { dispose?: () => void }).dispose?.()
    }
    this.composer.dispose()
    this.renderer.dispose()
    el.remove()
  }
}
