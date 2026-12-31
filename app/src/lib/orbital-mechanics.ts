import { GeoMoon } from 'astronomy-engine'

export interface CartesianPosition {
  x: number
  y: number
  z: number
}

interface ElementWithRate {
  base: number
  ratePerCentury: number
}

export interface PlanetaryElements {
  semiMajorAxisAu: ElementWithRate
  eccentricity: ElementWithRate
  inclinationDeg: ElementWithRate
  meanLongitudeDeg: ElementWithRate
  longitudePerihelionDeg: ElementWithRate
  longitudeAscendingNodeDeg: ElementWithRate
}

export type PlanetaryBodyId =
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto'
  | 'ceres'
  | 'haumea'
  | 'makemake'
  | 'eris'
  | 'vesta'
  | 'pallas'
  | 'hygiea'
  | 'juno'
  | 'psyche'
  | 'quaoar'
  | 'gonggong'
  | 'sedna'
  | 'halley'
  | 'churyumov-gerasimenko'
  | 'pons-brooks'
  | 'encke'

export type SatelliteBodyId =
  | 'moon'
  | 'phobos'
  | 'deimos'
  | 'io'
  | 'europa'
  | 'ganymede'
  | 'callisto'
  | 'amalthea'
  | 'himalia'
  | 'metis'
  | 'thebe'
  | 'elara'
  | 'pasiphae'
  | 'enceladus'
  | 'titan'
  | 'pan'
  | 'mimas'
  | 'tethys'
  | 'dione'
  | 'rhea'
  | 'iapetus'
  | 'hyperion'
  | 'janus'
  | 'epimetheus'
  | 'phoebe'
  | 'miranda'
  | 'ariel'
  | 'umbriel'
  | 'titania'
  | 'oberon'
  | 'larissa'
  | 'proteus'
  | 'nereid'
  | 'triton'
  | 'charon'
  | 'styx'
  | 'nix'
  | 'kerberos'
  | 'hydra'

export interface SatelliteElements {
  semiMajorAxisKm: number
  eccentricity: number
  argumentPeriapsisDeg: number
  meanAnomalyAtEpochDeg: number
  inclinationDeg: number
  longitudeAscendingNodeDeg: number
  periodDays: number
  referencePlaneTiltDeg: number
  kmPerSceneUnit: number
  /** Parent planet whose IAU J2000 equatorial plane serves as the orbital reference. */
  parentPoleId?: PlanetaryBodyId
}

/**
 * IAU Working Group on Cartographic Coordinates and Rotational Elements
 * (Archinal et al. 2018) J2000 equatorial pole coordinates (alpha_0, delta_0)
 * and rotation sign around the local +Z pole axis (+1 prograde around that pole,
 * -1 retrograde around the IAU north pole).
 */
export interface BodyPoleJ2000 {
  raDeg: number
  decDeg: number
  spinSign: 1 | -1
}

export interface EquatorialBasis {
  xAxis: CartesianPosition
  yAxis: CartesianPosition
  zAxis: CartesianPosition
  spinSign: 1 | -1
}

export const IAU_BODY_POLES_J2000: Partial<Record<PlanetaryBodyId | 'sun' | 'moon', BodyPoleJ2000>> = {
  sun: { raDeg: 286.13, decDeg: 63.87, spinSign: 1 },
  mercury: { raDeg: 281.01, decDeg: 61.45, spinSign: 1 },
  venus: { raDeg: 272.76, decDeg: 67.16, spinSign: -1 },
  earth: { raDeg: 0, decDeg: 90, spinSign: 1 },
  moon: { raDeg: 269.9949, decDeg: 66.5392, spinSign: 1 },
  mars: { raDeg: 317.6814, decDeg: 52.8865, spinSign: 1 },
  jupiter: { raDeg: 268.0566, decDeg: 64.4953, spinSign: 1 },
  saturn: { raDeg: 40.589, decDeg: 83.537, spinSign: 1 },
  uranus: { raDeg: 257.311, decDeg: -15.175, spinSign: -1 },
  neptune: { raDeg: 299.36, decDeg: 43.46, spinSign: 1 },
  // IAU 2015 right-hand positive spin pole for Pluto (tilted 122.53° to orbit,
  // hence retrograde relative to the ecliptic while spinning +1 around its positive pole).
  pluto: { raDeg: 132.993, decDeg: -6.163, spinSign: 1 },
  ceres: { raDeg: 291.427, decDeg: 66.764, spinSign: 1 },
  vesta: { raDeg: 309.031, decDeg: 42.235, spinSign: 1 },
}

export function getBodyEquatorialBasis(bodyId: string): EquatorialBasis | null {
  const pole = IAU_BODY_POLES_J2000[bodyId as keyof typeof IAU_BODY_POLES_J2000]
  if (!pole) return null
  const ra = degreesToRadians(pole.raDeg)
  const dec = degreesToRadians(pole.decDeg)
  const cosDec = Math.cos(dec)
  const zAxis: CartesianPosition = {
    x: cosDec * Math.cos(ra),
    y: cosDec * Math.sin(ra),
    z: Math.sin(dec),
  }
  // Ascending node of the body equator on Earth's J2000 equator: Z_eqj x zAxis.
  if (Math.abs(zAxis.z) > 0.999999) {
    const poleSign = zAxis.z >= 0 ? 1 : -1
    return {
      xAxis: { x: 1, y: 0, z: 0 },
      yAxis: { x: 0, y: poleSign, z: 0 },
      zAxis: { x: 0, y: 0, z: poleSign },
      spinSign: pole.spinSign,
    }
  }
  const nodeLen = Math.hypot(-zAxis.y, zAxis.x)
  const xAxis: CartesianPosition = {
    x: -zAxis.y / nodeLen,
    y: zAxis.x / nodeLen,
    z: 0,
  }
  const yAxis: CartesianPosition = {
    x: zAxis.y * xAxis.z - zAxis.z * xAxis.y,
    y: zAxis.z * xAxis.x - zAxis.x * xAxis.z,
    z: zAxis.x * xAxis.y - zAxis.y * xAxis.x,
  }
  return { xAxis, yAxis, zAxis, spinSign: pole.spinSign }
}

const AU_KM = 149_597_870.7
export const J2000_MS = Date.UTC(2000, 0, 1, 12)
const DAY_MS = 86_400_000
const DAYS_PER_JULIAN_CENTURY = 36_525
const J2000_OBLIQUITY_DEG = 23.43928
const J2000_OBLIQUITY_RAD = degreesToRadians(J2000_OBLIQUITY_DEG)
const SCENE_DISTANCE_AT_ONE_AU = 32
const SCENE_DISTANCE_EXPONENT = 0.58

