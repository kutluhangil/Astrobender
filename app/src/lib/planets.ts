/** All celestial body identifiers in the ASTROBENDER Solar System */
export type CelestialBodyId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'moon'
  | 'mars'
  | 'phobos'
  | 'deimos'
  | 'jupiter'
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
  | 'saturn'
  | 'pan'
  | 'janus'
  | 'epimetheus'
  | 'phoebe'
  | 'titan'
  | 'enceladus'
  | 'mimas'
  | 'tethys'
  | 'dione'
  | 'rhea'
  | 'iapetus'
  | 'hyperion'
  | 'uranus'
  | 'miranda'
  | 'ariel'
  | 'umbriel'
  | 'titania'
  | 'oberon'
  | 'neptune'
  | 'larissa'
  | 'proteus'
  | 'nereid'
  | 'triton'
  | 'pluto'
  | 'charon'
  | 'styx'
  | 'nix'
  | 'kerberos'
  | 'hydra'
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

/**
 * One named band of a ring system. Radii are ratios of the body's equatorial
 * radius, taken from the NASA PDS Ring-Moon Systems node tables. The dense
 * Uranian rings are only a few kilometres wide, so the engine widens any band
 * below `RING_BAND_MIN_WIDTH_RATIO` to keep it visible; `narrow` marks the
 * bands whose drawn width is therefore larger than the measured width.
 */
export interface RingBand {
  name: string
  innerRadius: number
  outerRadius: number
  opacity: number
  narrow?: boolean
}

export interface RingSystem {
  innerRadius: number
  outerRadius: number
  color: number
  opacity: number
  texture?: string
  /** Named bands drawn individually; without them the whole span is one annulus. */
  bands?: RingBand[]
  sourceUrl: string
}

/** Below this ratio of the body radius a band would be thinner than one pixel. */
export const RING_BAND_MIN_WIDTH_RATIO = 0.012

export const PDS_RING_MOON_SYSTEMS_URL = 'https://pds-rings.seti.org/'

/** Planet definition used by the UI and engine */
export interface PlanetDef {
  id: CelestialBodyId
  name: string
  emoji: string
  /** Scene-unit radius of the 3D sphere */
  radius: number
  /** Sphere geometry segments (detail) */
  segments: number
  /** Texture file name (in /textures/) */
  texture?: string
  /** Conservative color correction applied to the surface texture */
  surfaceTint?: [number, number, number]
  /** Non-spherical body proportions */
  shapeScale?: [number, number, number]
  /** Optional bump map file name */
  bump?: string
  /** Real heliocentric semi-major axis in astronomical units */
  semiMajorAxisAu?: number
  /** Real parent-centric semi-major axis in kilometers */
  semiMajorAxisKm?: number
  /** Orbital period in Earth days */
  orbitPeriodDays: number
  /** Self-rotation period in hours */
  rotationPeriodHours: number
  /** Axial tilt in degrees */
  axialTilt: number
  /** Orbital inclination in degrees */
  inclination: number
  /** Atmosphere rim glow color [r,g,b] 0-1 range, or null */
  atmosphereColor: [number, number, number] | null
  /** Atmosphere rim glow intensity */
  atmosphereIntensity: number
  /** Active color for the UI button (tailwind class fragment) */
  uiColor: string
  /** Active shadow glow for UI (tailwind class fragment) */
  uiGlow: string
  /** Visible ring system; distances are ratios of the body's scene radius. */
  ring?: RingSystem
  /** Current confirmed moon count; unmodeled moons render as low-cost points. */
  knownMoonCount?: number
  /** Child moons (orbit around this planet, not Sun) */
  moons?: PlanetDef[]
  /** Is it retrograde rotation? */
  retrograde?: boolean
  /** Parent body ID (for moons) */
  parent?: CelestialBodyId
}

// Positions use JPL Keplerian elements in orbital-mechanics.ts. Heliocentric
// distances share one monotonic compression curve so the full system remains
// navigable; moons preserve their real distance ratios within each system.

interface MajorMoonInput {
  id: CelestialBodyId
  name: string
  radius: number
  semiMajorAxisKm: number
  orbitPeriodDays: number
  inclination: number
  parent: CelestialBodyId
  color: [number, number, number]
  /** Only for moons that are not tidally locked; defaults to the orbital period. */
  rotationPeriodHours?: number
}

function majorMoon(input: MajorMoonInput): PlanetDef {
  return {
    ...input,
    emoji: '🌑',
    segments: 32,
    rotationPeriodHours: input.rotationPeriodHours ?? input.orbitPeriodDays * 24,
    axialTilt: 0,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    surfaceTint: input.color,
    uiColor: 'border-slate-400/40 bg-slate-400/10 text-slate-300',
    uiGlow: '',
  }
}

