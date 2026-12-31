import { useEffect, useState } from 'react'
import type { SimClock } from '@/hooks/useSimClock'
import { getSignatureMetrics, type SignatureMetric } from '@/lib/body-comparison'
import { getCelestialEntry } from '@/lib/celestial-catalog'
import {
  CELESTIAL_FUN_FACTS_EN,
  celestialTypeEn,
  celestialValueEn,
} from '@/lib/celestial-facts'
import {
  CELESTIAL_PHYSICAL_PROFILES,
  JPL_PHYSICAL_PARAMETERS_URL,
  JPL_SATELLITE_PARAMETERS_URL,
  physicalProfileValue,
  type CelestialPhysicalProfile,
} from '@/lib/celestial-physical-profiles'
import { findPlanetDef, type CelestialBodyId, type RingSystem } from '@/lib/planets'
import { isTelescopeTargetSupported } from '@/lib/telescope-optics'
import {
  SCALE_REFERENCE_AU,
  getLiveDistances,
  getScaleHonesty,
  getSizeHonesty,
  getScaleRulerBars,
} from '@/lib/scene-scale'
import type { SkyObserver } from '@/lib/sky-events'
import {
  NOAA_SOLAR_CALCULATOR_URL,
  formatSolarClock,
  getSolarIllumination,
} from '@/lib/solar-illumination'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'
import {
  formatSourceReviewStatus,
  stalestDataset,
  type SourceDatasetId,
} from '@/lib/source-governance'

/** Simulation time refresh for the live readouts; the panel shows minutes, not seconds. */
const LIVE_READOUT_INTERVAL_MS = 2000

function useSimulationTime(clock: SimClock | undefined): number | null {
  const [timeMs, setTimeMs] = useState<number | null>(null)

  useEffect(() => {
    if (!clock) return
    // The first sample arrives on the next tick rather than synchronously, so
    // the effect subscribes to the clock instead of seeding state during it.
    const id = setInterval(() => setTimeMs(clock.getTime()), LIVE_READOUT_INTERVAL_MS)
    const first = setTimeout(() => setTimeMs(clock.getTime()), 0)
    return () => {
      clearInterval(id)
      clearTimeout(first)
    }
  }, [clock])

  return timeMs
}

interface PlanetInfoCardProps {
  bodyId: CelestialBodyId
  /** Mobile: whether the card is expanded (controlled from Home) */
  mobileExpanded?: boolean
  onMobileToggle?: () => void
  /** Desktop: dismiss the dock; the card only returns when a body is picked or the toggle is pressed. */
  onClose?: () => void
  /** Desktop: header only, used while another panel needs the right-hand space. */
  compact?: boolean
  language?: UiLanguage
  /** Drives the scale ruler and the Earth terminator readout. */
  clock?: SimClock
  observer?: SkyObserver | null
  onOpenTelescope?: (bodyId: CelestialBodyId) => void
}

/**
 * The three values that lead the panel. Everything below them is disclosed on
 * demand, which is what keeps the panel from being one undifferentiated column
 * where radius, chemistry and a source date all carry the same visual weight.
 */