const PARENT_EQUATORIAL_SPECS = {
  mars: { eqKm: 3396.2, sceneRadius: 0.53, ringOuterRatio: 0, fullOneToOne: true },
  jupiter: { eqKm: 71492, sceneRadius: 10.97, ringOuterRatio: 3.104, fullOneToOne: false },
  saturn: { eqKm: 60268, sceneRadius: 9.14, ringOuterRatio: 2.45, fullOneToOne: false },
  uranus: { eqKm: 25559, sceneRadius: 3.98, ringOuterRatio: 4.1551, fullOneToOne: false },
  neptune: { eqKm: 24764, sceneRadius: 3.86, ringOuterRatio: 2.5416, fullOneToOne: false },
  pluto: { eqKm: 1188.3, sceneRadius: 0.187, ringOuterRatio: 0, fullOneToOne: true },
} as const

/**
 * Physical 1:1 satellite scale inside each planet's ring/inner-moon zone
 * (matched to equatorial radius so ring shepherd moons sit exactly at their PDS
 * ring boundaries), followed by a C1 monotonic logarithmic tail for distant
 * moons so outer irregulars stay ordered without crossing neighbouring planets.
 */
function satelliteKmPerSceneUnit(
  parent: keyof typeof PARENT_EQUATORIAL_SPECS,
  semiMajorAxisKm: number,
  eccentricity = 0,
): number {
  const spec = PARENT_EQUATORIAL_SPECS[parent]
  const oneToOne = spec.eqKm / spec.sceneRadius
  if (spec.fullOneToOne) return oneToOne
  const rTrue = semiMajorAxisKm / oneToOne
  const knee = spec.sceneRadius * Math.max(spec.ringOuterRatio * 1.04, 3.5)
  if (rTrue <= knee) return oneToOne
  const span = spec.sceneRadius * 1.15
  let rScene = knee + span * Math.log1p((rTrue - knee) / span)
  // Guarantee highly eccentric distant moons (e.g. Nereid, e = 0.75) keep
  // their periapsis cleanly outside the planet's ring system.
  if (eccentricity > 0) {
    const minPeriapsis = knee * 1.15
    rScene = Math.max(rScene, minPeriapsis / (1 - eccentricity))
  }
  return semiMajorAxisKm / rScene
}

const element = (base: number, ratePerCentury: number): ElementWithRate => ({
  base,
  ratePerCentury,
})

/**
 * JPL approximate planetary elements, valid from 1800 through 2050.
 * Pluto uses a J2000 approximation because JPL's major-planet table excludes it.
 */
