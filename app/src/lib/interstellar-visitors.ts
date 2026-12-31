import * as THREE from 'three'
import {
  compressHeliocentricPosition,
  type CartesianPosition,
} from './orbital-mechanics.ts'

export const INTERSTELLAR_SOURCE_URL =
  'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=99942'

export const EARTH_RADIUS_KM = 6371.0
export const GEO_ORBIT_RADIUS_KM = 42_164.0
export const GEO_SCENE_RADIUS = GEO_ORBIT_RADIUS_KM / EARTH_RADIUS_KM

const DEG_TO_RAD = Math.PI / 180
const DAY_MS = 86_400_000
const UNIX_EPOCH_JD = 2_440_587.5
const J2000_OBLIQUITY_RAD = 23.4392911 * DEG_TO_RAD

export type InterstellarVisitorId = '1I' | '2I' | '3I'

export interface InterstellarVisitor {
  id: InterstellarVisitorId
  designation: string
  name: string
  nameTr: string
  discoveryDate: string
  perihelionDate: string
  /** Hyperbolic eccentricity (e > 1). */
  eccentricity: number
  /** Perihelion distance q in AU. */
  perihelionAu: number
  /** Inclination to J2000 ecliptic in degrees. */
  inclinationDeg: number
  /** Longitude of ascending node (Omega) in degrees. */
  ascendingNodeDeg: number
  /** Argument of perihelion (omega) in degrees. */
  argPerihelionDeg: number
  /** Time of perihelion passage (Julian Ephemeris Date). */
  tpJd: number
  /** Hyperbolic mean motion in degrees per day (JPL SBDB). */
  nDegPerDay: number
  /** Hyperbolic excess velocity v_infinity in km/s. */
  vInfinityKmS: number
  /** Whether the visitor displayed cometary outgassing/tail. */
  activeComet: boolean
  colorHex: string
  summaryTr: string
  summaryEn: string
  sourceUrl: string
}

/**
 * All three confirmed interstellar visitors with exact JPL SBDB osculating
 * hyperbolic elements (heliocentric ecliptic J2000).
 */
export const INTERSTELLAR_VISITORS: readonly InterstellarVisitor[] = [
  {
    id: '1I',
    designation: "1I/'Oumuamua (A/2017 U1)",
    name: "1I/'Oumuamua",
    nameTr: "1I/'Oumuamua",
    discoveryDate: '2017-10-19',
    perihelionDate: '2017-09-09',
    eccentricity: 1.201133796102373,
    perihelionAu: 0.2559115812959116,
    inclinationDeg: 122.7417062847286,
    ascendingNodeDeg: 24.59690955523242,
    argPerihelionDeg: 241.8105360304898,
    tpJd: 2458006.0073213754,
    nDegPerDay: 0.6867469493413392,
    vInfinityKmS: 26.33,
    activeComet: false,
    colorHex: '#f59e0b',
    summaryTr:
      'Güneş Sistemi içinden geçerken tespit edilen ilk yıldızlararası cisim. Görünür toz kuyruğu olmadan yüksek eksen oranıyla (~6:1) yuvarlanan kuru, kızıl bir gök cismi olarak gözlemlendi.',
    summaryEn:
      'The first confirmed interstellar object detected passing through the Solar System — an elongated, tumbling, reddish body showing no visible dust tail.',
    sourceUrl: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=1I',
  },
  {
    id: '2I',
    designation: '2I/Borisov (C/2019 Q4)',
    name: '2I/Borisov',
    nameTr: '2I/Borisov',
    discoveryDate: '2019-08-30',
    perihelionDate: '2019-12-08',
    eccentricity: 3.356475782676596,
    perihelionAu: 2.006520878500843,
    inclinationDeg: 44.05264247909138,
    ascendingNodeDeg: 308.1477292269942,
    argPerihelionDeg: 209.1236864378081,
    tpJd: 2458826.052845906,
    nDegPerDay: 1.254391263639903,
    vInfinityKmS: 32.2,
    activeComet: true,
    colorHex: '#38bdf8',
    summaryTr:
      'Keşfedilen ilk aktif yıldızlararası kuyruklu yıldız. Güneş Sistemi kuyruklu yıldızlarına kıyasla olağanüstü yüksek karbonmonoksit (CO) oranına sahip aktif bir koması ve kuyruğu vardı.',
    summaryEn:
      'The first confirmed active interstellar comet, displaying a prominent CO-rich coma and tail as it swept past perihelion at 2.01 au.',
    sourceUrl: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=2I',
  },
  {
    id: '3I',
    designation: '3I/ATLAS (C/2025 N1)',
    name: '3I/ATLAS',
    nameTr: '3I/ATLAS',
    discoveryDate: '2025-07-01',
    perihelionDate: '2025-10-29',
    eccentricity: 6.123467394525528,
    perihelionAu: 1.351998619400212,
    inclinationDeg: 175.2403121571192,
    ascendingNodeDeg: 323.0251782090054,
    argPerihelionDeg: 128.7969426041922,
    tpJd: 2460977.941795881,
    nDegPerDay: 7.270858064454297,
    vInfinityKmS: 57.9,
    activeComet: true,
    colorHex: '#a78bfa',
    summaryTr:
      'Temmuz 2025’te ATLAS taramasıyla keşfedilen üçüncü yıldızlararası ziyaretçi. 175.2° eğiklikle neredeyse tam ters yönde ve ~58 km/s yıldızlararası hızla Ekim 2025’te günberisinden geçti.',
    summaryEn:
      'Third confirmed interstellar object (discovered July 2025 by ATLAS), plunging through perihelion in October 2025 on a near-ecliptic retrograde trajectory at ~58 km/s excess speed.',
    sourceUrl: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=C%2F2025%20N1',
  },
]

