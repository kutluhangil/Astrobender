import { useEffect, useMemo, useState } from 'react'
import type { SimClock } from '@/hooks/useSimClock'
import { CELESTIAL_FACTS } from '@/lib/celestial-facts'
import {
  TRANSFER_PLANET_IDS,
  computeInterplanetaryTransfer,
} from '@/lib/interplanetary-transfer'
import type { PlanetaryBodyId } from '@/lib/orbital-mechanics'
import {
  LIGHT_PULSE_PRESETS,
  type LightPulseEndpointId,
} from '@/lib/light-pulse'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface TransferCalculatorPanelProps {
  clock: SimClock
  from: PlanetaryBodyId
  to: PlanetaryBodyId
  arcVisible: boolean
  onChangePair: (from: PlanetaryBodyId, to: PlanetaryBodyId) => void
  onToggleArc: (visible: boolean) => void
  onJumpToWindow: (timeMs: number) => void
  onLaunchLightPulse?: (
    from: LightPulseEndpointId,
    to: LightPulseEndpointId,
    timeScale?: number,
  ) => void
  onClose: () => void
  language?: UiLanguage
}

function formatLightDelay(seconds: number, language: UiLanguage): string {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  if (seconds < 120) return t(`${Math.round(seconds)} sn`, `${Math.round(seconds)} s`)
  if (seconds < 7200) return t(`${(seconds / 60).toFixed(1)} dk`, `${(seconds / 60).toFixed(1)} min`)
  return t(`${(seconds / 3600).toFixed(2)} sa`, `${(seconds / 3600).toFixed(2)} h`)
}

function formatDurationDays(days: number, language: UiLanguage): string {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  if (days >= 730) return t(`${(days / 365.25).toFixed(2)} yıl (${Math.round(days)} gün)`, `${(days / 365.25).toFixed(2)} yr (${Math.round(days)} d)`)
  return t(`${Math.round(days)} gün`, `${Math.round(days)} days`)
}

