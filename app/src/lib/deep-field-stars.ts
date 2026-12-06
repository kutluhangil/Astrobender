import { CELESTIAL_SPHERE_RADIUS } from './star-catalog.ts'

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

/**
 * Deterministic background starfield layered behind the J2000 bright-star
 * catalogue to reproduce a rich, high-contrast deep-space sky without modifying
 * the scientific catalogue positions or magnitudes.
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
    const z = rand() * 2 - 1
    const phi = rand() * Math.PI * 2
    const r = Math.sqrt(Math.max(0, 1 - z * z))

    positions[i * 3] = radius * r * Math.cos(phi)
    positions[i * 3 + 1] = radius * r * Math.sin(phi)
    positions[i * 3 + 2] = radius * z

    const tier = rand()
    let size: number
    let brightness: number
    if (tier < 0.7) {
      // Fine pinpoint field stars
      const u = rand()
      size = 1.2 + u * 1.0
      brightness = 0.28 + u * 0.34
    } else if (tier < 0.93) {
      // Medium luminous stars
      const u = rand()
      size = 2.2 + u * 2.0
      brightness = 0.55 + u * 0.28
    } else {
      // Prominent crisp background stars
      const u = rand()
      size = 4.2 + u * 2.8
      brightness = 0.8 + u * 0.2
    }
    sizes[i] = size

    // Subtle cold blue-white and warm ivory variation around pure starlight white
    const tintRoll = rand()
    let cr = 1.0
    let cg = 1.0
    let cb = 1.0
    if (tintRoll < 0.22) {
      // Cool blue-white
      cr = 0.81
      cg = 0.89
      cb = 1.0
    } else if (tintRoll > 0.82) {
      // Soft warm ivory
      cr = 1.0
      cg = 0.94
      cb = 0.85
    } else {
      cr = 0.96
      cg = 0.97
      cb = 1.0
    }

    colours[i * 3] = Math.min(1, cr * brightness)
    colours[i * 3 + 1] = Math.min(1, cg * brightness)
    colours[i * 3 + 2] = Math.min(1, cb * brightness)

    phases[i] = rand()
  }

  return { positions, colours, sizes, phases }
}