function SignatureRow({ metrics }: { metrics: SignatureMetric[] }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {metrics.map((metric) => (
        <div key={metric.key} className="hud-tile px-2 py-1.5">
          <div className="font-mono text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
            {metric.label}
          </div>
          <div className="mt-1 font-mono text-[11px] font-medium leading-tight text-slate-100">
            {metric.value}
          </div>
          {metric.comparison && (
            <div className="mt-0.5 text-[8.5px] leading-snug text-cyan-300/70">
              {metric.comparison}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function Disclosure({
  title,
  count,
  children,
}: {
  title: string
  count?: number
  children: React.ReactNode
}) {
  return (
    <details className="hud-disclosure mt-1.5">
      <summary>
        <span>
          {title}
          {count !== undefined && <span className="ml-1.5 text-slate-600">{count}</span>}
        </span>
      </summary>
      <div className="px-0.5 pb-1 pt-1.5">{children}</div>
    </details>
  )
}

function MetricGrid({ rows }: { rows: Array<{ label: string; value: string }> }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {rows.map((row) => (
        <div key={row.label} className="hud-tile px-2 py-1.5">
          <div className="font-mono text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
            {row.label}
          </div>
          <div className="mt-0.5 font-mono text-[10px] font-medium leading-snug text-slate-200">
            {row.value}
          </div>
        </div>
      ))}
    </div>
  )
}

function ScienceProfile({
  profile,
  language,
}: {
  profile: CelestialPhysicalProfile
  language: UiLanguage
}) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const temperature = language === 'tr'
    ? profile.temperature.replace(' to ', ' ile ')
    : profile.temperature

  return (
    <>
      <MetricGrid
        rows={[
          { label: t('Kütle', 'Mass'), value: physicalProfileValue(profile.mass, language) },
          { label: t('Yoğunluk', 'Density'), value: physicalProfileValue(profile.density, language) },
          { label: t('Yerçekimi', 'Surface gravity'), value: physicalProfileValue(profile.gravity, language) },
          { label: t('Sıcaklık', 'Temperature'), value: temperature },
        ]}
      />
      <p className="hud-tile mt-1.5 px-2 py-2 text-[10px] leading-relaxed text-slate-300">
        {language === 'tr' ? profile.chemistry.tr : profile.chemistry.en}
      </p>
    </>
  )
}

function RingBands({ ring, language }: { ring: RingSystem; language: UiLanguage }) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const bands = ring.bands ?? []
  const narrowCount = bands.filter((band) => band.narrow).length

  return (
    <>
      {bands.length > 0 ? (
        <ul className="flex flex-wrap gap-1">
          {bands.map((band) => (
            <li
              key={band.name}
              className="hud-tile px-1.5 py-0.5 font-mono text-[9px] text-slate-200"
            >
              {band.name}
              {band.narrow && <span className="ml-1 text-amber-300/80">*</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[10px] leading-relaxed text-slate-300">
          {t(
            'Bantlar tek bir dokulu halka olarak çiziliyor.',
            'The bands are drawn as a single textured ring.',
          )}
        </p>
      )}
      {narrowCount > 0 && (
        <p className="mt-1.5 text-[9px] leading-relaxed text-amber-200/75">
          {t(
            `* ${narrowCount} dar halka ölçülen genişliğinden daha kalın çiziliyor; gerçek genişlikleri bir pikselden ince.`,
            `* ${narrowCount} narrow rings are drawn wider than measured; their true widths are thinner than one pixel.`,
          )}
        </p>
      )}
    </>
  )
}

/**
 * The scene draws compressed distances, so the true ones are stated outright
 * next to the signature tiles instead of only inside the scale disclosure.
 */
function LiveDistanceStrip({
  bodyId,
  timeMs,
  language,
}: {
  bodyId: CelestialBodyId
  timeMs: number
  language: UiLanguage
}) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const distances = getLiveDistances(bodyId, timeMs)
  if (!distances) return null
  const locale = language === 'tr' ? 'tr-TR' : 'en-US'
  const au = (value: number) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: value < 10 ? 3 : 2 }).format(value)} AU`
  const km = (value: number) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value * 149_597_870.7)} km`
  const light = (seconds: number) => {
    if (seconds < 120) return t(`${Math.round(seconds)} sn`, `${Math.round(seconds)} s`)
    if (seconds < 7200) return t(`${(seconds / 60).toFixed(1)} dk`, `${(seconds / 60).toFixed(1)} min`)
    return t(`${(seconds / 3600).toFixed(1)} sa`, `${(seconds / 3600).toFixed(1)} h`)
  }

  const rows: Array<{ label: string; value: string; detail?: string }> = []
  if (distances.sunAu !== null) {
    rows.push({ label: t("Güneş'e", 'To Sun'), value: au(distances.sunAu), detail: km(distances.sunAu) })
  }
  if (distances.earthAu !== null && distances.lightSecondsFromEarth !== null) {
    rows.push({
      label: t("Dünya'ya", 'To Earth'),
      value: au(distances.earthAu),
      detail: `${km(distances.earthAu)} · ${t('ışık', 'light')} ${light(distances.lightSecondsFromEarth)}`,
    })
  }

  return (
    <div className="mt-1.5 rounded-lg border border-cyan-300/15 bg-cyan-300/[0.04] px-2 py-1.5">
      <div className="font-mono text-[7.5px] uppercase tracking-[0.14em] text-cyan-300/70">
        {t('Gerçek uzaklık · şu an', 'True distance · now')}
      </div>
      {rows.map((row) => (
        <div key={row.label} className="mt-1 flex items-baseline justify-between gap-2">
          <span className="font-mono text-[9px] text-slate-400">{row.label}</span>
          <span className="text-right font-mono text-[10px] tabular-nums text-slate-100">
            {row.value}
            {row.detail && (
              <span className="block text-[8.5px] text-slate-400">{row.detail}</span>
            )}
          </span>
        </div>
      ))}
      <p className="mt-1.5 text-[8.5px] leading-snug text-amber-200/80">
        {t(
          'Sahnede gezegen arası mesafeler sıkıştırılmıştır; ölçekli değildir.',
          'Distances between planets are compressed in the scene; it is not to scale.',
        )}
      </p>
      <SizeScaleBanner bodyId={bodyId} language={language} />
    </div>
  )
}

/**
 * Surfaces an unmistakable notice whenever a body's sphere is not drawn at true
 * relative radius (the shrunk Sun and the six enlarged tiny moons).
 */
function SizeScaleBanner({ bodyId, language }: { bodyId: CelestialBodyId; language: UiLanguage }) {
  const size = getSizeHonesty(bodyId)
  if (!size || size.status === 'true') return null
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const locale = language === 'tr' ? 'tr-TR' : 'en-US'
  if (size.status === 'enlarged') {
    const factor = new Intl.NumberFormat(locale, {
      maximumFractionDigits: size.ratio >= 10 ? 1 : 2,
    }).format(size.ratio)
    return (
      <p className="mt-1 rounded border border-amber-400/25 bg-amber-400/8 px-1.5 py-1 text-[8.5px] leading-snug text-amber-100">
        {t(
          `Görünürlük için bu küçük uydu gerçek yarıçapının ${factor}× büyütülmüş hâliyle çiziliyor.`,
          `For visibility, this small moon is drawn enlarged ${factor}× over its true radius.`,
        )}
      </p>
    )
  }
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(size.ratio * 100)
  return (
    <p className="mt-1 rounded border border-amber-400/25 bg-amber-400/8 px-1.5 py-1 text-[8.5px] leading-snug text-amber-100">
      {t(
        `Sahnede gerçek yarıçapının %${percent}'i ile küçültülerek çiziliyor.`,
        `Drawn shrunk to ${percent}% of its true radius in the scene.`,
      )}
    </p>
  )
}

/**
 * Compressed-AU honesty. The scene keeps the ordering of the Solar System but
 * not its proportions; the two bars put the true orbit and the drawn one on one
 * axis so the difference is readable at a glance instead of only in prose.
 */
function ScaleRuler({
  bodyId,
  timeMs,
  language,
}: {
  bodyId: CelestialBodyId
  timeMs: number
  language: UiLanguage
}) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const honesty = getScaleHonesty(bodyId, timeMs)
  if (!honesty) return <SizeNote bodyId={bodyId} language={language} />
  const bars = getScaleRulerBars(honesty, SCALE_REFERENCE_AU)
  const percent = Math.round(honesty.compression * 100)
  const format = (au: number) =>
    new Intl.NumberFormat(language === 'tr' ? 'tr-TR' : 'en-US', {
      maximumFractionDigits: au < 10 ? 2 : 1,
    }).format(au)

  const rows: Array<{ label: string; share: number; value: string; tone: string }> = [
    {
      label: t('Gerçek', 'True'),
      share: bars.real,
      value: `${format(honesty.realAu)} AU`,
      tone: 'bg-cyan-300/80',
    },
    {
      label: t('Sahnede', 'Drawn'),
      share: bars.drawn,
      value: `${format(honesty.drawnAu)} AU`,
      tone: 'bg-amber-300/80',
    },
  ]

  return (
    <>
      <div className="space-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-2">
            <span className="w-12 shrink-0 font-mono text-[8px] uppercase tracking-[0.14em] text-slate-500">
              {row.label}
            </span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
              <span
                className={`block h-full rounded-full transition-[width] duration-700 [transition-timing-function:var(--hud-ease)] ${row.tone}`}
                style={{ width: `${Math.max(1.5, row.share * 100)}%` }}
              />
            </span>
            <span className="w-16 shrink-0 text-right font-mono text-[9px] tabular-nums text-slate-300">
              {row.value}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-1.5 text-[9px] leading-relaxed text-slate-400">
        {t(
          `Neptün yörüngesine göre ölçeklendi. Bu gövde gerçek uzaklığının %${percent}'inde çiziliyor.`,
          `Scaled against Neptune's orbit. This body is drawn at ${percent}% of its true distance.`,
        )}
      </p>
      <SizeNote bodyId={bodyId} language={language} />
    </>
  )
}

/** States how the drawn sphere compares with the catalogued radius. */
function SizeNote({ bodyId, language }: { bodyId: CelestialBodyId; language: UiLanguage }) {
  const size = getSizeHonesty(bodyId)
  if (!size) return null
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const locale = language === 'tr' ? 'tr-TR' : 'en-US'
  if (size.status === 'true') {
    return (
      <p className="mt-1.5 text-[9px] leading-relaxed text-slate-400">
        {t('Boyut: gerçek yarıçapla çiziliyor.', 'Size: drawn at its true radius.')}
      </p>
    )
  }
  if (size.status === 'enlarged') {
    const factor = new Intl.NumberFormat(locale, {
      maximumFractionDigits: size.ratio >= 10 ? 1 : 2,
    }).format(size.ratio)
    return (
      <p className="mt-1.5 text-[9px] leading-relaxed text-amber-200/90">
        {t(
          `Boyut: görünürlük için gerçek yarıçapının ${factor}× büyütülmüş hâliyle çiziliyor.`,
          `Size: drawn enlarged ${factor}× over its true radius for visibility.`,
        )}
      </p>
    )
  }
  const percent = new Intl.NumberFormat(locale, {
    maximumFractionDigits: size.ratio < 0.1 || size.ratio > 10 ? 2 : 1,
  }).format(size.ratio * 100)
  return (
    <p className="mt-1.5 text-[9px] leading-relaxed text-amber-200/90">
      {t(
        `Boyut: gerçek yarıçapın %${percent}'i ile küçültülerek çiziliyor.`,
        `Size: drawn shrunk to ${percent}% of its true radius.`,
      )}
    </p>
  )
}

/**
 * The Earth shader already draws the terminator from the Sun direction; this
 * restates the same geometry as a reading the viewer can act on.
 */
function TerminatorReadout({
  timeMs,
  observer,
  language,
}: {
  timeMs: number
  observer: SkyObserver | null
  language: UiLanguage
}) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const site = observer ?? { latitude: 0, longitude: 0, label: t('Ekvator, 0°', 'Equator, 0°') }
  const illumination = getSolarIllumination(timeMs, site)
  const coordinate = (value: number, positive: string, negative: string) =>
    `${Math.abs(value).toFixed(1)}° ${value >= 0 ? positive : negative}`

  return (
    <>
      <MetricGrid
        rows={[
          {
            label: t('Yerel güneş saati', 'Local solar time'),
            value: formatSolarClock(illumination.localSolarHours),
          },
          {
            label: t('Güneş yüksekliği', 'Sun altitude'),
            value: `${illumination.sunAltitudeDeg.toFixed(1)}°`,
          },
          {
            label: t('Işıklandırma', 'Illumination'),
            value: illumination.daylight ? t('Gündüz', 'Daylight') : t('Gece', 'Night'),
          },
          {
            label: t('Zirve noktası', 'Subsolar point'),
            value: `${coordinate(illumination.subsolarLatitude, 'K', 'G')}, ${coordinate(illumination.subsolarLongitude, 'D', 'B')}`,
          },
        ]}
      />
      <p className="mt-1.5 text-[9px] leading-relaxed text-slate-400">
        {observer
          ? t(`Gözlem konumu: ${observer.label}.`, `Observer: ${observer.label}.`)
          : t(
              'Gözlem konumu seçilmedi; değerler 0° enlem ve 0° boylam için.',
              'No observer chosen; values are for 0° latitude and 0° longitude.',
            )}
      </p>
      <a
        href={NOAA_SOLAR_CALCULATOR_URL}
        target="_blank"
        rel="noreferrer"
        className="mt-1 inline-flex font-mono text-[8px] uppercase tracking-[0.14em] text-cyan-400/70 transition-colors duration-500 [transition-timing-function:var(--hud-ease)] hover:text-cyan-200"
      >
        {t('NOAA güneş hesaplayıcı', 'NOAA solar calculator')} ↗
      </a>
    </>
  )
}

/** Every citation the panel carries, collected into one strip under the content. */
function SourceStrip({
  language,
  catalogUrl,
  physicalUrl,
  ringUrl,
}: {
  language: UiLanguage
  catalogUrl: string
  physicalUrl: string
  ringUrl?: string
}) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const links: Array<{ href: string; label: string; dataset: SourceDatasetId }> = [
    { href: catalogUrl, label: t('NASA kaynağı', 'NASA source'), dataset: 'celestial-catalog' },
    {
      href: physicalUrl,
      label: t('JPL fiziksel veri', 'JPL physical data'),
      dataset: 'physical-profiles',
    },
    ...(ringUrl
      ? [
          {
            href: ringUrl,
            label: t('PDS halka verisi', 'PDS ring data'),
            dataset: 'ring-systems' as const,
          },
        ]
      : []),
  ]
  // The panel is only as current as the stalest source it cites, so that is the
  // review the strip reports.
  const review = stalestDataset(links.map((link) => link.dataset))

  return (
    <div className="mt-2 border-t border-white/[0.07] pt-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[8px] uppercase tracking-[0.14em]">
        {links.map((link) => (
          <a
            key={link.href}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            className="text-cyan-400/70 transition-colors duration-500 [transition-timing-function:var(--hud-ease)] hover:text-cyan-200"
          >
            {link.label} ↗
          </a>
        ))}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 font-mono text-[8px] tracking-[0.1em] text-slate-600">
        <span>
          {pickLanguage(language, review.dataset.labelTr, review.dataset.labelEn)}{' '}
          {review.dataset.verifiedAt}
        </span>
        <span
          className={
            review.freshness.state === 'current' ? 'text-emerald-300/70' : 'text-amber-300/85'
          }
        >
          {formatSourceReviewStatus(review.freshness, language)}
        </span>
      </div>
    </div>
  )
}

