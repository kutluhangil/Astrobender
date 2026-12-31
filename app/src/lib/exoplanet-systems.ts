import * as THREE from 'three'
import { CELESTIAL_SPHERE_RADIUS, equatorialToScene } from './star-catalog.ts'

export const EXOPLANET_SOURCE_URL = 'https://exoplanetarchive.ipac.caltech.edu/'

export type HabitableZoneStatus = 'too-hot' | 'inner-edge' | 'conservative-hz' | 'outer-edge' | 'too-cold'

export interface ExoplanetSpec {
  id: string
  name: string
  /** Orbital period in Earth days. */
  periodDays: number
  /** Semi-major axis in AU. */
  semiMajorAxisAu: number
  /** Planetary radius in Earth radii (R_E). */
  radiusEarth: number
  /** Planetary mass in Earth masses (M_E), or null if only minimum mass known. */
  massEarth: number | null
  /** Equilibrium temperature in Kelvin (zero/nominal albedo). */
  eqTempK: number
  hzStatus: HabitableZoneStatus
  colorHex: string
  noteTr: string
  noteEn: string
}

export interface NearbyExoplanetSystem {
  id: string
  name: string
  nameTr: string
  /** J2000 Right Ascension in degrees (0..360). */
  raDeg: number
  /** J2000 Declination in degrees (-90..90). */
  decDeg: number
  /** Distance from the Solar System in light-years (Gaia DR3 / Hipparcos). */
  distanceLy: number
  constellation: string
  spectralType: string
  starTempK: number
  starColorHex: string
  /** Conservative habitable zone boundaries [innerAu, outerAu], or null if no HZ planets shown. */
  habitableZoneAu: [number, number] | null
  summaryTr: string
  summaryEn: string
  planets: readonly ExoplanetSpec[]
  sourceUrl: string
}

/**
 * Curated nearby stars and landmark exoplanet systems with exact J2000
 * Gaia DR3 / Hipparcos astrometry and NASA Exoplanet Archive parameters
 * (including Agol et al. 2021 TTV parameters for all 7 TRAPPIST-1 worlds).
 */
