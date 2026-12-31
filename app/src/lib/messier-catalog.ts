import * as THREE from 'three'
import { Horizon, Observer } from 'astronomy-engine'
import { MESSIER_RAW, type MessierKind } from './generated/messier-catalog.ts'
import { CELESTIAL_SPHERE_RADIUS, equatorialToScene } from './star-catalog.ts'
import type { SkyObserver } from './sky-events.ts'
import type { UiLanguage } from './ui-language.ts'

export type { MessierKind }

export interface MessierObject {
  /** Messier catalog number (1..110). */
  num: number
  /** Canonical identifier, e.g. "M31". */
  id: string
  ngc: string
  kind: MessierKind
  /** J2000 right ascension in degrees (0..360). */
  raDeg: number
  /** J2000 declination in degrees (-90..90). */
  decDeg: number
  constellation: string
  /** Integrated visual magnitude. */
  mag: number
  /** Published distance in thousands of light-years (kly). */
  distanceKly: number
  nameEn: string
  nameTr: string
}

export const MESSIER_SOURCE_URL =
  'https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/'

export const MESSIER_OBJECTS: readonly MessierObject[] = MESSIER_RAW.map(
  ([num, ngc, kind, raDeg, decDeg, constellation, mag, distanceKly, nameEn, nameTr]) => ({
    num,
    id: `M${num}`,
    ngc,
    kind,
    raDeg,
    decDeg,
    constellation,
    mag,
    distanceKly,
    nameEn,
    nameTr,
  }),
)

const KIND_LABELS: Record<MessierKind, [string, string]> = {
  galaxy: ['Galaksi', 'Galaxy'],
  globular: ['Küresel Yıldız Kümesi', 'Globular Cluster'],
  open: ['Açık Yıldız Kümesi', 'Open Cluster'],
  nebula: ['Bulutsu', 'Nebula'],
  planetary: ['Gezegenimsi Bulutsu', 'Planetary Nebula'],
  snr: ['Süpernova Kalıntısı', 'Supernova Remnant'],
  double: ['Çift Yıldız', 'Double Star'],
}

export function messierKindLabel(kind: MessierKind, language: UiLanguage): string {
  return KIND_LABELS[kind][language === 'tr' ? 0 : 1]
}

export function formatMessierDistance(distanceKly: number, language: UiLanguage): string {
  const locale = language === 'tr' ? 'tr-TR' : 'en-US'
  if (distanceKly >= 1000) {
    const mly = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(distanceKly / 1000)
    return language === 'tr' ? `${mly} milyon ışık yılı` : `${mly} million ly`
  }
  const ly = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(
    Math.round(distanceKly * 1000),
  )
  return language === 'tr' ? `${ly} ışık yılı` : `${ly} ly`
}

export interface MessierObservability {
  altitudeDeg: number
  azimuthDeg: number
  aboveHorizon: boolean
  /** Highest altitude reached during the surrounding 24 hours. */
  peakAltitudeDeg: number
}

/**
 * Computes instantaneous horizon coordinates and peak 24-hour culmination
 * altitude for a Messier object from a ground observer using astronomy-engine.
 */
export function computeMessierObservability(
  obj: MessierObject,
  timeMs: number,
  observer: SkyObserver,
): MessierObservability {
  const obs = new Observer(observer.latitude, observer.longitude, 0)
  const raHours = obj.raDeg / 15
  const nowHor = Horizon(new Date(timeMs), obs, raHours, obj.decDeg, 'normal')
  let peakAltitudeDeg = nowHor.altitude
  for (let h = -12; h <= 12; h += 1) {
    const sample = Horizon(new Date(timeMs + h * 3_600_000), obs, raHours, obj.decDeg, 'normal')
    if (sample.altitude > peakAltitudeDeg) peakAltitudeDeg = sample.altitude
  }
  return {
    altitudeDeg: nowHor.altitude,
    azimuthDeg: nowHor.azimuth,
    aboveHorizon: nowHor.altitude > 0,
    peakAltitudeDeg,
  }
}

export const MESSIER_SPHERE_RADIUS = CELESTIAL_SPHERE_RADIUS * 0.992

function kindCode(kind: MessierKind): number {
  if (kind === 'galaxy') return 0
  if (kind === 'globular') return 1
  if (kind === 'open' || kind === 'double') return 2
  return 3
}

