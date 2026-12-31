import { Body, GeoMoon, GeoVector, Illumination } from 'astronomy-engine'
import {
  getBodyEquatorialBasis,
  getSatelliteScenePosition,
  type SatelliteBodyId,
} from './orbital-mechanics.ts'
import type { CelestialBodyId } from './planets.ts'

export const TELESCOPE_OPTICS_SOURCE_URL = 'https://ssd.jpl.nasa.gov/horizons/'

const AU_KM = 149_597_870.7
const RAD_TO_ARCSEC = 206_264.806247

export type TelescopePresetId =
  | 'naked-eye'
  | 'bino-10x50'
  | 'refractor-90'
  | 'dobsonian-200'
  | 'hubble-2400'

export interface TelescopePreset {
  id: TelescopePresetId
  nameTr: string
  nameEn: string
  apertureMm: number
  magnification: number
  /** True field of view in arcseconds across the eyepiece diameter. */
  trueFovArcsec: number
  /** Dawes diffraction resolution limit in arcseconds (116 / D_mm). */
  dawesLimitArcsec: number
  /** Whether the instrument operates outside Earth's atmosphere (zero seeing). */
  spaceBased: boolean
  noteTr: string
  noteEn: string
}

export const TELESCOPE_PRESETS: readonly TelescopePreset[] = [
  {
    id: 'naked-eye',
    nameTr: 'Çıplak Göz (1×)',
    nameEn: 'Naked Eye (1×)',
    apertureMm: 7,
    magnification: 1,
    trueFovArcsec: 3600 * 6,
    dawesLimitArcsec: 60,
    spaceBased: false,
    noteTr: 'Gezegenler yıldız benzeri parlak nokta görünür; Ay diski (~31′) net seçilir.',
    noteEn: 'Planets appear as steady star-like points; the Moon (~31′) is clearly resolved.',
  },
  {
    id: 'bino-10x50',
    nameTr: '10×50 Dürbün',
    nameEn: '10×50 Binoculars',
    apertureMm: 50,
    magnification: 10,
    trueFovArcsec: 3600 * 1.4,
    dawesLimitArcsec: 2.32,
    spaceBased: false,
    noteTr: 'Jüpiter’in 4 Galilei uydusunu, Ay denizlerini ve Venüs’ün geniş hilal evresini gösterir.',
    noteEn: 'Reveals Jupiter’s 4 Galilean moons, lunar maria, and Venus’s broad crescent phase.',
  },
  {
    id: 'refractor-90',
    nameTr: '90 mm Refraktör (75×)',
    nameEn: '90 mm Refractor (75×)',
    apertureMm: 90,
    magnification: 75,
    trueFovArcsec: 1200,
    dawesLimitArcsec: 1.29,
    spaceBased: false,
    noteTr: 'Satürn’ün halkalarını, Jüpiter’in ana bulut kuşaklarını ve Venüs evrelerini netleştirir.',
    noteEn: 'Cleanly resolves Saturn’s rings, Jupiter’s main cloud belts, and Venusian phases.',
  },
  {
    id: 'dobsonian-200',
    nameTr: '200 mm Teleskop (180×)',
    nameEn: '200 mm Telescope (180×)',
    apertureMm: 200,
    magnification: 180,
    trueFovArcsec: 220,
    dawesLimitArcsec: 0.58,
    spaceBased: false,
    noteTr: 'Cassini Bölümü, Jüpiter Büyük Kırmızı Leke, Mars kutup takkeleri ve 4 Galilei uydusu.',
    noteEn: 'Resolves the Cassini Division, Jupiter’s Great Red Spot, Martian polar caps, and Galilean moons.',
  },
  {
    id: 'hubble-2400',
    nameTr: 'Hubble 2.4 m (Uzay)',
    nameEn: 'Hubble 2.4 m (Space)',
    apertureMm: 2400,
    magnification: 900,
    trueFovArcsec: 72,
    dawesLimitArcsec: 0.05,
    spaceBased: true,
    noteTr: 'Atmosferik türbülans olmadan kırınım sınırında (~0.05″) uzay teleskobu çözünürlüğü.',
    noteEn: 'Diffraction-limited (~0.05″) space optics completely free of atmospheric seeing.',
  },
]