export const PLANETARY_ELEMENTS: Record<PlanetaryBodyId, PlanetaryElements> = {
  mercury: {
    semiMajorAxisAu: element(0.38709927, 0.00000037),
    eccentricity: element(0.20563593, 0.00001906),
    inclinationDeg: element(7.00497902, -0.00594749),
    meanLongitudeDeg: element(252.2503235, 149472.67411175),
    longitudePerihelionDeg: element(77.45779628, 0.16047689),
    longitudeAscendingNodeDeg: element(48.33076593, -0.12534081),
  },
  venus: {
    semiMajorAxisAu: element(0.72333566, 0.0000039),
    eccentricity: element(0.00677672, -0.00004107),
    inclinationDeg: element(3.39467605, -0.0007889),
    meanLongitudeDeg: element(181.9790995, 58517.81538729),
    longitudePerihelionDeg: element(131.60246718, 0.00268329),
    longitudeAscendingNodeDeg: element(76.67984255, -0.27769418),
  },
  earth: {
    semiMajorAxisAu: element(1.00000261, 0.00000562),
    eccentricity: element(0.01671123, -0.00004392),
    inclinationDeg: element(-0.00001531, -0.01294668),
    meanLongitudeDeg: element(100.46457166, 35999.37244981),
    longitudePerihelionDeg: element(102.93768193, 0.32327364),
    longitudeAscendingNodeDeg: element(0, 0),
  },
  mars: {
    semiMajorAxisAu: element(1.52371034, 0.00001847),
    eccentricity: element(0.0933941, 0.00007882),
    inclinationDeg: element(1.84969142, -0.00813131),
    meanLongitudeDeg: element(-4.55343205, 19140.30268499),
    longitudePerihelionDeg: element(-23.94362959, 0.44441088),
    longitudeAscendingNodeDeg: element(49.55953891, -0.29257343),
  },
  jupiter: {
    semiMajorAxisAu: element(5.202887, -0.00011607),
    eccentricity: element(0.04838624, -0.00013253),
    inclinationDeg: element(1.30439695, -0.00183714),
    meanLongitudeDeg: element(34.39644051, 3034.74612775),
    longitudePerihelionDeg: element(14.72847983, 0.21252668),
    longitudeAscendingNodeDeg: element(100.47390909, 0.20469106),
  },
  saturn: {
    semiMajorAxisAu: element(9.53667594, -0.0012506),
    eccentricity: element(0.05386179, -0.00050991),
    inclinationDeg: element(2.48599187, 0.00193609),
    meanLongitudeDeg: element(49.95424423, 1222.49362201),
    longitudePerihelionDeg: element(92.59887831, -0.41897216),
    longitudeAscendingNodeDeg: element(113.66242448, -0.28867794),
  },
  uranus: {
    semiMajorAxisAu: element(19.18916464, -0.00196176),
    eccentricity: element(0.04725744, -0.00004397),
    inclinationDeg: element(0.77263783, -0.00242939),
    meanLongitudeDeg: element(313.23810451, 428.48202785),
    longitudePerihelionDeg: element(170.9542763, 0.40805281),
    longitudeAscendingNodeDeg: element(74.01692503, 0.04240589),
  },
  neptune: {
    semiMajorAxisAu: element(30.06992276, 0.00026291),
    eccentricity: element(0.00859048, 0.00005105),
    inclinationDeg: element(1.77004347, 0.00035372),
    meanLongitudeDeg: element(-55.12002969, 218.45945325),
    longitudePerihelionDeg: element(44.96476227, -0.32241464),
    longitudeAscendingNodeDeg: element(131.78422574, -0.00508664),
  },
  pluto: {
    semiMajorAxisAu: element(39.482, 0),
    eccentricity: element(0.2488, 0),
    inclinationDeg: element(17.16, 0),
    meanLongitudeDeg: element(238.93, 145.2078),
    longitudePerihelionDeg: element(224.07, 0),
    longitudeAscendingNodeDeg: element(110.3, 0),
  },
  // Dwarf planets below are JPL SBDB full-precision osculating elements
  // (epoch JD 2461200.5) re-anchored to J2000 with longitudePerihelion = om + w.
  ceres: {
    semiMajorAxisAu: element(2.7655526, 0),
    eccentricity: element(0.0796923, 0),
    inclinationDeg: element(10.58803, 0),
    meanLongitudeDeg: element(158.74556, 7827.47006),
    longitudePerihelionDeg: element(153.54284, 0),
    longitudeAscendingNodeDeg: element(80.24863, 0),
  },
  haumea: {
    semiMajorAxisAu: element(43.06029024, 0),
    eccentricity: element(0.19444301, 0),
    inclinationDeg: element(28.20847, 0),
    meanLongitudeDeg: element(192.00769, 127.40277),
    longitudePerihelionDeg: element(2.4766, 0),
    longitudeAscendingNodeDeg: element(121.78606, 0),
  },
  makemake: {
    semiMajorAxisAu: element(45.57093317, 0),
    eccentricity: element(0.158889, 0),
    inclinationDeg: element(29.02786, 0),
    meanLongitudeDeg: element(155.39033, 117.02063),
    longitudePerihelionDeg: element(16.38711, 0),
    longitudeAscendingNodeDeg: element(79.29483, 0),
  },
  eris: {
    semiMajorAxisAu: element(67.93394688, 0),
    eccentricity: element(0.43823853, 0),
    inclinationDeg: element(43.92583, 0),
    meanLongitudeDeg: element(21.57806, 64.29305),
    longitudePerihelionDeg: element(186.79969, 0),
    longitudeAscendingNodeDeg: element(36.00477, 0),
  },
  // Small bodies below are JPL SBDB osculating elements re-anchored to J2000:
  // the mean longitude base is the epoch value walked back at the mean motion,
  // and the remaining elements carry no secular rate because SBDB publishes a
  // single-epoch solution rather than a fitted rate.
  vesta: {
    semiMajorAxisAu: element(2.36136597, 0),
    eccentricity: element(0.09020374, 0),
    inclinationDeg: element(7.14393, 0),
    meanLongitudeDeg: element(233.74901, 9920.86065),
    longitudePerihelionDeg: element(255.16994, 0),
    longitudeAscendingNodeDeg: element(103.70129, 0),
  },
  pallas: {
    semiMajorAxisAu: element(2.76955901, 0),
    eccentricity: element(0.2307001, 0),
    inclinationDeg: element(34.93279, 0),
    meanLongitudeDeg: element(113.3779, 7810.4915),
    longitudePerihelionDeg: element(123.85654, 0),
    longitudeAscendingNodeDeg: element(172.88662, 0),
  },
  hygiea: {
    semiMajorAxisAu: element(3.15097403, 0),
    eccentricity: element(0.10670927, 0),
    inclinationDeg: element(3.82953, 0),
    meanLongitudeDeg: element(226.15827, 6436.16341),
    longitudePerihelionDeg: element(235.54413, 0),
    longitudeAscendingNodeDeg: element(283.11989, 0),
  },
  juno: {
    semiMajorAxisAu: element(2.67098953, 0),
    eccentricity: element(0.25569998, 0),
    inclinationDeg: element(12.98659, 0),
    meanLongitudeDeg: element(300.36833, 8246.81061),
    longitudePerihelionDeg: element(57.70667, 0),
    longitudeAscendingNodeDeg: element(169.8116, 0),
  },
  psyche: {
    semiMajorAxisAu: element(2.92572047, 0),
    eccentricity: element(0.13493247, 0),
    inclinationDeg: element(3.09875, 0),
    meanLongitudeDeg: element(358.1318, 7193.5796),
    longitudePerihelionDeg: element(20.00806, 0),
    longitudeAscendingNodeDeg: element(149.97539, 0),
  },
  quaoar: {
    semiMajorAxisAu: element(43.15617649, 0),
    eccentricity: element(0.03520024, 0),
    inclinationDeg: element(7.99158, 0),
    meanLongitudeDeg: element(251.40979, 126.9784),
    longitudePerihelionDeg: element(352.12818, 0),
    longitudeAscendingNodeDeg: element(188.91912, 0),
  },
  gonggong: {
    semiMajorAxisAu: element(66.8666119, 0),
    eccentricity: element(0.50425058, 0),
    inclinationDeg: element(30.89906, 0),
    meanLongitudeDeg: element(277.72167, 65.83856),
    longitudePerihelionDeg: element(183.4615, 0),
    longitudeAscendingNodeDeg: element(336.83832, 0),
  },
  sedna: {
    semiMajorAxisAu: element(543.71952891, 0),
    eccentricity: element(0.85988246, 0),
    inclinationDeg: element(11.92528, 0),
    meanLongitudeDeg: element(93.45002, 2.83943),
    longitudePerihelionDeg: element(95.60494, 0),
    longitudeAscendingNodeDeg: element(144.50617, 0),
  },
  // Comets. Their SBDB solutions are fitted to a single apparition, so the
  // two-body extrapolation below drifts further from Horizons than the
  // asteroid entries do; comets.ts records the measured drift and the panel
  // states it rather than presenting the track as an ephemeris.
  halley: {
    semiMajorAxisAu: element(17.92863505, 0),
    eccentricity: element(0.967936, 0),
    inclinationDeg: element(162.19053, 0),
    meanLongitudeDeg: element(237.23069, 474.213),
    longitudePerihelionDeg: element(171.34038, 0),
    longitudeAscendingNodeDeg: element(59.09895, 0),
  },
  // JPL Horizons current-apparition osculating elements (DES=67P; CAP, epoch JD 2461372.5 / 2026-11-28).
  'churyumov-gerasimenko': {
    semiMajorAxisAu: element(3.45897248, 0),
    eccentricity: element(0.64945407, 0),
    inclinationDeg: element(3.86593, 0),
    meanLongitudeDeg: element(276.48119, 5595.9476),
    longitudePerihelionDeg: element(58.52512, 0),
    longitudeAscendingNodeDeg: element(36.28436, 0),
  },
  'pons-brooks': {
    semiMajorAxisAu: element(17.18491452, 0),
    eccentricity: element(0.95456124, 0),
    inclinationDeg: element(74.19091, 0),
    meanLongitudeDeg: element(332.03407, 505.32785),
    longitudePerihelionDeg: element(94.84335, 0),
    longitudeAscendingNodeDeg: element(255.85535, 0),
  },
  // SBDB 2P/Encke solution, epoch JD 2460363.5 (2024-02-25).
  encke: {
    semiMajorAxisAu: element(2.21862476, 0),
    eccentricity: element(0.84694043, 0),
    inclinationDeg: element(11.33676, 0),
    meanLongitudeDeg: element(88.02599, 10893.527),
    longitudePerihelionDeg: element(161.30534, 0),
    longitudeAscendingNodeDeg: element(334.01714, 0),
  },
}