export interface ApophisDefinition {
  id: 'apophis'
  designation: string
  name: string
  nameTr: string
  diameterM: number
  /** Exact close-approach peak UTC timestamp (2029-04-13 21:46 UTC). */
  closeApproachPeakMs: number
  /** Closest geocentric distance in km (surface altitude ~31,640 km). */
  closeApproachGeocentricKm: number
  /** Elliptic JPL SBDB elements (epoch JD 2461200.5). */
  epochJd: number
  semiMajorAxisAu: number
  eccentricity: number
  inclinationDeg: number
  ascendingNodeDeg: number
  argPerihelionDeg: number
  meanAnomalyDeg: number
  nDegPerDay: number
  summaryTr: string
  summaryEn: string
  sourceUrl: string
}

export const APOPHIS_2029: ApophisDefinition = {
  id: 'apophis',
  designation: '99942 Apophis (2004 MN4)',
  name: '99942 Apophis',
  nameTr: '99942 Apophis',
  diameterM: 340,
  closeApproachPeakMs: Date.UTC(2029, 3, 13, 21, 46, 0),
  closeApproachGeocentricKm: 38_012,
  epochJd: 2461200.5,
  semiMajorAxisAu: 0.9223592206975018,
  eccentricity: 0.1911492279663492,
  inclinationDeg: 3.340996879880978,
  ascendingNodeDeg: 203.8936514240762,
  argPerihelionDeg: 126.6795706895841,
  meanAnomalyDeg: 175.3304026592739,
  nDegPerDay: 1.112638115271892,
  summaryTr:
    '13 Nisan 2029 saat 21:46 UTC’de Dünya merkezinden ~38.012 km (yüzeyden ~31.640 km) uzaklıktan, yani yer sabit (GEO) uydu kuşağının tam içinden güvenli biçimde geçecek 340 m çaplı asteroit. Avrupa ve Afrika’dan çıplak gözle görülebilecek.',
  summaryEn:
    'A ~340 m asteroid making a historic, safe Earth flyby on 13 April 2029 at 21:46 UTC — passing ~38,012 km from Earth’s centre (~31,640 km altitude), inside the geostationary satellite ring.',
  sourceUrl: INTERSTELLAR_SOURCE_URL,
}

/**
 * High-precision JPL Horizons geocentric ICRF vectors (km) for 99942 Apophis
 * spanning 2029-04-12 00:00 UTC to 2029-04-15 00:00 UTC (CENTER='500@399',
 * REF_PLANE='FRAME', REF_SYSTEM='ICRF'), capturing Earth's strong hyperbolic
 * gravity bend during the flyby inside the GEO ring (42,164 km).
 * Format: [unixMs, xKm, yKm, zKm]
 */
