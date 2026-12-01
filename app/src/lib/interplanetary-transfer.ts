import {
  PLANETARY_ELEMENTS,
  compressHeliocentricPosition,
  heliocentricPositionAu,
  type CartesianPosition,
  type PlanetaryBodyId,
} from './orbital-mechanics.ts'

/**
 * Interplanetary distance, one-way radio light delay, and coplanar Hohmann
 * transfer estimates computed from JPL planetary elements and JPL's solar
 * gravitational parameter (GM_Sun = 1.3271244004193938e11 km³/s²).
 */

const AU_KM = 149_597_870.7
const SPEED_OF_LIGHT_KM_S = 299_792.458
const GM_SUN_KM3_S2 = 1.327_124_400_419_393_8e11
const DAY_SECONDS = 86_400
const RAD_TO_DEG = 180 / Math.PI
const DEG_TO_RAD = Math.PI / 180

export const TRANSFER_PLANET_IDS: readonly PlanetaryBodyId[] = [
  'mercury',
  'venus',
  'earth',
  'mars',
  'ceres',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
] as const

export interface InterplanetaryTransfer {
  from: PlanetaryBodyId
  to: PlanetaryBodyId
  timeMs: number
  /** True instantaneous 3D distance between the two bodies right now. */
  currentDistanceAu: number
  currentDistanceKm: number
  /** One-way light / radio delay right now, in seconds. */
  lightSeconds: number
  /** Mean heliocentric radii used for the Hohmann transfer ellipse. */
  fromRadiusAu: number
  toRadiusAu: number
  transferSemiMajorAxisAu: number
  /** One-way Hohmann flight time in Earth days. */
  transferDays: number
  /** Required target lead angle ahead of departure body at launch, in degrees (-180..180]. */
  requiredPhaseDeg: number
  /** Current heliocentric ecliptic longitude separation (target - origin) in degrees (-180..180]. */
  currentPhaseDeg: number
  /** Synodic period between the two mean orbits, in Earth days. */
  synodicPeriodDays: number
  /** Approximate days from `timeMs` until the next Hohmann phase alignment. */
  daysToNextWindow: number
  nextWindowTimeMs: number
  /** Coplanar circular-orbit departure, arrival, and total heliocentric Δv in km/s. */
  deltaVDepartureKmS: number
  deltaVArrivalKmS: number
  totalDeltaVKmS: number
}

function normalizeSignedDeg(deg: number): number {
  return ((((deg % 360) + 540) % 360) - 180)
}

function normalizePositiveDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/** Projects equatorial ICRF vector back to J2000 ecliptic longitude for phase-angle math. */
const OBLIQUITY_RAD = 23.43928 * DEG_TO_RAD

function eclipticLongitudeDeg(pos: CartesianPosition): number {
  const cosO = Math.cos(-OBLIQUITY_RAD)
  const sinO = Math.sin(-OBLIQUITY_RAD)
  const eclY = cosO * pos.y - sinO * pos.z
  return normalizePositiveDeg(Math.atan2(eclY, pos.x) * RAD_TO_DEG)
}

function orbitalPeriodDays(semiMajorAxisAu: number): number {
  const aKm = semiMajorAxisAu * AU_KM
  return (2 * Math.PI * Math.sqrt((aKm * aKm * aKm) / GM_SUN_KM3_S2)) / DAY_SECONDS
}

