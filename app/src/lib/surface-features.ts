import type { CelestialBodyId } from './planets.ts'
import type { UiLanguage } from './ui-language.ts'

export type SurfaceFeatureKind =
  | 'crater'
  | 'mare'
  | 'mons'
  | 'vallis'
  | 'planitia'
  | 'terra'
  | 'basin'

export interface SurfaceFeature {
  id: string
  bodyId: CelestialBodyId
  name: string
  nameTr: string
  kind: SurfaceFeatureKind
  /** Planetocentric latitude (-90..90 deg). */
  lat: number
  /** East-positive longitude (-180..180 deg). */
  lon: number
  /** Approximate IAU diameter or length in km. */
  diameterKm: number
  noteTr: string
  noteEn: string
}

export const IAU_NOMENCLATURE_SOURCE_URL = 'https://planetarynames.wr.usgs.gov/'

/**
 * Curated USGS/IAU Gazetteer of Planetary Nomenclature landmarks across the
 * Moon, Mars, Mercury, Venus, and Titan (east-positive longitudes).
 */
export const SURFACE_FEATURES: readonly SurfaceFeature[] = [
  // 🌕 MOON (14)
  { id: 'moon-tycho', bodyId: 'moon', name: 'Tycho Crater', nameTr: 'Tycho Krateri', kind: 'crater', lat: -43.31, lon: -11.36, diameterKm: 85, noteTr: '1.500 km’ye uzanan parlak ışınlarıyla genç çarpma krateri (~108 milyon yıl).', noteEn: 'Young rayed impact crater (~108 Myr) with ejecta rays spanning 1,500 km.' },
  { id: 'moon-copernicus', bodyId: 'moon', name: 'Copernicus Crater', nameTr: 'Kopernik Krateri', kind: 'crater', lat: 9.62, lon: -20.08, diameterKm: 96, noteTr: 'Teraslı duvarları ve merkezi tepe kümeleriyle ünlü Ay krateri.', noteEn: 'Prominent terraced impact crater with central peaks in eastern Oceanus Procellarum.' },
  { id: 'moon-mare-tranquillitatis', bodyId: 'moon', name: 'Mare Tranquillitatis', nameTr: 'Sakinlik Denizi', kind: 'mare', lat: 8.35, lon: 30.83, diameterKm: 876, noteTr: 'Apollo 11’in iniş yaptığı titanyumca zengin bazalt ovası.', noteEn: 'Titanium-rich basaltic plain and landing region of Apollo 11.' },
  { id: 'moon-mare-imbrium', bodyId: 'moon', name: 'Mare Imbrium', nameTr: 'Yağmurlar Denizi', kind: 'mare', lat: 34.72, lon: -14.91, diameterKm: 1145, noteTr: 'Güneş Sistemi’ndeki en büyük lav dolgulu çarpma havzalarından biri.', noteEn: 'One of the largest lava-flooded impact basins in the Solar System.' },
  { id: 'moon-oceanus-procellarum', bodyId: 'moon', name: 'Oceanus Procellarum', nameTr: 'Fırtınalar Okyanusu', kind: 'mare', lat: 20.67, lon: -56.68, diameterKm: 2592, noteTr: 'Ay’ın yakın yüzünün batısını kaplayan en geniş koyu bazalt ovası.', noteEn: 'Vast dark basaltic plain covering the western lunar near side.' },
  { id: 'moon-mare-serenitatis', bodyId: 'moon', name: 'Mare Serenitatis', nameTr: 'Huzur Denizi', kind: 'mare', lat: 27.29, lon: 18.36, diameterKm: 674, noteTr: 'Kuzeydoğu yakın yüzde dairesele yakın karanlık lav havzası.', noteEn: 'Circular basaltic basin on the northeastern lunar near side.' },
  { id: 'moon-clavius', bodyId: 'moon', name: 'Clavius Crater', nameTr: 'Clavius Krateri', kind: 'crater', lat: -58.62, lon: -14.73, diameterKm: 231, noteTr: 'SOFIA gözlemleriyle güneşli yüzeyinde su molekülleri saptanan antik dev krater.', noteEn: 'Ancient southern highland crater where SOFIA detected molecular water.' },
  { id: 'moon-plato', bodyId: 'moon', name: 'Plato Crater', nameTr: 'Platon Krateri', kind: 'crater', lat: 51.62, lon: -9.38, diameterKm: 101, noteTr: 'Düz karanlık lav tabanıyla teleskopla kolayca tanınan kuzey krateri.', noteEn: 'Dark lava-flooded northern crater unmistakable in small telescopes.' },
  { id: 'moon-kepler', bodyId: 'moon', name: 'Kepler Crater', nameTr: 'Kepler Krateri', kind: 'crater', lat: 8.12, lon: -38.01, diameterKm: 29, noteTr: 'Fırtınalar Okyanusu içinde parlak ışın sistemine sahip genç krater.', noteEn: 'Bright ray crater nestled inside Oceanus Procellarum.' },
  { id: 'moon-aristarchus', bodyId: 'moon', name: 'Aristarchus Crater', nameTr: 'Aristarkhos Krateri', kind: 'crater', lat: 23.73, lon: -47.49, diameterKm: 40, noteTr: 'Ay yüzeyindeki en parlak yansıtıcılığa sahip genç krater.', noteEn: 'The brightest single impact formation on the lunar surface.' },
  { id: 'moon-montes-apenninus', bodyId: 'moon', name: 'Montes Apenninus', nameTr: 'Apenin Dağları', kind: 'mons', lat: 19.87, lon: -0.03, diameterKm: 600, noteTr: 'Mare Imbrium kenarında 5 km yüksekliğe ulaşan görkemli dağ sırası.', noteEn: 'Rugged 5 km-tall mountain range rimming southeastern Mare Imbrium.' },
  { id: 'moon-mare-crisium', bodyId: 'moon', name: 'Mare Crisium', nameTr: 'Bunalımlar Denizi', kind: 'mare', lat: 16.18, lon: 59.10, diameterKm: 556, noteTr: 'Ay’ın doğu kenarına yakın izole oval bazalt havzası.', noteEn: 'Isolated oval basalt basin near the eastern lunar limb.' },
  { id: 'moon-spa-basin', bodyId: 'moon', name: 'South Pole–Aitken Basin', nameTr: 'Güney Kutbu–Aitken Havzası', kind: 'basin', lat: -53.0, lon: -169.0, diameterKm: 2500, noteTr: 'Ay’ın uzak yüzünde 8 km derinliğinde Güneş Sistemi’nin en büyük havzalarından biri.', noteEn: 'Colossal 2,500 km far-side impact basin exposing deep lunar mantle material.' },
  { id: 'moon-mare-orientale', bodyId: 'moon', name: 'Mare Orientale', nameTr: 'Doğu Denizi Havzası', kind: 'basin', lat: -19.87, lon: -94.67, diameterKm: 930, noteTr: 'İç içe çok halkalı hedef tahtası yapısıyla ünlü dev çarpma havzası.', noteEn: 'Multi-ring bullseye impact basin straddling the western lunar limb.' },

  // 🔴 MARS (14)
  { id: 'mars-olympus-mons', bodyId: 'mars', name: 'Olympus Mons', nameTr: 'Olimpos Dağı', kind: 'mons', lat: 18.65, lon: -133.8, diameterKm: 601, noteTr: '21,9 km yüksekliğiyle Güneş Sistemi’ndeki en büyük kalkan yanardağı.', noteEn: '21.9 km-high shield volcano — the tallest planetary volcano in the Solar System.' },
  { id: 'mars-valles-marineris', bodyId: 'mars', name: 'Valles Marineris', nameTr: 'Marineris Vadisi', kind: 'vallis', lat: -13.9, lon: -59.2, diameterKm: 3769, noteTr: '4.000 km uzunluğunda ve 7 km derinliğinde devasa tektonik kanyon sistemi.', noteEn: '4,000 km-long, 7 km-deep tectonic canyon system slicing Mars’s equator.' },
  { id: 'mars-hellas', bodyId: 'mars', name: 'Hellas Planitia', nameTr: 'Hellas Havzası', kind: 'basin', lat: -42.43, lon: 70.5, diameterKm: 2300, noteTr: '7 km’den fazla derinliğiyle Mars’taki en büyük görünür çarpma havzası.', noteEn: 'Over 7 km deep, the largest visible impact structure on Mars.' },
  { id: 'mars-tharsis', bodyId: 'mars', name: 'Tharsis Montes', nameTr: 'Tharsis Yanardağları', kind: 'mons', lat: 1.57, lon: -112.58, diameterKm: 2058, noteTr: 'Ascraeus, Pavonis ve Arsia Mons üçlü dev yanardağ zinciri.', noteEn: 'Line of three colossal shield volcanoes: Ascraeus, Pavonis, and Arsia Mons.' },
  { id: 'mars-jezero', bodyId: 'mars', name: 'Jezero Crater', nameTr: 'Jezero Krateri', kind: 'crater', lat: 18.38, lon: 77.58, diameterKm: 45, noteTr: 'Antik nehir deltası; NASA Perseverance gezgininin araştırma sahası.', noteEn: 'Ancient lakebed river delta explored by NASA’s Perseverance rover.' },
  { id: 'mars-gale', bodyId: 'mars', name: 'Gale Crater', nameTr: 'Gale Krateri', kind: 'crater', lat: -5.37, lon: 137.81, diameterKm: 154, noteTr: 'Merkezinde 5,5 km’lik Sharp Dağı (Aeolis Mons) bulunan Curiosity sahası.', noteEn: 'Home to 5.5 km Mount Sharp (Aeolis Mons) and the Curiosity rover.' },
  { id: 'mars-elysium-mons', bodyId: 'mars', name: 'Elysium Mons', nameTr: 'Elysium Yanardağı', kind: 'mons', lat: 25.02, lon: 147.21, diameterKm: 410, noteTr: '12,6 km yüksekliğiyle Mars’ın ikinci büyük volkanik bölgesinin zirvesi.', noteEn: '12.6 km-tall volcano crowning Mars’s second major volcanic province.' },
  { id: 'mars-argyre', bodyId: 'mars', name: 'Argyre Planitia', nameTr: 'Argyre Ovası', kind: 'basin', lat: -49.7, lon: -43.9, diameterKm: 893, noteTr: 'Güney yarımkürede kışın buz kırağısıyla parlayan derin çarpma havzası.', noteEn: 'Deep southern impact basin often frosted white during Martian winter.' },
  { id: 'mars-syrtis-major', bodyId: 'mars', name: 'Syrtis Major Planum', nameTr: 'Syrtis Major Platosu', kind: 'planitia', lat: 8.4, lon: 69.5, diameterKm: 1350, noteTr: '17. yüzyıldan beri teleskoplarla gözlenen koyu bazaltik volkanik bölge.', noteEn: 'Dark basaltic volcanic shield observed from Earth since the 17th century.' },
  { id: 'mars-utopia', bodyId: 'mars', name: 'Utopia Planitia', nameTr: 'Utopia Ovası', kind: 'planitia', lat: 46.7, lon: 117.5, diameterKm: 3560, noteTr: 'Yüzey altında büyük su buzu yatakları barındıran kuzey ovası (Viking 2 & Zhurong).', noteEn: 'Vast northern plain harboring subsurface water ice (Viking 2 & Zhurong).' },
  { id: 'mars-planum-boreum', bodyId: 'mars', name: 'Planum Boreum', nameTr: 'Kuzey Kutup Buzulu', kind: 'planitia', lat: 87.3, lon: 15.0, diameterKm: 1100, noteTr: 'Sarmal kanyonlarla bölünmüş su ve kuru buz kuzey kutup örtüsü.', noteEn: 'North polar layered water-ice cap incised by spiral troughs.' },
  { id: 'mars-chryse', bodyId: 'mars', name: 'Chryse Planitia', nameTr: 'Chryse Ovası', kind: 'planitia', lat: 28.4, lon: -39.7, diameterKm: 1542, noteTr: 'Antik taşkın kanallarının döküldüğü kuzey düzlüğü (Viking 1 & Pathfinder).', noteEn: 'Northern lowland basin fed by ancient outflow channels (Viking 1).' },
  { id: 'mars-arcadia', bodyId: 'mars', name: 'Arcadia Planitia', nameTr: 'Arcadia Ovası', kind: 'planitia', lat: 47.2, lon: -176.2, diameterKm: 1872, noteTr: 'Gelecekteki insanlı görevler için sığ yüzeyaltı buzlu düz bölge.', noteEn: 'Smooth volcanic plain with shallow subsurface ice studied for future human landing.' },
  { id: 'mars-noctis', bodyId: 'mars', name: 'Noctis Labyrinthus', nameTr: 'Gece Labirenti', kind: 'vallis', lat: -6.36, lon: -101.18, diameterKm: 1096, noteTr: 'Tharsis ile Valles Marineris arasında kesişen derin vadi labirenti.', noteEn: 'Intersecting maze of deep valleys bridging Tharsis and Valles Marineris.' },

  // 🪨 MERCURY (6)
  { id: 'mercury-caloris', bodyId: 'mercury', name: 'Caloris Planitia', nameTr: 'Caloris Havzası', kind: 'basin', lat: 30.5, lon: -170.2, diameterKm: 1550, noteTr: 'Güneş Sistemi’ndeki en büyük çarpma havzalarından biri.', noteEn: 'One of the largest impact basins in the Solar System (1,550 km wide).' },
  { id: 'mercury-rembrandt', bodyId: 'mercury', name: 'Rembrandt Basin', nameTr: 'Rembrandt Havzası', kind: 'basin', lat: -32.89, lon: 87.87, diameterKm: 716, noteTr: 'MESSENGER tarafından keşfedilen çok iyi korunmuş genç dev havza.', noteEn: 'Well-preserved 716 km impact basin discovered by NASA’s MESSENGER.' },
  { id: 'mercury-rachmaninoff', bodyId: 'mercury', name: 'Rachmaninoff Basin', nameTr: 'Rahmaninov Havzası', kind: 'crater', lat: 27.66, lon: 57.37, diameterKm: 306, noteTr: 'Merkür’ün bilinen en alçak noktasını barındıran çift halkalı havza.', noteEn: 'Peak-ring basin hosting Mercury’s lowest known elevation.' },
  { id: 'mercury-discovery', bodyId: 'mercury', name: 'Discovery Rupes', nameTr: 'Discovery Fayı', kind: 'vallis', lat: -56.3, lon: -38.3, diameterKm: 650, noteTr: 'Gezegenin soğuyup büzülmesiyle oluşan 2 km yüksekliğinde tektonik uçurum.', noteEn: '2 km-high lobate scarp formed as Mercury’s core cooled and contracted.' },
  { id: 'mercury-borealis', bodyId: 'mercury', name: 'Borealis Planitia', nameTr: 'Borealis Ovası', kind: 'planitia', lat: 73.4, lon: -79.5, diameterKm: 860, noteTr: 'Kuzey kutbunu çevreleyen pürüzsüz antik volkanik taşkın düzlüğü.', noteEn: 'Smooth volcanic plains surrounding Mercury’s north polar region.' },
  { id: 'mercury-beethoven', bodyId: 'mercury', name: 'Beethoven Basin', nameTr: 'Beethoven Havzası', kind: 'crater', lat: -20.8, lon: -123.6, diameterKm: 630, noteTr: 'Merkür’ün güney ekvatoral kuşağındaki dev çarpma krateri.', noteEn: 'Massive 630 km multi-ringed crater in Mercury’s southern hemisphere.' },

  // ♀️ VENUS (6)
  { id: 'venus-maxwell', bodyId: 'venus', name: 'Maxwell Montes', nameTr: 'Maxwell Dağları', kind: 'mons', lat: 65.2, lon: 3.3, diameterKm: 797, noteTr: '11 km yüksekliğiyle Venüs’ün en yüksek dağ kütlesi.', noteEn: 'Rising 11 km above mean planetary radius, the highest massif on Venus.' },
  { id: 'venus-ishtar', bodyId: 'venus', name: 'Ishtar Terra', nameTr: 'İştar Kıtası', kind: 'terra', lat: 70.4, lon: 27.5, diameterKm: 5610, noteTr: 'Avustralya büyüklüğünde yüksek kuzey kıtasal platosu.', noteEn: 'Australia-sized northern highland continent crowned by Lakshmi Planum.' },
  { id: 'venus-aphrodite', bodyId: 'venus', name: 'Aphrodite Terra', nameTr: 'Afrodit Kıtası', kind: 'terra', lat: -5.8, lon: 104.8, diameterKm: 10000, noteTr: 'Ekvator boyunca 10.000 km uzanan en büyük Venüs yaylası.', noteEn: 'Equatorial highland continent stretching 10,000 km across Venus.' },
  { id: 'venus-maat-mons', bodyId: 'venus', name: 'Maat Mons', nameTr: 'Maat Yanardağı', kind: 'mons', lat: 0.5, lon: -165.4, diameterKm: 395, noteTr: 'Magellan radar verilerinde son dönem volkanik aktivite izi gösteren 8 km yanardağ.', noteEn: '8 km-tall shield volcano showing evidence of recent volcanic resurfacing.' },
  { id: 'venus-mead', bodyId: 'venus', name: 'Mead Crater', nameTr: 'Mead Krateri', kind: 'crater', lat: 12.5, lon: 57.2, diameterKm: 270, noteTr: '270 km çapıyla Venüs üzerindeki en büyük çarpma krateri.', noteEn: 'At 270 km across, the largest impact crater on Venus.' },
  { id: 'venus-beta-regio', bodyId: 'venus', name: 'Beta Regio', nameTr: 'Beta Bölgesi', kind: 'terra', lat: 25.3, lon: -77.2, diameterKm: 2869, noteTr: 'Theia Mons yanardağını barındıran volkanik yükselme bölgesi.', noteEn: 'Volcanic rise hosting the massive shield volcano Theia Mons.' },

  // 🟡 TITAN (6)
  { id: 'titan-kraken', bodyId: 'titan', name: 'Kraken Mare', nameTr: 'Kraken Denizi', kind: 'mare', lat: 68.0, lon: 50.0, diameterKm: 1170, noteTr: 'Titan’ın en büyük sıvı metan/etan denizi (Hazar Denizi’nden büyük).', noteEn: 'Titan’s largest liquid hydrocarbon sea — larger than Earth’s Caspian Sea.' },
  { id: 'titan-ligeia', bodyId: 'titan', name: 'Ligeia Mare', nameTr: 'Ligeia Denizi', kind: 'mare', lat: 79.0, lon: 112.0, diameterKm: 500, noteTr: '160 m’den derin saf metan ağırlıklı kuzey kutup denizi.', noteEn: 'Methane-rich north polar sea exceeding 160 meters in depth.' },
  { id: 'titan-xanadu', bodyId: 'titan', name: 'Xanadu', nameTr: 'Xanadu Yaylası', kind: 'terra', lat: -15.0, lon: -100.0, diameterKm: 3400, noteTr: 'Kızılötesinde parlak görünen, nehir vadileriyle kesilmiş dağlık bölge.', noteEn: 'Bright mountainous equatorial highland carved by hydrocarbon rivers.' },
  { id: 'titan-shangri-la', bodyId: 'titan', name: 'Shangri-La', nameTr: 'Shangri-La Kumulları', kind: 'planitia', lat: -10.0, lon: -165.0, diameterKm: 3000, noteTr: 'Huygens’in indiği sınıra komşu karanlık organik kumul denizleri.', noteEn: 'Dark equatorial expanse of organic dune fields bordering Huygens’s site.' },
  { id: 'titan-menrva', bodyId: 'titan', name: 'Menrva Crater', nameTr: 'Menrva Krateri', kind: 'crater', lat: 20.1, lon: -87.2, diameterKm: 392, noteTr: '392 km çapıyla Titan’ın bilinen en büyük çarpma krateri.', noteEn: 'At 392 km wide, the largest confirmed impact crater on Titan.' },
  { id: 'titan-selk', bodyId: 'titan', name: 'Selk Crater', nameTr: 'Selk Krateri', kind: 'crater', lat: 7.0, lon: 161.0, diameterKm: 90, noteTr: 'NASA Dragonfly döner kanatlı aracının hedef keşif sahası.', noteEn: 'Target exploration site for NASA’s upcoming Dragonfly rotorcraft mission.' },
]

const FEATURE_KIND_LABELS: Record<SurfaceFeatureKind, [string, string]> = {
  crater: ['Krater', 'Crater'],
  mare: ['Deniz / Ova', 'Mare / Sea'],
  mons: ['Dağ / Yanardağ', 'Mons / Volcano'],
  vallis: ['Kanyon / Vadi', 'Vallis / Canyon'],
  planitia: ['Ova / Düzlük', 'Planitia / Plain'],
  terra: ['Yayla / Kıta', 'Terra / Highland'],
  basin: ['Çarpma Havzası', 'Impact Basin'],
}

export function surfaceFeatureKindLabel(kind: SurfaceFeatureKind, language: UiLanguage): string {
  return FEATURE_KIND_LABELS[kind][language === 'tr' ? 0 : 1]
}

export function getSurfaceFeaturesForBody(bodyId: CelestialBodyId): SurfaceFeature[] {
  return SURFACE_FEATURES.filter((feature) => feature.bodyId === bodyId)
}