const APOPHIS_2029_FLYBY_VECTORS: readonly [number, number, number, number][] = [
  [1870646400000, -740742.8, -448672.7, -491521.5],
  [1870657200000, -695221.8, -417940.6, -458807.3],
  [1870668000000, -649671.7, -387186.5, -426066.6],
  [1870678800000, -604085.4, -356406.8, -393295.5],
  [1870689600000, -558454.7, -325597.1, -360489.1],
  [1870700400000, -512768.8, -294751.9, -327641.3],
  [1870711200000, -467014.0, -263864.1, -294744.2],
  [1870722000000, -421171.8, -232924.3, -261787.1],
  [1870732800000, -375217.0, -201920.0, -228755.7],
  [1870743600000, -329113.2, -170833.7, -195629.8],
  [1870754400000, -282805.1, -139640.2, -162379.4],
  [1870765200000, -236202.2, -108300.8, -128957.7],
  [1870776000000, -189141.2, -76752.9, -95285.5],
  [1870786800000, -141276.4, -44886.7, -61213.4],
  [1870797600000, -91657.0, -12510.8, -26418.3],
  [1870798500000, -87368.0, -9783.4, -23467.5],
  [1870799400000, -83041.6, -7051.9, -20506.8],
  [1870800300000, -78672.6, -4316.8, -17535.6],
  [1870801200000, -74255.3, -1579.1, -14553.6],
  [1870802100000, -69782.5, 1159.7, -11560.8],
  [1870803000000, -65246.1, 3897.4, -8557.6],
  [1870803900000, -60635.9, 6630.5, -5544.7],
  [1870804800000, -55940.4, 9354.1, -2524.2],
  [1870805700000, -51146.0, 12061.0, 500.5],
  [1870806600000, -46237.8, 14740.6, 3523.9],
  [1870807500000, -41200.1, 17378.5, 6537.1],
  [1870808400000, -36018.7, 19955.2, 9526.9],
  [1870809300000, -30684.0, 22446.3, 12475.7],
  [1870809600000, -28871.3, 23252.9, 13445.8],
  [1870809900000, -27041.7, 24045.9, 14408.0],
  [1870810200000, -25195.8, 24824.3, 15361.4],
  [1870810500000, -23334.1, 25587.2, 16305.3],
  [1870810800000, -21457.4, 26333.7, 17238.7],
  [1870811100000, -19566.9, 27063.2, 18160.9],
  [1870811400000, -17663.6, 27775.0, 19071.3],
  [1870811700000, -15748.8, 28468.7, 19969.3],
  [1870812000000, -13823.8, 29144.0, 20854.4],
  [1870812300000, -11890.1, 29800.9, 21726.3],
  [1870812600000, -9949.1, 30439.5, 22584.8],
  [1870812900000, -8002.1, 31059.9, 23429.9],
  [1870813800000, -2138.6, 32816.6, 25885.4],
  [1870814700000, 3735.0, 34429.1, 28227.3],
  [1870815600000, 9595.9, 35917.0, 30467.2],
  [1870816500000, 15429.4, 37300.3, 32618.4],
  [1870817400000, 21227.6, 38597.2, 34694.2],
  [1870818300000, 26987.2, 39823.2, 36706.2],
  [1870819200000, 32707.7, 40990.9, 38664.7],
  [1870820100000, 38390.0, 42110.6, 40577.9],
  [1870821000000, 44036.1, 43190.5, 42452.7],
  [1870821900000, 49648.5, 44237.0, 44294.7],
  [1870822800000, 55229.4, 45255.5, 46108.7],
  [1870823700000, 60781.2, 46250.1, 47898.4],
  [1870824600000, 66306.3, 47224.3, 49666.9],
  [1870825500000, 71806.7, 48180.9, 51416.9],
  [1870826400000, 77284.4, 49122.1, 53150.5],
  [1870830000000, 99000.0, 52768.3, 59955.0],
  [1870840800000, 162867.2, 63058.8, 79619.2],
  [1870851600000, 225618.4, 72899.7, 98718.6],
  [1870862400000, 287748.8, 82545.0, 117536.2],
  [1870873200000, 349489.5, 92110.2, 136181.7],
  [1870884000000, 410941.2, 101653.4, 154703.2],
  [1870894800000, 472162.4, 111173.6, 173133.9],
  [1870905600000, 533208.2, 120666.4, 191498.9],
]

