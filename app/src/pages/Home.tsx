import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as satellite from 'satellite.js'
import {
  GlobeEngine,
  type CupolaObserverState,
  type SurfaceObserverState,
} from '@/lib/globe-engine'
import { formatUtc, tleAge, UI_GROUPS } from '@/lib/satellites'
import { satrecFromElements } from '@/lib/omm'
import type { SatInfo } from '@/lib/satellites'
import { LANDING_SITES } from '@/lib/landing-sites'
import { missionEventTimeMs, type MissionEvent } from '@/lib/mission-timeline'
import {
  upcomingCloseApproaches,
  type CloseApproachHighlight,
} from '@/lib/jpl-small-bodies'
import type { CelestialBodyId } from '@/lib/planets'
import type { PlanetaryBodyId } from '@/lib/orbital-mechanics'
import {
  buildDeepLinkSearch,
  parseDeepLink,
  type DeepLinkLayerId,
} from '@/lib/deep-link'
import type { Eclipse } from '@/lib/eclipses'
import type { Fireball } from '@/lib/nasa-feeds'
import type { DeepSpaceProbe } from '@/lib/probes'
import type { MessierObject } from '@/lib/messier-catalog'
import {
  surfaceFeatureKindLabel,
  type SurfaceFeature,
} from '@/lib/surface-features'
import {
  APOPHIS_2029,
  type InterstellarVisitor,
} from '@/lib/interstellar-visitors'
import type { NearbyExoplanetSystem } from '@/lib/exoplanet-systems'
import type {
  LightPulseEndpointId,
  LightPulseState,
} from '@/lib/light-pulse'
import type { AstronomicalMoment } from '@/lib/astronomical-moments'
import { CELESTIAL_FACTS } from '@/lib/celestial-facts'
import { useSimClock } from '@/hooks/useSimClock'
import { useTleData } from '@/hooks/useTleData'
import { usePropagator } from '@/hooks/usePropagator'
import { describeTleFreshness } from '@/lib/tle-freshness'
import { textureBytesToMib } from '@/lib/texture-lod'
import {
  GRAPHICS_QUALITY_PROFILES,
  loadGraphicsQuality,
  saveGraphicsQuality,
  type GraphicsQuality,
} from '@/lib/graphics-quality'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import IdentityBlock from '@/components/hud/IdentityBlock'
import ClockCard from '@/components/hud/ClockCard'
import TimeController, {
  type SystemStatusMetric,
  type SystemStatusNotice,
} from '@/components/hud/TimeController'
import LayerPanel from '@/components/hud/LayerPanel'
import CelestialTray from '@/components/hud/CelestialTray'
import SearchBox from '@/components/hud/SearchBox'
import DetailPanel from '@/components/hud/DetailPanel'
import type { Telemetry } from '@/components/hud/DetailPanel'
import PlanetInfoCard from '@/components/hud/PlanetInfoCard'
import TargetBodyCallout from '@/components/hud/TargetBodyCallout'
import CosmicTourControls from '@/components/hud/CosmicTourControls'
import OpeningWordmark from '@/components/OpeningWordmark'
import OfflineBanner from '@/components/hud/OfflineBanner'
import PrepareOfflineControl from '@/components/hud/PrepareOfflineControl'
import type { LandingSite } from '@/lib/landing-sites'
import {
  defaultGibsImageryDate,
  type EarthEvent,
  type EarthLayerVisibility,
  type EarthLayerId,
  type GibsLayerId,
} from '@/lib/earth-observatory'
import { useEarthObservatory } from '@/hooks/useEarthObservatory'
import { useSmallBodies } from '@/hooks/useSmallBodies'
import { useSkywatchLocation } from '@/hooks/useSkywatchLocation'
import type { UnifiedSearchResult } from '@/lib/unified-search'
import { getSkyEvents, type SkyEvent } from '@/lib/sky-events'
import type { PerseidWatch } from '@/lib/perseid-watch'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'
import LazyPanelBoundary from '@/components/LazyPanelBoundary'
import { SpaceAudioSynth } from '@/lib/audio-synth'
import {
  CINEMATIC_TOUR_AUDIO_PATHS,
  type CinematicTourLanguage,
} from '@/lib/cinematic-tour'

// Panels and modals render only after a user opens them, so they load as
// separate chunks instead of weighing down the first paint.
const ScaleSandboxModal = lazy(() => import('@/components/hud/ScaleSandboxModal'))
const LandingSiteModal = lazy(() => import('@/components/hud/LandingSiteModal'))
const IssCupolaOverlay = lazy(() => import('@/components/hud/IssCupolaOverlay'))
const MessierInfoCard = lazy(() => import('@/components/hud/MessierInfoCard'))
const SurfaceFeaturesOverlay = lazy(() => import('@/components/hud/SurfaceFeaturesOverlay'))
const MissionTimelinePanel = lazy(() => import('@/components/hud/MissionTimelinePanel'))
const EarthObservatoryPanel = lazy(() => import('@/components/hud/EarthObservatoryPanel'))
const SmallBodiesPanel = lazy(() => import('@/components/hud/SmallBodiesPanel'))
const NasaDataPanel = lazy(() => import('@/components/hud/NasaDataPanel'))
const SkywatchPanel = lazy(() => import('@/components/hud/SkywatchPanel'))
const MeteorFlowOverlay = lazy(() => import('@/components/hud/MeteorFlowOverlay'))
const TransferCalculatorPanel = lazy(() => import('@/components/hud/TransferCalculatorPanel'))
const ProbeInfoCard = lazy(() => import('@/components/hud/ProbeInfoCard'))
const AboutAstrobenderModal = lazy(() => import('@/components/hud/AboutAstrobenderModal'))
const ExoplanetExplorerModal = lazy(() => import('@/components/hud/ExoplanetExplorerModal'))
const TelescopeEyepieceModal = lazy(() => import('@/components/hud/TelescopeEyepieceModal'))
const FallbackTable = lazy(() => import('@/components/FallbackTable'))

const EARTH_R = 6371
const EMPTY_SATS: SatInfo[] = []
/** ISS (ZARYA) and Tiangong's core module CSS (TIANHE): the stations bright enough to plan for. */
const PASS_TARGET_NORADS = [25544, 48274]

interface HoverState {
  index: number
  x: number
  y: number
}

interface CinematicAudioStatus {
  ready: boolean
  error: string | null
}

const INITIAL_CINEMATIC_AUDIO_STATUS: Record<CinematicTourLanguage, CinematicAudioStatus> = {
  tr: { ready: false, error: null },
  en: { ready: false, error: null },
}

function detectWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

function setUrlSat(norad: number | null) {
  const url = new URL(window.location.href)
  if (norad === null) url.searchParams.delete('sat')
  else url.searchParams.set('sat', String(norad))
  window.history.replaceState(null, '', url)
}

interface HomeProps {
  initialLanguage?: UiLanguage
}