function BodyPanelContent({
  bodyId,
  language,
  simTimeMs,
  observer,
  onOpenTelescope,
}: {
  bodyId: CelestialBodyId
  language: UiLanguage
  simTimeMs: number | null
  observer: SkyObserver | null
  onOpenTelescope?: (bodyId: CelestialBodyId) => void
}) {
  const entry = getCelestialEntry(bodyId)
  const fact = entry.fact
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const value = (text: string) => (language === 'tr' ? text : celestialValueEn(text))
  const bodyType = language === 'tr' ? fact.typeTr : celestialTypeEn(fact.typeTr)
  const funFact = language === 'tr' ? fact.funFactTr : CELESTIAL_FUN_FACTS_EN[bodyId]
  const profile = CELESTIAL_PHYSICAL_PROFILES[bodyId]
  const ring = findPlanetDef(bodyId)?.ring
  const physicalSourceUrl =
    bodyType.includes('Planet') || bodyType.includes('Gezegen') || bodyId === 'sun'
      ? JPL_PHYSICAL_PARAMETERS_URL
      : JPL_SATELLITE_PARAMETERS_URL

  return (
    <>
      <SignatureRow metrics={getSignatureMetrics(bodyId, language)} />
      {simTimeMs !== null && (
        <LiveDistanceStrip bodyId={bodyId} timeMs={simTimeMs} language={language} />
      )}

      {onOpenTelescope && isTelescopeTargetSupported(bodyId) && (
        <button
          type="button"
          onClick={() => onOpenTelescope(bodyId)}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-400/10 px-2.5 py-1.5 font-mono text-[9.5px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-400/20"
        >
          <span>🔭</span>
          <span>{t('Teleskop & Dürbün Okülerinden Bak', 'View Through Telescope Eyepiece')}</span>
        </button>
      )}

      <p className="mt-2 px-0.5 text-[10.5px] leading-relaxed text-cyan-100/85">{funFact}</p>

      <Disclosure title={t('Yörünge ve dönüş', 'Orbit & rotation')}>
        <MetricGrid
          rows={[
            { label: t('Eksen dönüşü', 'Rotation'), value: value(fact.rotationPeriod) },
            { label: t('Yörünge periyodu', 'Orbital period'), value: value(fact.orbitPeriod) },
            { label: t("Güneş'e uzaklık", 'Distance from Sun'), value: value(fact.distFromSunAu) },
            { label: t('Atmosfer', 'Atmosphere'), value: value(fact.atmosphere) },
          ]}
        />
      </Disclosure>

      <Disclosure title={t('Fiziksel profil', 'Physical profile')}>
        <ScienceProfile profile={profile} language={language} />
      </Disclosure>

      {ring && (
        <Disclosure title={t('Halka sistemi', 'Ring system')} count={ring.bands?.length}>
          <RingBands ring={ring} language={language} />
        </Disclosure>
      )}

      {simTimeMs !== null && bodyId !== 'moon' && (
        <Disclosure title={t('Ölçek dürüstlüğü', 'Scale honesty')}>
          <ScaleRuler bodyId={bodyId} timeMs={simTimeMs} language={language} />
        </Disclosure>
      )}

      {simTimeMs !== null && bodyId === 'earth' && (
        <Disclosure title={t('Terminatör ve yerel saat', 'Terminator & local time')}>
          <TerminatorReadout timeMs={simTimeMs} observer={observer} language={language} />
        </Disclosure>
      )}

      <SourceStrip
        language={language}
        catalogUrl={entry.sourceUrl}
        physicalUrl={physicalSourceUrl}
        ringUrl={ring?.sourceUrl}
      />
    </>
  )
}

function BodyHeader({
  bodyId,
  language,
  action,
}: {
  bodyId: CelestialBodyId
  language: UiLanguage
  action: React.ReactNode
}) {
  const fact = getCelestialEntry(bodyId).fact
  const primaryName = language === 'tr' ? fact.nameTr : fact.name
  const secondaryName = language === 'tr' ? fact.name : fact.nameTr
  const bodyType = language === 'tr' ? fact.typeTr : celestialTypeEn(fact.typeTr)

  return (
    <div className="flex items-start justify-between gap-2 border-b border-white/[0.07] px-0.5 pb-2">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]">
          {fact.emoji}
        </span>
        <div className="min-w-0">
          <span className="hud-eyebrow">{bodyType}</span>
          <h3 className="mt-1 truncate font-display text-[17px] font-semibold uppercase leading-tight tracking-[0.04em] text-slate-50">
            {primaryName}{' '}
            <span className="font-mono text-[10px] font-normal normal-case tracking-normal text-slate-500">
              ({secondaryName})
            </span>
          </h3>
        </div>
      </div>
      {action}
    </div>
  )
}

