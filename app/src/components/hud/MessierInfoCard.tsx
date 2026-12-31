import { useMemo } from 'react'
import {
  MESSIER_SOURCE_URL,
  computeMessierObservability,
  formatMessierDistance,
  messierKindLabel,
  type MessierObject,
} from '@/lib/messier-catalog'
import type { SkyObserver } from '@/lib/sky-events'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface MessierInfoCardProps {
  object: MessierObject
  simTimeMs: number
  observer: SkyObserver | null
  onClose: () => void
  language?: UiLanguage
}

function formatRaHms(raDeg: number): string {
  const totalSec = (((raDeg / 15) % 24) + 24) % 24 * 3600
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`
}

function formatDecDms(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '−'
  const abs = Math.abs(decDeg)
  const d = Math.floor(abs)
  const m = Math.round((abs - d) * 60)
  return `${sign}${d}° ${String(m).padStart(2, '0')}′`
}

export default function MessierInfoCard({
  object,
  simTimeMs,
  observer,
  onClose,
  language = 'tr',
}: MessierInfoCardProps) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)

  const observability = useMemo(() => {
    if (!observer) return null
    return computeMessierObservability(object, simTimeMs, observer)
  }, [object, observer, simTimeMs])

  const displayName = language === 'tr' ? object.nameTr : object.nameEn

  return (
    <section
      data-hud-surface
      aria-label={`${object.id} ${displayName}`}
      className="pointer-events-auto w-[330px] max-w-[calc(100vw-24px)] rounded-2xl border border-fuchsia-400/35 bg-[#0b0814]/92 p-3.5 text-slate-100 shadow-[0_0_32px_rgba(217,70,239,0.18)] backdrop-blur-2xl"
    >
      <header className="flex items-start justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="min-w-0">
          <div className="font-mono text-[9px] uppercase tracking-[0.22em] text-fuchsia-300/80">
            {object.id} · {object.ngc} · {object.constellation}
          </div>
          <h3 className="mt-0.5 truncate font-mono text-sm font-bold text-white">
            {displayName}
          </h3>
          <div className="font-mono text-[9.5px] text-fuchsia-200/80">
            {messierKindLabel(object.kind, language)}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Messier kartını kapat', 'Close Messier card')}
          className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300 hover:bg-white/10"
        >
          ✕
        </button>
      </header>

      <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[10px]">
        <div className="rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5">
          <div className="text-[8px] uppercase tracking-wider text-slate-500">
            {t('Uzaklık', 'Distance')}
          </div>
          <div className="mt-0.5 font-semibold text-fuchsia-100">
            {formatMessierDistance(object.distanceKly, language)}
          </div>
        </div>
        <div className="rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5">
          <div className="text-[8px] uppercase tracking-wider text-slate-500">
            {t('Görsel Kadir (V)', 'Visual Mag (V)')}
          </div>
          <div className="mt-0.5 font-semibold tabular-nums text-amber-200">
            {object.mag.toFixed(1)} mag
          </div>
        </div>
        <div className="col-span-2 rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5">
          <div className="text-[8px] uppercase tracking-wider text-slate-500">
            J2000 RA / Dec
          </div>
          <div className="mt-0.5 tabular-nums text-slate-200">
            {formatRaHms(object.raDeg)} · {formatDecDms(object.decDeg)}
          </div>
        </div>
      </div>

      {observability && observer && (
        <div className="mt-2 rounded-xl border border-fuchsia-400/20 bg-fuchsia-400/[0.06] px-2.5 py-2 font-mono text-[9.5px]">
          <div className="text-[8px] uppercase tracking-wider text-fuchsia-300/80">
            {observer.label} · {t('Gözlenebilirlik', 'Observability')}
          </div>
          <div className="mt-0.5 flex items-center justify-between text-slate-100">
            <span>
              {observability.aboveHorizon
                ? t('Ufuk üstünde', 'Above horizon')
                : t('Ufuk altında', 'Below horizon')}
            </span>
            <span className="tabular-nums font-semibold text-fuchsia-200">
              {observability.altitudeDeg >= 0 ? '+' : ''}
              {observability.altitudeDeg.toFixed(1)}° · Az {Math.round(observability.azimuthDeg)}°
            </span>
          </div>
          <div className="mt-0.5 text-[8.5px] text-slate-400">
            {t('24 sa zirve yüksekliği:', '24h peak altitude:')}{' '}
            <span className="text-slate-200">
              {observability.peakAltitudeDeg >= 0 ? '+' : ''}
              {observability.peakAltitudeDeg.toFixed(0)}°
            </span>
          </div>
        </div>
      )}

      <footer className="mt-2.5 flex items-center justify-between border-t border-white/8 pt-2 font-mono text-[8px]">
        <span className="text-slate-500">OpenNGC · SIMBAD J2000</span>
        <a
          href={MESSIER_SOURCE_URL}
          target="_blank"
          rel="noreferrer"
          className="text-fuchsia-300/85 hover:text-fuchsia-200"
        >
          NASA Hubble Messier ↗
        </a>
      </footer>
    </section>
  )
}