/**
 * Mean satellite orbit parameters compiled from NASA/JPL reference data.
 * Inner/ring-zone moons run at 1:1 physical equatorial scale against their
 * parent's sphere and PDS ring bands; distant moons follow a C1 monotonic
 * logarithmic tail so systems stay navigable without intersecting neighbours.
 * Regular moons are oriented to their parent's IAU J2000 equatorial plane.
 */
export const SATELLITE_ELEMENTS: Record<SatelliteBodyId, SatelliteElements> = {
  moon: {
    semiMajorAxisKm: 384400,
    eccentricity: 0.0554,
    argumentPeriapsisDeg: 318.15,
    meanAnomalyAtEpochDeg: 135.27,
    inclinationDeg: 5.16,
    longitudeAscendingNodeDeg: 125.08,
    periodDays: 27.322,
    referencePlaneTiltDeg: J2000_OBLIQUITY_DEG,
    kmPerSceneUnit: 40463.15789473684,
  },
  phobos: {
    semiMajorAxisKm: 9375,
    eccentricity: 0.015,
    argumentPeriapsisDeg: 216.3,
    meanAnomalyAtEpochDeg: 189.7,
    inclinationDeg: 1.1,
    longitudeAscendingNodeDeg: 169.2,
    periodDays: 0.3187,
    referencePlaneTiltDeg: 25.19,
    parentPoleId: 'mars',
    kmPerSceneUnit: satelliteKmPerSceneUnit('mars', 9375, 0.015),
  },
  deimos: {
    semiMajorAxisKm: 23457,
    eccentricity: 0,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 205,
    inclinationDeg: 1.8,
    longitudeAscendingNodeDeg: 54.3,
    periodDays: 1.2625,
    referencePlaneTiltDeg: 25.19,
    parentPoleId: 'mars',
    kmPerSceneUnit: satelliteKmPerSceneUnit('mars', 23457, 0),
  },
  io: {
    semiMajorAxisKm: 421800,
    eccentricity: 0.004,
    argumentPeriapsisDeg: 49.1,
    meanAnomalyAtEpochDeg: 330.9,
    inclinationDeg: 0,
    longitudeAscendingNodeDeg: 0,
    periodDays: 1.762732,
    referencePlaneTiltDeg: 3.13,
    parentPoleId: 'jupiter',
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 421800, 0.004),
  },
  europa: {
    semiMajorAxisKm: 671100,
    eccentricity: 0.009,
    argumentPeriapsisDeg: 45,
    meanAnomalyAtEpochDeg: 345.4,
    inclinationDeg: 0.5,
    longitudeAscendingNodeDeg: 184,
    periodDays: 3.525463,
    referencePlaneTiltDeg: 3.13,
    parentPoleId: 'jupiter',
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 671100, 0.009),
  },
  ganymede: {
    semiMajorAxisKm: 1070400,
    eccentricity: 0.001,
    argumentPeriapsisDeg: 198.3,
    meanAnomalyAtEpochDeg: 324.8,
    inclinationDeg: 0.2,
    longitudeAscendingNodeDeg: 58.5,
    periodDays: 7.155588,
    referencePlaneTiltDeg: 3.13,
    parentPoleId: 'jupiter',
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 1070400, 0.001),
  },
  callisto: {
    semiMajorAxisKm: 1882700,
    eccentricity: 0.007,
    argumentPeriapsisDeg: 43.8,
    meanAnomalyAtEpochDeg: 87.4,
    inclinationDeg: 0.3,
    longitudeAscendingNodeDeg: 309.1,
    periodDays: 16.69044,
    referencePlaneTiltDeg: 3.13,
    parentPoleId: 'jupiter',
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 1882700, 0.007),
  },
  amalthea: {
    semiMajorAxisKm: 181365,
    eccentricity: 0.0032,
    argumentPeriapsisDeg: 155,
    meanAnomalyAtEpochDeg: 40,
    inclinationDeg: 0.37,
    longitudeAscendingNodeDeg: 108,
    periodDays: 0.498179,
    referencePlaneTiltDeg: 3.13,
    parentPoleId: 'jupiter',
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 181365, 0.0032),
  },
  himalia: {
    semiMajorAxisKm: 11460000,
    eccentricity: 0.16,
    argumentPeriapsisDeg: 332,
    meanAnomalyAtEpochDeg: 115,
    inclinationDeg: 27.5,
    longitudeAscendingNodeDeg: 45,
    periodDays: 250.56,
    referencePlaneTiltDeg: J2000_OBLIQUITY_DEG,
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 11460000, 0.16),
  },
  metis: {
    semiMajorAxisKm: 128900,
    eccentricity: 0.006,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 75,
    inclinationDeg: 0.006,
    longitudeAscendingNodeDeg: 0,
    periodDays: 0.29893,
    referencePlaneTiltDeg: 3.13,
    parentPoleId: 'jupiter',
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 128900, 0.006),
  },
  thebe: {
    semiMajorAxisKm: 222000,
    eccentricity: 0.015,
    argumentPeriapsisDeg: 234,
    meanAnomalyAtEpochDeg: 198,
    inclinationDeg: 1.1,
    longitudeAscendingNodeDeg: 12,
    periodDays: 0.6776,
    referencePlaneTiltDeg: 3.13,
    parentPoleId: 'jupiter',
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 222000, 0.015),
  },
  // Jupiter's distant irregulars orbit under solar rather than equatorial
  // control, so Horizons publishes them against the ecliptic / invariable plane.
  elara: {
    semiMajorAxisKm: 11737000,
    eccentricity: 0.207,
    argumentPeriapsisDeg: 143,
    meanAnomalyAtEpochDeg: 20,
    inclinationDeg: 28,
    longitudeAscendingNodeDeg: 108,
    periodDays: 259.6528,
    referencePlaneTiltDeg: J2000_OBLIQUITY_DEG,
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 11737000, 0.207),
  },
  pasiphae: {
    semiMajorAxisKm: 23500000,
    eccentricity: 0.378,
    argumentPeriapsisDeg: 170,
    meanAnomalyAtEpochDeg: 292,
    inclinationDeg: 148,
    longitudeAscendingNodeDeg: 313,
    periodDays: 735,
    referencePlaneTiltDeg: J2000_OBLIQUITY_DEG,
    kmPerSceneUnit: satelliteKmPerSceneUnit('jupiter', 23500000, 0.378),
  },
  enceladus: {
    semiMajorAxisKm: 238400,
    eccentricity: 0.005,
    argumentPeriapsisDeg: 119.5,
    meanAnomalyAtEpochDeg: 57,
    inclinationDeg: 0,
    longitudeAscendingNodeDeg: 0,
    periodDays: 1.370218,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 238400, 0.005),
  },
  titan: {
    semiMajorAxisKm: 1221900,
    eccentricity: 0.029,
    argumentPeriapsisDeg: 78.3,
    meanAnomalyAtEpochDeg: 11.7,
    inclinationDeg: 0.3,
    longitudeAscendingNodeDeg: 78.6,
    periodDays: 15.945448,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 1221900, 0.029),
  },
  mimas: {
    semiMajorAxisKm: 185539,
    eccentricity: 0.0196,
    argumentPeriapsisDeg: 332,
    meanAnomalyAtEpochDeg: 14,
    inclinationDeg: 1.57,
    longitudeAscendingNodeDeg: 173,
    periodDays: 0.942422,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 185539, 0.0196),
  },
  tethys: {
    semiMajorAxisKm: 294619,
    eccentricity: 0.0001,
    argumentPeriapsisDeg: 45,
    meanAnomalyAtEpochDeg: 201,
    inclinationDeg: 1.12,
    longitudeAscendingNodeDeg: 259,
    periodDays: 1.887802,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 294619, 0.0001),
  },
  dione: {
    semiMajorAxisKm: 377396,
    eccentricity: 0.0022,
    argumentPeriapsisDeg: 284,
    meanAnomalyAtEpochDeg: 86,
    inclinationDeg: 0.02,
    longitudeAscendingNodeDeg: 168,
    periodDays: 2.736915,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 377396, 0.0022),
  },
  rhea: {
    semiMajorAxisKm: 527108,
    eccentricity: 0.001,
    argumentPeriapsisDeg: 241,
    meanAnomalyAtEpochDeg: 235,
    inclinationDeg: 0.35,
    longitudeAscendingNodeDeg: 12,
    periodDays: 4.518212,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 527108, 0.001),
  },
  iapetus: {
    semiMajorAxisKm: 3560820,
    eccentricity: 0.0283,
    argumentPeriapsisDeg: 275,
    meanAnomalyAtEpochDeg: 348,
    inclinationDeg: 15.47,
    longitudeAscendingNodeDeg: 75,
    periodDays: 79.3215,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 3560820, 0.0283),
  },
  pan: {
    semiMajorAxisKm: 133584,
    eccentricity: 0.00001,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 260,
    inclinationDeg: 0.001,
    longitudeAscendingNodeDeg: 0,
    periodDays: 0.57505,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 133584, 0.00001),
  },
  // Janus and Epimetheus share one orbit 50 km apart and swap places every four
  // years; the epoch phases below keep the two apart instead of overlapping.
  janus: {
    semiMajorAxisKm: 151472,
    eccentricity: 0.007,
    argumentPeriapsisDeg: 46,
    meanAnomalyAtEpochDeg: 30,
    inclinationDeg: 0.14,
    longitudeAscendingNodeDeg: 0,
    periodDays: 0.69459,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 151472, 0.007),
  },
  epimetheus: {
    semiMajorAxisKm: 151422,
    eccentricity: 0.009,
    argumentPeriapsisDeg: 84,
    meanAnomalyAtEpochDeg: 210,
    inclinationDeg: 0.34,
    longitudeAscendingNodeDeg: 0,
    periodDays: 0.69459,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 151422, 0.009),
  },
  phoebe: {
    semiMajorAxisKm: 12947780,
    eccentricity: 0.1635,
    argumentPeriapsisDeg: 342,
    meanAnomalyAtEpochDeg: 138,
    inclinationDeg: 175.986,
    longitudeAscendingNodeDeg: 245,
    periodDays: 550.31,
    referencePlaneTiltDeg: J2000_OBLIQUITY_DEG,
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 12947780, 0.1635),
  },
  hyperion: {
    semiMajorAxisKm: 1481009,
    eccentricity: 0.123,
    argumentPeriapsisDeg: 264,
    meanAnomalyAtEpochDeg: 170,
    inclinationDeg: 0.43,
    longitudeAscendingNodeDeg: 168,
    periodDays: 21.2766,
    referencePlaneTiltDeg: 26.73,
    parentPoleId: 'saturn',
    kmPerSceneUnit: satelliteKmPerSceneUnit('saturn', 1481009, 0.123),
  },
  miranda: {
    semiMajorAxisKm: 129390,
    eccentricity: 0.0013,
    argumentPeriapsisDeg: 68,
    meanAnomalyAtEpochDeg: 311,
    inclinationDeg: 4.34,
    longitudeAscendingNodeDeg: 326,
    periodDays: 1.413479,
    referencePlaneTiltDeg: 97.77,
    parentPoleId: 'uranus',
    kmPerSceneUnit: satelliteKmPerSceneUnit('uranus', 129390, 0.0013),
  },
  ariel: {
    semiMajorAxisKm: 190900,
    eccentricity: 0.0012,
    argumentPeriapsisDeg: 115,
    meanAnomalyAtEpochDeg: 39,
    inclinationDeg: 0.26,
    longitudeAscendingNodeDeg: 23,
    periodDays: 2.520379,
    referencePlaneTiltDeg: 97.77,
    parentPoleId: 'uranus',
    kmPerSceneUnit: satelliteKmPerSceneUnit('uranus', 190900, 0.0012),
  },
  umbriel: {
    semiMajorAxisKm: 266000,
    eccentricity: 0.0039,
    argumentPeriapsisDeg: 84,
    meanAnomalyAtEpochDeg: 174,
    inclinationDeg: 0.13,
    longitudeAscendingNodeDeg: 34,
    periodDays: 4.144177,
    referencePlaneTiltDeg: 97.77,
    parentPoleId: 'uranus',
    kmPerSceneUnit: satelliteKmPerSceneUnit('uranus', 266000, 0.0039),
  },
  titania: {
    semiMajorAxisKm: 436298,
    eccentricity: 0.002,
    argumentPeriapsisDeg: 184,
    meanAnomalyAtEpochDeg: 68.1,
    inclinationDeg: 0.1,
    longitudeAscendingNodeDeg: 29.5,
    periodDays: 8.705869,
    referencePlaneTiltDeg: 97.77,
    parentPoleId: 'uranus',
    kmPerSceneUnit: satelliteKmPerSceneUnit('uranus', 436298, 0.002),
  },
  oberon: {
    semiMajorAxisKm: 583511,
    eccentricity: 0.002,
    argumentPeriapsisDeg: 132.2,
    meanAnomalyAtEpochDeg: 143.6,
    inclinationDeg: 0.1,
    longitudeAscendingNodeDeg: 76.8,
    periodDays: 13.463237,
    referencePlaneTiltDeg: 97.77,
    parentPoleId: 'uranus',
    kmPerSceneUnit: satelliteKmPerSceneUnit('uranus', 583511, 0.002),
  },
  larissa: {
    semiMajorAxisKm: 73548,
    eccentricity: 0.0014,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 212,
    inclinationDeg: 0.2,
    longitudeAscendingNodeDeg: 0,
    periodDays: 0.55465,
    referencePlaneTiltDeg: 28.32,
    parentPoleId: 'neptune',
    kmPerSceneUnit: satelliteKmPerSceneUnit('neptune', 73548, 0.0014),
  },
  triton: {
    semiMajorAxisKm: 354800,
    eccentricity: 0,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 63,
    inclinationDeg: 157.3,
    longitudeAscendingNodeDeg: 178.1,
    periodDays: 5.876994,
    referencePlaneTiltDeg: 28.32,
    parentPoleId: 'neptune',
    kmPerSceneUnit: satelliteKmPerSceneUnit('neptune', 354800, 0),
  },
  proteus: {
    semiMajorAxisKm: 117646,
    eccentricity: 0.0005,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 94,
    inclinationDeg: 0.08,
    longitudeAscendingNodeDeg: 0,
    periodDays: 1.122315,
    referencePlaneTiltDeg: 28.32,
    parentPoleId: 'neptune',
    kmPerSceneUnit: satelliteKmPerSceneUnit('neptune', 117646, 0.0005),
  },
  nereid: {
    semiMajorAxisKm: 5513400,
    eccentricity: 0.7507,
    argumentPeriapsisDeg: 296,
    meanAnomalyAtEpochDeg: 129,
    inclinationDeg: 7.23,
    longitudeAscendingNodeDeg: 320,
    periodDays: 360.136,
    referencePlaneTiltDeg: J2000_OBLIQUITY_DEG,
    kmPerSceneUnit: satelliteKmPerSceneUnit('neptune', 5513400, 0.7507),
  },
  charon: {
    semiMajorAxisKm: 19596,
    eccentricity: 0.0002,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 231,
    inclinationDeg: 0,
    longitudeAscendingNodeDeg: 0,
    periodDays: 6.38723,
    referencePlaneTiltDeg: 122.53,
    parentPoleId: 'pluto',
    kmPerSceneUnit: satelliteKmPerSceneUnit('pluto', 19596, 0.0002),
  },
  styx: {
    semiMajorAxisKm: 42656,
    eccentricity: 0.0058,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 80,
    inclinationDeg: 0.8,
    longitudeAscendingNodeDeg: 0,
    periodDays: 20.16155,
    referencePlaneTiltDeg: 122.53,
    parentPoleId: 'pluto',
    kmPerSceneUnit: satelliteKmPerSceneUnit('pluto', 42656, 0.0058),
  },
  nix: {
    semiMajorAxisKm: 48694,
    eccentricity: 0.002,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 155,
    inclinationDeg: 0.1,
    longitudeAscendingNodeDeg: 0,
    periodDays: 24.85463,
    referencePlaneTiltDeg: 122.53,
    parentPoleId: 'pluto',
    kmPerSceneUnit: satelliteKmPerSceneUnit('pluto', 48694, 0.002),
  },
  kerberos: {
    semiMajorAxisKm: 57783,
    eccentricity: 0.003,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 225,
    inclinationDeg: 0.4,
    longitudeAscendingNodeDeg: 0,
    periodDays: 32.16756,
    referencePlaneTiltDeg: 122.53,
    parentPoleId: 'pluto',
    kmPerSceneUnit: satelliteKmPerSceneUnit('pluto', 57783, 0.003),
  },
  hydra: {
    semiMajorAxisKm: 64738,
    eccentricity: 0.0059,
    argumentPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 300,
    inclinationDeg: 0.2,
    longitudeAscendingNodeDeg: 0,
    periodDays: 38.20177,
    referencePlaneTiltDeg: 122.53,
    parentPoleId: 'pluto',
    kmPerSceneUnit: satelliteKmPerSceneUnit('pluto', 64738, 0.0059),
  },
}