export const APOPHIS_FLYBY_WINDOW_START_MS = APOPHIS_2029_FLYBY_VECTORS[0][0]
export const APOPHIS_FLYBY_WINDOW_END_MS =
  APOPHIS_2029_FLYBY_VECTORS[APOPHIS_2029_FLYBY_VECTORS.length - 1][0]

/**
 * Solves the hyperbolic Kepler equation `e * sinh(H) - H = M` for H given
 * eccentricity e > 1 via safeguarded Newton-Raphson to < 1e-12 rad.
 */
export function solveHyperbolicAnomaly(meanAnomalyRad: number, eccentricity: number): number {
  if (!Number.isFinite(meanAnomalyRad) || !Number.isFinite(eccentricity) || eccentricity <= 1) {
    throw new Error(
      `Invalid hyperbolic Kepler inputs: M=${meanAnomalyRad}, e=${eccentricity}`,
    )
  }
  if (Math.abs(meanAnomalyRad) < 1e-14) return 0

  const sign = meanAnomalyRad < 0 ? -1 : 1
  const absM = Math.abs(meanAnomalyRad)
  let h =
    absM < 1.0
      ? absM / (eccentricity - 1)
      : Math.log((2 * absM) / eccentricity + 1.8)
  if (h > 25) h = 25

  for (let i = 0; i < 40; i++) {
    const sh = Math.sinh(h)
    const ch = Math.cosh(h)
    const f = eccentricity * sh - h - absM
    const fp = eccentricity * ch - 1
    const delta = f / fp
    h -= delta
    if (Math.abs(delta) < 1e-12) return sign * h
  }
  return sign * h
}

function solveEllipticAnomaly(meanAnomalyRad: number, eccentricity: number): number {
  const twoPi = Math.PI * 2
  const m = ((meanAnomalyRad % twoPi) + twoPi) % twoPi
  let e = m + eccentricity * Math.sin(m)
  for (let i = 0; i < 20; i++) {
    const f = e - eccentricity * Math.sin(e) - m
    const fp = 1 - eccentricity * Math.cos(e)
    const delta = f / fp
    e -= delta
    if (Math.abs(delta) < 1e-12) return e
  }
  return e
}

function eclipticPlaneToEquatorialJ2000(
  xPrime: number,
  yPrime: number,
  argPeriRad: number,
  incRad: number,
  ascNodeRad: number,
): CartesianPosition {
  const cw = Math.cos(argPeriRad)
  const sw = Math.sin(argPeriRad)
  const ci = Math.cos(incRad)
  const si = Math.sin(incRad)
  const co = Math.cos(ascNodeRad)
  const so = Math.sin(ascNodeRad)

  const xEc = (cw * co - sw * so * ci) * xPrime + (-sw * co - cw * so * ci) * yPrime
  const yEc = (cw * so + sw * co * ci) * xPrime + (-sw * so + cw * co * ci) * yPrime
  const zEc = sw * si * xPrime + cw * si * yPrime

  const cEps = Math.cos(J2000_OBLIQUITY_RAD)
  const sEps = Math.sin(J2000_OBLIQUITY_RAD)
  return {
    x: xEc,
    y: cEps * yEc - sEps * zEc,
    z: sEps * yEc + cEps * zEc,
  }
}

/**
 * Computes heliocentric equatorial J2000 coordinates (AU) for an interstellar
 * visitor at the requested UTC epoch.
 */