export function computeInterplanetaryTransfer(
  from: PlanetaryBodyId,
  to: PlanetaryBodyId,
  timeMs: number,
): InterplanetaryTransfer {
  if (!Number.isFinite(timeMs)) throw new Error(`Invalid transfer simulation time: ${timeMs}`)
  if (from === to) throw new Error(`Transfer origin and destination must differ: ${from}`)
  const fromEl = PLANETARY_ELEMENTS[from]
  const toEl = PLANETARY_ELEMENTS[to]
  if (!fromEl || !toEl) {
    throw new Error(`Missing planetary elements for transfer: ${from} -> ${to}`)
  }

  const pFrom = heliocentricPositionAu(from, timeMs)
  const pTo = heliocentricPositionAu(to, timeMs)
  const currentDistanceAu = Math.hypot(pTo.x - pFrom.x, pTo.y - pFrom.y, pTo.z - pFrom.z)
  const currentDistanceKm = currentDistanceAu * AU_KM
  const lightSeconds = currentDistanceKm / SPEED_OF_LIGHT_KM_S

  const r1Au = fromEl.semiMajorAxisAu.base
  const r2Au = toEl.semiMajorAxisAu.base
  const r1Km = r1Au * AU_KM
  const r2Km = r2Au * AU_KM
  const aTransAu = (r1Au + r2Au) / 2
  const aTransKm = aTransAu * AU_KM

  const transferSeconds = Math.PI * Math.sqrt((aTransKm * aTransKm * aTransKm) / GM_SUN_KM3_S2)
  const transferDays = transferSeconds / DAY_SECONDS

  // Circular heliocentric speeds and Hohmann burns (vis-viva)
  const v1 = Math.sqrt(GM_SUN_KM3_S2 / r1Km)
  const v2 = Math.sqrt(GM_SUN_KM3_S2 / r2Km)
  const vTrans1 = Math.sqrt(GM_SUN_KM3_S2 * (2 / r1Km - 1 / aTransKm))
  const vTrans2 = Math.sqrt(GM_SUN_KM3_S2 * (2 / r2Km - 1 / aTransKm))
  const deltaVDepartureKmS = Math.abs(vTrans1 - v1)
  const deltaVArrivalKmS = Math.abs(v2 - vTrans2)

  // Phase angles & synodic launch window
  const periodFrom = orbitalPeriodDays(r1Au)
  const periodTo = orbitalPeriodDays(r2Au)
  const omegaFrom = 360 / periodFrom // deg/day
  const omegaTo = 360 / periodTo
  const relRate = omegaTo - omegaFrom // rate of change of (lonTo - lonFrom)

  const requiredPhaseDeg = normalizeSignedDeg(180 - omegaTo * transferDays)
  const currentPhaseDeg = normalizeSignedDeg(eclipticLongitudeDeg(pTo) - eclipticLongitudeDeg(pFrom))

  const synodicPeriodDays = 360 / Math.abs(relRate)
  // Solve (currentPhase + relRate * dt) ≡ requiredPhase (mod 360) with dt >= 0
  const deltaPhase =
    relRate > 0
      ? normalizePositiveDeg(requiredPhaseDeg - currentPhaseDeg)
      : normalizePositiveDeg(currentPhaseDeg - requiredPhaseDeg)
  const daysToNextWindow = deltaPhase / Math.abs(relRate)

  return {
    from,
    to,
    timeMs,
    currentDistanceAu,
    currentDistanceKm,
    lightSeconds,
    fromRadiusAu: r1Au,
    toRadiusAu: r2Au,
    transferSemiMajorAxisAu: aTransAu,
    transferDays,
    requiredPhaseDeg,
    currentPhaseDeg,
    synodicPeriodDays,
    daysToNextWindow,
    nextWindowTimeMs: timeMs + daysToNextWindow * 86_400_000,
    deltaVDepartureKmS,
    deltaVArrivalKmS,
    totalDeltaVKmS: deltaVDepartureKmS + deltaVArrivalKmS,
  }
}

/**
 * Samples a 180° Hohmann transfer arc starting from `from`'s current
 * heliocentric position and sweeping in the ecliptic plane (rotated into the
 * engine's J2000 equatorial frame) out/in to `to`'s orbital radius, compressed
 * onto the scene distance curve so it aligns visually with the drawn orbits.
 */
export function sampleHohmannArcScene(
  from: PlanetaryBodyId,
  to: PlanetaryBodyId,
  timeMs: number,
  segments = 96,
): CartesianPosition[] {
  if (!Number.isInteger(segments) || segments < 4) {
    throw new Error(`Transfer arc segments must be an integer >= 4: ${segments}`)
  }
  const pFrom = heliocentricPositionAu(from, timeMs)
  const pTo = heliocentricPositionAu(to, timeMs)
  const rStart = Math.hypot(pFrom.x, pFrom.y, pFrom.z)
  const rEnd = Math.hypot(pTo.x, pTo.y, pTo.z)
  const startLonRad = eclipticLongitudeDeg(pFrom) * DEG_TO_RAD

  const a = (rStart + rEnd) / 2
  const e = Math.abs(rEnd - rStart) / (rStart + rEnd)
  const outbound = rEnd >= rStart

  const cosO = Math.cos(OBLIQUITY_RAD)
  const sinO = Math.sin(OBLIQUITY_RAD)
  const points: CartesianPosition[] = []

  for (let i = 0; i <= segments; i++) {
    const f = i / segments
    // True anomaly sweeps 0 -> pi (outbound from perihelion) or pi -> 2*pi (inbound from aphelion)
    const nu = outbound ? f * Math.PI : Math.PI + f * Math.PI
    const radiusAu = (a * (1 - e * e)) / (1 + e * Math.cos(nu))
    const lon = startLonRad + f * Math.PI
    const eclX = radiusAu * Math.cos(lon)
    const eclY = radiusAu * Math.sin(lon)
    const eq: CartesianPosition = {
      x: eclX,
      y: cosO * eclY,
      z: sinO * eclY,
    }
    points.push(compressHeliocentricPosition(eq))
  }
  return points
}