export default function Home({ initialLanguage }: HomeProps = {}) {
  const mountRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<GlobeEngine | null>(null)
  const clock = useSimClock()
  const { status, dataset, error, warning: tleWarning, retry: retryTle } = useTleData()
  const isOnline = useOnlineStatus()

  const [webglOk] = useState(detectWebGL)
  const [ctxLost, setCtxLost] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [selectedNorad, setSelectedNorad] = useState<number | null>(null)
  const [telemetry, setTelemetry] = useState<Telemetry | null>(null)
  const [hover, setHover] = useState<HoverState | null>(null)
  const [groupVisible, setGroupVisible] = useState<boolean[]>(() =>
    UI_GROUPS.map(() => true),
  )
  const [showOrbit, setShowOrbit] = useState(true)
  const [showFoot, setShowFoot] = useState(true)
  const [initialDeepLink] = useState(() => parseDeepLink(window.location.search))
  const [follow, setFollow] = useState(false)
  const [focusBody, setFocusBody] = useState<CelestialBodyId>(() => initialDeepLink.body ?? 'earth')
  const [bodySelectionRevision, setBodySelectionRevision] = useState(0)
  const [selectedPin, setSelectedPin] = useState<{ lat: number; lon: number; text: string; landingSite?: LandingSite | null } | null>(null)
  const [surfaceView, setSurfaceView] = useState<SurfaceObserverState | null>(null)
  const [cupolaView, setCupolaView] = useState<CupolaObserverState | null>(null)
  const fpsRef = useRef<HTMLDivElement | null>(null)

  // Panel visibility states
  const [layersOpen, setLayersOpen] = useState(false)
  const [mobilePlanetInfoOpen, setMobilePlanetInfoOpen] = useState(false)
  const [showScaleModal, setShowScaleModal] = useState(false)
  const [showAboutModal, setShowAboutModal] = useState(false)
  const [isCinematicTourActive, setIsCinematicTourActive] = useState(false)
  const [cinematicTourLanguage, setCinematicTourLanguage] = useState<CinematicTourLanguage>('tr')
  const [cinematicAudioStatus, setCinematicAudioStatus] = useState(INITIAL_CINEMATIC_AUDIO_STATUS)

  // Cosmic environment states
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [planetaryOrbitsVisible, setPlanetaryOrbitsVisible] = useState(() => initialDeepLink.layers.includes('orbits'))
  const [probesVisible, setProbesVisible] = useState(() => initialDeepLink.layers.includes('probes'))
  const [constellationsVisible, setConstellationsVisible] = useState(() => initialDeepLink.layers.includes('constellations'))
  const [messierVisible, setMessierVisible] = useState(false)
  const [selectedMessier, setSelectedMessier] = useState<MessierObject | null>(null)
  const [surfaceFeaturesVisible, setSurfaceFeaturesVisible] = useState(false)
  const [magnetosphereVisible, setMagnetosphereVisible] = useState(false)
  const [heliosphereVisible, setHeliosphereVisible] = useState(false)
  const [interstellarVisible, setInterstellarVisible] = useState(false)
  const [exoplanetModalOpen, setExoplanetModalOpen] = useState(false)
  const [exoplanetInitialId, setExoplanetInitialId] = useState<string>('trappist-1')
  const [nearbyStarsVisible, setNearbyStarsVisible] = useState(false)
  const [telescopeBody, setTelescopeBody] = useState<CelestialBodyId | null>(null)
  const [lightPulseState, setLightPulseState] = useState<LightPulseState | null>(null)
  const [cometsVisible, setCometsVisible] = useState(() => initialDeepLink.layers.includes('comets'))
  const [lagrangeVisible, setLagrangeVisible] = useState(() => initialDeepLink.layers.includes('lagrange'))
  const [missionTimelineOpen, setMissionTimelineOpen] = useState(() => initialDeepLink.layers.includes('timeline'))
  const [asteroidsVisible, setAsteroidsVisible] = useState(() => initialDeepLink.layers.includes('asteroids'))
  const [earthObservatoryOpen, setEarthObservatoryOpen] = useState(() => initialDeepLink.layers.includes('earth'))
  const [earthLayerVisibility, setEarthLayerVisibility] = useState<EarthLayerVisibility>({
    eonet: true,
    usgs: true,
    aurora: true,
  })
  const [smallBodiesOpen, setSmallBodiesOpen] = useState(() => initialDeepLink.layers.includes('small-bodies'))
  const [nasaDataOpen, setNasaDataOpen] = useState(() => initialDeepLink.layers.includes('nasa'))
  const [skywatchOpen, setSkywatchOpen] = useState(() => initialDeepLink.layers.includes('skywatch'))
  const [transferOpen, setTransferOpen] = useState(() => initialDeepLink.layers.includes('transfer'))
  const [transferPair, setTransferPair] = useState<{ from: PlanetaryBodyId; to: PlanetaryBodyId }>({
    from: 'earth',
    to: 'mars',
  })
  const [transferArcVisible, setTransferArcVisible] = useState(false)
  const [selectedProbe, setSelectedProbe] = useState<DeepSpaceProbe | null>(null)
  const [fireballsOnGlobe, setFireballsOnGlobe] = useState(false)
  const [fireballOverlayData, setFireballOverlayData] = useState<Fireball[]>([])
  const [cadOverlayVisible, setCadOverlayVisible] = useState(false)
  const [highlightedApproach, setHighlightedApproach] = useState<CloseApproachHighlight | null>(null)
  const [eclipseShadowActive, setEclipseShadowActive] = useState(false)
  const [gibsLayer, setGibsLayer] = useState<GibsLayerId | null>(null)
  const [gibsDate, setGibsDate] = useState<string>(() => defaultGibsImageryDate())
  const [gibsLoading, setGibsLoading] = useState(false)
  const [gibsError, setGibsError] = useState<string | null>(null)
  const [meteorFlowVisible, setMeteorFlowVisible] = useState(false)
  const [skywatchCalculatedAt, setSkywatchCalculatedAt] = useState(() => Date.now())
  // Reported in the status port so the close-range satellite reduction is
  // visible rather than a silent drop in the record count.
  const [satelliteThinning, setSatelliteThinning] = useState(1)
  const [residentTextureBytes, setResidentTextureBytes] = useState(0)
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() => loadGraphicsQuality())
  const [effectiveDpr, setEffectiveDpr] = useState(1)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => initialDeepLink.theme ?? 'dark')
  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(
    () => initialDeepLink.lang ?? initialLanguage ?? 'tr',
  )
  const [searchNotice, setSearchNotice] = useState<string | null>(null)
  const earthObservatory = useEarthObservatory(earthObservatoryOpen)
  const smallBodies = useSmallBodies(smallBodiesOpen)
  const skywatchLocation = useSkywatchLocation()
  const t = (tr: string, en: string) => pickLanguage(uiLanguage, tr, en)
  // Ninety days of eclipses, phases, showers and planet pairs take tens of
  // milliseconds; computing them during idle time keeps the first paint free.
  // Opening Skywatch forces the computation immediately.
  const [skyEventsIdleReady, setSkyEventsIdleReady] = useState(false)
  useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(() => setSkyEventsIdleReady(true), { timeout: 4000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = window.setTimeout(() => setSkyEventsIdleReady(true), 1500)
    return () => window.clearTimeout(id)
  }, [])
  const skyEventsWanted = skyEventsIdleReady || skywatchOpen
  const skywatchEvents = useMemo(
    () => skyEventsWanted
      ? getSkyEvents({
        start: new Date(skywatchCalculatedAt),
        end: new Date(skywatchCalculatedAt + 90 * 24 * 60 * 60 * 1000),
        observer: skywatchLocation.observer ?? undefined,
        language: uiLanguage,
      })
      : [],
    [skyEventsWanted, skywatchCalculatedAt, skywatchLocation.observer, uiLanguage],
  )

  useEffect(() => {
    document.documentElement.lang = uiLanguage
  }, [uiLanguage])

  useEffect(() => {
    const id = setInterval(() => {
      const engine = engineRef.current
      if (!engine) return
      const nextThinning = Math.round(engine.getSatelliteThinning() * 100) / 100
      const nextBytes = Math.round(engine.getResidentTextureBytes() / (1024 * 1024)) * 1024 * 1024
      const nextDpr = Math.round(engine.getEffectiveDpr() * 100) / 100
      setSatelliteThinning((prev) => (prev === nextThinning ? prev : nextThinning))
      setResidentTextureBytes((prev) => (prev === nextBytes ? prev : nextBytes))
      setEffectiveDpr((prev) => (prev === nextDpr ? prev : nextDpr))
    }, 2000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!skywatchOpen) return
    const refresh = () => setSkywatchCalculatedAt(Date.now())
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const interval = window.setInterval(refresh, 60 * 60 * 1000)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [skywatchOpen])

  const audioSynthRef = useRef(new SpaceAudioSynth())
  const cinematicAudioRefs = useRef<Record<CinematicTourLanguage, HTMLAudioElement | null>>({
    tr: null,
    en: null,
  })

  const satsRef = useRef<SatInfo[]>(EMPTY_SATS)
  const noradMapRef = useRef(new Map<number, number>())
  const recCache = useRef(new Map<number, satellite.SatRec>())
  const groupVisibleRef = useRef(groupVisible)
  groupVisibleRef.current = groupVisible
  const selectedNoradRef = useRef<number | null>(null)
  selectedNoradRef.current = selectedNorad
  const urlInitRef = useRef(false)

  const sats = dataset?.sats ?? EMPTY_SATS

  const getRec = useCallback((index: number): satellite.SatRec | null => {
    const cached = recCache.current.get(index)
    if (cached) return cached
    const s = satsRef.current[index]
    if (!s) return null
    try {
      const rec = satrecFromElements(s.elements)
      recCache.current.set(index, rec)
      return rec
    } catch {
      return null
    }
  }, [])

  // ---- direct SGP4 providers for the selected satellite (exact sim time) ----
  const orbitProvider = useCallback(
    (index: number, simMs: number, past: Float32Array, future: Float32Array) => {
      const rec = getRec(index)
      if (!rec) return
      const periodMs = ((2 * Math.PI) / rec.no) * 60 * 1000
      const n = past.length / 3
      const fill = (out: Float32Array, startMs: number, endMs: number) => {
        let lx = 0
        let ly = 0
        let lz = 0
        for (let i = 0; i < n; i++) {
          const t = startMs + ((endMs - startMs) * i) / (n - 1)
          try {
            const pv = satellite.propagate(rec, new Date(t))
            const p = pv?.position
            if (p && isFinite(p.x)) {
              lx = p.x / EARTH_R
              ly = p.y / EARTH_R
              lz = p.z / EARTH_R
            }
          } catch {
            /* keep last */
          }
          out.set([lx, ly, lz], i * 3)
        }
      }
      fill(past, simMs - periodMs / 2, simMs)
      fill(future, simMs, simMs + periodMs / 2)
    },
    [getRec],
  )

  const footprintProvider = useCallback(
    (index: number, simMs: number) => {
      const rec = getRec(index)
      if (!rec) return null
      try {
        const pv = satellite.propagate(rec, new Date(simMs))
        const p = pv?.position
        if (!p || !isFinite(p.x)) return null
        const r = Math.sqrt(p.x * p.x + p.y * p.y + p.z * p.z)
        if (r - EARTH_R < 50) return null
        return { x: p.x / r, y: p.y / r, z: p.z / r, ang: Math.acos(EARTH_R / r) }
      } catch {
        return null
      }
    },
    [getRec],
  )

  const [bodyInfoOpen, setBodyInfoOpen] = useState(true)

  const handleSelectBody = useCallback((body: CelestialBodyId) => {
    setSelectedPin(null)
    setSelectedProbe(null)
    setMeteorFlowVisible(false)
    setFocusBody(body)
    setBodyInfoOpen(true)
    setBodySelectionRevision((current) => current + 1)
    engineRef.current?.setFocusTarget(body)
    // Close mobile panels when selecting a body
    setLayersOpen(false)
    setMobilePlanetInfoOpen(false)
  }, [])

  const handleToggleEarthObservatory = useCallback(() => {
    setEarthObservatoryOpen((current) => {
      const next = !current
      if (next) {
        handleSelectBody('earth')
        setLayersOpen(false)
        setSmallBodiesOpen(false)
        setNasaDataOpen(false)
        setTransferOpen(false)
      }
      return next
    })
  }, [handleSelectBody])

  const handleToggleSmallBodies = useCallback(() => {
    setSmallBodiesOpen((current) => {
      const next = !current
      if (next) {
        setEarthObservatoryOpen(false)
        setNasaDataOpen(false)
        setTransferOpen(false)
        setLayersOpen(false)
      }
      return next
    })
  }, [])

  const handleToggleNasaData = useCallback(() => {
    setNasaDataOpen((current) => {
      const next = !current
      if (next) {
        setEarthObservatoryOpen(false)
        setSmallBodiesOpen(false)
        setSkywatchOpen(false)
        setMissionTimelineOpen(false)
        setTransferOpen(false)
        setLayersOpen(false)
      }
      return next
    })
  }, [])

  const handleToggleSkywatch = useCallback(() => {
    setSkywatchOpen((current) => {
      const next = !current
      if (next) {
        setSkywatchCalculatedAt(Date.now())
        setEarthObservatoryOpen(false)
        setSmallBodiesOpen(false)
        setNasaDataOpen(false)
        setTransferOpen(false)
        setLayersOpen(false)
      }
      return next
    })
  }, [])

  const handleToggleTransfer = useCallback(() => {
    setTransferOpen((current) => {
      const next = !current
      if (next) {
        setEarthObservatoryOpen(false)
        setSmallBodiesOpen(false)
        setNasaDataOpen(false)
        setSkywatchOpen(false)
        setMissionTimelineOpen(false)
        setLayersOpen(false)
      }
      return next
    })
  }, [])

  const handleSelectEarthEvent = useCallback((event: EarthEvent) => {
    handleSelectBody('earth')
    engineRef.current?.showEarthCoordinate(event.lat, event.lon)
    const lat = `${Math.abs(event.lat).toFixed(2)}° ${event.lat >= 0 ? 'N' : 'S'}`
    const lon = `${Math.abs(event.lon).toFixed(2)}° ${event.lon >= 0 ? 'E' : 'W'}`
    setSelectedPin({
      lat: event.lat,
      lon: event.lon,
      text: `${event.title}: ${lat}, ${lon}`,
    })
  }, [handleSelectBody])

  const handleToggleEarthLayer = useCallback((source: EarthLayerId) => {
    setEarthLayerVisibility((current) => ({ ...current, [source]: !current[source] }))
  }, [])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setSpaceWeather(
      earthObservatory.kp?.current.kp ?? null,
      earthObservatory.flares?.strongest?.peakFlux ?? null,
    )
  }, [earthObservatory.flares, earthObservatory.kp])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    if (!earthObservatoryOpen) {
      engine.setEarthObservatoryEvents([])
      engine.setAuroraOverlay([])
      return
    }
    engine.setEarthObservatoryEvents(
      earthObservatory.events.filter((event) =>
        event.kind === 'earthquake'
          ? earthLayerVisibility.usgs
          : earthLayerVisibility.eonet,
      ),
    )
    engine.setAuroraOverlay(
      earthLayerVisibility.aurora ? (earthObservatory.aurora?.points ?? []) : [],
    )
  }, [
    earthLayerVisibility,
    earthObservatory.aurora,
    earthObservatory.events,
    earthObservatoryOpen,
  ])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setFireballMarkers(fireballsOnGlobe ? fireballOverlayData : [])
  }, [fireballsOnGlobe, fireballOverlayData])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    if (!cadOverlayVisible) {
      engine.setCloseApproachOverlay([], null)
      return
    }
    const highlights = upcomingCloseApproaches(
      smallBodies.approaches,
      smallBodies.updatedAt ?? Date.now(),
    )
    engine.setCloseApproachOverlay(highlights, highlightedApproach)
  }, [cadOverlayVisible, highlightedApproach, smallBodies.approaches, smallBodies.updatedAt])

  useEffect(() => {
    engineRef.current?.setTransferArc(
      transferArcVisible ? transferPair.from : null,
      transferArcVisible ? transferPair.to : null,
    )
  }, [transferArcVisible, transferPair])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    if (!gibsLayer) {
      setGibsLoading(false)
      setGibsError(null)
      engine.setGibsLayer(null, gibsDate)
      return
    }
    setGibsLoading(true)
    setGibsError(null)
    engine.setGibsLayer(gibsLayer, gibsDate, {
      onLoaded: () => {
        setGibsLoading(false)
        setGibsError(null)
      },
      onError: (message) => {
        setGibsLoading(false)
        setGibsError(message)
      },
    })
  }, [gibsLayer, gibsDate])

  const handleToggleFireballsOnGlobe = useCallback((fireballs: Fireball[]) => {
    setFireballOverlayData(fireballs)
    setFireballsOnGlobe((prev) => {
      const next = !prev
      if (next) handleSelectBody('earth')
      return next
    })
  }, [handleSelectBody])

  const handleSelectFireball = useCallback((fireball: Fireball) => {
    if (fireball.latitude === null || fireball.longitude === null) return
    setFireballsOnGlobe(true)
    setFireballOverlayData((prev) =>
      prev.some((item) => item.date === fireball.date) ? prev : [fireball, ...prev],
    )
    handleSelectBody('earth')
    engineRef.current?.showEarthCoordinate(fireball.latitude, fireball.longitude)
    const energy = fireball.impactEnergyKt !== null ? ` · ${fireball.impactEnergyKt.toFixed(2)} kt` : ''
    setSelectedPin({
      lat: fireball.latitude,
      lon: fireball.longitude,
      text: `${uiLanguage === 'tr' ? 'Bolid' : 'Fireball'} ${fireball.date.slice(0, 10)}${energy}`,
    })
  }, [handleSelectBody, uiLanguage])

  const handleToggleAudio = useCallback(() => {
    const playing = audioSynthRef.current.toggle()
    setAudioPlaying(playing)
  }, [])

  const stopCinematicTour = useCallback(() => {
    for (const audio of Object.values(cinematicAudioRefs.current)) {
      if (!audio) continue
      audio.pause()
      audio.currentTime = 0
    }
    engineRef.current?.stopCinematicTour()
    setIsCinematicTourActive(false)
  }, [])

  const startCinematicTour = useCallback(() => {
    const audio = cinematicAudioRefs.current[cinematicTourLanguage]
    const engine = engineRef.current
    if (!audio || !engine) {
      setCinematicAudioStatus((current) => ({
        ...current,
        [cinematicTourLanguage]: {
          ...current[cinematicTourLanguage],
          error: 'Sinematik tur başlatılamadı: ses veya 3D sahne hazır değil.',
        },
      }))
      return
    }
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
      setCinematicAudioStatus((current) => ({
        ...current,
        [cinematicTourLanguage]: {
          ...current[cinematicTourLanguage],
          error: 'Sinematik sesin süresi okunamadı. Sayfayı yenileyip yeniden deneyin.',
        },
      }))
      return
    }

    audio.currentTime = 0
    void audio.play().then(
      () => {
        engine.startCinematicTour(audio.duration)
        setCinematicAudioStatus((current) => ({
          ...current,
          [cinematicTourLanguage]: { ...current[cinematicTourLanguage], error: null },
        }))
        setIsCinematicTourActive(true)
      },
      (error: unknown) => {
        engine.stopCinematicTour()
        setIsCinematicTourActive(false)
        setCinematicAudioStatus((current) => ({
          ...current,
          [cinematicTourLanguage]: {
            ...current[cinematicTourLanguage],
            error: `Sinematik ses başlatılamadı: ${error instanceof Error ? error.message : String(error)}`,
          },
        }))
      },
    )
  }, [cinematicTourLanguage])

  const handleTogglePlanetaryOrbits = useCallback(() => {
    setPlanetaryOrbitsVisible((v) => {
      const next = !v
      engineRef.current?.setPlanetaryOrbitsVisible(next)
      return next
    })
  }, [])

  const handleToggleComets = useCallback(() => {
    setCometsVisible((v) => {
      const next = !v
      engineRef.current?.setCometsVisible(next)
      return next
    })
  }, [])

  const handleToggleLagrange = useCallback(() => {
    setLagrangeVisible((v) => {
      const next = !v
      engineRef.current?.setLagrangeVisible(next)
      return next
    })
  }, [])

  const handleToggleProbes = useCallback(() => {
    setProbesVisible((v) => {
      const next = !v
      engineRef.current?.setProbesVisible(next)
      return next
    })
  }, [])

  const handleToggleConstellations = useCallback(() => {
    setConstellationsVisible((v) => {
      const next = !v
      engineRef.current?.setConstellationsVisible(next)
      return next
    })
  }, [])

  const handleToggleMessier = useCallback(() => {
    setMessierVisible((v) => {
      const next = !v
      engineRef.current?.setMessierVisible(next)
      if (!next) setSelectedMessier(null)
      return next
    })
  }, [])

  const handleToggleSurfaceFeatures = useCallback(() => {
    setSurfaceFeaturesVisible((v) => !v)
  }, [])

  const handleToggleMagnetosphere = useCallback(() => {
    setMagnetosphereVisible((v) => {
      const next = !v
      engineRef.current?.setMagnetosphereVisible(next)
      return next
    })
  }, [])

  const handleToggleHeliosphere = useCallback(() => {
    setHeliosphereVisible((v) => {
      const next = !v
      engineRef.current?.setHeliosphereVisible(next)
      if (next && !probesVisible) {
        setProbesVisible(true)
        engineRef.current?.setProbesVisible(true)
      }
      return next
    })
  }, [probesVisible])

  const handleToggleInterstellar = useCallback(() => {
    setInterstellarVisible((v) => {
      const next = !v
      engineRef.current?.setInterstellarVisible(next)
      return next
    })
  }, [])

  const handleOpenExoplanets = useCallback((systemId = 'trappist-1') => {
    setExoplanetInitialId(systemId)
    setExoplanetModalOpen(true)
    setNearbyStarsVisible(true)
    engineRef.current?.setNearbyStarsVisible(true)
    setLayersOpen(false)
  }, [])

  const handleToggleAsteroids = useCallback(() => {
    setAsteroidsVisible((v) => {
      const next = !v
      engineRef.current?.setAsteroidsVisible(next)
      return next
    })
  }, [])

  const handleChangeGraphicsQuality = useCallback((quality: GraphicsQuality) => {
    setGraphicsQuality(quality)
    saveGraphicsQuality(quality)
    engineRef.current?.setGraphicsQuality(quality)
    if (engineRef.current) setEffectiveDpr(engineRef.current.getEffectiveDpr())
  }, [])

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      engineRef.current?.setTheme(next)
      return next
    })
  }, [])

  // ---- selection (NORAD-stable) ----
  const selectSat = useCallback((index: number | null) => {
    if (index === null) {
      setSelectedIndex(null)
      setSelectedNorad(null)
      engineRef.current?.setSelected(null)
      setUrlSat(null)
      return
    }
    const s = satsRef.current[index]
    if (!s) return
    if (!groupVisibleRef.current[s.group]) {
      // a hidden group's satellite becomes visible when chosen
      setGroupVisible((prev) => {
        const next = [...prev]
        next[s.group] = true
        return next
      })
      engineRef.current?.setGroupVisible(s.group, true)
    }
    setSelectedIndex(index)
    setSelectedNorad(s.norad)
    engineRef.current?.setSelected(index, UI_GROUPS[s.group]?.color)
    setUrlSat(s.norad)
    // Close mobile panel on satellite selection
    setLayersOpen(false)
  }, [])

  const handleSelectSkywatchEvent = useCallback((event: SkyEvent) => {
    const eventTime = Date.parse(event.startsAt)
    if (!Number.isFinite(eventTime)) {
      throw new Error(`Skywatch event has an invalid startsAt value: ${event.startsAt}`)
    }
    selectSat(null)
    clock.setTime(eventTime)
    handleSelectBody(event.targetBody)
    setMeteorFlowVisible(event.id.startsWith('meteor-perseids-'))
    setSkywatchOpen(false)
    setLayersOpen(false)
    setSearchNotice(
      uiLanguage === 'tr'
        ? `${event.title} simülasyonda açıldı.`
        : `${event.title} opened in the simulation.`,
    )
  }, [clock, handleSelectBody, selectSat, uiLanguage])

  const passTargets = useMemo(
    () => sats.filter((s) => PASS_TARGET_NORADS.includes(s.norad)).map((s) => s.elements),
    [sats],
  )

  const handleShowSatellitePass = useCallback((norad: number, atMs: number) => {
    const index = noradMapRef.current.get(norad)
    if (index === undefined) {
      throw new Error(`Satellite pass refers to NORAD ${norad}, which is not in the loaded catalog`)
    }
    clock.setTime(atMs)
    handleSelectBody('earth')
    selectSat(index)
    setSkywatchOpen(false)
    setSearchNotice(
      uiLanguage === 'tr'
        ? `${satsRef.current[index]?.name ?? norad} geçişinin en yüksek anı simülasyonda açıldı.`
        : `Culmination of the ${satsRef.current[index]?.name ?? norad} pass opened in the simulation.`,
    )
  }, [clock, handleSelectBody, selectSat, uiLanguage])

  const handleShowCloseApproach = useCallback((highlight: CloseApproachHighlight) => {
    selectSat(null)
    clock.setTime(highlight.timeMs)
    setCadOverlayVisible(true)
    setHighlightedApproach(highlight)
    handleSelectBody(highlight.namedBody?.bodyId ?? 'earth')
    setSmallBodiesOpen(false)
    setLayersOpen(false)
    setSearchNotice(
      uiLanguage === 'tr'
        ? `${highlight.approach.fullName} yakın geçişi simülasyon saatine alındı (${highlight.approach.closeApproachDate} TDB).`
        : `${highlight.approach.fullName} close approach loaded into the simulation clock (${highlight.approach.closeApproachDate} TDB).`,
    )
  }, [clock, handleSelectBody, selectSat, uiLanguage])

  const handleShowEclipseShadow = useCallback((eclipse: Eclipse) => {
    const parsed = Date.parse(`${eclipse.date}T${eclipse.timeTd}Z`)
    if (!Number.isFinite(parsed)) return
    selectSat(null)
    clock.setTime(parsed)
    clock.setSpeed(60)
    handleSelectBody('earth')
    engineRef.current?.setEclipseShadowVisible(true, parsed)
    setEclipseShadowActive(true)
    setNasaDataOpen(false)
    setLayersOpen(false)
    setSearchNotice(
      uiLanguage === 'tr'
        ? `${eclipse.date} Güneş tutulması 3B umbra/penumbra gölgesi açıldı (60× hız).`
        : `${eclipse.date} solar eclipse 3D umbra/penumbra shadow enabled (60× speed).`,
    )
  }, [clock, handleSelectBody, selectSat, uiLanguage])

  const handleClearEclipseShadow = useCallback(() => {
    setEclipseShadowActive(false)
    engineRef.current?.setEclipseShadowVisible(false)
  }, [])

  const handleSelectProbeFromPanel = useCallback((probe: DeepSpaceProbe) => {
    setProbesVisible(true)
    engineRef.current?.setProbesVisible(true)
    setSelectedProbe(probe)
    setBodyInfoOpen(false)
    setSmallBodiesOpen(false)
    setLayersOpen(false)
    engineRef.current?.focusProbe(probe.id)
  }, [])

  const handleToggleTransferArc = useCallback((visible: boolean) => {
    setTransferArcVisible(visible)
    if (visible) {
      setPlanetaryOrbitsVisible(true)
      engineRef.current?.setPlanetaryOrbitsVisible(true)
    }
  }, [])

  const handleJumpToTransferWindow = useCallback((timeMs: number) => {
    clock.setTime(timeMs)
    setPlanetaryOrbitsVisible(true)
    engineRef.current?.setPlanetaryOrbitsVisible(true)
    setTransferArcVisible(true)
    handleSelectBody('sun')
    setSearchNotice(
      uiLanguage === 'tr'
        ? 'Sıradaki Hohmann fırlatma penceresine gidildi.'
        : 'Jumped to the next Hohmann launch window.',
    )
  }, [clock, handleSelectBody, uiLanguage])

  const handleCopyDeepLink = useCallback(() => {
    const activeLayers: DeepLinkLayerId[] = []
    if (planetaryOrbitsVisible) activeLayers.push('orbits')
    if (probesVisible) activeLayers.push('probes')
    if (constellationsVisible) activeLayers.push('constellations')
    if (asteroidsVisible) activeLayers.push('asteroids')
    if (cometsVisible) activeLayers.push('comets')
    if (lagrangeVisible) activeLayers.push('lagrange')
    if (earthObservatoryOpen) activeLayers.push('earth')
    if (smallBodiesOpen) activeLayers.push('small-bodies')
    if (nasaDataOpen) activeLayers.push('nasa')
    if (skywatchOpen) activeLayers.push('skywatch')
    if (missionTimelineOpen) activeLayers.push('timeline')
    if (transferOpen) activeLayers.push('transfer')

    const search = buildDeepLinkSearch({
      body: focusBody,
      timeMs: clock.getTime(),
      speed: clock.speed,
      sat: selectedNorad,
      layers: activeLayers,
      lang: uiLanguage,
      theme,
    })
    const nextUrl = `${window.location.origin}${window.location.pathname}${search}`
    window.history.replaceState(null, '', nextUrl)
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(nextUrl).then(
        () => setSearchNotice(uiLanguage === 'tr' ? 'Sahne bağlantısı panoya kopyalandı.' : 'Scene link copied to clipboard.'),
        () => setSearchNotice(uiLanguage === 'tr' ? 'Sahne bağlantısı adres çubuğuna yazıldı.' : 'Scene link updated in the address bar.'),
      )
    } else {
      setSearchNotice(uiLanguage === 'tr' ? 'Sahne bağlantısı adres çubuğuna yazıldı.' : 'Scene link updated in the address bar.')
    }
  }, [
    asteroidsVisible,
    clock,
    cometsVisible,
    constellationsVisible,
    earthObservatoryOpen,
    focusBody,
    lagrangeVisible,
    missionTimelineOpen,
    nasaDataOpen,
    planetaryOrbitsVisible,
    probesVisible,
    selectedNorad,
    skywatchOpen,
    smallBodiesOpen,
    theme,
    transferOpen,
    uiLanguage,
  ])

  const handleSelectMissionEvent = useCallback((event: MissionEvent) => {
    selectSat(null)
    clock.setTime(missionEventTimeMs(event))
    handleSelectBody(event.targetBody)
    const site = event.landingSiteId
      ? LANDING_SITES.find((candidate) => candidate.id === event.landingSiteId)
      : undefined
    if (site) {
      window.requestAnimationFrame(() => {
        engineRef.current?.showBodyCoordinate(site.bodyId, site.lat, site.lon)
        setSelectedPin({
          lat: site.lat,
          lon: site.lon,
          text: uiLanguage === 'tr' ? site.nameTr : site.name,
          landingSite: site,
        })
      })
    }
    setLayersOpen(false)
    setSearchNotice(
      uiLanguage === 'tr'
        ? `${event.missionTr} · ${event.titleTr} simülasyon saatine alındı.`
        : `${event.missionEn} · ${event.titleEn} loaded into the simulation clock.`,
    )
  }, [clock, handleSelectBody, selectSat, uiLanguage])

  const handleToggleMissionTimeline = useCallback(() => {
    setMissionTimelineOpen((open) => {
      const next = !open
      if (next) {
        setSmallBodiesOpen(false)
        setEarthObservatoryOpen(false)
        setSkywatchOpen(false)
        setTransferOpen(false)
      }
      return next
    })
    setLayersOpen(false)
  }, [])

  const handleFocusSmallBody = useCallback((bodyId: CelestialBodyId) => {
    selectSat(null)
    handleSelectBody(bodyId)
    setSmallBodiesOpen(false)
    setLayersOpen(false)
  }, [handleSelectBody, selectSat])

  const handleStartPerseidSimulation = useCallback((watch: PerseidWatch) => {
    const peakTime = Date.parse(watch.peakAt)
    if (!Number.isFinite(peakTime)) {
      throw new Error(`Perseid peak time is invalid: ${watch.peakAt}`)
    }
    selectSat(null)
    clock.setTime(peakTime)
    handleSelectBody('earth')
    setMeteorFlowVisible(true)
    setSkywatchOpen(false)
    setLayersOpen(false)
    setSearchNotice(
      uiLanguage === 'tr'
        ? 'Perseid görsel akışı simülasyonda açıldı; akış gerçek zamanlı meteor sayısı değildir.'
        : 'Perseid visual stream opened in the simulation; it is not a real-time meteor count.',
    )
  }, [clock, handleSelectBody, selectSat, uiLanguage])

  const handleSelectSurfaceFeature = useCallback(
    (feature: SurfaceFeature) => {
      selectSat(null)
      setSelectedMessier(null)
      handleSelectBody(feature.bodyId)
      const label = uiLanguage === 'tr' ? feature.nameTr : feature.name
      window.requestAnimationFrame(() => {
        engineRef.current?.showBodyCoordinate(feature.bodyId, feature.lat, feature.lon)
        setSelectedPin({
          lat: feature.lat,
          lon: feature.lon,
          text: `${label} (${surfaceFeatureKindLabel(feature.kind, uiLanguage)} · ${feature.diameterKm} km)`,
          landingSite: null,
        })
      })
      setSearchNotice(uiLanguage === 'tr' ? `${label} — ${feature.noteTr}` : `${label} — ${feature.noteEn}`)
    },
    [handleSelectBody, selectSat, uiLanguage],
  )

  const handleJumpApophis2029 = useCallback(() => {
    selectSat(null)
    setSelectedProbe(null)
    setSelectedMessier(null)
    setInterstellarVisible(true)
    clock.setTime(APOPHIS_2029.closeApproachPeakMs)
    clock.setSpeed(60)
    setFocusBody('earth')
    engineRef.current?.setInterstellarVisible(true)
    engineRef.current?.focusApophis2029Flyby()
    setSmallBodiesOpen(false)
    setLayersOpen(false)
    setSearchNotice(
      uiLanguage === 'tr'
        ? '99942 Apophis — 13 Nisan 2029 21:46 UTC yakın geçişi (~38.012 km · 1:1 GEO halkasının içi).'
        : '99942 Apophis — 13 April 2029 21:46 UTC close approach (~38,012 km · inside the 1:1 GEO ring).',
    )
  }, [clock, selectSat, uiLanguage])

  const handleFocusInterstellarVisitor = useCallback(
    (visitor: InterstellarVisitor) => {
      selectSat(null)
      setSelectedProbe(null)
      setSelectedMessier(null)
      setInterstellarVisible(true)
      const tpMs = Math.round((visitor.tpJd - 2_440_587.5) * 86_400_000)
      clock.setTime(tpMs)
      clock.setSpeed(3600)
      handleSelectBody('sun')
      engineRef.current?.setInterstellarVisible(true)
      setSmallBodiesOpen(false)
      setLayersOpen(false)
      setSearchNotice(
        uiLanguage === 'tr'
          ? `${visitor.designation} günberi (${visitor.perihelionDate}, q=${visitor.perihelionAu.toFixed(2)} AU, e=${visitor.eccentricity.toFixed(2)}) sahneye alındı.`
          : `${visitor.designation} perihelion (${visitor.perihelionDate}, q=${visitor.perihelionAu.toFixed(2)} au, e=${visitor.eccentricity.toFixed(2)}) loaded.`,
      )
    },
    [clock, handleSelectBody, selectSat, uiLanguage],
  )

  const handleAimExoplanetSky = useCallback(
    (system: NearbyExoplanetSystem) => {
      selectSat(null)
      setSelectedProbe(null)
      setExoplanetModalOpen(false)
      setNearbyStarsVisible(true)
      engineRef.current?.setNearbyStarsVisible(true)
      engineRef.current?.lookAtEquatorialDirection(system.raDeg, system.decDeg)
      const label = uiLanguage === 'tr' ? system.nameTr : system.name
      setSearchNotice(
        uiLanguage === 'tr'
          ? `3B gökküre kamerası ${label} yönüne çevrildi (${system.distanceLy.toFixed(2)} ışık yılı, ${system.constellation}).`
          : `3D sky camera aimed toward ${label} (${system.distanceLy.toFixed(2)} ly, ${system.constellation}).`,
      )
    },
    [selectSat, uiLanguage],
  )

  const handleLaunchLightPulse = useCallback(
    (from: LightPulseEndpointId, to: LightPulseEndpointId, timeScale = 1) => {
      const engine = engineRef.current
      if (!engine) return
      selectSat(null)
      if (from === 'voyager1' || to === 'voyager1') {
        setProbesVisible(true)
      }
      const next = engine.startLightPulse(from, to, clock.getTime(), timeScale)
      setLightPulseState(next)
      setLayersOpen(false)
    },
    [clock, selectSat],
  )

  const handleStopLightPulse = useCallback(() => {
    engineRef.current?.stopLightPulse()
    setLightPulseState(null)
  }, [])

  const handleChangeLightPulseScale = useCallback((scale: number) => {
    engineRef.current?.setLightPulseTimeScale(scale)
    const cur = engineRef.current?.getLightPulseState() ?? null
    setLightPulseState(cur)
  }, [])

  const handleSelectAstronomicalMoment = useCallback(
    (moment: AstronomicalMoment) => {
      selectSat(null)
      setSelectedProbe(null)
      setSelectedMessier(null)
      clock.setTime(moment.timestampMs)
      clock.setSpeed(moment.recommendedSpeed)

      if (moment.action === 'apophis-flyby') {
        setInterstellarVisible(true)
        setFocusBody('earth')
        engineRef.current?.setInterstellarVisible(true)
        engineRef.current?.focusApophis2029Flyby()
      } else if (moment.action === 'solar-eclipse') {
        handleSelectBody('earth')
        engineRef.current?.setEclipseShadowVisible(true, moment.timestampMs)
        setEclipseShadowActive(true)
      } else if (moment.action === 'interstellar') {
        setInterstellarVisible(true)
        engineRef.current?.setInterstellarVisible(true)
        handleSelectBody('sun')
      } else if (moment.action === 'grand-tour') {
        setPlanetaryOrbitsVisible(true)
        engineRef.current?.setPlanetaryOrbitsVisible(true)
        handleSelectBody('sun')
      } else if (moment.action === 'probe-milestone') {
        setProbesVisible(true)
        engineRef.current?.setProbesVisible(true)
        handleSelectBody(moment.targetBody)
      } else {
        handleSelectBody(moment.targetBody)
      }

      setMissionTimelineOpen(false)
      setLayersOpen(false)
      setSearchNotice(
        uiLanguage === 'tr'
          ? `${moment.emoji} ${moment.titleTr} (${moment.dateLabelTr}) sahneye yüklendi.`
          : `${moment.emoji} ${moment.titleEn} (${moment.dateLabelEn}) loaded.`,
      )
    },
    [clock, handleSelectBody, selectSat, uiLanguage],
  )

  useEffect(() => {
    if (!lightPulseState?.active) return
    const id = window.setInterval(() => {
      const next = engineRef.current?.getLightPulseState() ?? null
      setLightPulseState(next)
    }, 100)
    return () => window.clearInterval(id)
  }, [lightPulseState?.active])

  const handleSearchResult = useCallback((result: UnifiedSearchResult) => {
    setSearchNotice(null)
    switch (result.kind) {
      case 'satellite':
        selectSat(result.satelliteIndex)
        return
      case 'body':
        selectSat(null)
        handleSelectBody(result.bodyId)
        return
      case 'surface-site': {
        selectSat(null)
        handleSelectBody(result.site.bodyId)
        window.requestAnimationFrame(() => {
          engineRef.current?.showBodyCoordinate(result.site.bodyId, result.site.lat, result.site.lon)
          setSelectedPin({
            lat: result.site.lat,
            lon: result.site.lon,
            text: uiLanguage === 'tr' ? result.site.nameTr : result.site.name,
            landingSite: result.site,
          })
        })
        return
      }
      case 'earth-event':
        selectSat(null)
        handleSelectEarthEvent(result.event)
        return
      case 'sky-event':
        handleSelectSkywatchEvent(result.event)
        return
      case 'small-body':
      case 'close-approach':
      case 'mission':
        setEarthObservatoryOpen(false)
        setSmallBodiesOpen(true)
        setLayersOpen(false)
        setSearchNotice(
          uiLanguage === 'tr'
            ? `${result.title} için JPL gözlemevi açıldı.`
            : `JPL observatory opened for ${result.title}.`,
        )
        return
      case 'constellation':
        setConstellationsVisible(true)
        engineRef.current?.setConstellationsVisible(true)
        setSearchNotice(
          result.constellation.renderedFigure
            ? `${result.title} · ${uiLanguage === 'tr' ? 'temsili yıldız çizgisi görünür' : 'representative star figure visible'}`
            : `${result.title} · ${uiLanguage === 'tr' ? 'IAU kataloğunda; resmî çizgi şekli yok' : 'IAU catalog; no official stick figure'}`,
        )
        return
      case 'messier':
        setMessierVisible(true)
        engineRef.current?.setMessierVisible(true)
        setSelectedMessier(result.object)
        setSelectedProbe(null)
        selectSat(null)
        engineRef.current?.lookAtEquatorialDirection(result.object.raDeg, result.object.decDeg)
        return
      case 'surface-feature':
        setSurfaceFeaturesVisible(true)
        handleSelectSurfaceFeature(result.feature)
        return
      case 'interstellar':
        if (result.isApophis) {
          handleJumpApophis2029()
        } else if (result.visitor) {
          handleFocusInterstellarVisitor(result.visitor)
        }
        return
      case 'exoplanet-system':
        handleOpenExoplanets(result.system.id)
        return
    }
  }, [
    handleFocusInterstellarVisitor,
    handleJumpApophis2029,
    handleOpenExoplanets,
    handleSelectBody,
    handleSelectEarthEvent,
    handleSelectSkywatchEvent,
    handleSelectSurfaceFeature,
    selectSat,
    uiLanguage,
  ])

  // Apply deep-linked simulation clock time and speed once on boot.
  useEffect(() => {
    if (initialDeepLink.timeMs !== undefined) clock.setTime(initialDeepLink.timeMs)
    if (initialDeepLink.speed !== undefined) clock.setSpeed(initialDeepLink.speed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- engine lifecycle (created once) ----
  useEffect(() => {
    if (!webglOk || !mountRef.current) return
    const engine = new GlobeEngine(mountRef.current, {
      getSimTime: clock.getTime,
      onSelect: (idx) => selectSat(idx),
      onHover: (idx, x, y) => setHover(idx !== null ? { index: idx, x, y } : null),
      onContextLost: () => setCtxLost(true),
      onContextRestored: () => setCtxLost(false),
      onFps: (v) => {
        if (fpsRef.current) fpsRef.current.textContent = `${v} fps`
      },
      onPinSelected: (pin) => setSelectedPin(pin),
      onSelectBody: (body) => {
        setSelectedProbe(null)
        setFocusBody(body)
        setBodySelectionRevision((current) => current + 1)
        engine.setFocusTarget(body)
        setLayersOpen(false)
        setMobilePlanetInfoOpen(false)
      },
      onSelectProbe: (probe) => {
        setSelectedProbe(probe)
        setBodyInfoOpen(false)
      },
      onTargetChanged: (body) => setFocusBody(body),
      onSurfaceViewChanged: (view) => setSurfaceView(view),
      onCupolaViewChanged: (view) => setCupolaView(view),
      onTourEnded: () => setIsCinematicTourActive(false),
      orbitProvider,
      footprintProvider,
    })
    engine.setGraphicsQuality(graphicsQuality)
    setEffectiveDpr(engine.getEffectiveDpr())
    if (initialDeepLink.theme === 'light') engine.setTheme('light')
    if (initialDeepLink.layers.includes('orbits')) engine.setPlanetaryOrbitsVisible(true)
    if (initialDeepLink.layers.includes('probes')) engine.setProbesVisible(true)
    if (initialDeepLink.layers.includes('constellations')) engine.setConstellationsVisible(true)
    if (initialDeepLink.layers.includes('asteroids')) engine.setAsteroidsVisible(true)
    if (initialDeepLink.layers.includes('comets')) engine.setCometsVisible(true)
    if (initialDeepLink.layers.includes('lagrange')) engine.setLagrangeVisible(true)
    if (initialDeepLink.body && initialDeepLink.body !== 'earth') {
      engine.setFocusTarget(initialDeepLink.body)
    }
    engineRef.current = engine
    return () => {
      engine.dispose()
      engineRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglOk])

  useEffect(() => {
    const cleanups = (Object.entries(CINEMATIC_TOUR_AUDIO_PATHS) as Array<[CinematicTourLanguage, string]>).map(
      ([language, path]) => {
        const audio = new Audio(`${import.meta.env.BASE_URL}${path}`)
        audio.preload = 'metadata'
        const handleMetadata = () => {
          setCinematicAudioStatus((current) => ({
            ...current,
            [language]: Number.isFinite(audio.duration) && audio.duration > 0
              ? { ready: true, error: null }
              : { ready: false, error: 'Sinematik ses geçersiz bir süre bildirdi.' },
          }))
        }
        const handleError = () => {
          setCinematicAudioStatus((current) => ({
            ...current,
            [language]: { ready: false, error: `Sinematik ses yüklenemedi: ${audio.currentSrc || path}` },
          }))
        }
        const handleEnded = () => {
          engineRef.current?.stopCinematicTour()
          setIsCinematicTourActive(false)
        }

        audio.addEventListener('loadedmetadata', handleMetadata)
        audio.addEventListener('error', handleError)
        audio.addEventListener('ended', handleEnded)
        cinematicAudioRefs.current[language] = audio
        audio.load()

        return () => {
          audio.pause()
          audio.removeEventListener('loadedmetadata', handleMetadata)
          audio.removeEventListener('error', handleError)
          audio.removeEventListener('ended', handleEnded)
          if (cinematicAudioRefs.current[language] === audio) cinematicAudioRefs.current[language] = null
        }
      },
    )

    return () => {
      cleanups.forEach((cleanup) => cleanup())
    }
  }, [])

  // ---- dataset -> engine (hot swap; preserves UI state) ----
  useEffect(() => {
    if (!dataset) return
    satsRef.current = dataset.sats
    recCache.current.clear()
    const map = new Map<number, number>()
    dataset.sats.forEach((s, i) => map.set(s.norad, i))
    noradMapRef.current = map

    engineRef.current?.buildSatellites(
      UI_GROUPS.map((g, i) => ({
        color: g.color,
        size: g.size,
        count: dataset.counts[i],
      })),
    )
    groupVisibleRef.current.forEach((v, i) =>
      engineRef.current?.setGroupVisible(i, v),
    )

    // re-resolve selection by NORAD identity
    const norad = selectedNoradRef.current
    if (norad !== null) {
      const idx = map.get(norad)
      if (idx === undefined) {
        setSelectedIndex(null)
        setSelectedNorad(null)
        engineRef.current?.setSelected(null)
        setUrlSat(null)
      } else {
        setSelectedIndex(idx)
        engineRef.current?.setSelected(idx, UI_GROUPS[dataset.sats[idx].group]?.color)
      }
    }

    // initial deep link ?sat=25544
    if (!urlInitRef.current) {
      urlInitRef.current = true
      if (initialDeepLink.sat !== undefined) {
        const idx = map.get(initialDeepLink.sat)
        if (idx !== undefined) selectSat(idx)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset])

  const { degraded, diagnostics: propagatorDiagnostics } = usePropagator(dataset, engineRef, clock)

  // ---- telemetry for the selected satellite (direct SGP4 at exact sim time) ----
  useEffect(() => {
    if (selectedIndex === null) {
      setTelemetry(null)
      return
    }
    const update = () => {
      const rec = getRec(selectedIndex)
      if (!rec) return
      try {
        const simMs = clock.getTime()
        const pv = satellite.propagate(rec, new Date(simMs))
        const p = pv?.position
        const v = pv?.velocity
        if (!p || !v || !isFinite(p.x)) return
        const gmst = satellite.gstime(new Date(simMs))
        const geo = satellite.eciToGeodetic(p, gmst)
        setTelemetry({
          lat: satellite.degreesLat(geo.latitude),
          lon: satellite.degreesLong(geo.longitude),
          alt: geo.height,
          speed: Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z),
          period: (2 * Math.PI) / rec.no,
          incl: (rec.inclo * 180) / Math.PI,
        })
      } catch {
        /* decayed */
      }
    }
    update()
    const id = setInterval(update, 250)
    return () => clearInterval(id)
  }, [selectedIndex, getRec, clock])

  // ---- engine-side option sync ----
  useEffect(() => {
    engineRef.current?.setShowOrbit(showOrbit)
  }, [showOrbit])
  useEffect(() => {
    engineRef.current?.setShowFootprint(showFoot)
  }, [showFoot])
  useEffect(() => {
    engineRef.current?.setFollow(follow)
  }, [follow])

  // Escape clears the selection, exits surface view, and closes mobile panels
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (engineRef.current?.isCupolaViewActive()) {
          engineRef.current.exitCupolaView()
          return
        }
        if (engineRef.current?.isSurfaceViewActive()) {
          engineRef.current.exitSurfaceView()
          return
        }
        selectSat(null)
        setSelectedProbe(null)
        setSelectedMessier(null)
        setTransferOpen(false)
        setLayersOpen(false)
        setMobilePlanetInfoOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectSat])

  const handleToggleSurfaceView = useCallback(
    (bodyId: CelestialBodyId, lat: number, lon: number, label: string) => {
      const engine = engineRef.current
      if (!engine) return
      if (engine.isSurfaceViewActive()) {
        engine.exitSurfaceView()
        return
      }
      selectSat(null)
      setSelectedProbe(null)
      setSelectedPin(null)
      setLayersOpen(false)
      setMobilePlanetInfoOpen(false)
      engine.enterSurfaceView(bodyId, lat, lon, label)
    },
    [selectSat],
  )

  const handleEnterCupolaForSat = useCallback(
    (satIndex: number, sat: SatInfo) => {
      const engine = engineRef.current
      if (!engine) return
      if (engine.isCupolaViewActive()) {
        engine.exitCupolaView()
        return
      }
      selectSat(satIndex)
      setSelectedProbe(null)
      setSelectedPin(null)
      setLayersOpen(false)
      setMobilePlanetInfoOpen(false)
      const ok = engine.enterCupolaView(satIndex, sat.norad, sat.name)
      if (!ok) {
        setSearchNotice(
          uiLanguage === 'tr'
            ? `${sat.name} yörünge konumu henüz hesaplanmadı; birkaç saniye bekleyip tekrar deneyin.`
            : `${sat.name} orbital position is still warming up; try again in a moment.`,
        )
      }
    },
    [selectSat, uiLanguage],
  )

  const handleEnterIssCupola = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.isCupolaViewActive()) {
      engine.exitCupolaView()
      return
    }
    const list = satsRef.current
    const idx = list.findIndex((s) => s.norad === 25544 || /ISS\s*\(ZARYA\)/i.test(s.name))
    if (idx === -1) {
      setSearchNotice(
        uiLanguage === 'tr'
          ? 'ISS (NORAD 25544) aktif uydu setinde bulunamadı.'
          : 'ISS (NORAD 25544) was not found in the active satellite catalog.',
      )
      return
    }
    handleEnterCupolaForSat(idx, list[idx])
  }, [handleEnterCupolaForSat, uiLanguage])

  // Close layers when tapping 3D canvas on mobile
  const handleCanvasClick = useCallback(() => {
    if (layersOpen) setLayersOpen(false)
  }, [layersOpen])

  const toggleGroup = (i: number) => {
    setGroupVisible((prev) => {
      const next = prev.map((v, j) => (j === i ? !v : v))
      engineRef.current?.setGroupVisible(i, next[i])
      return next
    })
  }

  const selSat =
    selectedIndex !== null && selectedIndex < sats.length ? sats[selectedIndex] : null

  // tooltip stays inside the viewport
  const tooltipPos = hover
    ? {
        left: Math.min(hover.x + 14, window.innerWidth - 190),
        top: Math.min(hover.y + 14, window.innerHeight - 44),
      }
    : null
  const hoverSat = hover ? satsRef.current[hover.index] : null
  const tleFreshness = dataset ? describeTleFreshness(dataset, Date.now()) : null
  const systemMetrics: SystemStatusMetric[] = dataset && tleFreshness
    ? [
        ...(satelliteThinning < 0.995
          ? [{
              id: 'satellite-thinning',
              label: t('Yakın plan seyreltme', 'Close-range thinning'),
              value: t(
                `Kayıtların %${Math.round(satelliteThinning * 100)}'i çiziliyor`,
                `${Math.round(satelliteThinning * 100)}% of records drawn`,
              ),
              tone: 'warning' as const,
            }]
          : []),
        ...(residentTextureBytes > 0
          ? [{
              id: 'texture-memory',
              label: t('Doku belleği', 'Texture memory'),
              value: t(
                `${Math.round(textureBytesToMib(residentTextureBytes))} MiB yakın plan dokusu`,
                `${Math.round(textureBytesToMib(residentTextureBytes))} MiB of close-range textures`,
              ),
              tone: 'normal' as const,
            }]
          : []),
        {
          id: 'render-pipeline',
          label: t('Görüntü hattı', 'Render pipeline'),
          value: `HDR · AgX · ${effectiveDpr.toFixed(2)}× (${pickLanguage(
            uiLanguage,
            GRAPHICS_QUALITY_PROFILES[graphicsQuality].labelTr,
            GRAPHICS_QUALITY_PROFILES[graphicsQuality].labelEn,
          )})`,
          tone: 'normal' as const,
        },
        {
          id: 'tle-epoch',
          label: t('GP epoch yaşı', 'GP epoch age'),
          value: `${tleAge(dataset.epochMs, Date.now())} · ${dataset.source}`,
          tone:
            tleFreshness.severity === 'stale'
              ? 'critical'
              : tleFreshness.severity === 'aging'
                ? 'warning'
                : 'normal',
        },
        {
          id: 'tle-fetched',
          label: t('Son alım', 'Last fetched'),
          value: formatUtc(dataset.fetchedAt),
        },
      ]
    : []
  const systemNotices: SystemStatusNotice[] = [
    ...(tleFreshness?.severity === 'stale'
      ? [{
          id: 'tle-freshness',
          title: t('Uydu yörünge verisi yaşlandı', 'Satellite orbital data is stale'),
          summary: t(
            `Orta GP epoch’u ${tleAge(dataset?.epochMs ?? 0, Date.now())} yaşında; yeni kaynak verisi gelene kadar konum hassasiyeti azalabilir.`,
            `The median GP epoch is ${tleAge(dataset?.epochMs ?? 0, Date.now())} old; position accuracy may degrade until newer source data arrives.`,
          ),
          technicalDetails: dataset
            ? `source=${dataset.source}; epoch=${formatUtc(dataset.epochMs)}; fetchedAt=${formatUtc(dataset.fetchedAt)}`
            : undefined,
          retryLabel: t('Tekrar dene', 'Retry'),
          onRetry: () => void retryTle(),
        }]
      : []),
    ...(tleWarning
      ? [{
          id: 'tle',
          title: t('Canlı GP güncellemesi kullanılamıyor', 'Live GP update unavailable'),
          summary: t(
            'Paketlenmiş son geçerli uydu kataloğu kullanılmaya devam ediyor.',
            'The last valid bundled satellite catalog remains in use.',
          ),
          technicalDetails: t(tleWarning.tr, tleWarning.en),
          retryLabel: t('Tekrar dene', 'Retry'),
          onRetry: () => void retryTle(),
        }]
      : []),
    ...(propagatorDiagnostics.invalidRecords > 0 || propagatorDiagnostics.failedRecords > 0
      ? [{
          id: 'propagator-records',
          title: t('Bazı uydu kayıtları hesaplanamadı', 'Some satellite records could not be propagated'),
          summary: t(
            `${propagatorDiagnostics.invalidRecords + propagatorDiagnostics.failedRecords} kayıt son güvenilir konumuyla tutuluyor veya gizleniyor.`,
            `${propagatorDiagnostics.invalidRecords + propagatorDiagnostics.failedRecords} records are retained at their last reliable position or hidden.`,
          ),
          technicalDetails: `invalid=${propagatorDiagnostics.invalidRecords}; latestPropagationFailures=${propagatorDiagnostics.failedRecords}; total=${propagatorDiagnostics.totalRecords}`,
        }]
      : []),
    ...(degraded
      ? [{
          id: 'propagator',
          title: t('Canlı yörünge hesabı yavaşladı', 'Live propagation slowed down'),
          summary: t(
            'Uydu konumları korunuyor; yoğun hesaplama geçici olarak sınırlandı.',
            'Satellite positions are preserved; intensive calculation is temporarily limited.',
          ),
          technicalDetails: degraded,
        }]
      : []),
    ...(smallBodies.error
      ? [{
          id: 'small-bodies',
          title: t('JPL yakın geçiş verisi alınamadı', 'JPL close-approach data unavailable'),
          summary: t(
            'Küçük cisim paneli son kullanılabilir veriyi koruyor.',
            'The small-bodies panel retains the last available data.',
          ),
          technicalDetails: smallBodies.error,
          retryLabel: t('Tekrar dene', 'Retry'),
          onRetry: () => void smallBodies.refresh(),
        }]
      : []),
    ...Object.entries(earthObservatory.errors).map(([source, details]) => ({
      id: `earth-${source}`,
      title: t('Dünya Gözlemevi kaynağı güncellenemedi', 'Earth Observatory source unavailable'),
      summary: t(
        `${source.toUpperCase()} akışı güncellenemedi; kullanılabilir önbellek verisi korunuyor.`,
        `${source.toUpperCase()} could not be refreshed; available cached data is retained.`,
      ),
      technicalDetails: details,
      retryLabel: t('Tekrar dene', 'Retry'),
      onRetry: () => void earthObservatory.refresh(),
    })),
  ]

  const layerPanelProps = {
    counts: dataset?.counts ?? UI_GROUPS.map(() => 0),
    visible: groupVisible,
    onToggle: toggleGroup,
    onToggleScaleSandbox: () => { setShowScaleModal(true); setLayersOpen(false) },
    onToggleAudio: handleToggleAudio,
    audioPlaying,
    onTogglePlanetaryOrbits: handleTogglePlanetaryOrbits,
    planetaryOrbitsVisible,
    onToggleProbes: handleToggleProbes,
    probesVisible,
    onToggleComets: handleToggleComets,
    cometsVisible,
    onToggleLagrange: handleToggleLagrange,
    lagrangeVisible,
    onToggleMissionTimeline: handleToggleMissionTimeline,
    missionTimelineVisible: missionTimelineOpen,
    onToggleConstellations: handleToggleConstellations,
    constellationsVisible,
    onToggleMessier: handleToggleMessier,
    messierVisible,
    onToggleSurfaceFeatures: handleToggleSurfaceFeatures,
    surfaceFeaturesVisible,
    onToggleMagnetosphere: handleToggleMagnetosphere,
    magnetosphereVisible,
    onToggleHeliosphere: handleToggleHeliosphere,
    heliosphereVisible,
    onToggleInterstellar: handleToggleInterstellar,
    interstellarVisible,
    onOpenExoplanets: () => handleOpenExoplanets('trappist-1'),
    exoplanetsVisible: exoplanetModalOpen || nearbyStarsVisible,
    onToggleAsteroids: handleToggleAsteroids,
    asteroidsVisible,
    onToggleEarthObservatory: handleToggleEarthObservatory,
    earthObservatoryVisible: earthObservatoryOpen,
    onToggleSmallBodies: handleToggleSmallBodies,
    smallBodiesVisible: smallBodiesOpen,
    onToggleNasaData: handleToggleNasaData,
    nasaDataVisible: nasaDataOpen,
    onToggleSkywatch: handleToggleSkywatch,
    skywatchVisible: skywatchOpen,
    onToggleTransfer: handleToggleTransfer,
    transferVisible: transferOpen,
    onEnterIssCupola: handleEnterIssCupola,
    cupolaActive: cupolaView !== null,
    graphicsQuality,
    onChangeGraphicsQuality: handleChangeGraphicsQuality,
  }

  if (!webglOk) {
    return (
      <div className="h-full w-full overflow-y-auto bg-black">
        <LazyPanelBoundary language={uiLanguage} label={t('Statik uydu tablosu', 'Static satellite table')}>
          <FallbackTable dataset={dataset} />
        </LazyPanelBoundary>
      </div>
    )
  }

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-black font-sans text-slate-200"
      data-space-theme={theme}
    >
      {/* 3D Canvas */}
      <div ref={mountRef} className="absolute inset-0" onClick={handleCanvasClick} />

      {status !== 'loading' && !(status === 'error' && !dataset) && <OpeningWordmark />}

      {/* ============ HOVER TOOLTIP ============ */}
      {hover && tooltipPos && hoverSat && (
        <div
          className="pointer-events-none fixed z-30 flex max-w-[180px] items-center gap-1.5 truncate rounded-md border border-white/10 bg-[#0b0f16]/90 px-2.5 py-1 backdrop-blur-sm"
          style={tooltipPos}
        >
          <span
            className="h-[6px] w-[6px] shrink-0 rounded-full"
            style={{ background: UI_GROUPS[hoverSat.group]?.color }}
          />
          <span className="truncate font-mono text-[11px] text-slate-200">
            {hoverSat.name}
          </span>
        </div>
      )}

      <OfflineBanner language={uiLanguage} />
      {!layersOpen && <PrepareOfflineControl language={uiLanguage} />}

      {/* ============ TOP BAR ============ */}
      {/* Top-left: Identity — shifted down while the offline banner occupies
          the top strip, so it never sits underneath it. */}
      <div
        className={`absolute left-3 z-20 md:left-7 transition-[top] duration-200 ${
          isOnline ? 'top-3 md:top-6' : 'top-10 md:top-14'
        }`}
      >
        <IdentityBlock total={dataset?.total ?? 0} />
      </div>

      {/* Top-center: Clock — same offline offset as Identity above. */}
      <div
        className={`absolute left-1/2 z-20 -translate-x-1/2 transition-[top] duration-200 ${
          isOnline ? 'top-3 md:top-6' : 'top-10 md:top-14'
        }`}
      >
        <ClockCard clock={clock} />
      </div>

      {/* Top-right (desktop only): body-info toggle + Search, one aligned bar */}
      <div className="absolute right-7 top-6 z-20 hidden items-center gap-2 md:flex">
        <button
          type="button"
          data-hud-surface
          onClick={() => setBodyInfoOpen((open) => !open)}
          aria-pressed={bodyInfoOpen}
          aria-label={t('Gök cismi bilgi kartını aç veya kapat', 'Show or hide body information')}
          title={t('Cisim bilgisi', 'Body information')}
          className={`pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-sm backdrop-blur-xl transition-colors ${
            bodyInfoOpen
              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
              : 'border-white/10 bg-[#0a0e14]/70 text-slate-300 hover:border-white/30'
          }`}
        >
          i
        </button>
        <div className="w-[280px]">
          <SearchBox
            sats={sats}
            earthEvents={earthObservatory.events}
            closeApproaches={smallBodies.approaches}
            skyEvents={skywatchEvents}
            language={uiLanguage}
            onSelectResult={handleSearchResult}
          />
        </div>
      </div>

      {/* Mobile top-right: Planet info icon + Theme toggle */}
      <div className="absolute right-3 top-3 z-20 flex items-center gap-2 md:hidden">
        {/* Planet emoji icon to open planet info card */}
        <button
          onClick={() => setMobilePlanetInfoOpen((v) => !v)}
          className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-xl text-lg transition-all ${
            mobilePlanetInfoOpen
              ? 'border-cyan-400/60 bg-cyan-500/20 shadow-[0_0_12px_rgba(6,182,212,0.4)]'
              : 'border-white/10 bg-[#0a0e14]/70'
          }`}
          title={t('Gezegen Bilgisi', 'Body Information')}
          aria-label={t('Gezegen bilgisini aç veya kapat', 'Open or close body information')}
        >
          🪐
        </button>
        {/* Theme toggle icon */}
        <button
          onClick={handleToggleTheme}
          className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-xl text-base transition-all ${
            theme === 'light'
              ? 'border-amber-900/20 bg-[#f8f6f0]/95 text-amber-950 shadow-[0_0_15px_rgba(217,119,6,0.15)]'
              : 'border-cyan-500/30 bg-[#0a0e17]/85 text-cyan-300 shadow-[0_0_20px_rgba(6,182,212,0.2)]'
          }`}
          title={t('Tema Değiştir', 'Change Theme')}
          aria-label={t('Karanlık ve açık tema arasında geçiş yap', 'Switch between dark and light themes')}
        >
          {theme === 'light' ? '☀️' : '🌌'}
        </button>
        <button
          type="button"
          onClick={() => setUiLanguage((language) => language === 'tr' ? 'en' : 'tr')}
          className="flex h-9 min-w-9 items-center justify-center rounded-full border border-white/10 bg-[#0a0e14]/70 px-2 font-mono text-[9px] text-cyan-200 backdrop-blur-xl"
          aria-label={uiLanguage === 'tr' ? 'Arayüzü İngilizce yap' : 'Switch interface to Turkish'}
        >
          {uiLanguage === 'tr' ? 'EN' : 'TR'}
        </button>
        <button
          type="button"
          onClick={() => setShowAboutModal(true)}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#0a0e14]/70 font-mono text-xs font-bold text-cyan-200 backdrop-blur-xl"
          aria-label={t('Yöntem, veri ve gizlilik bilgisi', 'Method, data and privacy information')}
        >
          i
        </button>
      </div>

      {/* Mobile search bar: below top bar */}
      <div className="absolute left-3 right-3 top-[56px] z-20 md:hidden">
        <SearchBox
          sats={sats}
          earthEvents={earthObservatory.events}
          closeApproaches={smallBodies.approaches}
          skyEvents={skywatchEvents}
          language={uiLanguage}
          onSelectResult={handleSearchResult}
        />
      </div>

      {/* ============ SECOND ROW: Tour + Theme (desktop) ============ */}
      {/* z-25: the Layer Panel below (z-20) grows upward from bottom-7 and
          can reach this row's height, which would otherwise intercept
          clicks on the tour-start button. */}
      <div className="hidden md:flex absolute left-7 top-[76px] z-[25] items-center gap-2">
        <CosmicTourControls
          currentBodyId={focusBody}
          uiLanguage={uiLanguage}
          language={cinematicTourLanguage}
          isTourActive={isCinematicTourActive}
          isAudioReady={cinematicAudioStatus[cinematicTourLanguage].ready}
          audioError={cinematicAudioStatus[cinematicTourLanguage].error}
          onLanguageChange={setCinematicTourLanguage}
          onStartTour={startCinematicTour}
          onStopTour={stopCinematicTour}
        />
        <button
          onClick={handleToggleTheme}
          className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3.5 py-2 font-mono text-xs font-semibold backdrop-blur-xl transition-all shadow-md ${
            theme === 'light'
              ? 'border-amber-900/20 bg-[#f8f6f0]/95 text-amber-950 hover:bg-[#ffffff] shadow-[0_0_15px_rgba(217,119,6,0.15)]'
              : 'border-cyan-500/30 bg-[#0a0e17]/85 text-cyan-300 hover:text-cyan-100 shadow-[0_0_20px_rgba(6,182,212,0.2)]'
          }`}
          title={t('Karanlık / aydınlık uzay temasını değiştir', 'Switch dark/light space theme')}
        >
          {theme === 'light' ? `☀️ ${t('AYDINLIK UZAY', 'LIGHT SPACE')}` : `🌌 ${t('KARANLIK UZAY', 'DARK SPACE')}`}
        </button>
        <button
          type="button"
          onClick={() => setUiLanguage((language) => language === 'tr' ? 'en' : 'tr')}
          className="pointer-events-auto rounded-xl border border-cyan-500/25 bg-[#0a0e17]/85 px-3 py-2 font-mono text-[10px] font-semibold text-cyan-200 backdrop-blur-xl"
          aria-label={uiLanguage === 'tr' ? 'Arayüzü İngilizce yap' : 'Switch interface to Turkish'}
        >
          {uiLanguage === 'tr' ? 'TR → EN' : 'EN → TR'}
        </button>
        <button
          type="button"
          onClick={() => setShowAboutModal(true)}
          className="pointer-events-auto rounded-xl border border-cyan-500/25 bg-[#0a0e17]/85 px-3 py-2 font-mono text-[10px] font-semibold text-cyan-200 backdrop-blur-xl"
        >
          {t('VERİ / YÖNTEM', 'DATA / METHOD')}
        </button>
        <button
          type="button"
          onClick={handleCopyDeepLink}
          aria-label={t('Sahne bağlantısını kopyala', 'Copy shareable scene link')}
          className="pointer-events-auto rounded-xl border border-cyan-500/25 bg-[#0a0e17]/85 px-3 py-2 font-mono text-[10px] font-semibold text-cyan-200 backdrop-blur-xl hover:border-cyan-400/50"
        >
          🔗 {t('PAYLAŞ', 'SHARE')}
        </button>
      </div>

      {/* Mobile: Tour button just below search */}
      <div className="absolute left-3 top-[108px] z-20 md:hidden">
        <CosmicTourControls
          currentBodyId={focusBody}
          uiLanguage={uiLanguage}
          language={cinematicTourLanguage}
          isTourActive={isCinematicTourActive}
          isAudioReady={cinematicAudioStatus[cinematicTourLanguage].ready}
          audioError={cinematicAudioStatus[cinematicTourLanguage].error}
          onLanguageChange={setCinematicTourLanguage}
          onStartTour={startCinematicTour}
          onStopTour={stopCinematicTour}
        />
      </div>

      {/* ============ ACTIVE SURFACE OBSERVER BANNER ============ */}
      {surfaceView && (
        <div
          data-hud-surface
          role="status"
          aria-live="polite"
          className="pointer-events-auto fixed left-1/2 top-[76px] z-30 flex -translate-x-1/2 items-center gap-3 rounded-full border border-cyan-400/45 bg-[#08101c]/90 px-4 py-2 font-mono text-[11px] text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.22)] backdrop-blur-xl"
        >
          <span aria-hidden="true">👁️</span>
          <div className="min-w-0">
            <span className="font-semibold text-white">{surfaceView.label}</span>
            {typeof surfaceView.sunElevationDeg === 'number' && (
              <span className="ml-2 font-mono text-[9.5px] text-amber-200/90">
                {surfaceView.hasAtmosphere
                  ? surfaceView.skyPhase === 'day'
                    ? t('Gündüz gökyüzü', 'Daytime sky')
                    : surfaceView.skyPhase === 'twilight'
                      ? t('Alacakaranlık', 'Twilight')
                      : t('Gece · yıldızlar', 'Night · stars')
                  : t('Vakum uzay', 'Vacuum sky')}{' '}
                ({surfaceView.sunElevationDeg >= 0 ? '+' : ''}
                {Math.round(surfaceView.sunElevationDeg)}° ☀)
              </span>
            )}
            <span className="ml-2 hidden text-[10px] text-cyan-300/80 sm:inline">
              {t('Gökyüzünü sürükleyerek incele', 'Drag to pan the sky')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => engineRef.current?.exitSurfaceView()}
            className="shrink-0 rounded-full border border-cyan-400/50 bg-cyan-500/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-cyan-100 transition-colors hover:bg-cyan-500/35"
          >
            {t('Yörüngeye Dön', 'Return to Orbit')}
          </button>
        </div>
      )}

      {/* ============ TARGET COORDINATES PIN BADGE ============ */}
      {selectedPin && (
        <div data-hud-surface className="absolute left-3 right-3 top-[155px] z-30 flex items-center gap-3 rounded-xl border border-sky-400/40 bg-[#0a0e14]/85 px-4 py-2.5 backdrop-blur-xl shadow-[0_0_15px_rgba(56,189,248,0.25)] md:left-auto md:right-7 md:top-[84px] md:w-[326px]">
          <span className="relative flex h-3 w-3 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-sky-500" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-wider text-sky-400">
              {t('Hedef Koordinatlar', 'Target Coordinates')}
            </div>
            <div className="font-mono text-xs font-semibold text-slate-100 truncate">
              {selectedPin.landingSite
                ? (uiLanguage === 'tr' ? selectedPin.landingSite.nameTr : selectedPin.landingSite.name)
                : selectedPin.text}
            </div>
          </div>
          {focusBody !== 'sun' && (
            <button
              type="button"
              onClick={() =>
                handleToggleSurfaceView(
                  selectedPin.landingSite?.bodyId ?? focusBody,
                  selectedPin.lat,
                  selectedPin.lon,
                  selectedPin.landingSite
                    ? (uiLanguage === 'tr' ? selectedPin.landingSite.nameTr : selectedPin.landingSite.name)
                    : selectedPin.text,
                )
              }
              className="shrink-0 rounded-lg border border-cyan-400/45 bg-cyan-500/15 px-2 py-1 font-mono text-[9.5px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/30"
              title={t('Bu noktadan gökyüzüne bak', 'Look out at the sky from this surface point')}
            >
              {surfaceView
                ? t('Yörünge', 'Orbit')
                : t('Yüzeyden Bak', 'Surface')}
            </button>
          )}
          <button
            onClick={() => setSelectedPin(null)}
            className="ml-1 shrink-0 rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label={t('Seçili koordinatı kapat', 'Close selected coordinates')}
          >
            ✕
          </button>
        </div>
      )}

      {searchNotice && (
        <div
          data-hud-surface
          role="status"
          aria-live="polite"
          className="absolute left-1/2 top-[128px] z-30 w-[min(520px,calc(100vw-24px))] -translate-x-1/2 rounded-xl border border-cyan-400/25 bg-[#091017]/90 px-3 py-2 text-center font-mono text-[9px] text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.12)] backdrop-blur-xl"
        >
          {searchNotice}
          <button
            type="button"
            onClick={() => setSearchNotice(null)}
            className="ml-2 text-cyan-300/60 hover:text-cyan-200"
            aria-label={uiLanguage === 'tr' ? 'Arama bildirimini kapat' : 'Dismiss search notice'}
          >
            ×
          </button>
        </div>
      )}

      {/* ============ DESKTOP LEFT PANEL: Layer Panel ============ */}
      <div className="absolute bottom-7 left-7 z-20 max-md:hidden">
        <LayerPanel {...layerPanelProps} language={uiLanguage} />
      </div>

      {/* ============ CELESTIAL BODY TRAY ============ */}
      <div className="absolute bottom-[84px] left-1/2 z-20 w-fit max-w-[calc(100vw-48px)] -translate-x-1/2 max-md:bottom-[82px] max-md:max-w-[calc(100vw-24px)]">
        <CelestialTray
          focusBody={focusBody}
          onSelectBody={handleSelectBody}
          language={uiLanguage}
        />
      </div>

      {eclipseShadowActive && !nasaDataOpen && (
        <div
          data-hud-surface
          className="pointer-events-auto absolute left-1/2 top-[168px] z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/35 bg-[#120e06]/90 px-3 py-1 font-mono text-[9px] text-amber-100 backdrop-blur-xl"
        >
          <span>🌑 {t('3B Tutulma Gölgesi Etkin', '3D Eclipse Shadow Active')}</span>
          <button
            type="button"
            onClick={handleClearEclipseShadow}
            className="rounded border border-amber-400/30 px-1.5 py-0.5 text-[8px] text-amber-200 hover:bg-amber-400/15"
          >
            {t('Kapat', 'Hide')}
          </button>
        </div>
      )}

      {lightPulseState && (
        <div
          data-hud-surface
          role="status"
          aria-live="polite"
          className="pointer-events-auto fixed left-1/2 top-[76px] z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-amber-300/45 bg-[#110d05]/92 px-3.5 py-2 font-mono text-[10px] text-amber-100 shadow-[0_0_26px_rgba(251,191,36,0.22)] backdrop-blur-xl"
        >
          <span>⚡</span>
          <span className="font-semibold text-white">
            {(() => {
              const epLabel = (id: LightPulseEndpointId) => {
                if (id === 'voyager1') return 'Voyager 1'
                const f = CELESTIAL_FACTS[id as CelestialBodyId]
                return f ? (uiLanguage === 'tr' ? f.nameTr : f.name) : id
              }
              return `${epLabel(lightPulseState.from)} → ${epLabel(lightPulseState.to)}`
            })()}
          </span>
          <span className="tabular-nums text-amber-200">
            {lightPulseState.totalLightSeconds < 120
              ? `${lightPulseState.elapsedLightSeconds.toFixed(2)} / ${lightPulseState.totalLightSeconds.toFixed(2)} ${t('sn', 's')}`
              : lightPulseState.totalLightSeconds < 7200
                ? `${(lightPulseState.elapsedLightSeconds / 60).toFixed(1)} / ${(lightPulseState.totalLightSeconds / 60).toFixed(1)} ${t('dk', 'min')}`
                : `${(lightPulseState.elapsedLightSeconds / 3600).toFixed(2)} / ${(lightPulseState.totalLightSeconds / 3600).toFixed(2)} ${t('sa', 'h')}`}
          </span>
          <span className="hidden text-[9px] tabular-nums text-slate-300 sm:inline">
            {Math.round(lightPulseState.traveledKm).toLocaleString()} km
          </span>
          {lightPulseState.arrived && (
            <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[8.5px] font-semibold text-emerald-200">
              {t('ULAŞTI', 'ARRIVED')}
            </span>
          )}
          <div className="flex items-center gap-1">
            {([1, 60, 600] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleChangeLightPulseScale(s)}
                className={`rounded border px-1.5 py-0.5 text-[8.5px] ${
                  lightPulseState.timeScale === s
                    ? 'border-amber-300/60 bg-amber-400/25 text-white'
                    : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                }`}
              >
                {s}×
              </button>
            ))}
            <button
              type="button"
              onClick={() =>
                handleLaunchLightPulse(
                  lightPulseState.from,
                  lightPulseState.to,
                  lightPulseState.timeScale,
                )
              }
              aria-label={t('Işık darbesini yeniden gönder', 'Resend light pulse')}
              className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] text-amber-200 hover:bg-white/15"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={handleStopLightPulse}
              aria-label={t('Işık darbesini kapat', 'Close light pulse')}
              className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-white/15"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {earthObservatoryOpen && (
        <div className="fixed bottom-[92px] left-3 right-3 z-40 md:absolute md:bottom-7 md:left-auto md:right-7 md:z-40">
          <LazyPanelBoundary language={uiLanguage} label={t('Dünya Gözlemevi', 'Earth Observatory')} onClose={() => setEarthObservatoryOpen(false)}>
            <EarthObservatoryPanel
              {...earthObservatory}
              language={uiLanguage}
              onClose={() => setEarthObservatoryOpen(false)}
              onRefresh={() => void earthObservatory.refresh()}
              onSelectEvent={handleSelectEarthEvent}
              layerVisibility={earthLayerVisibility}
              onToggleLayer={handleToggleEarthLayer}
              gibsLayer={gibsLayer}
              gibsDate={gibsDate}
              gibsLoading={gibsLoading}
              gibsError={gibsError}
              onChangeGibsLayer={setGibsLayer}
              onChangeGibsDate={setGibsDate}
              onTriggerCmeWave={() => {
                engineRef.current?.triggerSolarCmeWave()
                setSearchNotice(
                  uiLanguage === 'tr'
                    ? 'Koronal Kütle Atımı (CME) şok dalgası Güneş’ten Dünya’ya doğru yayılıyor.'
                    : 'Coronal Mass Ejection (CME) shockwave propagating from the Sun toward Earth.',
                )
              }}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {smallBodiesOpen && (
        <div className="fixed bottom-[92px] left-3 right-3 z-40 md:absolute md:bottom-7 md:left-auto md:right-7 md:z-40">
          <LazyPanelBoundary language={uiLanguage} label={t('JPL Küçük Cisim Gözlemevi', 'JPL Small-Body Observatory')} onClose={() => setSmallBodiesOpen(false)}>
            <SmallBodiesPanel
              {...smallBodies}
              language={uiLanguage}
              onClose={() => setSmallBodiesOpen(false)}
              onRefresh={() => void smallBodies.refresh()}
              onShowApproach={handleShowCloseApproach}
              onFocusBody={handleFocusSmallBody}
              cadOverlayVisible={cadOverlayVisible}
              onToggleCadOverlay={() => {
                setCadOverlayVisible((prev) => {
                  const next = !prev
                  if (next) handleSelectBody('earth')
                  return next
                })
              }}
              onSelectProbe={handleSelectProbeFromPanel}
              onJumpApophis2029={handleJumpApophis2029}
              onFocusInterstellarVisitor={handleFocusInterstellarVisitor}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {nasaDataOpen && (
        <div className="fixed bottom-[92px] left-3 right-3 z-40 md:absolute md:bottom-7 md:left-auto md:right-7 md:z-40">
          <LazyPanelBoundary language={uiLanguage} label={t('NASA Veri Merkezi', 'NASA Data Hub')} onClose={() => setNasaDataOpen(false)}>
            <NasaDataPanel
              language={uiLanguage}
              onClose={() => setNasaDataOpen(false)}
              fireballsOnGlobe={fireballsOnGlobe}
              onToggleFireballsOnGlobe={handleToggleFireballsOnGlobe}
              onSelectFireball={handleSelectFireball}
              eclipseShadowActive={eclipseShadowActive}
              onShowEclipseShadow={handleShowEclipseShadow}
              onClearEclipseShadow={handleClearEclipseShadow}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {transferOpen && (
        <div className="fixed bottom-[92px] left-3 right-3 z-40 md:absolute md:bottom-7 md:left-auto md:right-7 md:z-40">
          <LazyPanelBoundary language={uiLanguage} label={t('Hohmann Transfer Hesaplayıcı', 'Hohmann Transfer Calculator')} onClose={() => setTransferOpen(false)}>
            <TransferCalculatorPanel
              clock={clock}
              from={transferPair.from}
              to={transferPair.to}
              arcVisible={transferArcVisible}
              onChangePair={(from, to) => setTransferPair({ from, to })}
              onToggleArc={handleToggleTransferArc}
              onJumpToWindow={handleJumpToTransferWindow}
              onLaunchLightPulse={handleLaunchLightPulse}
              onClose={() => setTransferOpen(false)}
              language={uiLanguage}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {skywatchOpen && (
        <div className="fixed bottom-[92px] left-3 right-3 z-40 md:absolute md:bottom-7 md:left-auto md:right-7 md:z-40">
          <LazyPanelBoundary language={uiLanguage} label={t('Gökyüzü Takvimi', 'Skywatch Calendar')} onClose={() => setSkywatchOpen(false)}>
            <SkywatchPanel
              events={skywatchEvents}
              observer={skywatchLocation.observer}
              locationError={skywatchLocation.error}
              calculatedAt={skywatchCalculatedAt}
              focusBody={focusBody}
              language={uiLanguage}
              onRequestBrowserLocation={skywatchLocation.requestBrowserLocation}
              onSaveManualLocation={skywatchLocation.saveManualLocation}
              onClearLocation={skywatchLocation.clearLocation}
              onSelectEvent={handleSelectSkywatchEvent}
              onStartPerseidSimulation={handleStartPerseidSimulation}
              passTargets={passTargets}
              onShowSatellitePass={handleShowSatellitePass}
              onClose={() => setSkywatchOpen(false)}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {meteorFlowVisible && (
        <LazyPanelBoundary language={uiLanguage} label={t('Meteor akışı', 'Meteor flow')} onClose={() => setMeteorFlowVisible(false)}>
          <MeteorFlowOverlay
            language={uiLanguage}
            onClose={() => setMeteorFlowVisible(false)}
          />
        </LazyPanelBoundary>
      )}

      {/* ============ MOBILE: FAB + Bottom Sheet ============ */}
      {/* Floating Action Button — bottom-right */}
      <button
        onClick={() => setLayersOpen((v) => !v)}
        className={`pointer-events-auto absolute bottom-[154px] right-3 z-30 h-12 w-12 rounded-full border backdrop-blur-xl shadow-lg transition-all md:hidden flex items-center justify-center text-xl ${
          layersOpen
            ? 'border-cyan-400/60 bg-cyan-500/30 shadow-[0_0_20px_rgba(6,182,212,0.5)] rotate-45'
            : 'border-white/20 bg-[#0a0e14]/80 shadow-[0_4px_20px_rgba(0,0,0,0.5)]'
        }`}
        aria-label={layersOpen ? t('Katman panelini kapat', 'Close layers panel') : t('Katman panelini aç', 'Open layers panel')}
      >
        {layersOpen ? '✕' : '🌌'}
      </button>

      {/* Bottom Sheet Backdrop */}
      {layersOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40 md:hidden"
          onClick={() => setLayersOpen(false)}
        />
      )}

      {/* Bottom Sheet Panel */}
      <div
        className={`fixed bottom-0 left-0 right-0 z-30 md:hidden transition-transform duration-300 ease-out ${
          layersOpen ? 'translate-y-0' : 'translate-y-full'
        }`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-2 pb-1 bg-[#0a0e14]/95 rounded-t-2xl border-t border-x border-white/10">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>
        <div className="bg-[#0a0e14]/95 border-x border-b border-white/10 max-h-[80vh] overflow-y-auto">
          <div className="px-3 pb-4 pt-1">
          <LayerPanel {...layerPanelProps} language={uiLanguage} />
          </div>
        </div>
      </div>

      {/* ============ TIME CONTROLLER (bottom-center) ============ */}
      <div
        className="absolute bottom-4 left-1/2 z-20 max-w-[calc(100vw-24px)] -translate-x-1/2"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <TimeController
          clock={clock}
          notices={systemNotices}
          metrics={systemMetrics}
          language={uiLanguage}
        />
      </div>

      {/* ============ FOOTER CREDITS (desktop only) ============ */}
      <div className="pointer-events-none absolute bottom-1.5 left-7 z-10 hidden font-mono text-[10px] tracking-wider text-slate-600 md:block">
        GP/OMM CelesTrak · SGP4 satellite.js · Imagery NASA · USGS Astrogeology · JPL
      </div>
      <div
        ref={fpsRef}
        className="pointer-events-none absolute bottom-1.5 right-7 z-10 hidden font-mono text-[10px] tabular-nums tracking-wider text-slate-600 md:block"
      >
        0 fps
      </div>

      {/* ============ IAU GEOLOGICAL SURFACE FEATURES OVERLAY ============ */}
      {surfaceFeaturesVisible && (
        <LazyPanelBoundary language={uiLanguage} label={t('IAU Yüzey İsimleri', 'IAU Surface Names')}>
          <SurfaceFeaturesOverlay
            visible={surfaceFeaturesVisible}
            bodyId={focusBody}
            engineRef={engineRef}
            onSelectFeature={handleSelectSurfaceFeature}
            language={uiLanguage}
          />
        </LazyPanelBoundary>
      )}

      {/* ============ MESSIER DSO INFO CARD ============ */}
      {selectedMessier && !selSat && (
        <div className="fixed bottom-[92px] left-3 right-3 z-30 md:bottom-auto md:left-auto md:right-7 md:top-[84px]">
          <LazyPanelBoundary language={uiLanguage} label="Messier DSO" onClose={() => setSelectedMessier(null)}>
            <MessierInfoCard
              object={selectedMessier}
              simTimeMs={clock.getTime()}
              observer={skywatchLocation.observer}
              language={uiLanguage}
              onClose={() => setSelectedMessier(null)}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {/* ============ ISS CUPOLA VIEWPORT OVERLAY ============ */}
      {cupolaView && (
        <LazyPanelBoundary
          language={uiLanguage}
          label={t('ISS Cupola', 'ISS Cupola')}
          onClose={() => engineRef.current?.exitCupolaView()}
        >
          <IssCupolaOverlay
            view={cupolaView}
            telemetry={telemetry}
            language={uiLanguage}
            onExit={() => engineRef.current?.exitCupolaView()}
          />
        </LazyPanelBoundary>
      )}

      {/* ============ SATELLITE DETAIL PANEL ============ */}
      {selSat && !cupolaView && (
        <DetailPanel
          sat={selSat}
          language={uiLanguage}
          telemetry={telemetry}
          showOrbit={showOrbit}
          showFoot={showFoot}
          follow={follow}
          cupolaActive={cupolaView !== null}
          onToggleOrbit={() => setShowOrbit((v) => !v)}
          onToggleFoot={() => setShowFoot((v) => !v)}
          onToggleFollow={() => setFollow((v) => !v)}
          onToggleCupola={() => {
            if (selectedIndex !== null) handleEnterCupolaForSat(selectedIndex, selSat)
          }}
          onClose={() => selectSat(null)}
        />
      )}

      {/* ============ DEEP-SPACE PROBE INFO CARD ============ */}
      {selectedProbe && !selSat && (
        <div className="fixed bottom-[92px] left-3 right-3 z-30 md:bottom-auto md:left-auto md:right-7 md:top-[84px]">
          <LazyPanelBoundary language={uiLanguage} label={t('Derin uzay sondası', 'Deep space probe')} onClose={() => setSelectedProbe(null)}>
            <ProbeInfoCard
              probe={selectedProbe}
              clock={clock}
              onFocusProbe={(probeId) => engineRef.current?.focusProbe(probeId)}
              onClose={() => setSelectedProbe(null)}
              language={uiLanguage}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {/* ============ PLANET INFO CARD ============ */}
      {!selSat && !skywatchOpen && !selectedProbe && (
        <>
          {/* Desktop only: dismissible dock under the search bar */}
          {bodyInfoOpen && (
            <div className={`fixed right-7 z-20 hidden md:block ${selectedPin ? 'top-[150px]' : 'top-[84px]'}`}>
              <PlanetInfoCard
                bodyId={focusBody}
                language={uiLanguage}
                clock={clock}
                observer={skywatchLocation.observer}
                compact={nasaDataOpen || earthObservatoryOpen || smallBodiesOpen || missionTimelineOpen || transferOpen}
                onOpenTelescope={(id) => setTelescopeBody(id)}
                onClose={() => setBodyInfoOpen(false)}
              />
            </div>
          )}
          {/* Mobile only: slide-up sheet controlled by 🪐 icon */}
          <div className="md:hidden">
            <PlanetInfoCard
              bodyId={focusBody}
              language={uiLanguage}
              clock={clock}
              observer={skywatchLocation.observer}
              onOpenTelescope={(id) => setTelescopeBody(id)}
              mobileExpanded={mobilePlanetInfoOpen}
              onMobileToggle={() => setMobilePlanetInfoOpen(false)}
            />
          </div>
        </>
      )}

      {/* ============ CELESTIAL TARGET CALLOUT ============ */}
      <TargetBodyCallout
        key={`${focusBody}-${uiLanguage}-${bodySelectionRevision}`}
        bodyId={focusBody}
        engineRef={engineRef}
        theme={theme}
        language={uiLanguage}
      />

      {missionTimelineOpen && (
        <div className="fixed bottom-[92px] left-3 right-3 z-40 md:absolute md:bottom-7 md:left-auto md:right-7 md:z-40">
          <LazyPanelBoundary language={uiLanguage} label={t('Görev zaman tüneli', 'Mission timeline')} onClose={() => setMissionTimelineOpen(false)}>
            <MissionTimelinePanel
              language={uiLanguage}
              onSelectEvent={handleSelectMissionEvent}
              onSelectMoment={handleSelectAstronomicalMoment}
              onClose={() => setMissionTimelineOpen(false)}
            />
          </LazyPanelBoundary>
        </div>
      )}

      {/* ============ LANDING SITE MODAL ============ */}
      {selectedPin?.landingSite && (
        <LazyPanelBoundary language={uiLanguage} label={t('Yüzey konumu', 'Surface site')} onClose={() => setSelectedPin(null)}>
          <LandingSiteModal
            site={selectedPin.landingSite}
            language={uiLanguage}
            isSurfaceViewActive={surfaceView !== null}
            onViewFromSurface={() => {
              const site = selectedPin.landingSite!
              handleToggleSurfaceView(
                site.bodyId,
                site.lat,
                site.lon,
                uiLanguage === 'tr' ? site.nameTr : site.name,
              )
            }}
            onClose={() => setSelectedPin(null)}
          />
        </LazyPanelBoundary>
      )}

      {/* ============ SCALE SANDBOX MODAL ============ */}
      {showScaleModal && (
        <LazyPanelBoundary language={uiLanguage} label={t('Ölçek karşılaştırması', 'Scale comparison')} onClose={() => setShowScaleModal(false)}>
          <ScaleSandboxModal
            language={uiLanguage}
            onClose={() => setShowScaleModal(false)}
          />
        </LazyPanelBoundary>
      )}

      {showAboutModal && (
        <LazyPanelBoundary language={uiLanguage} label={t('Hakkında', 'About')} onClose={() => setShowAboutModal(false)}>
          <AboutAstrobenderModal
            language={uiLanguage}
            onClose={() => setShowAboutModal(false)}
          />
        </LazyPanelBoundary>
      )}

      {exoplanetModalOpen && (
        <LazyPanelBoundary language={uiLanguage} label={t('Ötegezegenler', 'Exoplanets')} onClose={() => setExoplanetModalOpen(false)}>
          <ExoplanetExplorerModal
            initialSystemId={exoplanetInitialId}
            language={uiLanguage}
            onAimSky={handleAimExoplanetSky}
            onClose={() => setExoplanetModalOpen(false)}
          />
        </LazyPanelBoundary>
      )}

      {telescopeBody && (
        <LazyPanelBoundary language={uiLanguage} label={t('Teleskop Oküleri', 'Telescope Eyepiece')} onClose={() => setTelescopeBody(null)}>
          <TelescopeEyepieceModal
            initialBodyId={telescopeBody}
            simTimeMs={clock.getTime()}
            language={uiLanguage}
            onClose={() => setTelescopeBody(null)}
          />
        </LazyPanelBoundary>
      )}

      {/* ============ CONTEXT LOST ============ */}
      {ctxLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#04060a]/90">
          <div className="rounded-2xl border border-white/10 bg-[#0a0e14] px-6 py-5 text-center mx-4">
            <div className="text-sm text-slate-200">{t('Grafik bağlamı kayboldu', 'Graphics context lost')}</div>
            <button
              onClick={() => window.location.reload()}
              className="mt-3 rounded-lg border border-sky-400/40 px-3 py-1 text-xs text-sky-200 hover:bg-sky-400/10"
            >
              {t('Yeniden yükle', 'Reload')}
            </button>
          </div>
        </div>
      )}

      {/* ============ LOADING SCREEN ============ */}
      {status === 'loading' && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black px-4">
          <div className="font-mono text-xl font-bold tracking-[0.34em] text-white">
            <span className="text-cyan-400">A</span>STROBENDER
          </div>
          <div className="mt-6 h-7 w-7 animate-spin rounded-full border-2 border-cyan-400/25 border-t-cyan-400" />
          <div className="mt-4 font-mono text-xs text-slate-500 text-center">Initializing 3D Solar System & Orbitals…</div>
        </div>
      )}

      {/* ============ ERROR SCREEN ============ */}
      {status === 'error' && !dataset && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-black px-4">
          <div className="font-mono text-xl font-bold tracking-[0.34em] text-white">
            <span className="text-cyan-400">A</span>STROBENDER
          </div>
          <div className="mt-6 max-w-sm text-center text-sm text-rose-300">
            Failed to load orbital data{error ? `: ${error}` : '.'}
          </div>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg border border-rose-400/40 px-3 py-1 text-xs text-rose-200 hover:bg-rose-400/10"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  )
}