export function getInterstellarHeliocentricAu(
  visitor: InterstellarVisitor,
  timeMs: number,
): CartesianPosition {
  const jd = timeMs / DAY_MS + UNIX_EPOCH_JD
  const meanAnomalyRad = visitor.nDegPerDay * DEG_TO_RAD * (jd - visitor.tpJd)
  const h = solveHyperbolicAnomaly(meanAnomalyRad, visitor.eccentricity)
  const absA = visitor.perihelionAu / (visitor.eccentricity - 1)
  const xPrime = absA * (visitor.eccentricity - Math.cosh(h))
  const yPrime = absA * Math.sqrt(visitor.eccentricity * visitor.eccentricity - 1) * Math.sinh(h)
  return eclipticPlaneToEquatorialJ2000(
    xPrime,
    yPrime,
    visitor.argPerihelionDeg * DEG_TO_RAD,
    visitor.inclinationDeg * DEG_TO_RAD,
    visitor.ascendingNodeDeg * DEG_TO_RAD,
  )
}

/**
 * Samples the open hyperbolic heliocentric trajectory of an interstellar
 * visitor out to `maxAu` on both inbound and outbound branches in compressed
 * Astrobender scene units.
 */
export function sampleInterstellarOrbitScene(
  visitor: InterstellarVisitor,
  maxAu = 42,
  segments = 140,
): CartesianPosition[] {
  const absA = visitor.perihelionAu / (visitor.eccentricity - 1)
  const coshMax = Math.max(1.0001, (maxAu / absA + 1) / visitor.eccentricity)
  const hMax = Math.acosh(coshMax)
  const argRad = visitor.argPerihelionDeg * DEG_TO_RAD
  const incRad = visitor.inclinationDeg * DEG_TO_RAD
  const nodeRad = visitor.ascendingNodeDeg * DEG_TO_RAD
  const sqrtTerm = Math.sqrt(visitor.eccentricity * visitor.eccentricity - 1)

  const out: CartesianPosition[] = []
  for (let i = 0; i <= segments; i++) {
    const h = -hMax + (2 * hMax * i) / segments
    const xPrime = absA * (visitor.eccentricity - Math.cosh(h))
    const yPrime = absA * sqrtTerm * Math.sinh(h)
    const eqjAu = eclipticPlaneToEquatorialJ2000(xPrime, yPrime, argRad, incRad, nodeRad)
    out.push(compressHeliocentricPosition(eqjAu))
  }
  return out
}

/**
 * Computes heliocentric equatorial J2000 coordinates (AU) for 99942 Apophis
 * from its osculating JPL SBDB elements (used outside the 2029 flyby window).
 */
export function getApophisHeliocentricAu(timeMs: number): CartesianPosition {
  const jd = timeMs / DAY_MS + UNIX_EPOCH_JD
  const meanAnomalyRad =
    (APOPHIS_2029.meanAnomalyDeg + APOPHIS_2029.nDegPerDay * (jd - APOPHIS_2029.epochJd)) *
    DEG_TO_RAD
  const eAnom = solveEllipticAnomaly(meanAnomalyRad, APOPHIS_2029.eccentricity)
  const xPrime = APOPHIS_2029.semiMajorAxisAu * (Math.cos(eAnom) - APOPHIS_2029.eccentricity)
  const yPrime =
    APOPHIS_2029.semiMajorAxisAu *
    Math.sqrt(1 - APOPHIS_2029.eccentricity * APOPHIS_2029.eccentricity) *
    Math.sin(eAnom)
  return eclipticPlaneToEquatorialJ2000(
    xPrime,
    yPrime,
    APOPHIS_2029.argPerihelionDeg * DEG_TO_RAD,
    APOPHIS_2029.inclinationDeg * DEG_TO_RAD,
    APOPHIS_2029.ascendingNodeDeg * DEG_TO_RAD,
  )
}

export function isWithinApophisFlybyWindow(timeMs: number): boolean {
  return timeMs >= APOPHIS_FLYBY_WINDOW_START_MS && timeMs <= APOPHIS_FLYBY_WINDOW_END_MS
}

/**
 * Interpolates Apophis's geocentric ICRF position in km during the April 12–15,
 * 2029 flyby window using smooth time-aware cubic Hermite interpolation.
 * Returns null outside the 3-day flyby window.
 */
