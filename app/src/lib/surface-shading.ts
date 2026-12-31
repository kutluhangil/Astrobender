/**
 * Physical planetary surface photometry, tangent-space relief configuration,
 * atmospheric twilight hues, gas-giant zonal drift rates, and mutual
 * moon–planet angular-disc eclipse occlusion helpers.
 */

export const MAX_SURFACE_OCCLUDERS = 4
export const SUN_RADIUS_KM = 696340
export const AU_KM = 149597870.7

export type RgbTuple = readonly [number, number, number]

export interface RegolithProfile {
  /** Oren-Nayar macroscopic surface roughness (radians, 0 = Lambert, ~0.9 = porous regolith). */
  sigma: number
  /** Blend toward Lommel-Seeliger limb brightness & opposition surge (0..1). */
  regolith: number
}

export interface OccluderSphere {
  x: number
  y: number
  z: number
  radius: number
}

export interface OblatenessSpec {
  /** NASA/IAU geometric flattening f = (R_eq - R_polar) / R_eq. */
  flattening: number
  /** Polar scale ratio (1 - f) applied along the +Z spin axis. */
  polarScale: number
}

/**
 * NASA Planetary Fact Sheet oblateness (ellipticity) values.
 * Rapidly spinning fluid giants bulge noticeably at their equators:
 * Saturn (~9.8%), Jupiter (~6.5%), Uranus (~2.3%), Neptune (~1.7%).
 */
export const PLANET_OBLATENESS: Readonly<Record<string, OblatenessSpec>> = {
  mars: { flattening: 0.00589, polarScale: 0.99411 },
  jupiter: { flattening: 0.06487, polarScale: 0.93513 },
  saturn: { flattening: 0.09796, polarScale: 0.90204 },
  uranus: { flattening: 0.02293, polarScale: 0.97707 },
  neptune: { flattening: 0.01708, polarScale: 0.98292 },
}

/**
 * Analytical optical-depth profile of Saturn's main rings (C, B, Cassini
 * Division, A, Encke Gap) in multiples of Saturn's equatorial radius.
 * Used to sharpen Cassini-grade multi-band ring shadows projected onto Saturn's cloud tops.
 */
export function saturnRingOpticalDepth(radiusRatio: number): number {
  if (radiusRatio < 1.24 || radiusRatio > 2.45) return 0
  // Translucent inner C Ring (1.24 .. 1.525 R_S)
  if (radiusRatio < 1.525) {
    const t = (radiusRatio - 1.24) / (1.525 - 1.24)
    return 0.14 + 0.16 * t
  }
  // Dense opaque B Ring (1.525 .. 1.95 R_S) with ringlets
  if (radiusRatio < 1.95) {
    const t = (radiusRatio - 1.525) / (1.95 - 1.525)
    return 0.78 + 0.16 * Math.sin(t * Math.PI)
  }
  // Cassini Division (1.95 .. 2.025 R_S) — near-transparent gap letting sunlight band through
  if (radiusRatio < 2.025) {
    return 0.04
  }
  // Encke Gap (2.208 .. 2.222 R_S) inside A Ring
  if (radiusRatio >= 2.208 && radiusRatio <= 2.222) {
    return 0.05
  }
  // Outer A Ring (2.025 .. 2.45 R_S)
  const t = (radiusRatio - 2.025) / (2.45 - 2.025)
  return Math.max(0, 0.56 * (1 - 0.35 * t))
}

/**
 * Physical Danjon lunar eclipse refraction tint:
 * - Outer umbra / penumbra border (eclipseLight ~0.12..0.48): subtle Chappuis ozone turquoise fringe
 * - Deep total umbra (eclipseLight < 0.12): Rayleigh-refracted coppery Blood Moon glow
 */