export const PLANETS: PlanetDef[] = [
  {
    id: 'mercury',
    name: 'Mercury',
    emoji: '🪨',
    radius: 0.38,
    segments: 64,
    texture: 'mercury-4k.webp',
    semiMajorAxisAu: 0.38709927,
    orbitPeriodDays: 87.97,
    rotationPeriodHours: 1407.6, // 58.6 days
    axialTilt: 0.034,
    inclination: 7.0,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    uiColor: 'border-gray-400/60 bg-gray-400/20 text-gray-200',
    uiGlow: 'shadow-[0_0_10px_rgba(156,163,175,0.3)]',
  },
  {
    id: 'venus',
    name: 'Venus',
    emoji: '♀️',
    radius: 0.95,
    segments: 96,
    texture: 'venus-surface-8k.jpg',
    semiMajorAxisAu: 0.72333566,
    orbitPeriodDays: 224.7,
    rotationPeriodHours: 5832.5, // 243 days, retrograde
    axialTilt: 177.4, // effectively upside down
    inclination: 3.39,
    atmosphereColor: [0.95, 0.75, 0.30],
    atmosphereIntensity: 2.0,
    retrograde: true,
    uiColor: 'border-yellow-500/60 bg-yellow-500/20 text-yellow-200',
    uiGlow: 'shadow-[0_0_10px_rgba(234,179,8,0.3)]',
  },
  {
    id: 'mars',
    name: 'Mars',
    emoji: '♂️',
    radius: 0.53,
    segments: 96,
    texture: 'mars-8k.jpg',
    shapeScale: [1, 1, 0.99411],
    semiMajorAxisAu: 1.52371034,
    orbitPeriodDays: 687.0,
    rotationPeriodHours: 24.6,
    axialTilt: 25.19,
    inclination: 1.85,
    atmosphereColor: [0.85, 0.45, 0.20],
    atmosphereIntensity: 0.8,
    uiColor: 'border-red-500/60 bg-red-500/20 text-red-200',
    uiGlow: 'shadow-[0_0_10px_rgba(239,68,68,0.3)]',
    moons: [
      {
        id: 'phobos',
        name: 'Phobos',
        emoji: '🌑',
        radius: 0.04,
        segments: 32,
        texture: 'phobos-4k.jpg',
        surfaceTint: [0.82, 0.72, 0.62],
        shapeScale: [1.23, 1.0, 0.82],
        semiMajorAxisKm: 9375,
        orbitPeriodDays: 0.3187,
        rotationPeriodHours: 7.66,
        axialTilt: 0,
        inclination: 1.1,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-red-400/40 bg-red-400/10 text-red-300',
        uiGlow: '',
        parent: 'mars',
      },
      {
        id: 'deimos',
        name: 'Deimos',
        emoji: '🌑',
        radius: 0.025,
        segments: 32,
        texture: 'deimos-4k.jpg',
        surfaceTint: [0.86, 0.78, 0.68],
        shapeScale: [1.22, 1.0, 0.90],
        semiMajorAxisKm: 23457,
        orbitPeriodDays: 1.2625,
        rotationPeriodHours: 30.3,
        axialTilt: 0,
        inclination: 1.8,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-red-400/40 bg-red-400/10 text-red-300',
        uiGlow: '',
        parent: 'mars',
      },
    ],
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    emoji: '🪐',
    radius: 10.97,
    segments: 128,
    texture: 'jupiter-8k.jpg',
    shapeScale: [1, 1, 0.93513],
    semiMajorAxisAu: 5.202887,
    orbitPeriodDays: 4333,
    rotationPeriodHours: 9.93,
    axialTilt: 3.13,
    inclination: 1.31,
    atmosphereColor: [0.72, 0.58, 0.40],
    atmosphereIntensity: 1.2,
    uiColor: 'border-amber-600/60 bg-amber-600/20 text-amber-200',
    uiGlow: 'shadow-[0_0_10px_rgba(217,119,6,0.3)]',
    knownMoonCount: 115,
    // Ratios are the PDS Ring-Moon Systems boundaries divided by Jupiter's
    // 71,492 km equatorial radius.
    ring: {
      innerRadius: 1.399,
      outerRadius: 3.104,
      color: 0x8b735f,
      opacity: 0.11,
      sourceUrl: 'https://pds-rings.seti.org/jupiter/jupiter_rings_table.html',
      bands: [
        { name: 'Halo', innerRadius: 1.399, outerRadius: 1.712, opacity: 0.05 },
        { name: 'Main Ring', innerRadius: 1.712, outerRadius: 1.806, opacity: 0.16 },
        { name: 'Amalthea Gossamer', innerRadius: 1.712, outerRadius: 2.537, opacity: 0.035 },
        { name: 'Thebe Gossamer', innerRadius: 1.712, outerRadius: 3.104, opacity: 0.02 },
      ],
    },
    moons: [
      {
        id: 'io',
        name: 'Io',
        emoji: '🟡',
        radius: 0.286,
        segments: 48,
        texture: 'io-4k.jpg',
        semiMajorAxisKm: 421800,
        orbitPeriodDays: 1.762732,
        rotationPeriodHours: 42.5,
        axialTilt: 0,
        inclination: 0,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-yellow-400/40 bg-yellow-400/10 text-yellow-300',
        uiGlow: '',
        parent: 'jupiter',
      },
      {
        id: 'europa',
        name: 'Europa',
        emoji: '🧊',
        radius: 0.245,
        segments: 48,
        texture: 'europa-4k.jpg',
        surfaceTint: [1.08, 1.02, 0.90],
        semiMajorAxisKm: 671100,
        orbitPeriodDays: 3.525463,
        rotationPeriodHours: 85.2,
        axialTilt: 0.1,
        inclination: 0.5,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-blue-300/40 bg-blue-300/10 text-blue-200',
        uiGlow: '',
        parent: 'jupiter',
      },
      {
        id: 'ganymede',
        name: 'Ganymede',
        emoji: '🌑',
        radius: 0.413,
        segments: 48,
        texture: 'ganymede-4k.jpg',
        surfaceTint: [0.95, 0.91, 0.84],
        semiMajorAxisKm: 1070400,
        orbitPeriodDays: 7.155588,
        rotationPeriodHours: 171.7,
        axialTilt: 0.2,
        inclination: 0.18,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-slate-400/40 bg-slate-400/10 text-slate-300',
        uiGlow: '',
        parent: 'jupiter',
      },
      {
        id: 'callisto',
        name: 'Callisto',
        emoji: '🌑',
        radius: 0.378,
        segments: 48,
        texture: 'callisto-4k.jpg',
        surfaceTint: [0.88, 0.80, 0.70],
        semiMajorAxisKm: 1882700,
        orbitPeriodDays: 16.69044,
        rotationPeriodHours: 400.5,
        axialTilt: 0,
        inclination: 0.3,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-slate-500/40 bg-slate-500/10 text-slate-300',
        uiGlow: '',
        parent: 'jupiter',
      },
      majorMoon({
        id: 'amalthea',
        name: 'Amalthea',
        radius: 0.0131,
        semiMajorAxisKm: 181365,
        orbitPeriodDays: 0.498179,
        inclination: 0.37,
        parent: 'jupiter',
        color: [0.92, 0.48, 0.36],
      }),
      majorMoon({
        id: 'himalia',
        rotationPeriodHours: 7.8,
        name: 'Himalia',
        radius: 0.0133,
        semiMajorAxisKm: 11460000,
        orbitPeriodDays: 250.56,
        inclination: 27.5,
        parent: 'jupiter',
        color: [0.58, 0.54, 0.49],
      }),
      majorMoon({
        id: 'metis',
        name: 'Metis',
        radius: 0.00337,
        semiMajorAxisKm: 128900,
        orbitPeriodDays: 0.29893,
        inclination: 0.006,
        parent: 'jupiter',
        color: [0.46, 0.42, 0.38],
      }),
      majorMoon({
        id: 'thebe',
        name: 'Thebe',
        radius: 0.00774,
        semiMajorAxisKm: 222000,
        orbitPeriodDays: 0.6776,
        inclination: 1.1,
        parent: 'jupiter',
        color: [0.52, 0.44, 0.38],
      }),
      majorMoon({
        id: 'elara',
        rotationPeriodHours: 12,
        name: 'Elara',
        radius: 0.00628,
        semiMajorAxisKm: 11737000,
        orbitPeriodDays: 259.6528,
        inclination: 28,
        parent: 'jupiter',
        color: [0.44, 0.42, 0.40],
      }),
      majorMoon({
        id: 'pasiphae',
        name: 'Pasiphae',
        radius: 0.00283,
        semiMajorAxisKm: 23500000,
        orbitPeriodDays: 735,
        inclination: 148,
        parent: 'jupiter',
        color: [0.40, 0.38, 0.37],
      }),
    ],
  },
  {
    id: 'saturn',
    name: 'Saturn',
    emoji: '🪐',
    radius: 9.14,
    segments: 128,
    texture: 'saturn-8k.jpg',
    shapeScale: [1, 1, 0.90204],
    semiMajorAxisAu: 9.53667594,
    orbitPeriodDays: 10759,
    rotationPeriodHours: 10.7,
    axialTilt: 26.73,
    inclination: 2.49,
    atmosphereColor: [0.85, 0.78, 0.50],
    atmosphereIntensity: 1.0,
    knownMoonCount: 293,
    ring: {
      innerRadius: 1.35,
      outerRadius: 2.45,
      color: 0xd8c69b,
      opacity: 0.92,
      texture: 'saturn-ring-alpha.png',
      sourceUrl: 'https://pds-rings.seti.org/saturn/saturn_rings_table.html',
    },
    uiColor: 'border-yellow-600/60 bg-yellow-600/20 text-yellow-200',
    uiGlow: 'shadow-[0_0_10px_rgba(202,138,4,0.3)]',
    moons: [
      {
        id: 'titan',
        name: 'Titan',
        emoji: '🟡',
        radius: 0.404,
        segments: 48,
        texture: 'titan-4k.jpg',
        surfaceTint: [1.18, 0.78, 0.38],
        semiMajorAxisKm: 1221900,
        orbitPeriodDays: 15.945448,
        rotationPeriodHours: 382.7,
        axialTilt: 0,
        inclination: 0.35,
        atmosphereColor: [0.80, 0.55, 0.20],
        atmosphereIntensity: 1.5,
        uiColor: 'border-orange-400/40 bg-orange-400/10 text-orange-300',
        uiGlow: '',
        parent: 'saturn',
      },
      {
        id: 'enceladus',
        name: 'Enceladus',
        emoji: '🧊',
        radius: 0.0396,
        segments: 32,
        texture: 'enceladus-4k.jpg',
        surfaceTint: [0.90, 0.97, 1.08],
        semiMajorAxisKm: 238400,
        orbitPeriodDays: 1.370218,
        rotationPeriodHours: 32.9,
        axialTilt: 0,
        inclination: 0,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-cyan-300/40 bg-cyan-300/10 text-cyan-200',
        uiGlow: '',
        parent: 'saturn',
      },
      majorMoon({
        id: 'mimas',
        name: 'Mimas',
        radius: 0.0311,
        semiMajorAxisKm: 185539,
        orbitPeriodDays: 0.942422,
        inclination: 1.57,
        parent: 'saturn',
        color: [0.82, 0.84, 0.86],
      }),
      majorMoon({
        id: 'tethys',
        name: 'Tethys',
        radius: 0.0833,
        semiMajorAxisKm: 294619,
        orbitPeriodDays: 1.887802,
        inclination: 1.12,
        parent: 'saturn',
        color: [0.90, 0.91, 0.92],
      }),
      majorMoon({
        id: 'dione',
        name: 'Dione',
        radius: 0.0881,
        semiMajorAxisKm: 377396,
        orbitPeriodDays: 2.736915,
        inclination: 0.02,
        parent: 'saturn',
        color: [0.78, 0.82, 0.86],
      }),
      majorMoon({
        id: 'rhea',
        name: 'Rhea',
        radius: 0.12,
        semiMajorAxisKm: 527108,
        orbitPeriodDays: 4.518212,
        inclination: 0.35,
        parent: 'saturn',
        color: [0.74, 0.76, 0.78],
      }),
      majorMoon({
        id: 'iapetus',
        name: 'Iapetus',
        radius: 0.115,
        semiMajorAxisKm: 3560820,
        orbitPeriodDays: 79.3215,
        inclination: 15.47,
        parent: 'saturn',
        color: [0.58, 0.53, 0.48],
      }),
      majorMoon({
        id: 'pan',
        name: 'Pan',
        radius: 0.00221,
        semiMajorAxisKm: 133584,
        orbitPeriodDays: 0.57505,
        inclination: 0.001,
        parent: 'saturn',
        color: [0.74, 0.70, 0.62],
      }),
      majorMoon({
        id: 'hyperion',
        rotationPeriodHours: 312,
        name: 'Hyperion',
        radius: 0.0212,
        semiMajorAxisKm: 1481009,
        orbitPeriodDays: 21.2766,
        inclination: 0.43,
        parent: 'saturn',
        color: [0.55, 0.49, 0.40],
      }),
      majorMoon({
        id: 'janus',
        name: 'Janus',
        radius: 0.014,
        semiMajorAxisKm: 151472,
        orbitPeriodDays: 0.69459,
        inclination: 0.14,
        parent: 'saturn',
        color: [0.72, 0.70, 0.66],
      }),
      majorMoon({
        id: 'epimetheus',
        name: 'Epimetheus',
        radius: 0.00912,
        semiMajorAxisKm: 151422,
        orbitPeriodDays: 0.69459,
        inclination: 0.34,
        parent: 'saturn',
        color: [0.70, 0.68, 0.64],
      }),
      majorMoon({
        id: 'phoebe',
        rotationPeriodHours: 9.27,
        name: 'Phoebe',
        radius: 0.0167,
        semiMajorAxisKm: 12947780,
        orbitPeriodDays: 550.31,
        inclination: 175.986,
        parent: 'saturn',
        color: [0.30, 0.29, 0.28],
      }),
    ],
  },
  {
    id: 'uranus',
    name: 'Uranus',
    emoji: '🔵',
    radius: 3.98,
    segments: 64,
    texture: 'uranus-2k.webp',
    shapeScale: [1, 1, 0.97707],
    semiMajorAxisAu: 19.18916464,
    orbitPeriodDays: 30687,
    rotationPeriodHours: 17.24,
    axialTilt: 97.77, // extreme tilt!
    inclination: 0.77,
    atmosphereColor: [0.55, 0.85, 0.90],
    atmosphereIntensity: 1.3,
    retrograde: true,
    knownMoonCount: 29,
    // Ratios are the PDS Ring-Moon Systems middle boundaries divided by
    // Uranus's 25,559 km equatorial radius. The ten dense rings are 1.5 to
    // 58 km wide, far below one drawn pixel, so they carry `narrow: true`.
    ring: {
      innerRadius: 1.4809,
      outerRadius: 4.1551,
      color: 0x91bbc2,
      opacity: 0.18,
      sourceUrl: 'https://pds-rings.seti.org/uranus/uranus_rings_table.html',
      bands: [
        { name: 'Zeta', innerRadius: 1.4809, outerRadius: 1.6178, opacity: 0.05 },
        { name: 'Six', innerRadius: 1.6369, outerRadius: 1.6369, opacity: 0.22, narrow: true },
        { name: 'Five', innerRadius: 1.6524, outerRadius: 1.6525, opacity: 0.26, narrow: true },
        { name: 'Four', innerRadius: 1.6656, outerRadius: 1.6656, opacity: 0.22, narrow: true },
        { name: 'Alpha', innerRadius: 1.7494, outerRadius: 1.7498, opacity: 0.3, narrow: true },
        { name: 'Beta', innerRadius: 1.7863, outerRadius: 1.7867, opacity: 0.26, narrow: true },
        { name: 'Eta', innerRadius: 1.8457, outerRadius: 1.8458, opacity: 0.3, narrow: true },
        { name: 'Gamma', innerRadius: 1.8634, outerRadius: 1.8635, opacity: 0.24, narrow: true },
        { name: 'Delta', innerRadius: 1.8897, outerRadius: 1.8898, opacity: 0.34, narrow: true },
        { name: 'Lambda', innerRadius: 1.9572, outerRadius: 1.9572, opacity: 0.1, narrow: true },
        { name: 'Epsilon', innerRadius: 2.0001, outerRadius: 2.0023, opacity: 0.5, narrow: true },
        { name: 'Nu', innerRadius: 2.5588, outerRadius: 2.7075, opacity: 0.025 },
        { name: 'Mu', innerRadius: 3.4900, outerRadius: 4.1551, opacity: 0.02 },
      ],
    },
    uiColor: 'border-teal-400/60 bg-teal-400/20 text-teal-200',
    uiGlow: 'shadow-[0_0_10px_rgba(45,212,191,0.3)]',
    moons: [
      majorMoon({
        id: 'miranda',
        name: 'Miranda',
        radius: 0.037,
        semiMajorAxisKm: 129390,
        orbitPeriodDays: 1.413479,
        inclination: 4.34,
        parent: 'uranus',
        color: [0.75, 0.80, 0.84],
      }),
      majorMoon({
        id: 'ariel',
        name: 'Ariel',
        radius: 0.0909,
        semiMajorAxisKm: 190900,
        orbitPeriodDays: 2.520379,
        inclination: 0.26,
        parent: 'uranus',
        color: [0.84, 0.88, 0.90],
      }),
      majorMoon({
        id: 'umbriel',
        name: 'Umbriel',
        radius: 0.0918,
        semiMajorAxisKm: 266000,
        orbitPeriodDays: 4.144177,
        inclination: 0.13,
        parent: 'uranus',
        color: [0.48, 0.52, 0.56],
      }),
      {
        id: 'titania',
        name: 'Titania',
        emoji: '🌑',
        radius: 0.124,
        segments: 32,
        texture: 'titania-4k.jpg',
        surfaceTint: [0.80, 0.90, 0.96],
        semiMajorAxisKm: 436298,
        orbitPeriodDays: 8.705869,
        rotationPeriodHours: 208.9,
        axialTilt: 0,
        inclination: 0.1,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-teal-300/40 bg-teal-300/10 text-teal-200',
        uiGlow: '',
        parent: 'uranus',
      },
      {
        id: 'oberon',
        name: 'Oberon',
        emoji: '🌑',
        radius: 0.119,
        segments: 32,
        texture: 'oberon-4k.jpg',
        surfaceTint: [0.78, 0.83, 0.88],
        semiMajorAxisKm: 583511,
        orbitPeriodDays: 13.463237,
        rotationPeriodHours: 323.1,
        axialTilt: 0,
        inclination: 0.1,
        atmosphereColor: null,
        atmosphereIntensity: 0,
        uiColor: 'border-teal-300/40 bg-teal-300/10 text-teal-200',
        uiGlow: '',
        parent: 'uranus',
      },
    ],
  },
  {
    id: 'neptune',
    name: 'Neptune',
    emoji: '🔵',
    radius: 3.86,
    segments: 64,
    texture: 'neptune-2k.webp',
    shapeScale: [1, 1, 0.98292],
    semiMajorAxisAu: 30.06992276,
    orbitPeriodDays: 60190,
    rotationPeriodHours: 16.11,
    axialTilt: 28.32,
    inclination: 1.77,
    atmosphereColor: [0.30, 0.45, 0.95],
    atmosphereIntensity: 1.5,
    knownMoonCount: 16,
    // Ratios are the PDS Ring-Moon Systems boundaries divided by Neptune's
    // 24,764 km equatorial radius. Adams carries the five bright arcs, which
    // this scene draws as the full ring rather than as separate longitudes.
    ring: {
      innerRadius: 1.6556,
      outerRadius: 2.5416,
      color: 0x7084a8,
      opacity: 0.14,
      sourceUrl: 'https://pds-rings.seti.org/neptune/neptune_rings_table.html',
      bands: [
        { name: 'Galle', innerRadius: 1.6556, outerRadius: 1.7364, opacity: 0.05 },
        { name: 'Le Verrier', innerRadius: 2.1463, outerRadius: 2.1503, opacity: 0.3, narrow: true },
        { name: 'Lassell', innerRadius: 2.1483, outerRadius: 2.3098, opacity: 0.045 },
        { name: 'Arago', innerRadius: 2.3098, outerRadius: 2.3098, opacity: 0.16, narrow: true },
        { name: 'Adams', innerRadius: 2.5410, outerRadius: 2.5416, opacity: 0.36, narrow: true },
      ],
    },
    uiColor: 'border-blue-500/60 bg-blue-500/20 text-blue-200',
    uiGlow: 'shadow-[0_0_10px_rgba(59,130,246,0.3)]',
    moons: [
      majorMoon({
        id: 'larissa',
        name: 'Larissa',
        radius: 0.0152,
        semiMajorAxisKm: 73548,
        orbitPeriodDays: 0.55465,
        inclination: 0.2,
        parent: 'neptune',
        color: [0.49, 0.50, 0.54],
      }),
      majorMoon({
        id: 'proteus',
        name: 'Proteus',
        radius: 0.033,
        semiMajorAxisKm: 117646,
        orbitPeriodDays: 1.122315,
        inclination: 0.08,
        parent: 'neptune',
        color: [0.46, 0.48, 0.52],
      }),
      majorMoon({
        id: 'nereid',
        rotationPeriodHours: 11.59,
        name: 'Nereid',
        radius: 0.0267,
        semiMajorAxisKm: 5513400,
        orbitPeriodDays: 360.136,
        inclination: 7.23,
        parent: 'neptune',
        color: [0.58, 0.60, 0.64],
      }),
      {
        id: 'triton',
        name: 'Triton',
        emoji: '🌑',
        radius: 0.212,
        segments: 32,
        texture: 'triton-4k.jpg',
        surfaceTint: [1.02, 0.84, 0.88],
        semiMajorAxisKm: 354800,
        orbitPeriodDays: 5.876994,
        rotationPeriodHours: 141.0,
        axialTilt: 0,
        inclination: 157.3, // retrograde orbit
        atmosphereColor: null,
        atmosphereIntensity: 0,
        retrograde: true,
        uiColor: 'border-blue-300/40 bg-blue-300/10 text-blue-200',
        uiGlow: '',
        parent: 'neptune',
      },
    ],
  },
  {
    id: 'pluto',
    name: 'Pluto',
    emoji: '⚪',
    radius: 0.187,
    segments: 32,
    texture: 'pluto-2k.webp',
    semiMajorAxisAu: 39.482,
    orbitPeriodDays: 90560,
    rotationPeriodHours: 153.3,
    axialTilt: 122.53,
    inclination: 17.16,
    atmosphereColor: [0.65, 0.55, 0.45],
    atmosphereIntensity: 0.4,
    knownMoonCount: 5,
    uiColor: 'border-stone-400/60 bg-stone-400/20 text-stone-200',
    uiGlow: 'shadow-[0_0_10px_rgba(168,162,158,0.3)]',
    moons: [
      majorMoon({
        id: 'charon',
        name: 'Charon',
        radius: 0.092,
        semiMajorAxisKm: 19596,
        orbitPeriodDays: 6.38723,
        inclination: 0,
        parent: 'pluto',
        color: [0.72, 0.70, 0.69],
      }),
      majorMoon({
        id: 'styx',
        rotationPeriodHours: 77.8,
        name: 'Styx',
        radius: 0.003,
        semiMajorAxisKm: 42656,
        orbitPeriodDays: 20.16155,
        inclination: 0.8,
        parent: 'pluto',
        color: [0.68, 0.66, 0.64],
      }),
      majorMoon({
        id: 'nix',
        rotationPeriodHours: 43.9,
        name: 'Nix',
        radius: 0.006,
        semiMajorAxisKm: 48694,
        orbitPeriodDays: 24.85463,
        inclination: 0.1,
        parent: 'pluto',
        color: [0.76, 0.73, 0.70],
      }),
      majorMoon({
        id: 'kerberos',
        rotationPeriodHours: 127.4,
        name: 'Kerberos',
        radius: 0.004,
        semiMajorAxisKm: 57783,
        orbitPeriodDays: 32.16756,
        inclination: 0.4,
        parent: 'pluto',
        color: [0.58, 0.56, 0.54],
      }),
      majorMoon({
        id: 'hydra',
        rotationPeriodHours: 10.3,
        name: 'Hydra',
        radius: 0.006,
        semiMajorAxisKm: 64738,
        orbitPeriodDays: 38.20177,
        inclination: 0.2,
        parent: 'pluto',
        color: [0.74, 0.72, 0.70],
      }),
    ],
  },
  {
    id: 'ceres',
    name: 'Ceres',
    emoji: '⚪',
    radius: 0.074,
    segments: 48,
    texture: 'ceres-dawn-2k.webp',
    semiMajorAxisAu: 2.7655526,
    orbitPeriodDays: 1679.85,
    rotationPeriodHours: 9.074,
    axialTilt: 4,
    inclination: 10.59,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 0,
    surfaceTint: [0.62, 0.61, 0.59],
    uiColor: 'border-stone-400/50 bg-stone-400/10 text-stone-200',
    uiGlow: '',
  },
  {
    id: 'haumea',
    name: 'Haumea',
    emoji: '⚪',
    radius: 0.125,
    segments: 48,
    shapeScale: [1.45, 0.82, 0.72],
    semiMajorAxisAu: 43.06029024,
    orbitPeriodDays: 103208.1,
    rotationPeriodHours: 3.915,
    axialTilt: 126,
    inclination: 28.21,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 2,
    surfaceTint: [0.78, 0.79, 0.80],
    uiColor: 'border-slate-300/50 bg-slate-300/10 text-slate-100',
    uiGlow: '',
  },
  {
    id: 'makemake',
    name: 'Makemake',
    emoji: '⚪',
    radius: 0.112,
    segments: 48,
    semiMajorAxisAu: 45.57093317,
    orbitPeriodDays: 112364.8,
    rotationPeriodHours: 22.83,
    axialTilt: 0,
    inclination: 29.03,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 1,
    surfaceTint: [0.72, 0.52, 0.42],
    uiColor: 'border-orange-300/50 bg-orange-300/10 text-orange-100',
    uiGlow: '',
  },
  {
    id: 'eris',
    name: 'Eris',
    emoji: '⚪',
    radius: 0.182,
    segments: 48,
    semiMajorAxisAu: 67.93394688,
    orbitPeriodDays: 204516.7,
    rotationPeriodHours: 25.9,
    axialTilt: 78,
    inclination: 43.93,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 1,
    surfaceTint: [0.82, 0.82, 0.80],
    uiColor: 'border-zinc-300/50 bg-zinc-300/10 text-zinc-100',
    uiGlow: '',
  },
  // Main-belt bodies. Scene radius is the JPL mean radius divided by Earth's
  // 6,371 km, the same ratio the planets above use.
  {
    id: 'vesta',
    name: 'Vesta',
    emoji: '🪨',
    radius: 0.041,
    segments: 48,
    semiMajorAxisAu: 2.36136597,
    orbitPeriodDays: 1325.389,
    rotationPeriodHours: 5.342,
    axialTilt: 0,
    inclination: 7.14,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 0,
    surfaceTint: [0.74, 0.71, 0.66],
    uiColor: 'border-amber-200/50 bg-amber-200/10 text-amber-100',
    uiGlow: '',
  },
  {
    id: 'pallas',
    name: 'Pallas',
    emoji: '🪨',
    radius: 0.0403,
    segments: 48,
    semiMajorAxisAu: 2.76955901,
    orbitPeriodDays: 1683.505,
    rotationPeriodHours: 7.813,
    axialTilt: 0,
    inclination: 34.93,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 0,
    surfaceTint: [0.55, 0.56, 0.57],
    uiColor: 'border-slate-300/50 bg-slate-300/10 text-slate-100',
    uiGlow: '',
  },
  {
    id: 'hygiea',
    name: 'Hygiea',
    emoji: '🪨',
    radius: 0.0319,
    segments: 48,
    semiMajorAxisAu: 3.15097403,
    orbitPeriodDays: 2042.987,
    rotationPeriodHours: 13.828,
    axialTilt: 0,
    inclination: 3.83,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 0,
    surfaceTint: [0.42, 0.42, 0.44],
    uiColor: 'border-slate-400/50 bg-slate-400/10 text-slate-200',
    uiGlow: '',
  },
  {
    id: 'juno',
    name: 'Juno',
    emoji: '🪨',
    radius: 0.0194,
    segments: 48,
    semiMajorAxisAu: 2.67098953,
    orbitPeriodDays: 1594.435,
    rotationPeriodHours: 7.21,
    axialTilt: 0,
    inclination: 12.99,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 0,
    surfaceTint: [0.68, 0.62, 0.54],
    uiColor: 'border-orange-200/50 bg-orange-200/10 text-orange-100',
    uiGlow: '',
  },
  {
    id: 'psyche',
    name: 'Psyche',
    emoji: '🪨',
    radius: 0.0174,
    segments: 48,
    semiMajorAxisAu: 2.92572047,
    orbitPeriodDays: 1827.88,
    rotationPeriodHours: 4.196,
    axialTilt: 0,
    inclination: 3.1,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 0,
    surfaceTint: [0.60, 0.58, 0.55],
    uiColor: 'border-zinc-400/50 bg-zinc-400/10 text-zinc-100',
    uiGlow: '',
  },
  // Trans-Neptunian bodies. JPL publishes no diameter for these three, so the
  // scene radius comes from the occultation and thermal measurements cited in
  // celestial-facts.ts.
  {
    id: 'quaoar',
    name: 'Quaoar',
    emoji: '⚪',
    radius: 0.0871,
    segments: 48,
    semiMajorAxisAu: 43.15617649,
    orbitPeriodDays: 103553.04,
    rotationPeriodHours: 8.84,
    axialTilt: 0,
    inclination: 7.99,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 1,
    surfaceTint: [0.70, 0.58, 0.52],
    uiColor: 'border-rose-200/50 bg-rose-200/10 text-rose-100',
    uiGlow: '',
  },
  {
    id: 'gonggong',
    name: 'Gonggong',
    emoji: '⚪',
    radius: 0.0961,
    segments: 48,
    semiMajorAxisAu: 66.8666119,
    orbitPeriodDays: 199715.79,
    rotationPeriodHours: 22.4,
    axialTilt: 0,
    inclination: 30.9,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 1,
    surfaceTint: [0.74, 0.48, 0.40],
    uiColor: 'border-red-300/50 bg-red-300/10 text-red-100',
    uiGlow: '',
  },
  {
    id: 'sedna',
    name: 'Sedna',
    emoji: '⚪',
    radius: 0.0781,
    segments: 48,
    semiMajorAxisAu: 543.71952891,
    orbitPeriodDays: 4630851.18,
    rotationPeriodHours: 10.273,
    axialTilt: 0,
    inclination: 11.93,
    atmosphereColor: null,
    atmosphereIntensity: 0,
    knownMoonCount: 0,
    surfaceTint: [0.80, 0.44, 0.34],
    uiColor: 'border-rose-300/50 bg-rose-300/10 text-rose-100',
    uiGlow: '',
  },
]

/** Get a flat list of all body IDs including moons */
export function getAllBodyIds(): CelestialBodyId[] {
  const ids: CelestialBodyId[] = ['sun', 'earth', 'moon']
  for (const p of PLANETS) {
    ids.push(p.id)
    for (const m of p.moons ?? []) {
      ids.push(m.id)
    }
  }
  return ids
}

/** Find a planet def by ID (searches planets and their moons) */
export function findPlanetDef(id: CelestialBodyId): PlanetDef | undefined {
  for (const p of PLANETS) {
    if (p.id === id) return p
    for (const m of p.moons ?? []) {
      if (m.id === id) return m
    }
  }
  return undefined
}