function degreesToRadians(value: number): number {
  return value * (Math.PI / 180)
}

function normalizeRadians(value: number): number {
  const twoPi = Math.PI * 2
  return ((value + Math.PI) % twoPi + twoPi) % twoPi - Math.PI
}

const KEPLER_MAX_ITERATIONS = 60
const KEPLER_TOLERANCE_RAD = 1e-12

/**
 * Danby's starter. Near-parabolic orbits (Halley at e = 0.968, Sedna at
 * e = 0.86) diverge from the naive `M + e sin M` guess, which is why the
 * near-perihelion branch is offset toward the mean anomaly's own half-plane.
 */
function eccentricAnomalyStart(meanAnomalyRad: number, eccentricity: number): number {
  if (eccentricity < 0.8) return meanAnomalyRad + eccentricity * Math.sin(meanAnomalyRad)
  return meanAnomalyRad + 0.85 * eccentricity * Math.sign(meanAnomalyRad || 1)
}

/**
 * Solves Kepler's equation with Halley's method, which stays stable across the
 * whole elliptical range instead of stalling on high-eccentricity comets.
 */
export function solveEccentricAnomaly(meanAnomalyRad: number, eccentricity: number): number {
  if (!Number.isFinite(meanAnomalyRad) || !Number.isFinite(eccentricity)) {
    throw new Error(`Invalid Kepler input: meanAnomaly=${meanAnomalyRad}, eccentricity=${eccentricity}`)
  }
  if (eccentricity < 0 || eccentricity >= 1) {
    throw new Error(`Elliptical eccentricity must be in [0, 1): ${eccentricity}`)
  }

  const mean = normalizeRadians(meanAnomalyRad)
  let eccentricAnomaly = eccentricAnomalyStart(mean, eccentricity)
  for (let iteration = 0; iteration < KEPLER_MAX_ITERATIONS; iteration++) {
    const sinE = Math.sin(eccentricAnomaly)
    const cosE = Math.cos(eccentricAnomaly)
    const residual = eccentricAnomaly - eccentricity * sinE - mean
    const firstDerivative = 1 - eccentricity * cosE
    const secondDerivative = eccentricity * sinE
    const denominator =
      2 * firstDerivative * firstDerivative - residual * secondDerivative
    if (denominator === 0) {
      throw new Error(
        `Kepler solver hit a zero denominator: meanAnomaly=${meanAnomalyRad}, eccentricity=${eccentricity}`,
      )
    }
    const delta = (-2 * residual * firstDerivative) / denominator
    eccentricAnomaly += delta
    if (Math.abs(delta) <= KEPLER_TOLERANCE_RAD) return eccentricAnomaly
  }

  throw new Error(
    `Kepler solver did not converge in ${KEPLER_MAX_ITERATIONS} iterations: meanAnomaly=${meanAnomalyRad}, eccentricity=${eccentricity}`,
  )
}