export default function PlanetInfoCard({
  bodyId,
  mobileExpanded = false,
  onMobileToggle,
  onClose,
  compact = false,
  language = 'tr',
  clock,
  observer = null,
  onOpenTelescope,
}: PlanetInfoCardProps) {
  const simTimeMs = useSimulationTime(clock)
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)

  return (
    <>
      {/* ===== DESKTOP: dismissible dock under the search bar ===== */}
      {onClose && (
        <div
          data-hud-surface
          className="hud-shell pointer-events-auto hidden w-[326px] max-w-[calc(100vw-32px)] backdrop-blur-2xl animate-in fade-in slide-in-from-right-4 duration-500 md:block"
        >
          <div className="hud-core max-h-[calc(100vh-270px)] overflow-y-auto p-3">
            <BodyHeader
              bodyId={bodyId}
              language={language}
              action={
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t('Gezegen bilgi kartını kapat', 'Close body information')}
                  className="shrink-0 rounded-full border border-white/10 bg-white/[0.08] p-1.5 text-slate-300 transition-transform duration-500 [transition-timing-function:var(--hud-ease)] hover:bg-white/[0.14] active:scale-95"
                >
                  <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 stroke-current" strokeWidth="1.4">
                    <path d="M1 1l8 8M9 1l-8 8" />
                  </svg>
                </button>
              }
            />
            {!compact && (
              <div className="mt-2">
                <BodyPanelContent
                  bodyId={bodyId}
                  language={language}
                  simTimeMs={simTimeMs}
                  observer={observer}
                  onOpenTelescope={onOpenTelescope}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== MOBILE: slide-up sheet when expanded ===== */}
      {mobileExpanded && (
        <div
          data-hud-surface
          className="hud-shell pointer-events-auto fixed bottom-[148px] left-3 right-3 z-30 backdrop-blur-2xl animate-in slide-in-from-bottom-4 duration-700 md:hidden"
        >
          <div className="hud-core max-h-[calc(100vh-184px)] overflow-y-auto p-3">
            <BodyHeader
              bodyId={bodyId}
              language={language}
              action={
                <button
                  type="button"
                  onClick={onMobileToggle}
                  aria-label={t('Gezegen bilgi kartını kapat', 'Close body information')}
                  className="shrink-0 rounded-full border border-white/10 bg-white/[0.08] p-1.5 text-slate-300 transition-transform duration-500 [transition-timing-function:var(--hud-ease)] active:scale-95"
                >
                  <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 stroke-current" strokeWidth="1.4">
                    <path d="M1 1l8 8M9 1l-8 8" />
                  </svg>
                </button>
              }
            />
            <div className="mt-2">
              <BodyPanelContent
                bodyId={bodyId}
                language={language}
                simTimeMs={simTimeMs}
                observer={observer}
                onOpenTelescope={onOpenTelescope}
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