export default function TransferCalculatorPanel({
  clock,
  from,
  to,
  arcVisible,
  onChangePair,
  onToggleArc,
  onJumpToWindow,
  onLaunchLightPulse,
  onClose,
  language = 'tr',
}: TransferCalculatorPanelProps) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const [simMs, setSimMs] = useState(() => clock.getTime())

  useEffect(() => {
    const id = window.setInterval(() => setSimMs(clock.getTime()), 1500)
    return () => window.clearInterval(id)
  }, [clock])

  const safeTo: PlanetaryBodyId =
    to === from ? (from === 'earth' ? 'mars' : 'earth') : to

  const transfer = useMemo(
    () => computeInterplanetaryTransfer(from, safeTo, simMs),
    [from, safeTo, simMs],
  )

  const locale = language === 'tr' ? 'tr-TR' : 'en-US'
  const fmt = (value: number, digits: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)
  const bodyName = (id: PlanetaryBodyId) => {
    const fact = CELESTIAL_FACTS[id as keyof typeof CELESTIAL_FACTS]
    return fact ? (language === 'tr' ? fact.nameTr : fact.name) : id
  }
  const nextWindowStr = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(transfer.nextWindowTimeMs))

  return (
    <section
      data-hud-surface
      aria-label={t('Gezegenler Arası Transfer ve Mesafe', 'Interplanetary Transfer and Distance')}
      className="pointer-events-auto w-[360px] max-w-[calc(100vw-24px)] overflow-hidden rounded-2xl border border-cyan-400/25 bg-[#071018]/94 shadow-[0_0_36px_rgba(34,211,238,0.12)] backdrop-blur-2xl"
    >
      <header className="flex items-start justify-between border-b border-white/10 px-3.5 py-3">
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.24em] text-cyan-300/70">
            {t('JPL Yörünge Mekaniği', 'JPL Orbital Mechanics')}
          </div>
          <h2 className="mt-0.5 font-mono text-sm font-bold tracking-[0.1em] text-cyan-100">
            {t('HOHMANN TRANSFER', 'HOHMANN TRANSFER')}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Transfer hesaplayıcıyı kapat', 'Close transfer calculator')}
          className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300"
        >
          ✕
        </button>
      </header>

      <div className="max-h-[48vh] space-y-2.5 overflow-y-auto p-3">
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
          <label className="font-mono text-[8px] uppercase tracking-[0.14em] text-slate-400">
            {t('Çıkış', 'Origin')}
            <select
              value={from}
              onChange={(e) => {
                const nextFrom = e.currentTarget.value as PlanetaryBodyId
                const nextTo = nextFrom === safeTo ? from : safeTo
                onChangePair(nextFrom, nextTo)
              }}
              className="mt-1 block w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 font-mono text-[10px] text-slate-100"
            >
              {TRANSFER_PLANET_IDS.map((id) => (
                <option key={id} value={id}>{bodyName(id)}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => onChangePair(safeTo, from)}
            aria-label={t('Çıkış ve hedefi değiştir', 'Swap origin and destination')}
            className="mb-0.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 font-mono text-[10px] text-cyan-200 hover:bg-white/10"
          >
            ⇄
          </button>
          <label className="font-mono text-[8px] uppercase tracking-[0.14em] text-slate-400">
            {t('Hedef', 'Destination')}
            <select
              value={safeTo}
              onChange={(e) => {
                const nextTo = e.currentTarget.value as PlanetaryBodyId
                const nextFrom = nextTo === from ? safeTo : from
                onChangePair(nextFrom, nextTo)
              }}
              className="mt-1 block w-full rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 font-mono text-[10px] text-slate-100"
            >
              {TRANSFER_PLANET_IDS.map((id) => (
                <option key={id} value={id}>{bodyName(id)}</option>
              ))}
            </select>
          </label>
        </div>

        {/* Instantaneous true distance & radio delay */}
        <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.05] p-2.5">
          <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-cyan-300/75">
            {t('Anlık gerçek uzaklık', 'Instantaneous true distance')}
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 font-mono">
            <span className="text-base font-bold tabular-nums text-cyan-100">
              {fmt(transfer.currentDistanceAu, 3)} AU
            </span>
            <span className="text-[9px] tabular-nums text-slate-300">
              {fmt(transfer.currentDistanceKm / 1e6, 1)} {t('milyon km', 'million km')}
            </span>
          </div>
          <div className="mt-1 font-mono text-[9px] text-slate-400">
            {t('Tek yön radyo / ışık gecikmesi:', 'One-way radio / light delay:')}{' '}
            <span className="text-cyan-200">{formatLightDelay(transfer.lightSeconds, language)}</span>
          </div>
        </div>

        {/* Hohmann flight metrics */}
        <div className="grid grid-cols-2 gap-1.5 font-mono">
          <div className="hud-tile px-2.5 py-2">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t('Hohmann uçuş süresi', 'Hohmann flight time')}
            </div>
            <div className="mt-1 text-[11px] font-semibold text-slate-100">
              {formatDurationDays(transfer.transferDays, language)}
            </div>
          </div>
          <div className="hud-tile px-2.5 py-2">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t('Toplam güneş-merkezli Δv', 'Total heliocentric Δv')}
            </div>
            <div className="mt-1 text-[11px] font-semibold text-amber-200">
              {transfer.totalDeltaVKmS.toFixed(2)} km/s
            </div>
            <div className="mt-0.5 text-[7.5px] text-slate-500">
              {transfer.deltaVDepartureKmS.toFixed(2)} + {transfer.deltaVArrivalKmS.toFixed(2)} km/s
            </div>
          </div>
          <div className="hud-tile px-2.5 py-2">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t('Faz açısı (şu an / ideal)', 'Phase angle (now / ideal)')}
            </div>
            <div className="mt-1 text-[11px] font-semibold tabular-nums text-slate-100">
              {transfer.currentPhaseDeg.toFixed(1)}° / {transfer.requiredPhaseDeg.toFixed(1)}°
            </div>
          </div>
          <div className="hud-tile px-2.5 py-2">
            <div className="text-[7.5px] uppercase tracking-[0.14em] text-slate-500">
              {t('Sıradaki fırlatma penceresi', 'Next launch window')}
            </div>
            <div className="mt-1 text-[11px] font-semibold text-emerald-200">{nextWindowStr}</div>
            <div className="mt-0.5 text-[7.5px] text-slate-500">
              {t(`${Math.round(transfer.daysToNextWindow)} gün sonra`, `in ${Math.round(transfer.daysToNextWindow)} days`)} · {t('sinodik', 'synodic')} {Math.round(transfer.synodicPeriodDays)} {t('gün', 'd')}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={arcVisible}
            onClick={() => onToggleArc(!arcVisible)}
            className={`flex-1 rounded-lg border px-2.5 py-1.5 font-mono text-[9px] font-semibold transition-colors ${
              arcVisible
                ? 'border-cyan-400/60 bg-cyan-400/20 text-cyan-100'
                : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            {arcVisible
              ? t('3B transfer yayını gizle', 'Hide 3D transfer arc')
              : t('3B transfer yayını göster', 'Show 3D transfer arc')}
          </button>
          <button
            type="button"
            onClick={() => onJumpToWindow(transfer.nextWindowTimeMs)}
            className="rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-2.5 py-1.5 font-mono text-[9px] font-semibold text-emerald-100 hover:bg-emerald-400/20"
          >
            {t('Pencereye git →', 'Jump to window →')}
          </button>
        </div>

        {onLaunchLightPulse && (
          <div className="rounded-xl border border-amber-300/25 bg-amber-400/[0.05] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-amber-200/85">
                ⚡ {t('Gerçek Zamanlı Işık Hızı Sinyali (c)', 'Real-Time Light-Speed Pulse (c)')}
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onLaunchLightPulse(
                  from as LightPulseEndpointId,
                  safeTo as LightPulseEndpointId,
                  transfer.lightSeconds < 30 ? 1 : transfer.lightSeconds < 1200 ? 60 : 600,
                )
              }
              className="mt-1.5 w-full rounded-lg border border-amber-300/45 bg-amber-400/15 px-2.5 py-1.5 font-mono text-[9px] font-semibold text-amber-100 hover:bg-amber-400/25 transition-colors"
            >
              ⚡ {bodyName(from)} → {bodyName(safeTo)} {t('Foton Darbesi Gönder', 'Send Photon Pulse')}
            </button>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {LIGHT_PULSE_PRESETS.filter((p) => p.id !== 'earth-mars').map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onLaunchLightPulse(preset.from, preset.to, preset.defaultTimeScale)}
                  className="rounded border border-white/10 bg-black/35 px-1.5 py-0.5 font-mono text-[8px] text-slate-300 hover:border-amber-300/40 hover:text-amber-100"
                >
                  {language === 'tr' ? preset.labelTr : preset.labelEn}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="font-mono text-[7.5px] leading-relaxed text-slate-500">
          {t(
            'Eş-düzlemli dairesel yörünge Hohmann yaklaşımı (JPL GM_Sun). Gerçek görevler eğiklik ve gezegen yakalama manevraları ekler.',
            'Coplanar circular-orbit Hohmann estimate (JPL GM_Sun). Real missions add inclination and planetary capture burns.',
          )}
        </p>
      </div>
    </section>
  )
}