function rotateOrbitalPlane(
  xPrime: number,
  yPrime: number,
  argumentPeriapsisRad: number,
  inclinationRad: number,
  ascendingNodeRad: number,
): CartesianPosition {
  const cosArgument = Math.cos(argumentPeriapsisRad)
  const sinArgument = Math.sin(argumentPeriapsisRad)
  const cosInclination = Math.cos(inclinationRad)
  const sinInclination = Math.sin(inclinationRad)
  const cosNode = Math.cos(ascendingNodeRad)
  const sinNode = Math.sin(ascendingNodeRad)

  return {
    x:
      (cosArgument * cosNode - sinArgument * sinNode * cosInclination) * xPrime +
      (-sinArgument * cosNode - cosArgument * sinNode * cosInclination) * yPrime,
    y:
      (cosArgument * sinNode + sinArgument * cosNode * cosInclination) * xPrime +
      (-sinArgument * sinNode + cosArgument * cosNode * cosInclination) * yPrime,
    z: sinArgument * sinInclination * xPrime + cosArgument * sinInclination * yPrime,
  }
}

function rotateAroundX(position: CartesianPosition, angleRad: number): CartesianPosition {
  const cosAngle = Math.cos(angleRad)
  const sinAngle = Math.sin(angleRad)
  return {
    x: position.x,
    y: cosAngle * position.y - sinAngle * position.z,
    z: sinAngle * position.y + cosAngle * position.z,
  }
}