export function getApophisFlybyGeocentricKm(timeMs: number): CartesianPosition | null {
  if (!isWithinApophisFlybyWindow(timeMs)) return null
  const table = APOPHIS_2029_FLYBY_VECTORS
  const n = table.length
  if (timeMs <= table[0][0]) return { x: table[0][1], y: table[0][2], z: table[0][3] }
  if (timeMs >= table[n - 1][0]) {
    return { x: table[n - 1][1], y: table[n - 1][2], z: table[n - 1][3] }
  }

  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (table[mid][0] <= timeMs) lo = mid
    else hi = mid
  }

  const p0 = table[Math.max(0, lo - 1)]
  const p1 = table[lo]
  const p2 = table[hi]
  const p3 = table[Math.min(n - 1, hi + 1)]

  const dt = p2[0] - p1[0]
  const u = (timeMs - p1[0]) / dt
  const u2 = u * u
  const u3 = u2 * u

  const h00 = 2 * u3 - 3 * u2 + 1
  const h10 = u3 - 2 * u2 + u
  const h01 = -2 * u3 + 3 * u2
  const h11 = u3 - u2

  const interpCoord = (idx: 1 | 2 | 3) => {
    const m1 =
      lo === 0
        ? (p2[idx] - p1[idx]) / dt
        : (p2[idx] - p0[idx]) / (p2[0] - p0[0])
    const m2 =
      hi === n - 1
        ? (p2[idx] - p1[idx]) / dt
        : (p3[idx] - p1[idx]) / (p3[0] - p1[0])
    return h00 * p1[idx] + h10 * dt * m1 + h01 * p2[idx] + h11 * dt * m2
  }

  return {
    x: interpCoord(1),
    y: interpCoord(2),
    z: interpCoord(3),
  }
}

export interface ApophisLiveTelemetry {
  inFlybyWindow: boolean
  geocentricKm: number
  altitudeKm: number
  insideGeoRing: boolean
}

export function getApophisFlybyTelemetry(timeMs: number): ApophisLiveTelemetry | null {
  const vec = getApophisFlybyGeocentricKm(timeMs)
  if (!vec) return null
  const geocentricKm = Math.hypot(vec.x, vec.y, vec.z)
  return {
    inFlybyWindow: true,
    geocentricKm,
    altitudeKm: Math.max(0, geocentricKm - EARTH_RADIUS_KM),
    insideGeoRing: geocentricKm < GEO_ORBIT_RADIUS_KM,
  }
}

export interface InterstellarLayerRuntime {
  group: THREE.Group
  update: (simMs: number, sunPos: THREE.Vector3, timeS: number, reducedMotion: boolean) => void
}

function createVisitorTailGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.16, 0.03, 1.0, 14, 1, true)
  geo.rotateX(Math.PI / 2)
  geo.translate(0, 0, 0.5)
  return geo
}

const LOCAL_PLUS_Z = new THREE.Vector3(0, 0, 1)

/**
 * Builds the 3D layer for confirmed interstellar visitors (1I, 2I, 3I/ATLAS)
 * plus the 99942 Apophis heliocentric orbit and 1:1 Earth-radius April 2029
 * close-approach trajectory inside the GEO ring.
 */