export function computeLunarEclipseTint(eclipseLight: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, eclipseLight))
  const umbra = 1 - clamped
  const copper = Math.pow(umbra, 1.35)
  // Turquoise ozone fringe peaks cleanly near the edge of Earth's umbra shadow
  const ozonePeak = Math.exp(-Math.pow((clamped - 0.24) / 0.13, 2))
  return [
    0.50 * copper + 0.04 * ozonePeak,
    0.115 * copper + 0.15 * ozonePeak,
    0.04 * copper + 0.24 * ozonePeak,
  ]
}

/** Mean heliocentric distance in AU per planetary system (used for true solar angular disc). */
export const SYSTEM_MEAN_DISTANCE_AU: Readonly<Record<string, number>> = {
  mercury: 0.3871,
  venus: 0.7233,
  earth: 1.0,
  moon: 1.0,
  mars: 1.5237,
  jupiter: 5.2044,
  saturn: 9.5826,
  uranus: 19.2184,
  neptune: 30.11,
  pluto: 39.482,
}

/**
 * Physical angular radius of the Sun (in radians) as seen from the given body
 * or its parent planet system.
 */
export function solarAngularRadiusRad(bodyId: string, parentId?: string): number {
  const au =
    SYSTEM_MEAN_DISTANCE_AU[bodyId] ??
    (parentId ? SYSTEM_MEAN_DISTANCE_AU[parentId] : undefined) ??
    1.0
  return Math.asin(Math.min(1, SUN_RADIUS_KM / (au * AU_KM)))
}

/** Differential equatorial zonal jet drift rate (texture turns per simulated hour). */
export const PLANET_ZONAL_DRIFT_RATES: Readonly<Record<string, number>> = {
  jupiter: 0.0009,
  saturn: 0.0028,
  uranus: 0.0014,
  neptune: 0.0038,
}

/** Oren-Nayar + Lommel-Seeliger regolith photometry profile for solid worlds. */
export const PLANET_REGOLITH_PROFILES: Readonly<Record<string, RegolithProfile>> = {
  mercury: { sigma: 0.86, regolith: 0.90 },
  moon: { sigma: 0.88, regolith: 0.92 },
  mars: { sigma: 0.62, regolith: 0.40 },
  phobos: { sigma: 0.92, regolith: 0.94 },
  deimos: { sigma: 0.92, regolith: 0.94 },
  io: { sigma: 0.56, regolith: 0.52 },
  europa: { sigma: 0.48, regolith: 0.40 },
  ganymede: { sigma: 0.72, regolith: 0.70 },
  callisto: { sigma: 0.86, regolith: 0.90 },
  mimas: { sigma: 0.82, regolith: 0.84 },
  enceladus: { sigma: 0.42, regolith: 0.34 },
  tethys: { sigma: 0.76, regolith: 0.78 },
  dione: { sigma: 0.78, regolith: 0.80 },
  rhea: { sigma: 0.82, regolith: 0.84 },
  iapetus: { sigma: 0.86, regolith: 0.88 },
  miranda: { sigma: 0.80, regolith: 0.82 },
  ariel: { sigma: 0.72, regolith: 0.72 },
  umbriel: { sigma: 0.86, regolith: 0.88 },
  titania: { sigma: 0.80, regolith: 0.82 },
  oberon: { sigma: 0.86, regolith: 0.88 },
  proteus: { sigma: 0.88, regolith: 0.90 },
  nereid: { sigma: 0.84, regolith: 0.86 },
  triton: { sigma: 0.56, regolith: 0.54 },
  pluto: { sigma: 0.64, regolith: 0.62 },
  charon: { sigma: 0.82, regolith: 0.85 },
}