function valueAtCentury(elementValue: ElementWithRate, centuriesSinceJ2000: number): number {
  return elementValue.base + elementValue.ratePerCentury * centuriesSinceJ2000
}

function planetaryPositionForMeanAnomaly(
  elements: PlanetaryElements,
  centuriesSinceJ2000: number,
  meanAnomalyOverrideRad?: number,
): CartesianPosition {
  const semiMajorAxis = valueAtCentury(elements.semiMajorAxisAu, centuriesSinceJ2000)
  const eccentricity = valueAtCentury(elements.eccentricity, centuriesSinceJ2000)
  const inclination = degreesToRadians(
    valueAtCentury(elements.inclinationDeg, centuriesSinceJ2000),
  )
  const longitudePerihelion = degreesToRadians(
    valueAtCentury(elements.longitudePerihelionDeg, centuriesSinceJ2000),
  )
  const ascendingNode = degreesToRadians(
    valueAtCentury(elements.longitudeAscendingNodeDeg, centuriesSinceJ2000),
  )
  const meanLongitude = degreesToRadians(
    valueAtCentury(elements.meanLongitudeDeg, centuriesSinceJ2000),
  )
  const argumentPeriapsis = longitudePerihelion - ascendingNode
  const meanAnomaly = meanAnomalyOverrideRad ?? meanLongitude - longitudePerihelion
  const eccentricAnomaly = solveEccentricAnomaly(meanAnomaly, eccentricity)
  const xPrime = semiMajorAxis * (Math.cos(eccentricAnomaly) - eccentricity)
  const yPrime =
    semiMajorAxis * Math.sqrt(1 - eccentricity * eccentricity) * Math.sin(eccentricAnomaly)
  const ecliptic = rotateOrbitalPlane(
    xPrime,
    yPrime,
    argumentPeriapsis,
    inclination,
    ascendingNode,
  )

  return rotateAroundX(ecliptic, J2000_OBLIQUITY_RAD)
}

export function heliocentricPositionAu(
  bodyId: PlanetaryBodyId,
  timeMs: number,
): CartesianPosition {
  if (!Number.isFinite(timeMs)) throw new Error(`Invalid simulation time: ${timeMs}`)
  const elements = PLANETARY_ELEMENTS[bodyId]
  if (!elements) throw new Error(`Missing planetary elements for: ${bodyId}`)
  const centuriesSinceJ2000 = (timeMs - J2000_MS) / DAY_MS / DAYS_PER_JULIAN_CENTURY
  return planetaryPositionForMeanAnomaly(elements, centuriesSinceJ2000)
}

export function compressDistanceAu(distanceAu: number): number {
  if (!Number.isFinite(distanceAu) || distanceAu < 0) {
    throw new Error(`Distance must be a finite non-negative AU value: ${distanceAu}`)
  }
  if (distanceAu === 0) return 0
  return SCENE_DISTANCE_AT_ONE_AU * Math.pow(distanceAu, SCENE_DISTANCE_EXPONENT)
}

export function compressHeliocentricPosition(position: CartesianPosition): CartesianPosition {
  const distanceAu = Math.hypot(position.x, position.y, position.z)
  if (distanceAu === 0) return { x: 0, y: 0, z: 0 }
  const scale = compressDistanceAu(distanceAu) / distanceAu
  return {
    x: position.x * scale,
    y: position.y * scale,
    z: position.z * scale,
  }
}