export function createInterstellarLayer(): InterstellarLayerRuntime {
  const group = new THREE.Group()
  group.name = 'interstellar-and-apophis'
  group.visible = false

  // Sun-anchored container for hyperbolic visitor arcs and Apophis elliptic orbit.
  const helioGroup = new THREE.Group()
  helioGroup.name = 'interstellar-heliocentric'
  group.add(helioGroup)

  interface VisitorNode {
    visitor: InterstellarVisitor
    marker: THREE.Group
    tail: THREE.Mesh | null
  }
  const visitorNodes: VisitorNode[] = []

  for (const visitor of INTERSTELLAR_VISITORS) {
    const color = new THREE.Color(visitor.colorHex)
    const arcPts = sampleInterstellarOrbitScene(visitor, 44, 140)
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(
      arcPts.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
    )
    const orbitLine = new THREE.Line(
      orbitGeo,
      new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    )
    orbitLine.name = `interstellar-orbit-${visitor.id}`
    orbitLine.frustumCulled = false
    helioGroup.add(orbitLine)

    const marker = new THREE.Group()
    marker.name = `interstellar-body-${visitor.id}`
    const bodyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 12, 12),
      new THREE.MeshBasicMaterial({ color }),
    )
    if (!visitor.activeComet) {
      // 1I/'Oumuamua's iconic elongated cigar/pancake silhouette.
      bodyMesh.scale.set(2.8, 0.55, 0.55)
    }
    marker.add(bodyMesh)

    let tail: THREE.Mesh | null = null
    if (visitor.activeComet) {
      tail = new THREE.Mesh(
        createVisitorTailGeometry(),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      )
      tail.frustumCulled = false
      marker.add(tail)
    }

    group.add(marker)
    visitorNodes.push({ visitor, marker, tail })
  }

  // Apophis heliocentric elliptic orbit (for dates outside the April 2029 flyby).
  const apophisOrbitPts: THREE.Vector3[] = []
  const apophisSegs = 128
  for (let i = 0; i <= apophisSegs; i++) {
    const eAnom = (i / apophisSegs) * Math.PI * 2
    const xPrime = APOPHIS_2029.semiMajorAxisAu * (Math.cos(eAnom) - APOPHIS_2029.eccentricity)
    const yPrime =
      APOPHIS_2029.semiMajorAxisAu *
      Math.sqrt(1 - APOPHIS_2029.eccentricity * APOPHIS_2029.eccentricity) *
      Math.sin(eAnom)
    const eqjAu = eclipticPlaneToEquatorialJ2000(
      xPrime,
      yPrime,
      APOPHIS_2029.argPerihelionDeg * DEG_TO_RAD,
      APOPHIS_2029.inclinationDeg * DEG_TO_RAD,
      APOPHIS_2029.ascendingNodeDeg * DEG_TO_RAD,
    )
    const c = compressHeliocentricPosition(eqjAu)
    apophisOrbitPts.push(new THREE.Vector3(c.x, c.y, c.z))
  }
  const apophisHelioOrbit = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(apophisOrbitPts),
    new THREE.LineBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  )
  apophisHelioOrbit.name = 'apophis-heliocentric-orbit'
  apophisHelioOrbit.frustumCulled = false
  helioGroup.add(apophisHelioOrbit)

  // Apophis 2029 1:1 Earth-radius flyby overlay (centered on Earth = origin).
  const flybyGroup = new THREE.Group()
  flybyGroup.name = 'apophis-2029-flyby'
  group.add(flybyGroup)

  // 1:1 GEO reference ring (42,164 km = 6.6181 R_E in Earth's equatorial plane z = 0).
  const geoRingPts: THREE.Vector3[] = []
  for (let i = 0; i <= 128; i++) {
    const theta = (i / 128) * Math.PI * 2
    geoRingPts.push(
      new THREE.Vector3(
        Math.cos(theta) * GEO_SCENE_RADIUS,
        Math.sin(theta) * GEO_SCENE_RADIUS,
        0,
      ),
    )
  }
  const geoRing = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(geoRingPts),
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  )
  geoRing.name = 'apophis-geo-reference-ring'
  geoRing.frustumCulled = false
  flybyGroup.add(geoRing)

  // Sample the 2029-04-13 close-approach hyperbolic bend in 1:1 R_E units
  // (spanning +/- 14 hours around peak so the curve wraps cleanly through GEO).
  const flybyCurvePts: THREE.Vector3[] = []
  const curveHalfSpanMs = 14 * 3_600_000
  const curveStart = Math.max(
    APOPHIS_FLYBY_WINDOW_START_MS,
    APOPHIS_2029.closeApproachPeakMs - curveHalfSpanMs,
  )
  const curveEnd = Math.min(
    APOPHIS_FLYBY_WINDOW_END_MS,
    APOPHIS_2029.closeApproachPeakMs + curveHalfSpanMs,
  )
  const curveSegs = 120
  for (let i = 0; i <= curveSegs; i++) {
    const t = curveStart + ((curveEnd - curveStart) * i) / curveSegs
    const km = getApophisFlybyGeocentricKm(t)
    if (km) {
      flybyCurvePts.push(
        new THREE.Vector3(km.x / EARTH_RADIUS_KM, km.y / EARTH_RADIUS_KM, km.z / EARTH_RADIUS_KM),
      )
    }
  }
  const flybyArc = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(flybyCurvePts),
    new THREE.LineBasicMaterial({
      color: 0xfb7185,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  )
  flybyArc.name = 'apophis-2029-flyby-arc'
  flybyArc.frustumCulled = false
  flybyGroup.add(flybyArc)

  // Apophis body marker + glowing beacon ring.
  const apophisMarker = new THREE.Group()
  apophisMarker.name = 'apophis-marker'
  const apophisCore = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.11, 1),
    new THREE.MeshBasicMaterial({ color: 0xfda4af }),
  )
  apophisCore.scale.set(1.3, 0.85, 0.95)
  apophisMarker.add(apophisCore)

  const apophisHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.17, 0.24, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  )
  apophisMarker.add(apophisHalo)
  group.add(apophisMarker)

  // Line connecting Earth centre to Apophis during the 2029 flyby.
  const rangePositions = new Float32Array(6)
  const rangeGeo = new THREE.BufferGeometry()
  rangeGeo.setAttribute('position', new THREE.BufferAttribute(rangePositions, 3))
  const rangeLine = new THREE.Line(
    rangeGeo,
    new THREE.LineBasicMaterial({
      color: 0xfca5a5,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  )
  rangeLine.name = 'apophis-range-vector'
  rangeLine.frustumCulled = false
  flybyGroup.add(rangeLine)

  const antiSun = new THREE.Vector3()
  const tmpQuat = new THREE.Quaternion()

  return {
    group,
    update(simMs, sunPos, timeS, reducedMotion) {
      if (!group.visible) return
      helioGroup.position.copy(sunPos)

      for (const node of visitorNodes) {
        const helioAu = getInterstellarHeliocentricAu(node.visitor, simMs)
        const distAu = Math.hypot(helioAu.x, helioAu.y, helioAu.z)
        const compressed = compressHeliocentricPosition(helioAu)
        node.marker.position.set(
          sunPos.x + compressed.x,
          sunPos.y + compressed.y,
          sunPos.z + compressed.z,
        )
        if (!node.visitor.activeComet && !reducedMotion) {
          node.marker.rotation.set(timeS * 0.65, timeS * 0.42, 0)
        }
        if (node.tail) {
          antiSun.copy(node.marker.position).sub(sunPos)
          if (antiSun.lengthSq() > 1e-8) {
            antiSun.normalize()
            tmpQuat.setFromUnitVectors(LOCAL_PLUS_Z, antiSun)
            node.tail.quaternion.copy(tmpQuat)
          }
          const activity = Math.max(0.15, Math.min(2.2, Math.pow(2.0 / Math.max(0.3, distAu), 1.25)))
          node.tail.scale.set(1, 1, 0.9 + activity * 2.1)
        }
      }

      const flybyKm = getApophisFlybyGeocentricKm(simMs)
      if (flybyKm) {
        flybyGroup.visible = true
        const sx = flybyKm.x / EARTH_RADIUS_KM
        const sy = flybyKm.y / EARTH_RADIUS_KM
        const sz = flybyKm.z / EARTH_RADIUS_KM
        apophisMarker.position.set(sx, sy, sz)
        const attr = rangeGeo.getAttribute('position') as THREE.BufferAttribute
        attr.setXYZ(0, 0, 0, 0)
        attr.setXYZ(1, sx, sy, sz)
        attr.needsUpdate = true
      } else {
        flybyGroup.visible = false
        const helioAu = getApophisHeliocentricAu(simMs)
        const compressed = compressHeliocentricPosition(helioAu)
        apophisMarker.position.set(
          sunPos.x + compressed.x,
          sunPos.y + compressed.y,
          sunPos.z + compressed.z,
        )
      }

      if (!reducedMotion) {
        apophisCore.rotation.set(timeS * 0.7, timeS * 0.5, 0)
        const pulse = 1.0 + 0.14 * Math.sin(timeS * 3.0)
        apophisHalo.scale.setScalar(pulse)
      }
    },
  }
}
