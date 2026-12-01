import { useEffect, useState } from 'react'
import type { SimClock } from '@/hooks/useSimClock'
import {
  HORIZONS_SOURCE_URL,
  getProbeCoverage,
  getProbeTelemetry,
} from '@/lib/probe-ephemeris'
import type { DeepSpaceProbe } from '@/lib/probes'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface ProbeInfoCardProps {
  probe: DeepSpaceProbe
  clock: SimClock
  onFocusProbe: (probeId: string) => void
  onClose: () => void
  language?: UiLanguage
}

function formatLightTime(seconds: number, language: UiLanguage): string {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  if (seconds < 120) return t(`${Math.round(seconds)} sn`, `${Math.round(seconds)} s`)
  if (seconds < 7200) return t(`${(seconds / 60).toFixed(1)} dk`, `${(seconds / 60).toFixed(1)} min`)
  return t(`${(seconds / 3600).toFixed(2)} sa`, `${(seconds / 3600).toFixed(2)} h`)
}

export default function ProbeInfoCard({
  probe,
  clock,
  onFocusProbe,
  onClose,
  language = 'tr',
}: ProbeInfoCardProps) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const [simMs, setSimMs] = useState(() => clock.getTime())

  useEffect(() => {
    const id = window.setInterval(() => setSimMs(clock.getTime()), 1000)
    return () => window.clearInterval(id)
  }, [clock])

  const coverage = getProbeCoverage(probe.id)
  const telemetry = getProbeTelemetry(probe.id, simMs)
  const locale = language === 'tr' ? 'tr-TR' : 'en-US'
  const fmt = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)

  return (
    <section
      data-hud-surface
      aria-label={t(`${probe.nameTr} canlı telemetrisi`, `${probe.name} live telemetry`)}
      className="pointer-events-auto w-[326px] max-w-[calc(100vw-24px)] rounded-2xl border border-sky-400/30 bg-[#07111a]/94 p-3.5 shadow-[0_0_36px_rgba(56,189,248,0.14)] backdrop-blur-2xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-mono text-[8px] uppercase tracking-[0.22em] text-sky-300/75">
            {t('Derin Uzay Sondası · JPL Horizons', 'Deep Space Probe · JPL Horizons')}
          </div>
          <h3 className="mt-0.5 truncate font-mono text-sm font-bold text-sky-100">
            {probe.emoji} {language === 'tr' ? probe.nameTr : probe.name}
          </h3>
          <p className="mt-0.5 font-mono text-[9px] text-slate-300">
            {language === 'tr' ? probe.statusTr : probe.statusEn} · {probe.launchYear}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Sonda kartını kapat', 'Close probe card')}
          className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300"
        >
          ✕
        </button>
      </div>

      {telemetry ? (
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono">
          <div className="hud-tile px-2 py-1.5">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t("Güneş'e uzaklık", 'Distance from Sun')}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-sky-100">
              {fmt(telemetry.heliocentricAu, telemetry.heliocentricAu < 10 ? 3 : 2)} AU
            </div>
            <div className="text-[8px] text-slate-400">
              {fmt(telemetry.heliocentricKm / 1e6, 1)}M km
            </div>
          </div>
          <div className="hud-tile px-2 py-1.5">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t("Dünya'ya uzaklık", 'Distance from Earth')}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-sky-100">
              {fmt(telemetry.earthDistanceAu, telemetry.earthDistanceAu < 10 ? 3 : 2)} AU
            </div>
            <div className="text-[8px] text-slate-400">
              {t('Işık:', 'Light:')} {formatLightTime(telemetry.lightTimeSeconds, language)}
            </div>
          </div>
          <div className="hud-tile px-2 py-1.5">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t('Güneş-merkezli hız', 'Heliocentric speed')}
            </div>
            <div className="mt-0.5 text-[11px] font-semibold tabular-nums text-emerald-200">
              {telemetry.heliocentricSpeedKmS.toFixed(2)} km/s
            </div>
          </div>
          <div className="hud-tile px-2 py-1.5">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t('Efemeris kapsamı', 'Ephemeris window')}
            </div>
            <div className="mt-0.5 text-[9.5px] text-slate-200">
              {coverage
                ? `${new Date(coverage.startMs).toISOString().slice(0, 7)} → ${new Date(coverage.endMs).toISOString().slice(0, 7)}`
                : '—'}
            </div>
          </div>
        </div>
      ) : (
        <p className="mt-2.5 rounded-lg border border-amber-400/25 bg-amber-400/5 px-2.5 py-2 font-mono text-[9px] text-amber-100">
          {t(
            'Simülasyon saati bu sondanın JPL Horizons efemeris penceresinin dışında.',
            'Simulation time is outside this probe’s JPL Horizons ephemeris window.',
          )}
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onFocusProbe(probe.id)}
          className="rounded-lg border border-sky-400/40 bg-sky-400/15 px-2.5 py-1 font-mono text-[9px] font-semibold text-sky-100 hover:bg-sky-400/25"
        >
          {t('3B kamerayı odakla', 'Focus 3D camera')}
        </button>
        <div className="flex gap-2.5 font-mono text-[8px]">
          <a href={probe.sourceUrl} target="_blank" rel="noreferrer" className="text-sky-300/85 hover:text-sky-200">
            NASA ↗
          </a>
          <a href={HORIZONS_SOURCE_URL} target="_blank" rel="noreferrer" className="text-sky-300/85 hover:text-sky-200">
            Horizons ↗
          </a>
        </div>
      </div>
    </section>
  )
}
