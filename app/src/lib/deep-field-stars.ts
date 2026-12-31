import { CELESTIAL_SPHERE_RADIUS } from './star-catalog.ts'
import { galacticToEqj } from './deep-space-sky.ts'

export const DEEP_FIELD_STAR_COUNT = 24000
export const DEEP_FIELD_SPHERE_RADIUS = CELESTIAL_SPHERE_RADIUS * 1.004

export interface DeepFieldStarBuffers {
  positions: Float32Array
  colours: Float32Array
  sizes: Float32Array
  phases: Float32Array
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

/** Deterministic Box-Muller Gaussian sample using two uniform draws. */
function sampleGaussian(rand: () => number): number {
  const u1 = Math.max(1e-7, rand())
  const u2 = rand()
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
}

/**
 * Deterministic deep-field background star cloud layered behind the J2000
 * bright-star catalogue. Stars follow three physically motivated Galactic
 * populations (thin spiral disc with Great Rift dust extinction, warm central
 * Sagittarius bulge, and isotropic halo) rendered strictly as fine sub-naked-eye
 * pinpoints so the real bright-star constellations remain unmistakable.
 */
export function buildDeepFieldStarBuffers(
  count = DEEP_FIELD_STAR_COUNT,
  radius = DEEP_FIELD_SPHERE_RADIUS,
): DeepFieldStarBuffers {
  const rand = createMulberry32(42071)
  const positions = new Float32Array(count * 3)
  const colours = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const phases = new Float32Array(count)

  for (let i = 0; i < count; i++) {
    const popRoll = rand()
    let gx: number
    let gy: number
    let gz: number
    let inBulge = false
    let extinction = 1.0

    if (popRoll < 0.54) {
      // Thin Galactic disc: concentrated along b = 0, denser toward inner galaxy
      // and Cygnus/Carina star clouds, attenuated inside the Great Rift dust band.
      let lon = (rand() * 2 - 1) * Math.PI
      if (rand() < 0.45) {
        // Gentle bias toward Galactic Center (Sagittarius) and Scutum/Carina arms
        lon *= 0.55
      }
      const latSpread = 0.085 + 0.095 * rand()
      const lat = Math.max(-1.45, Math.min(1.45, sampleGaussian(rand) * latSpread))
      const cosB = Math.cos(lat)
      gx = cosB * Math.cos(lon)
      gy = cosB * Math.sin(lon)
      gz = Math.sin(lat)

      // Great Rift dust extinction near the inner galactic plane
      const riftCenter = 0.022 * Math.sin(lon * 2.0 + 0.35)
      const riftProximity = Math.exp(-Math.pow((lat - riftCenter) / 0.055, 2))
      const innerWeight = Math.max(0, Math.min(1, (gx + 0.5) / 1.1))
      const dustPatch = 0.5 + 0.5 * Math.sin(lon * 7.0 + lat * 19.0)
      extinction = 1.0 - riftProximity * innerWeight * dustPatch * 0.62
    } else if (popRoll < 0.74) {
      // Galactic bulge & thick disc around Sagittarius (l ~ 0, b ~ 0)
      inBulge = true
      const lon = Math.max(-Math.PI, Math.min(Math.PI, sampleGaussian(rand) * 0.52))
      const lat = Math.max(-1.45, Math.min(1.45, sampleGaussian(rand) * 0.24))
      const cosB = Math.cos(lat)
      gx = cosB * Math.cos(lon)
      gy = cosB * Math.sin(lon)
      gz = Math.sin(lat)

      const riftProximity = Math.exp(-Math.pow(lat / 0.05, 2))
      extinction = 1.0 - riftProximity * 0.45
    } else {
      // Isotropic halo & extragalactic field stars across the whole celestial sphere
      const z = rand() * 2 - 1
      const phi = rand() * Math.PI * 2
      const r = Math.sqrt(Math.max(0, 1 - z * z))
      gx = r * Math.cos(phi)
      gy = r * Math.sin(phi)
      gz = z
    }

    const [ex, ey, ez] = galacticToEqj(gx, gy, gz)
    const norm = Math.hypot(ex, ey, ez) || 1
    positions[i * 3] = (ex / norm) * radius
    positions[i * 3 + 1] = (ey / norm) * radius
    positions[i * 3 + 2] = (ez / norm) * radius

    // Realistic sub-catalogue magnitude distribution: overwhelmingly fine pinpoints
    // (fainter than the V <= 6.5 Yale Bright Star Catalog) with rare mag 6.5-7.5 stars.
    const tier = rand()
    let size: number
    let brightness: number
    if (tier < 0.78) {
      const u = rand()
      size = 0.8 + u * 0.55
      brightness = 0.14 + u * 0.26
    } else if (tier < 0.96) {
      const u = rand()
      size = 1.35 + u * 0.55
      brightness = 0.34 + u * 0.24
    } else {
      const u = rand()
      size = 1.9 + u * 0.65
      brightness = 0.52 + u * 0.22
    }
    sizes[i] = size
    brightness *= extinction

    // Spectral tinting: bulge favours warm K/G giants; thin disc includes young
    // blue-white B/A stars; dust-extinguished stars shift slightly warmer.
    const tintRoll = rand()
    let cr = 0.96
    let cg = 0.97
    let cb = 1.0
    if (inBulge) {
      if (tintRoll < 0.62) {
        cr = 1.0
        cg = 0.91
        cb = 0.78
      } else if (tintRoll < 0.86) {
        cr = 1.0
        cg = 0.96
        cb = 0.89
      } else {
        cr = 0.85
        cg = 0.91
        cb = 1.0
      }
    } else if (tintRoll < 0.30) {
      // Cool blue-white OB/A star
      cr = 0.79
      cg = 0.88
      cb = 1.0
    } else if (tintRoll > 0.76) {
      // Warm K/M star
      cr = 1.0
      cg = 0.90
      cb = 0.77
    }

    // Interstellar reddening inside dust lanes
    const redden = Math.max(0, 1 - extinction)
    cr = Math.min(1, cr * (1 + redden * 0.12))
    cg = Math.max(0, cg * (1 - redden * 0.08))
    cb = Math.max(0, cb * (1 - redden * 0.22))

    colours[i * 3] = Math.max(0, Math.min(1, cr * brightness))
    colours[i * 3 + 1] = Math.max(0, Math.min(1, cg * brightness))
    colours[i * 3 + 2] = Math.max(0, Math.min(1, cb * brightness))

    phases[i] = rand()
  }

  return { positions, colours, sizes, phases }
}