/** Scale-invariant normalized screen-space micro-relief strength for rocky & icy worlds. */
export const PLANET_RELIEF_STRENGTH: Readonly<Record<string, number>> = {
  mercury: 0.32,
  mars: 0.28,
  phobos: 0.34,
  deimos: 0.34,
  io: 0.22,
  europa: 0.30,
  ganymede: 0.28,
  callisto: 0.34,
  mimas: 0.32,
  enceladus: 0.28,
  tethys: 0.30,
  dione: 0.30,
  rhea: 0.32,
  iapetus: 0.28,
  miranda: 0.32,
  ariel: 0.28,
  umbriel: 0.30,
  titania: 0.28,
  oberon: 0.30,
  proteus: 0.34,
  nereid: 0.30,
  triton: 0.28,
  pluto: 0.30,
  charon: 0.32,
}

/**
 * Physical terminator twilight scatter color per atmospheric body.
 * Mars scatters fine dust forward into a cool slate-blue sunset; Titan's
 * organic tholin haze glows deep amber; Pluto shows New Horizons' blue haze.
 */
export const PLANET_SUNSET_COLORS: Readonly<Record<string, RgbTuple>> = {
  venus: [1.0, 0.72, 0.38],
  mars: [0.58, 0.74, 0.96],
  jupiter: [0.96, 0.72, 0.46],
  saturn: [0.98, 0.82, 0.54],
  titan: [0.98, 0.56, 0.20],
  uranus: [0.52, 0.84, 0.96],
  neptune: [0.40, 0.66, 1.0],
  pluto: [0.48, 0.70, 0.98],
}

/** Subtle reflected planetshine tint cast by each host planet onto its moons. */
export const PARENT_PLANETSHINE: Readonly<
  Record<string, { color: RgbTuple; intensity: number }>
> = {
  earth: { color: [0.28, 0.54, 0.88], intensity: 0.22 },
  mars: { color: [0.78, 0.44, 0.28], intensity: 0.10 },
  jupiter: { color: [0.86, 0.71, 0.55], intensity: 0.16 },
  saturn: { color: [0.90, 0.82, 0.65], intensity: 0.14 },
  uranus: { color: [0.56, 0.84, 0.88], intensity: 0.11 },
  neptune: { color: [0.38, 0.56, 0.92], intensity: 0.10 },
  pluto: { color: [0.76, 0.68, 0.58], intensity: 0.09 },
}

/** Up to 4 major moons that cast physical transit eclipse shadows onto their host planet. */
export const PLANET_TRANSIT_CASTERS: Readonly<Record<string, readonly string[]>> = {
  mars: ['phobos', 'deimos'],
  jupiter: ['io', 'europa', 'ganymede', 'callisto'],
  saturn: ['titan', 'rhea', 'dione', 'tethys'],
  uranus: ['titania', 'oberon', 'ariel', 'umbriel'],
  neptune: ['triton'],
  pluto: ['charon'],
}

/**
 * Pure reference implementation of our GLSL angular-disc eclipse occlusion
 * function. Returns the fraction of the solar disc visible (1 = full Sun,
 * 0 = total umbra) for parallel solar rays `sunDir` of angular radius
 * `sunAngularRadius` blocked by spherical `occluders`.
 */
export function computeEclipseSunlight(
  surfacePoint: readonly [number, number, number],
  sunDir: readonly [number, number, number],
  sunAngularRadius: number,
  occluders: readonly OccluderSphere[],
): number {
  if (sunAngularRadius <= 0 || occluders.length === 0) return 1
  const sLen = Math.hypot(sunDir[0], sunDir[1], sunDir[2])
  if (sLen <= 0) return 1
  const sx = sunDir[0] / sLen
  const sy = sunDir[1] / sLen
  const sz = sunDir[2] / sLen

  let light = 1
  const count = Math.min(occluders.length, MAX_SURFACE_OCCLUDERS)
  for (let i = 0; i < count; i++) {
    const occ = occluders[i]
    if (occ.radius <= 0) continue
    const dx = occ.x - surfacePoint[0]
    const dy = occ.y - surfacePoint[1]
    const dz = occ.z - surfacePoint[2]
    const dist = Math.hypot(dx, dy, dz)
    if (dist <= 0) continue

    const alignment = (dx * sx + dy * sy + dz * sz) / dist
    if (alignment <= 0) continue

    const occAngle = Math.asin(Math.min(1, occ.radius / dist))
    if (occAngle <= 0) continue

    const separation = Math.acos(Math.max(-1, Math.min(1, alignment)))
    const edge0 = Math.abs(sunAngularRadius - occAngle)
    const edge1 = sunAngularRadius + occAngle
    const t =
      edge1 > edge0
        ? Math.max(0, Math.min(1, (separation - edge0) / (edge1 - edge0)))
        : separation <= edge0
          ? 0
          : 1
    const smooth = t * t * (3 - 2 * t)
    const contact = 1 - smooth
    const deepest = Math.min(1, (occAngle * occAngle) / (sunAngularRadius * sunAngularRadius))
    light *= 1 - contact * deepest
  }
  return light
}

