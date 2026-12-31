import type { CelestialBodyId } from './planets.ts'

export const ASTRONOMICAL_MOMENTS_SOURCE_URL =
  'https://eclipse.gsfc.nasa.gov/SEdecade/SEdecade2021.html'

export type MomentPresetAction =
  | 'solar-eclipse'
  | 'lunar-eclipse'
  | 'apophis-flyby'
  | 'interstellar'
  | 'grand-tour'
  | 'probe-milestone'

export interface AstronomicalMoment {
  id: string
  dateLabelTr: string
  dateLabelEn: string
  titleTr: string
  titleEn: string
  summaryTr: string
  summaryEn: string
  /** Exact UTC timestamp to load into the simulation clock. */
  timestampMs: number
  /** Recommended simulation clock speed when jumping to this moment. */
  recommendedSpeed: number
  targetBody: CelestialBodyId
  action: MomentPresetAction
  emoji: string
  sourceUrl: string
}

/**
 * Curated 1-click astronomical "Time Cards" combining historical alignments,
 * solar/lunar eclipses, hyperbolic interstellar perihelia, and the 2029 Apophis flyby.
 */
export const ASTRONOMICAL_MOMENTS: readonly AstronomicalMoment[] = [
  {
    id: 'apophis-2029',
    dateLabelTr: '13 Nisan 2029 · 21:46 UTC',
    dateLabelEn: '13 Apr 2029 · 21:46 UTC',
    titleTr: '99942 Apophis Tarihi Yakın Geçişi',
    titleEn: '99942 Apophis Historic Close Approach',
    summaryTr:
      '340 m çaplı asteroit Dünya merkezinden 38.012 km uzaklıktan, yani yer sabit (GEO) uydu kuşağının tam içinden güvenli biçimde geçer.',
    summaryEn:
      'The 340 m asteroid sweeps safely 38,012 km from Earth’s centre — inside the geostationary satellite ring.',
    timestampMs: Date.UTC(2029, 3, 13, 21, 46, 0),
    recommendedSpeed: 60,
    targetBody: 'earth',
    action: 'apophis-flyby',
    emoji: '☄️',
    sourceUrl: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=99942',
  },
  {
    id: 'eclipse-2027-08-02',
    dateLabelTr: '2 Ağustos 2027 · 10:07 UTC',
    dateLabelEn: '2 Aug 2027 · 10:07 UTC',
    titleTr: 'Yüzyılın Tam Güneş Tutulması (6 dk 23 sn)',
    titleEn: 'Total Solar Eclipse of the Century (6m 23s)',
    summaryTr:
      'İspanya, Kuzey Afrika ve Luksor (Mısır) üzerinden geçen, 21. yüzyılın karadaki en uzun tam Güneş tutulması — 3B umbra gölge iziyle.',
    summaryEn:
      'Longest land-based total solar eclipse of the 21st century across Spain, North Africa, and Luxor with live 3D umbra shadow.',
    timestampMs: Date.UTC(2027, 7, 2, 10, 7, 49),
    recommendedSpeed: 60,
    targetBody: 'earth',
    action: 'solar-eclipse',
    emoji: '🌑',
    sourceUrl: 'https://eclipse.gsfc.nasa.gov/SEgoogle/SEgoogle2001/SE2027Aug02Tgoogle.html',
  },
  {
    id: 'blood-moon-2028-12-31',
    dateLabelTr: '31 Aralık 2028 · 16:53 UTC',
    dateLabelEn: '31 Dec 2028 · 16:53 UTC',
    titleTr: 'Yılbaşı Tam Ay Tutulması (Kanlı Ay)',
    titleEn: 'New Year’s Eve Total Lunar Eclipse (Blood Moon)',
    summaryTr:
      'Ay tamamen Dünya’nın umbra konisine girer; atmosferden kırılan kırmızı ışıkla bakır-kızıl Danjon tonu ve turkuaz ozon kenarı görünür.',
    summaryEn:
      'The Moon enters Earth’s umbra, bathed in refracted copper-red Danjon light and a faint turquoise stratospheric ozone fringe.',
    timestampMs: Date.UTC(2028, 11, 31, 16, 53, 15),
    recommendedSpeed: 120,
    targetBody: 'moon',
    action: 'lunar-eclipse',
    emoji: '🩸',
    sourceUrl: 'https://eclipse.gsfc.nasa.gov/LEdecade/LEdecade2021.html',
  },
  {
    id: 'voyager-grand-tour-1977',
    dateLabelTr: '20 Ağustos 1977 · 14:29 UTC',
    dateLabelEn: '20 Aug 1977 · 14:29 UTC',
    titleTr: '1977 Voyager Büyük Tur Dizilimi',
    titleEn: '1977 Voyager Grand Tour Alignment',
    summaryTr:
      '176 yılda bir gerçekleşen Jüpiter, Satürn, Uranüs ve Neptün geometrik dizilimi — Voyager 2’nin dört devi tek görevde ziyaret etmesini sağladı.',
    summaryEn:
      'The once-in-176-year alignment of Jupiter, Saturn, Uranus, and Neptune that enabled Voyager 2’s Grand Tour.',
    timestampMs: Date.UTC(1977, 7, 20, 14, 29, 0),
    recommendedSpeed: 86400,
    targetBody: 'sun',
    action: 'grand-tour',
    emoji: '🛰️',
    sourceUrl: 'https://science.nasa.gov/mission/voyager/',
  },
  {
    id: 'eclipse-2026-08-12',
    dateLabelTr: '12 Ağustos 2026 · 17:47 UTC',
    dateLabelEn: '12 Aug 2026 · 17:47 UTC',
    titleTr: '2026 Avrupa & İzlanda Tam Güneş Tutulması',
    titleEn: '2026 Iceland & Spain Total Solar Eclipse',
    summaryTr:
      'Grönland, İzlanda ve İspanya boyunca uzanan tam Güneş tutulmasının anlık 3B umbra ve penumbra gölgesi.',
    summaryEn:
      'Live 3D umbra and penumbra shadow track of the total solar eclipse sweeping across Greenland, Iceland, and Spain.',
    timestampMs: Date.UTC(2026, 7, 12, 17, 47, 6),
    recommendedSpeed: 60,
    targetBody: 'earth',
    action: 'solar-eclipse',
    emoji: '🌒',
    sourceUrl: 'https://eclipse.gsfc.nasa.gov/SEgoogle/SEgoogle2001/SE2026Aug12Tgoogle.html',
  },
  {
    id: '3i-atlas-perihelion-2025',
    dateLabelTr: '29 Ekim 2025 · 11:44 UTC',
    dateLabelEn: '29 Oct 2025 · 11:44 UTC',
    titleTr: '3I/ATLAS (C/2025 N1) Günberisi',
    titleEn: '3I/ATLAS (C/2025 N1) Perihelion',
    summaryTr:
      'Üçüncü yıldızlararası ziyaretçi 1.35 AU mesafede, 175.2° ters eğiklik ve ~58 km/s yıldızlararası hızla Güneş’e en yakın noktasından geçer.',
    summaryEn:
      'The third interstellar visitor reaches perihelion at 1.35 au on its 175.2° retrograde hyperbolic trajectory.',
    timestampMs: Date.UTC(2025, 9, 29, 11, 44, 0),
    recommendedSpeed: 3600,
    targetBody: 'sun',
    action: 'interstellar',
    emoji: '🌠',
    sourceUrl: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=C%2F2025%20N1',
  },
  {
    id: '1i-oumuamua-2017',
    dateLabelTr: '19 Ekim 2017 · 12:00 UTC',
    dateLabelEn: '19 Oct 2017 · 12:00 UTC',
    titleTr: "1I/'Oumuamua Keşif Anı",
    titleEn: "1I/'Oumuamua Discovery Epoch",
    summaryTr:
      'Pan-STARRS1’in tespit ettiği ilk yıldızlararası cisim, günberisinden yeni çıkmış hâlde Dünya’nın ~0.22 AU yakınından süzülür.',
    summaryEn:
      'First confirmed interstellar object just outbound from perihelion, gliding past Earth on an open hyperbolic path.',
    timestampMs: Date.UTC(2017, 9, 19, 12, 0, 0),
    recommendedSpeed: 3600,
    targetBody: 'sun',
    action: 'interstellar',
    emoji: '🪨',
    sourceUrl: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=1I',
  },
  {
    id: 'bepicolombo-mercury-2026',
    dateLabelTr: '21 Kasım 2026 · 12:00 UTC',
    dateLabelEn: '21 Nov 2026 · 12:00 UTC',
    titleTr: 'BepiColombo Merkür Yörüngeye Girişi',
    titleEn: 'BepiColombo Mercury Orbit Insertion',
    summaryTr:
      '8 yıllık elektrik itkili yolculuk ve 6 Merkür yakın geçişinin ardından ESA/JAXA uzay aracı Merkür yörüngesine yerleşir.',
    summaryEn:
      'After an 8-year cruise and 6 Mercury flybys, the joint ESA/JAXA spacecraft enters orbit around Mercury.',
    timestampMs: Date.UTC(2026, 10, 21, 12, 0, 0),
    recommendedSpeed: 3600,
    targetBody: 'mercury',
    action: 'probe-milestone',
    emoji: '🚀',
    sourceUrl: 'https://www.esa.int/Science_Exploration/Space_Science/BepiColombo',
  },
]