export const NEARBY_EXOPLANET_SYSTEMS: readonly NearbyExoplanetSystem[] = [
  {
    id: 'trappist-1',
    name: 'TRAPPIST-1',
    nameTr: 'TRAPPIST-1 (7 Dünya)',
    raDeg: 346.6223,
    decDeg: -5.0414,
    distanceLy: 40.66,
    constellation: 'Aqr',
    spectralType: 'M8V (Ultra-soğuk cüce)',
    starTempK: 2566,
    starColorHex: '#ff6b4a',
    habitableZoneAu: [0.024, 0.049],
    summaryTr:
      'Yalnızca Jüpiter boyutunda ultra-soğuk bir kırmızı cüce etrafında, Merkür yörüngesinin altıda birine sıkışmış 7 adet Dünya boyutlu kayalık gezegen. e, f ve g gezegenleri korunumlu yaşanabilir kuşakta yer alır.',
    summaryEn:
      'Seven Earth-sized rocky worlds packed inside a sixth of Mercury’s orbit around an ultracool M8V dwarf; planets e, f, and g orbit within the conservative habitable zone (Agol et al. 2021).',
    sourceUrl: 'https://exoplanetarchive.ipac.caltech.edu/overview/TRAPPIST-1',
    planets: [
      {
        id: 'trappist-1b',
        name: 'TRAPPIST-1 b',
        periodDays: 1.51086,
        semiMajorAxisAu: 0.01154,
        radiusEarth: 1.116,
        massEarth: 1.374,
        eqTempK: 400,
        hzStatus: 'too-hot',
        colorHex: '#f97316',
        noteTr: 'JWST MIRI ölçümlerine göre yoğun atmosferi olmayan, karanlık bazaltik lav kayalı iç dünya.',
        noteEn: 'Innermost rocky world; JWST MIRI thermal emission points to a dark, bare basaltic surface.',
      },
      {
        id: 'trappist-1c',
        name: 'TRAPPIST-1 c',
        periodDays: 2.42182,
        semiMajorAxisAu: 0.0158,
        radiusEarth: 1.097,
        massEarth: 1.308,
        eqTempK: 342,
        hzStatus: 'too-hot',
        colorHex: '#fb923c',
        noteTr: 'Venüs benzeri ışınım alır ancak JWST gözlemleri kalın bir CO₂ atmosferini dışlamıştır.',
        noteEn: 'Receives Venus-like irradiation, though JWST rules out a thick Venus-like CO₂ atmosphere.',
      },
      {
        id: 'trappist-1d',
        name: 'TRAPPIST-1 d',
        periodDays: 4.04961,
        semiMajorAxisAu: 0.02227,
        radiusEarth: 0.788,
        massEarth: 0.388,
        eqTempK: 288,
        hzStatus: 'inner-edge',
        colorHex: '#fbbf24',
        noteTr: 'Yaşanabilir kuşağın iç sınırındaki düşük kütleli (0.39 M⊕) ılıman kayalık gezegen.',
        noteEn: 'Low-mass (0.39 M⊕) temperate rocky planet near the inner edge of the habitable zone.',
      },
      {
        id: 'trappist-1e',
        name: 'TRAPPIST-1 e',
        periodDays: 6.10101,
        semiMajorAxisAu: 0.02925,
        radiusEarth: 0.92,
        massEarth: 0.692,
        eqTempK: 251,
        hzStatus: 'conservative-hz',
        colorHex: '#38bdf8',
        noteTr: 'Sistemin en güçlü sıvı su okyanusu adayı; yoğunluğu demir çekirdekli kayalık yapıya işaret eder.',
        noteEn: 'Prime candidate for surface liquid water in the system; density indicates an iron-rich rocky core.',
      },
      {
        id: 'trappist-1f',
        name: 'TRAPPIST-1 f',
        periodDays: 9.20669,
        semiMajorAxisAu: 0.03853,
        radiusEarth: 1.045,
        massEarth: 1.039,
        eqTempK: 219,
        hzStatus: 'conservative-hz',
        colorHex: '#34d399',
        noteTr: 'Dünya ile neredeyse aynı yarıçap ve kütlede; sera atmosferiyle yüzeyde sıvı su barındırabilir.',
        noteEn: 'Nearly Earth’s size and mass inside the conservative habitable zone; could sustain oceans under a greenhouse.',
      },
      {
        id: 'trappist-1g',
        name: 'TRAPPIST-1 g',
        periodDays: 12.35244,
        semiMajorAxisAu: 0.04683,
        radiusEarth: 1.129,
        massEarth: 1.321,
        eqTempK: 199,
        hzStatus: 'conservative-hz',
        colorHex: '#60a5fa',
        noteTr: 'Sistemin en büyük gezegeni; yaşanabilir kuşağın dış yarısında yer alır.',
        noteEn: 'Largest planet of the system, orbiting in the outer half of the conservative habitable zone.',
      },
      {
        id: 'trappist-1h',
        name: 'TRAPPIST-1 h',
        periodDays: 18.76795,
        semiMajorAxisAu: 0.06189,
        radiusEarth: 0.775,
        massEarth: 0.326,
        eqTempK: 173,
        hzStatus: 'too-cold',
        colorHex: '#94a3b8',
        noteTr: 'En dış buzlu dünya; tüm sistem 8:5 · 5:3 · 3:2 · 3:2 · 4:3 · 3:2 rezonans zincirinde kilitlidir.',
        noteEn: 'Outermost icy world completing the system’s resonant Laplace chain.',
      },
    ],
  },
  {
    id: 'proxima-centauri',
    name: 'Proxima Centauri',
    nameTr: 'Proxima Centauri',
    raDeg: 217.4289,
    decDeg: -62.6795,
    distanceLy: 4.2465,
    constellation: 'Cen',
    spectralType: 'M5.5Ve',
    starTempK: 3042,
    starColorHex: '#ff7b5c',
    habitableZoneAu: [0.038, 0.082],
    summaryTr:
      'Güneş’e en yakın yıldız (4,25 ışık yılı). Proxima b, 11,2 günlük yörüngesinde yıldızın yaşanabilir kuşağında dönen bilinen en yakın ötegezegendir.',
    summaryEn:
      'The closest known star to the Sun (4.25 ly), hosting Proxima Centauri b in its habitable zone on an 11.2-day orbit.',
    sourceUrl: 'https://exoplanetarchive.ipac.caltech.edu/overview/Proxima%20Cen',
    planets: [
      {
        id: 'proxima-d',
        name: 'Proxima d',
        periodDays: 5.122,
        semiMajorAxisAu: 0.02885,
        radiusEarth: 0.81,
        massEarth: 0.26,
        eqTempK: 360,
        hzStatus: 'too-hot',
        colorHex: '#fb923c',
        noteTr: 'ESPRESSO dikey hız ölçümleriyle tespit edilen alt-Dünya kütlesinde iç gezegen.',
        noteEn: 'Sub-Earth inner planet detected via VLT/ESPRESSO radial velocities.',
      },
      {
        id: 'proxima-b',
        name: 'Proxima b',
        periodDays: 11.186,
        semiMajorAxisAu: 0.04856,
        radiusEarth: 1.07,
        massEarth: 1.07,
        eqTempK: 234,
        hzStatus: 'conservative-hz',
        colorHex: '#38bdf8',
        noteTr: 'Dünya’ya en yakın ötegezegen; yıldız parlamalarına rağmen yaşanabilir kuşakta yer alır.',
        noteEn: 'Nearest known exoplanet to Earth, orbiting in Proxima’s habitable zone.',
      },
    ],
  },
  {
    id: 'alpha-centauri',
    name: 'Alpha Centauri A & B',
    nameTr: 'Alpha Centauri A & B',
    raDeg: 219.9021,
    decDeg: -60.834,
    distanceLy: 4.365,
    constellation: 'Cen',
    spectralType: 'G2V + K1V',
    starTempK: 5790,
    starColorHex: '#fff6e8',
    habitableZoneAu: [0.95, 1.7],
    summaryTr:
      'Güneş’e en yakın Güneş benzeri ikili yıldız sistemi (4,37 ışık yılı). Alpha Centauri A, tayf ve parlaklık bakımından Güneş’in yakın bir ikizidir.',
    summaryEn:
      'Nearest Sun-like binary star system (4.37 ly); Alpha Centauri A is a close G2V twin of our Sun.',
    sourceUrl: 'https://science.nasa.gov/universe/exoplanets/',
    planets: [],
  },
  {
    id: 'barnards-star',
    name: "Barnard's Star",
    nameTr: 'Barnard Yıldızı',
    raDeg: 269.4521,
    decDeg: 4.6934,
    distanceLy: 5.963,
    constellation: 'Oph',
    spectralType: 'M4V',
    starTempK: 3134,
    starColorHex: '#ff8a65',
    habitableZoneAu: [0.055, 0.11],
    summaryTr:
      'Gökyüzünde en yüksek özdevinime sahip yakın kırmızı cüce (5,96 ışık yılı). 2024’te VLT/ESPRESSO ile 3,15 günlük alt-Dünya Barnard b doğrulandı.',
    summaryEn:
      'Nearest single star to the Sun (5.96 ly), where VLT/ESPRESSO confirmed the sub-Earth planet Barnard b in 2024.',
    sourceUrl: 'https://exoplanetarchive.ipac.caltech.edu/overview/Barnard%27s%20Star',
    planets: [
      {
        id: 'barnard-b',
        name: 'Barnard b',
        periodDays: 3.1533,
        semiMajorAxisAu: 0.02294,
        radiusEarth: 0.72,
        massEarth: 0.37,
        eqTempK: 400,
        hzStatus: 'too-hot',
        colorHex: '#f59e0b',
        noteTr: 'Venüs kütlesinin yarısı kadar (~0.37 M⊕), yıldıza çok yakın sıcak kayalık alt-Dünya.',
        noteEn: 'Half-Venus-mass rocky sub-Earth orbiting well inside the habitable zone.',
      },
    ],
  },
  {
    id: 'sirius',
    name: 'Sirius A & B',
    nameTr: 'Sirius A & B (Akyıldız)',
    raDeg: 101.2872,
    decDeg: -16.7161,
    distanceLy: 8.6,
    constellation: 'CMa',
    spectralType: 'A1V + DA2',
    starTempK: 9940,
    starColorHex: '#dbeafe',
    habitableZoneAu: null,
    summaryTr:
      'Gece gökyüzünün en parlak yıldızı (−1,46 kadir, 8,60 ışık yılı). A1V mavi-beyaz anakol yıldızı ve Dünya boyutunda aşırı yoğun beyaz cüce eşi Sirius B’den oluşur.',
    summaryEn:
      'Brightest star in Earth’s night sky (-1.46 mag, 8.60 ly), pairing the A1V star Sirius A with the white dwarf Sirius B.',
    sourceUrl: 'https://science.nasa.gov/universe/stars/',
    planets: [],
  },
  {
    id: 'epsilon-eridani',
    name: 'Epsilon Eridani',
    nameTr: 'Epsilon Eridani (Ran)',
    raDeg: 53.2327,
    decDeg: -9.4583,
    distanceLy: 10.475,
    constellation: 'Eri',
    spectralType: 'K2V',
    starTempK: 5084,
    starColorHex: '#fed7aa',
    habitableZoneAu: [0.55, 1.05],
    summaryTr:
      'Yalnızca ~800 milyon yaşında genç bir K2V yıldızı; enkaz diski ve Jüpiter benzeri AEgir (eps Eri b) gaz deviyle Güneş Sistemi’nin gençliğini andırır.',
    summaryEn:
      'A young (~800 Myr) K2V star surrounded by debris belts and the Jupiter-analog planet AEgir (eps Eri b).',
    sourceUrl: 'https://exoplanetarchive.ipac.caltech.edu/overview/eps%20Eri',
    planets: [
      {
        id: 'eps-eri-b',
        name: 'AEgir (eps Eri b)',
        periodDays: 2671,
        semiMajorAxisAu: 3.53,
        radiusEarth: 11.2,
        massEarth: 209,
        eqTempK: 130,
        hzStatus: 'too-cold',
        colorHex: '#fbbf24',
        noteTr: '3.53 AU mesafede 7.3 yılda dönen, enkaz kuşağını şekillendiren Jüpiter benzeri gaz devi.',
        noteEn: 'Jupiter-mass gas giant sculpting the star’s asteroid-analog debris belt.',
      },
    ],
  },
  {
    id: 'tau-ceti',
    name: 'Tau Ceti',
    nameTr: 'Tau Ceti',
    raDeg: 26.017,
    decDeg: -15.9375,
    distanceLy: 11.912,
    constellation: 'Cet',
    spectralType: 'G8V',
    starTempK: 5344,
    starColorHex: '#fef08a',
    habitableZoneAu: [0.65, 1.26],
    summaryTr:
      'Güneş’e en yakın tekil G-tipi yıldız (11,9 ışık yılı). Çevresinde yoğun bir toz diski ve 4 adet süper-Dünya adayı bulunur.',
    summaryEn:
      'Nearest solitary G-type star to the Sun (11.9 ly), surrounded by a dense debris disk and candidate super-Earths.',
    sourceUrl: 'https://exoplanetarchive.ipac.caltech.edu/overview/tau%20Cet',
    planets: [
      {
        id: 'tau-cet-g',
        name: 'Tau Ceti g',
        periodDays: 20.0,
        semiMajorAxisAu: 0.133,
        radiusEarth: 1.18,
        massEarth: 1.75,
        eqTempK: 620,
        hzStatus: 'too-hot',
        colorHex: '#f97316',
        noteTr: 'Yıldıza yakın sıcak kayalık iç gezegen.',
        noteEn: 'Inner hot rocky planet candidate.',
      },
      {
        id: 'tau-cet-e',
        name: 'Tau Ceti e',
        periodDays: 162.87,
        semiMajorAxisAu: 0.538,
        radiusEarth: 1.81,
        massEarth: 3.93,
        eqTempK: 310,
        hzStatus: 'inner-edge',
        colorHex: '#34d399',
        noteTr: 'Yaşanabilir kuşağın sıcak iç kenarında yer alan 3.9 M⊕ süper-Dünya.',
        noteEn: 'Super-Earth orbiting near the warm inner edge of Tau Ceti’s habitable zone.',
      },
      {
        id: 'tau-cet-f',
        name: 'Tau Ceti f',
        periodDays: 636.13,
        semiMajorAxisAu: 1.334,
        radiusEarth: 1.81,
        massEarth: 3.93,
        eqTempK: 198,
        hzStatus: 'outer-edge',
        colorHex: '#60a5fa',
        noteTr: 'Yaşanabilir kuşağın dış kenarında yer alan serin süper-Dünya.',
        noteEn: 'Cool super-Earth near the outer edge of the habitable zone.',
      },
    ],
  },
  {
    id: '55-cancri',
    name: '55 Cancri (Copernicus)',
    nameTr: '55 Cancri (Janssen)',
    raDeg: 133.1492,
    decDeg: 28.3308,
    distanceLy: 41.06,
    constellation: 'Cnc',
    spectralType: 'G8V',
    starTempK: 5196,
    starColorHex: '#fde68a',
    habitableZoneAu: [0.68, 1.32],
    summaryTr:
      '5 gezegenli sistem; en içteki 55 Cancri e (Janssen), 18 saatlik yörüngede erimiş magma okyanusuna sahip ve JWST tarafından ikincil atmosfer kanıtı bulunan ilk kayalık ötegezegendir.',
    summaryEn:
      'Five-planet system led by lava world 55 Cancri e (Janssen), where JWST found strong evidence of a volatile secondary atmosphere.',
    sourceUrl: 'https://exoplanetarchive.ipac.caltech.edu/overview/55%20Cnc',
    planets: [
      {
        id: '55-cnc-e',
        name: '55 Cancri e (Janssen)',
        periodDays: 0.7365,
        semiMajorAxisAu: 0.01544,
        radiusEarth: 1.875,
        massEarth: 7.99,
        eqTempK: 1958,
        hzStatus: 'too-hot',
        colorHex: '#ef4444',
        noteTr: '17.7 saatte bir dönen magma okyanuslu süper-Dünya; JWST CO/CO₂ atmosfer kanıtı buldu.',
        noteEn: '17.7-hour lava super-Earth with JWST evidence for a CO/CO₂ atmosphere.',
      },
      {
        id: '55-cnc-b',
        name: '55 Cancri b (Galileo)',
        periodDays: 14.651,
        semiMajorAxisAu: 0.1134,
        radiusEarth: 12.1,
        massEarth: 263,
        eqTempK: 700,
        hzStatus: 'too-hot',
        colorHex: '#f59e0b',
        noteTr: '14.6 günlük yörüngede dönen Sıcak Jüpiter.',
        noteEn: 'Hot Jupiter on a 14.6-day orbit.',
      },
      {
        id: '55-cnc-f',
        name: '55 Cancri f (Harriot)',
        periodDays: 259.88,
        semiMajorAxisAu: 0.7708,
        radiusEarth: 8.5,
        massEarth: 47.8,
        eqTempK: 270,
        hzStatus: 'conservative-hz',
        colorHex: '#38bdf8',
        noteTr: 'Yaşanabilir kuşakta dönen Satürn altı gaz devi (olası uyduları sıvı su taşıyabilir).',
        noteEn: 'Sub-Saturn gas giant in the habitable zone.',
      },
    ],
  },
  {
    id: 'kepler-186',
    name: 'Kepler-186',
    nameTr: 'Kepler-186',
    raDeg: 298.6527,
    decDeg: 43.955,
    distanceLy: 582,
    constellation: 'Cyg',
    spectralType: 'M1V',
    starTempK: 3755,
    starColorHex: '#fdba74',
    habitableZoneAu: [0.22, 0.42],
    summaryTr:
      'Kuğu takımyıldızında 582 ışık yılı uzaklıktaki kızıl cüce. Kepler-186f, başka bir yıldızın yaşanabilir kuşağında keşfedilen ilk Dünya boyutlu gezegendir.',
    summaryEn:
      'M1V dwarf 582 ly away in Cygnus; Kepler-186f was the first validated Earth-sized planet discovered in another star’s habitable zone.',
    sourceUrl: 'https://exoplanetarchive.ipac.caltech.edu/overview/Kepler-186',
    planets: [
      {
        id: 'kepler-186b',
        name: 'Kepler-186 b',
        periodDays: 3.8868,
        semiMajorAxisAu: 0.0343,
        radiusEarth: 1.07,
        massEarth: null,
        eqTempK: 579,
        hzStatus: 'too-hot',
        colorHex: '#fb923c',
        noteTr: 'En içteki sıcak Dünya boyutlu gezegen.',
        noteEn: 'Innermost hot Earth-sized planet.',
      },
      {
        id: 'kepler-186d',
        name: 'Kepler-186 d',
        periodDays: 13.343,
        semiMajorAxisAu: 0.0781,
        radiusEarth: 1.4,
        massEarth: null,
        eqTempK: 384,
        hzStatus: 'too-hot',
        colorHex: '#fbbf24',
        noteTr: '13.3 günlük yörüngede kayalık süper-Dünya.',
        noteEn: 'Rocky super-Earth on a 13.3-day orbit.',
      },
      {
        id: 'kepler-186f',
        name: 'Kepler-186 f',
        periodDays: 129.944,
        semiMajorAxisAu: 0.432,
        radiusEarth: 1.17,
        massEarth: null,
        eqTempK: 188,
        hzStatus: 'conservative-hz',
        colorHex: '#34d399',
        noteTr: 'Yaşanabilir kuşakta keşfedilen ilk Dünya boyutlu ötegezegen (1.17 R⊕).',
        noteEn: 'First validated Earth-sized planet found in another star’s habitable zone (1.17 R⊕).',
      },
    ],
  },
]