/**
 * Pure reference Oren-Nayar diffuse reflectance matching the GLSL fragment helper.
 */
export function computeOrenNayar(
  ndl: number,
  ndv: number,
  cosPhi: number,
  sigma: number,
): number {
  const nl = Math.max(0, Math.min(1, ndl))
  const nv = Math.max(0, Math.min(1, ndv))
  if (nl <= 0) return 0
  if (sigma <= 1e-4) return nl
  const s2 = sigma * sigma
  const a = 1 - 0.5 * (s2 / (s2 + 0.33))
  const b = 0.45 * (s2 / (s2 + 0.09))
  const thetaI = Math.acos(nl)
  const thetaR = Math.acos(nv)
  const alpha = Math.max(thetaI, thetaR)
  const beta = Math.min(thetaI, thetaR)
  return nl * (a + b * Math.max(0, cosPhi) * Math.sin(alpha) * Math.tan(beta))
}

/**
 * Computes the analytical orthonormal tangent `(T, B)` frame on a +Z-pole
 * sphere rotated in world space so its north pole points along `pole`.
 * `T` aligns strictly with increasing +u (Eastward) and `B` with +v (Northward).
 */
export function computeSphericalTangentBasis(
  pole: readonly [number, number, number],
  normal: readonly [number, number, number],
): {
  tangent: [number, number, number]
  bitangent: [number, number, number]
  sinColat: number
} {
  // T = pole x normal
  const tx = pole[1] * normal[2] - pole[2] * normal[1]
  const ty = pole[2] * normal[0] - pole[0] * normal[2]
  const tz = pole[0] * normal[1] - pole[1] * normal[0]
  const tLen = Math.hypot(tx, ty, tz)
  if (tLen < 1e-5) {
    return { tangent: [1, 0, 0], bitangent: [0, 1, 0], sinColat: 0 }
  }
  const T: [number, number, number] = [tx / tLen, ty / tLen, tz / tLen]
  // B = normal x T
  const bx = normal[1] * T[2] - normal[2] * T[1]
  const by = normal[2] * T[0] - normal[0] * T[2]
  const bz = normal[0] * T[1] - normal[1] * T[0]
  const bLen = Math.hypot(bx, by, bz) || 1
  const B: [number, number, number] = [bx / bLen, by / bLen, bz / bLen]
  return { tangent: T, bitangent: B, sinColat: tLen }
}