export function getGeocentricScenePositions(
  timeMs: number,
): Record<PlanetaryBodyId | 'sun', CartesianPosition> {
  const heliocentric = Object.fromEntries(
    (Object.keys(PLANETARY_ELEMENTS) as PlanetaryBodyId[]).map((bodyId) => [
      bodyId,
      compressHeliocentricPosition(heliocentricPositionAu(bodyId, timeMs)),
    ]),
  ) as Record<PlanetaryBodyId, CartesianPosition>
  const earth = heliocentric.earth
  const fromEarth = (position: CartesianPosition): CartesianPosition => ({
    x: position.x - earth.x,
    y: position.y - earth.y,
    z: position.z - earth.z,
  })

  const geocentric = Object.fromEntries(
    (Object.keys(heliocentric) as PlanetaryBodyId[]).map((bodyId) => [
      bodyId,
      fromEarth(heliocentric[bodyId]),
    ]),
  ) as Record<PlanetaryBodyId, CartesianPosition>

  return {
    ...geocentric,
    earth: { x: 0, y: 0, z: 0 },
    sun: fromEarth({ x: 0, y: 0, z: 0 }),
  }
}

function satellitePositionForMeanAnomaly(
  elements: SatelliteElements,
  meanAnomalyRad: number,
): CartesianPosition {
  const semiMajorAxisScene = elements.semiMajorAxisKm / elements.kmPerSceneUnit
  const eccentricAnomaly = solveEccentricAnomaly(meanAnomalyRad, elements.eccentricity)
  const xPrime =
    semiMajorAxisScene * (Math.cos(eccentricAnomaly) - elements.eccentricity)
  const yPrime =
    semiMajorAxisScene *
    Math.sqrt(1 - elements.eccentricity * elements.eccentricity) *
    Math.sin(eccentricAnomaly)
  const localPlane = rotateOrbitalPlane(
    xPrime,
    yPrime,
    degreesToRadians(elements.argumentPeriapsisDeg),
    degreesToRadians(elements.inclinationDeg),
    degreesToRadians(elements.longitudeAscendingNodeDeg),
  )

  if (elements.parentPoleId) {
    const basis = getBodyEquatorialBasis(elements.parentPoleId)
    if (basis) {
      return {
        x:
          localPlane.x * basis.xAxis.x +
          localPlane.y * basis.yAxis.x +
          localPlane.z * basis.zAxis.x,
        y:
          localPlane.x * basis.xAxis.y +
          localPlane.y * basis.yAxis.y +
          localPlane.z * basis.zAxis.y,
        z:
          localPlane.x * basis.xAxis.z +
          localPlane.y * basis.yAxis.z +
          localPlane.z * basis.zAxis.z,
      }
    }
  }

  return rotateAroundX(localPlane, degreesToRadians(elements.referencePlaneTiltDeg))
}

export function getSatelliteScenePosition(
  bodyId: SatelliteBodyId,
  timeMs: number,
): CartesianPosition {
  if (!Number.isFinite(timeMs)) throw new Error(`Invalid simulation time: ${timeMs}`)
  const elements = SATELLITE_ELEMENTS[bodyId]
  if (!elements) throw new Error(`Missing satellite elements for: ${bodyId}`)
  if (bodyId === 'moon') {
    const moonAu = GeoMoon(new Date(timeMs))
    const scale = AU_KM / elements.kmPerSceneUnit
    return {
      x: moonAu.x * scale,
      y: moonAu.y * scale,
      z: moonAu.z * scale,
    }
  }
  const elapsedDays = (timeMs - J2000_MS) / DAY_MS
  const meanAnomaly =
    degreesToRadians(elements.meanAnomalyAtEpochDeg) +
    (elapsedDays / elements.periodDays) * Math.PI * 2
  return satellitePositionForMeanAnomaly(elements, meanAnomaly)
}

export function samplePlanetOrbitScene(
  bodyId: PlanetaryBodyId,
  timeMs: number,
  segments: number,
): CartesianPosition[] {
  if (!Number.isInteger(segments) || segments < 3) {
    throw new Error(`Orbit segments must be an integer >= 3: ${segments}`)
  }
  const centuriesSinceJ2000 = (timeMs - J2000_MS) / DAY_MS / DAYS_PER_JULIAN_CENTURY
  const elements = PLANETARY_ELEMENTS[bodyId]
  const eccentricity = valueAtCentury(elements.eccentricity, centuriesSinceJ2000)
  const points: CartesianPosition[] = []
  // Stepping the eccentric anomaly keeps the drawn ellipse evenly spaced in
  // geometry; stepping the mean anomaly would bunch every sample near aphelion
  // and cut the perihelion corner off high-eccentricity orbits.
  for (let index = 0; index <= segments; index++) {
    const eccentricAnomaly = (index / segments) * Math.PI * 2
    const meanAnomaly = eccentricAnomaly - eccentricity * Math.sin(eccentricAnomaly)
    points.push(
      compressHeliocentricPosition(
        planetaryPositionForMeanAnomaly(elements, centuriesSinceJ2000, meanAnomaly),
      ),
    )
  }
  return points
}

export function sampleSatelliteOrbitScene(
  bodyId: SatelliteBodyId,
  segments: number,
  timeMs = J2000_MS,
): CartesianPosition[] {
  if (!Number.isInteger(segments) || segments < 3) {
    throw new Error(`Orbit segments must be an integer >= 3: ${segments}`)
  }
  const elements = SATELLITE_ELEMENTS[bodyId]
  if (bodyId === 'moon') {
    const periodMs = elements.periodDays * DAY_MS
    const points: CartesianPosition[] = []
    for (let index = 0; index <= segments; index++) {
      const t = timeMs + (index / segments) * periodMs
      points.push(getSatelliteScenePosition('moon', t))
    }
    return points
  }
  const points: CartesianPosition[] = []
  for (let index = 0; index <= segments; index++) {
    const eccentricAnomaly = (index / segments) * Math.PI * 2
    const meanAnomaly = eccentricAnomaly - elements.eccentricity * Math.sin(eccentricAnomaly)
    points.push(satellitePositionForMeanAnomaly(elements, meanAnomaly))
  }
  return points
}

/** Returns the semi-major axis of a modelled satellite in Astrobender scene units. */
export function getSatelliteOrbitSceneRadius(bodyId: SatelliteBodyId): number {
  const elements = SATELLITE_ELEMENTS[bodyId]
  return elements.semiMajorAxisKm / elements.kmPerSceneUnit
}