const BODY_RADIUS_KM: Partial<Record<CelestialBodyId, number>> = {
  sun: 695_700,
  mercury: 2_439.7,
  venus: 6_051.8,
  moon: 1_737.4,
  mars: 3_389.5,
  jupiter: 71_492,
  saturn: 60_268,
  uranus: 25_559,
  neptune: 24_764,
  pluto: 1_188.3,
}

const ASTRO_BODY_MAP: Partial<Record<CelestialBodyId, Body>> = {
  sun: Body.Sun,
  mercury: Body.Mercury,
  venus: Body.Venus,
  moon: Body.Moon,
  mars: Body.Mars,
  jupiter: Body.Jupiter,
  saturn: Body.Saturn,
  uranus: Body.Uranus,
  neptune: Body.Neptune,
  pluto: Body.Pluto,
}

export interface GalileanMoonOffset {
  id: SatelliteBodyId
  label: string
  /** East-West angular offset from Jupiter's centre in arcseconds. */
  xArcsec: number
  /** North-South angular offset from Jupiter's centre in arcseconds. */
  yArcsec: number
  /** True when the moon is behind Jupiter's limb along the line of sight. */
  behindPlanet: boolean
}

export interface EyepieceTargetObservation {
  bodyId: CelestialBodyId
  distanceKm: number
  distanceAu: number
  /** True apparent equatorial angular diameter in arcseconds. */
  angularDiameterArcsec: number
  /** Fraction of disc illuminated (0..1). */
  phaseFraction: number
  /** Phase angle (Sun-Target-Earth) in degrees (0 = full, 180 = new). */
  phaseAngleDeg: number
  /** Apparent visual magnitude (V). */
  magnitude: number
  /** Saturn ring opening tilt B in degrees (+north face visible, -south face visible). */
  saturnRingTiltDeg: number | null
  /** Instantaneous sky-plane positions of Jupiter's 4 Galilean moons in arcseconds. */
  galileanMoons: GalileanMoonOffset[]
}

export function isTelescopeTargetSupported(bodyId: CelestialBodyId): boolean {
  return bodyId in ASTRO_BODY_MAP
}

const GALILEAN_IDS: readonly { id: SatelliteBodyId; label: string }[] = [
  { id: 'io', label: 'Io' },
  { id: 'europa', label: 'Europa' },
  { id: 'ganymede', label: 'Ganymede' },
  { id: 'callisto', label: 'Callisto' },
]

/**
 * Computes the instantaneous real sky appearance (true angular diameter in
 * arcseconds, illuminated phase, magnitude, Saturn ring opening angle B, and
 * Jupiter's Galilean moon offsets) as viewed from Earth at `timeMs`.
 */
