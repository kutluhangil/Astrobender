import { Body, GeoVector, SiderealTime } from 'astronomy-engine'

/**
 * Real-time solar eclipse lunar shadow projection onto Earth's surface using
 * astronomy-engine geocentric J2000 vectors and NASA/IAU mean radii.
 */

const AU_KM = 149_597_870.7
const EARTH_RADIUS_KM = 6371.0084
const MOON_RADIUS_KM = 1737.4
const SUN_RADIUS_KM = 695_700
const RAD_TO_DEG = 180 / Math.PI

export type EclipseShadowKind = 'total' | 'annular' | 'partial'

export interface EclipseShadowPoint {
  timeMs: number
  /** Sub-shadow latitude on Earth (-90..90 deg). */
  lat: number
  /** Sub-shadow longitude on Earth (-180..180 deg). */
  lon: number
  /** True when the central Moon-Sun shadow axis intersects Earth. */
  centralHit: boolean
  /** True when at least the penumbra intersects Earth. */
  penumbraHit: boolean
  kind: EclipseShadowKind
  /** Radius of the dark central umbra (total) or antumbra (annular) in km at Earth's surface; 0 for partial-only. */
  umbraRadiusKm: number
  /** Radius of the outer penumbra cone in km at Earth's surface. */
  penumbraRadiusKm: number
}

interface Vec3 {
  x: number
  y: number
  z: number
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s }
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }
}

function len(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z)
}

function normalize(v: Vec3): Vec3 {
  const l = len(v)
  if (l === 0) throw new Error('Cannot normalize zero vector in eclipse shadow solver')
  return scale(v, 1 / l)
}

/**
 * Computes the Moon's shadow cone geometry on Earth at `timeMs`.
 * Returns null when the lunar penumbra misses Earth entirely.
 */
export function computeEclipseShadow(timeMs: number): EclipseShadowPoint | null {
  if (!Number.isFinite(timeMs)) throw new Error(`Invalid eclipse shadow time: ${timeMs}`)
  const date = new Date(timeMs)
  const sunAu = GeoVector(Body.Sun, date, true)
  const moonAu = GeoVector(Body.Moon, date, true)

  const sunKm: Vec3 = scale(sunAu, AU_KM)
  const moonKm: Vec3 = scale(moonAu, AU_KM)

  // Shadow axis starts at the Moon and points directly away from the Sun.
  const sunToMoon = sub(moonKm, sunKm)
  const sunMoonDistKm = len(sunToMoon)
  const axis = normalize(sunToMoon)

  // Closest point on the shadow ray (t > 0 from Moon away from Sun) to Earth's centre (origin).
  const tClosest = -dot(moonKm, axis)
  if (tClosest <= 0) return null // Moon is behind Earth (lunar eclipse side), not between Sun and Earth.

  const closestPoint = add(moonKm, scale(axis, tClosest))
  const missDistanceKm = len(closestPoint)

  // Penumbra cone half-angle: sin(f1) = (R_sun + R_moon) / D_sun_moon
  // Umbra cone half-angle:    sin(f2) = (R_sun - R_moon) / D_sun_moon
  const tanPenumbra = (SUN_RADIUS_KM + MOON_RADIUS_KM) / sunMoonDistKm
  const tanUmbra = (SUN_RADIUS_KM - MOON_RADIUS_KM) / sunMoonDistKm

  // At Earth's surface (distance along shadow axis from Moon to Earth intersection or closest plane)
  const earthDiscriminant = EARTH_RADIUS_KM * EARTH_RADIUS_KM - missDistanceKm * missDistanceKm
  const centralHit = earthDiscriminant >= 0
  const tSurface = centralHit ? tClosest - Math.sqrt(earthDiscriminant) : tClosest

  const penumbraRadiusKm = MOON_RADIUS_KM + tSurface * tanPenumbra
  const penumbraHit = missDistanceKm <= EARTH_RADIUS_KM + penumbraRadiusKm
  if (!penumbraHit) return null

  const signedUmbraKm = MOON_RADIUS_KM - tSurface * tanUmbra
  const umbraRadiusKm = centralHit ? Math.abs(signedUmbraKm) : 0
  const kind: EclipseShadowKind = !centralHit
    ? 'partial'
    : signedUmbraKm >= 0
      ? 'total'
      : 'annular'

  // Point on Earth's surface directly under the shadow axis (or limb point closest to axis for partial eclipses).
  const surfaceEci = centralHit
    ? add(moonKm, scale(axis, tSurface))
    : scale(normalize(closestPoint), EARTH_RADIUS_KM)

  const surfaceLen = len(surfaceEci)
  const lat = Math.asin(Math.max(-1, Math.min(1, surfaceEci.z / surfaceLen))) * RAD_TO_DEG
  const raDeg = Math.atan2(surfaceEci.y, surfaceEci.x) * RAD_TO_DEG
  const gmstDeg = SiderealTime(date) * 15
  const lon = ((((raDeg - gmstDeg) % 360) + 540) % 360) - 180

  return {
    timeMs,
    lat,
    lon,
    centralHit,
    penumbraHit,
    kind,
    umbraRadiusKm,
    penumbraRadiusKm,
  }
}

/**
 * Samples the central eclipse ground track across ±halfWindowHours around
 * `centerTimeMs`, returning ordered sub-shadow coordinates where the central
 * axis strikes Earth (or penumbra points for partial eclipses).
 */
export function sampleEclipseGroundTrack(
  centerTimeMs: number,
  halfWindowHours = 3.5,
  stepMinutes = 3,
): EclipseShadowPoint[] {
  if (!Number.isFinite(centerTimeMs)) throw new Error(`Invalid eclipse track time: ${centerTimeMs}`)
  if (!(halfWindowHours > 0) || !(stepMinutes > 0)) {
    throw new Error(`Eclipse track window and step must be positive: ${halfWindowHours}h / ${stepMinutes}m`)
  }
  const halfMs = halfWindowHours * 3_600_000
  const stepMs = stepMinutes * 60_000
  const all: EclipseShadowPoint[] = []
  for (let ms = centerTimeMs - halfMs; ms <= centerTimeMs + halfMs; ms += stepMs) {
    const point = computeEclipseShadow(ms)
    if (point) all.push(point)
  }
  const central = all.filter((point) => point.centralHit)
  return central.length >= 2 ? central : all
}