/** Shared GLSL angular-disc mutual eclipse occlusion evaluator (up to 4 occluders). */
export const GLSL_ECLIPSE_OCCLUSION_FN = /* glsl */ `
float evaluateEclipseSunlight(
  vec3 surfacePos,
  vec3 sunDir,
  float sunAngRad,
  vec4 occluders[${MAX_SURFACE_OCCLUDERS}],
  int occluderCount
) {
  if (sunAngRad <= 0.0 || occluderCount <= 0) return 1.0;
  float light = 1.0;
  for (int i = 0; i < ${MAX_SURFACE_OCCLUDERS}; i++) {
    if (i >= occluderCount) break;
    float occRad = occluders[i].w;
    if (occRad <= 0.0) continue;
    vec3 toOcc = occluders[i].xyz - surfacePos;
    float occDist = length(toOcc);
    if (occDist <= 1e-5) continue;
    float alignment = dot(toOcc / occDist, sunDir);
    if (alignment <= 0.0) continue;
    float occAngle = asin(clamp(occRad / occDist, 0.0, 1.0));
    if (occAngle <= 0.0) continue;
    float separation = acos(clamp(alignment, -1.0, 1.0));
    float edge0 = abs(sunAngRad - occAngle);
    float edge1 = sunAngRad + occAngle;
    float contact = 1.0 - smoothstep(edge0, max(edge1, edge0 + 1e-6), separation);
    float deepest = min(1.0, (occAngle * occAngle) / max(sunAngRad * sunAngRad, 1e-10));
    light *= 1.0 - contact * deepest;
  }
  return light;
}
`

/** Shared GLSL Saturn multi-band ring optical-depth profile (C, B, Cassini, A, Encke). */
export const GLSL_SATURN_RING_SHADOW_FN = /* glsl */ `
float saturnAnalyticRingOpacity(float ratio) {
  if (ratio < 1.24 || ratio > 2.45) return 0.0;
  if (ratio < 1.525) {
    float t = (ratio - 1.24) / 0.285;
    return 0.14 + 0.16 * t;
  }
  if (ratio < 1.95) {
    float t = (ratio - 1.525) / 0.425;
    float ringlets = 0.05 * sin(ratio * 190.0) * cos(ratio * 77.0);
    return clamp(0.78 + 0.16 * sin(t * 3.14159265) + ringlets, 0.60, 0.96);
  }
  if (ratio < 2.025) {
    return 0.04;
  }
  if (ratio >= 2.208 && ratio <= 2.222) {
    return 0.05;
  }
  float t = (ratio - 2.025) / 0.425;
  float aRinglets = 0.04 * sin(ratio * 220.0);
  return clamp(0.56 * (1.0 - 0.35 * t) + aRinglets, 0.0, 0.72);
}
`

/** Shared GLSL Oren-Nayar + Lommel-Seeliger regolith diffuse reflectance helper. */
export const GLSL_OREN_NAYAR_FN = /* glsl */ `
float orenNayarRegolith(vec3 n, vec3 l, vec3 v, float sigma, float regolithBlend) {
  float ndl = max(dot(n, l), 0.0);
  float ndv = max(dot(n, v), 0.0);
  if (ndl <= 0.0) return 0.0;
  float diffuse = ndl;
  if (sigma > 0.001) {
    float s2 = sigma * sigma;
    float A = 1.0 - 0.5 * (s2 / (s2 + 0.33));
    float B = 0.45 * (s2 / (s2 + 0.09));
    float thetaI = acos(clamp(ndl, 0.0, 1.0));
    float thetaR = acos(clamp(ndv, 0.0, 1.0));
    float alpha = max(thetaI, thetaR);
    float beta = min(thetaI, thetaR);
    vec3 lProj = l - n * ndl;
    vec3 vProj = v - n * ndv;
    float projLen = length(lProj) * length(vProj);
    float cosPhi = projLen > 1e-5 ? max(0.0, dot(lProj, vProj) / projLen) : 0.0;
    diffuse = ndl * (A + B * cosPhi * sin(alpha) * tan(beta));
  }
  if (regolithBlend > 0.001) {
    // Lommel-Seeliger porous regolith limb lift + zero-phase opposition surge.
    float lsRatio = clamp(1.75 / (ndl + ndv + 0.34), 0.85, 1.82);
    float opposition = 1.0 + 0.14 * pow(max(dot(l, v), 0.0), 10.0);
    diffuse *= mix(1.0, lsRatio * opposition, regolithBlend * 0.62);
  }
  return diffuse;
}
`