export function computeEyepieceObservation(
  bodyId: CelestialBodyId,
  timeMs: number,
): EyepieceTargetObservation {
  const effectiveId: CelestialBodyId = isTelescopeTargetSupported(bodyId) ? bodyId : 'saturn'
  const astroBody = ASTRO_BODY_MAP[effectiveId]!
  const date = new Date(timeMs)

  const geoVec = effectiveId === 'moon' ? GeoMoon(date) : GeoVector(astroBody, date, true)
  const distanceAu = Math.hypot(geoVec.x, geoVec.y, geoVec.z)
  const distanceKm = distanceAu * AU_KM
  const radiusKm = BODY_RADIUS_KM[effectiveId] ?? 6_371
  const angularDiameterArcsec =
    2 * Math.atan(radiusKm / Math.max(radiusKm * 1.01, distanceKm)) * RAD_TO_ARCSEC

  let phaseFraction = 1
  let phaseAngleDeg = 0
  let magnitude = -26.74

  if (effectiveId !== 'sun') {
    const illum = Illumination(astroBody, date)
    phaseFraction = Math.max(0, Math.min(1, illum.phase_fraction))
    phaseAngleDeg = illum.phase_angle
    magnitude = illum.mag
  }

  let saturnRingTiltDeg: number | null = null
  if (effectiveId === 'saturn') {
    const basis = getBodyEquatorialBasis('saturn')
    if (basis && distanceAu > 0) {
      // Vector from Saturn toward Earth = -geoVec / |geoVec|.
      const toEarthX = -geoVec.x / distanceAu
      const toEarthY = -geoVec.y / distanceAu
      const toEarthZ = -geoVec.z / distanceAu
      const sinB =
        basis.zAxis.x * toEarthX + basis.zAxis.y * toEarthY + basis.zAxis.z * toEarthZ
      saturnRingTiltDeg = Math.asin(Math.max(-1, Math.min(1, sinB))) * (180 / Math.PI)
    }
  }

  const galileanMoons: GalileanMoonOffset[] = []
  if (effectiveId === 'jupiter' && distanceAu > 0) {
    const basis = getBodyEquatorialBasis('jupiter')
    // Build orthonormal sky-plane axes perpendicular to line-of-sight to Jupiter
    const losX = geoVec.x / distanceAu
    const losY = geoVec.y / distanceAu
    const losZ = geoVec.z / distanceAu
    // Project Jupiter's north pole onto sky plane so moons align horizontally with cloud bands
    const pX = basis?.zAxis.x ?? 0
    const pY = basis?.zAxis.y ?? 0
    const pZ = basis?.zAxis.z ?? 1
    const dotP = pX * losX + pY * losY + pZ * losZ
    let upX = pX - dotP * losX
    let upY = pY - dotP * losY
    let upZ = pZ - dotP * losZ
    const upLen = Math.hypot(upX, upY, upZ) || 1
    upX /= upLen
    upY /= upLen
    upZ /= upLen

    // Right axis = los x up
    const rightX = losY * upZ - losZ * upY
    const rightY = losZ * upX - losX * upZ
    const rightZ = losX * upY - losY * upX

    const EARTH_R_KM = 6_371
    for (const moon of GALILEAN_IDS) {
      // Regular Galilean moons are in exact 1:1 Earth-radius units (6,371 km / scene unit)
      const posScene = getSatelliteScenePosition(moon.id, timeMs)
      const kmX = posScene.x * EARTH_R_KM
      const kmY = posScene.y * EARTH_R_KM
      const kmZ = posScene.z * EARTH_R_KM

      const projRightKm = kmX * rightX + kmY * rightY + kmZ * rightZ
      const projUpKm = kmX * upX + kmY * upY + kmZ * upZ
      const projDepthKm = kmX * losX + kmY * losY + kmZ * losZ

      const xArcsec = (projRightKm / distanceKm) * RAD_TO_ARCSEC
      const yArcsec = (projUpKm / distanceKm) * RAD_TO_ARCSEC
      const behindPlanet =
        projDepthKm > 0 && Math.hypot(projRightKm, projUpKm) < (BODY_RADIUS_KM.jupiter ?? 71_492)

      galileanMoons.push({
        id: moon.id,
        label: moon.label,
        xArcsec,
        yArcsec,
        behindPlanet,
      })
    }
  }

  return {
    bodyId: effectiveId,
    distanceKm,
    distanceAu,
    angularDiameterArcsec,
    phaseFraction,
    phaseAngleDeg,
    magnitude,
    saturnRingTiltDeg,
    galileanMoons,
  }
}

export function formatAngularSize(arcsec: number): string {
  if (arcsec >= 3600) return `${(arcsec / 3600).toFixed(2)}°`
  if (arcsec >= 120) return `${(arcsec / 60).toFixed(1)}′`
  return `${arcsec.toFixed(1)}″`
}