function kindColor(kind: MessierKind): [number, number, number] {
  switch (kind) {
    case 'galaxy':
      return [0.98, 0.78, 0.36] // warm gold oval
    case 'globular':
      return [1.0, 0.92, 0.62] // cream-gold crossed circle
    case 'open':
    case 'double':
      return [0.48, 0.84, 1.0] // crisp cyan ring
    case 'planetary':
      return [0.24, 0.90, 0.72] // O-III emerald
    default:
      return [0.96, 0.46, 0.72] // H-alpha rose nebula
  }
}

const MESSIER_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aKind;
attribute float aSize;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vKind;

void main() {
  vColor = color;
  vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPixelRatio, 10.0, 26.0);
  #include <logdepthbuf_vertex>
}
`

/**
 * Renders traditional astronomical chart glyphs directly in GLSL without extra textures:
 * - Kind 0 (Galaxy): tilted glowing ellipse
 * - Kind 1 (Globular): circle with crosshair
 * - Kind 2 (Open cluster): dashed ring
 * - Kind 3 (Nebula/PN/SNR): diamond + soft emission halo
 */
const MESSIER_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;
varying float vKind;

void main() {
  #include <logdepthbuf_fragment>
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  float shape = 0.0;
  if (vKind < 0.5) {
    // Tilted galaxy ellipse + luminous core
    vec2 q = vec2(p.x * 0.82 - p.y * 0.57, p.x * 0.57 + p.y * 0.82);
    float er = length(vec2(q.x * 1.05, q.y * 1.85));
    float ring = smoothstep(0.18, 0.0, abs(er - 0.68));
    float core = exp(-er * er * 8.0) * 0.75;
    shape = max(ring, core);
  } else if (vKind < 1.5) {
    // Globular cluster: circle + thin orthogonal cross
    float ring = smoothstep(0.14, 0.0, abs(r - 0.64));
    float crossHair = max(smoothstep(0.11, 0.0, abs(p.x)), smoothstep(0.11, 0.0, abs(p.y))) * step(r, 0.64);
    shape = max(ring, crossHair * 0.85);
  } else if (vKind < 2.5) {
    // Open cluster: dashed ring
    float ang = atan(p.y, p.x);
    float dash = smoothstep(0.0, 0.25, sin(ang * 6.0));
    float ring = smoothstep(0.15, 0.0, abs(r - 0.65)) * (0.35 + 0.65 * dash);
    float dots = exp(-r * r * 14.0) * 0.5;
    shape = max(ring, dots);
  } else {
    // Nebula / SNR / Planetary: diamond outline + soft glow
    float manh = abs(p.x) + abs(p.y);
    float diamond = smoothstep(0.15, 0.0, abs(manh - 0.74));
    float glow = exp(-r * r * 5.2) * 0.55;
    shape = max(diamond, glow);
  }

  if (shape < 0.04) discard;
  gl_FragColor = vec4(vColor * (0.85 + 0.35 * shape), clamp(shape * 0.88, 0.0, 0.95));
}
`

export interface MessierSkyLayerRuntime {
  points: THREE.Points
  material: THREE.ShaderMaterial
  setPixelRatio: (dpr: number) => void
}

/** Builds a single-draw-call J2000 sky shell containing all 110 Messier objects. */
export function createMessierSkyLayer(
  radius = MESSIER_SPHERE_RADIUS,
  pixelRatio = 1,
): MessierSkyLayerRuntime {
  const count = MESSIER_OBJECTS.length
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const kinds = new Float32Array(count)
  const sizes = new Float32Array(count)

  MESSIER_OBJECTS.forEach((obj, i) => {
    const pos = equatorialToScene(obj.raDeg, obj.decDeg, radius)
    positions.set([pos.x, pos.y, pos.z], i * 3)
    colors.set(kindColor(obj.kind), i * 3)
    kinds[i] = kindCode(obj.kind)
    // Brighter icons for iconic naked-eye / binocular targets (M31, M42, M45, M13, M8)
    sizes[i] = Math.max(10.5, Math.min(20, 18.5 - obj.mag * 0.8))
  })

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1))
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: MESSIER_VERT,
    fragmentShader: MESSIER_FRAG,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })

  const points = new THREE.Points(geo, material)
  points.name = 'messier-dso-catalog'
  points.frustumCulled = false
  points.visible = false

  return {
    points,
    material,
    setPixelRatio(dpr: number) {
      material.uniforms.uPixelRatio.value = dpr
    },
  }
}