export const EXOPLANET_SKY_RADIUS = CELESTIAL_SPHERE_RADIUS * 0.985

const EXO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uPixelRatio;
varying vec3 vColor;

void main() {
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(24.0 * uPixelRatio, 16.0, 34.0);
  #include <logdepthbuf_vertex>
}
`

const EXO_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;

void main() {
  #include <logdepthbuf_fragment>
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;

  // Bright star core + outer exoplanet-system target reticle with orbital ticks.
  float core = exp(-r * r * 26.0);
  float ring = smoothstep(0.08, 0.0, abs(r - 0.68));
  float outerHalo = exp(-r * r * 3.8) * 0.35;
  float tick = (abs(p.x) < 0.07 || abs(p.y) < 0.07) && r > 0.72 && r < 0.96 ? 0.85 : 0.0;

  float alpha = clamp(core + ring * 0.85 + outerHalo + tick, 0.0, 1.0);
  if (alpha < 0.02) discard;
  vec3 col = mix(vColor, vec3(1.0), core * 0.7);
  gl_FragColor = vec4(col, alpha * 0.92);
}
`

export interface NearbyStarsSkyRuntime {
  points: THREE.Points
  setPixelRatio: (dpr: number) => void
}

/**
 * Single draw-call J2000 celestial-sphere markers for nearby stars & confirmed
 * exoplanet host systems.
 */
export function createNearbyStarsSkyLayer(pixelRatio = 1): NearbyStarsSkyRuntime {
  const count = NEARBY_EXOPLANET_SYSTEMS.length
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const tmpColor = new THREE.Color()

  for (let i = 0; i < count; i++) {
    const sys = NEARBY_EXOPLANET_SYSTEMS[i]
    const pos = equatorialToScene(sys.raDeg / 15, sys.decDeg, EXOPLANET_SKY_RADIUS)
    positions[i * 3] = pos.x
    positions[i * 3 + 1] = pos.y
    positions[i * 3 + 2] = pos.z
    tmpColor.set(sys.starColorHex)
    colors[i * 3] = tmpColor.r
    colors[i * 3 + 1] = tmpColor.g
    colors[i * 3 + 2] = tmpColor.b
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: Math.max(1, pixelRatio) },
    },
    vertexShader: EXO_VERT,
    fragmentShader: EXO_FRAG,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })

  const points = new THREE.Points(geo, mat)
  points.name = 'nearby-exoplanet-systems'
  points.visible = false
  points.frustumCulled = false

  return {
    points,
    setPixelRatio(dpr) {
      mat.uniforms.uPixelRatio.value = Math.max(1, dpr)
    },
  }
}
