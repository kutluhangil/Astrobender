import { useState } from 'react'
import type { Telemetry } from '@/components/hud/DetailPanel'
import type { CupolaObserverState } from '@/lib/globe-engine'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface IssCupolaOverlayProps {
  view: CupolaObserverState
  telemetry: Telemetry | null
  onExit: () => void
  language?: UiLanguage
}

function fmtCoord(value: number, pos: string, neg: string): string {
  return `${Math.abs(value).toFixed(2)}° ${value >= 0 ? pos : neg}`
}

/**
 * Authentic 7-window ISS Cupola viewport frame (6 trapezoidal side windows +
 * central circular nadir window) paired with live orbital telemetry.
 */
export default function IssCupolaOverlay({
  view,
  telemetry,
  onExit,
  language = 'tr',
}: IssCupolaOverlayProps) {
  const [frameVisible, setFrameVisible] = useState(true)
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)

  return (
    <>
      {frameVisible && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
        >
          <svg
            viewBox="0 0 1600 900"
            preserveAspectRatio="xMidYMid slice"
            className="h-full w-full opacity-80"
          >
            <defs>
              <radialGradient id="cupolaVignette" cx="50%" cy="50%" r="62%">
                <stop offset="56%" stopColor="#02050b" stopOpacity="0" />
                <stop offset="86%" stopColor="#040812" stopOpacity="0.68" />
                <stop offset="100%" stopColor="#020408" stopOpacity="0.96" />
              </radialGradient>
              <linearGradient id="cupolaStrut" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2c3748" />
                <stop offset="50%" stopColor="#121824" />
                <stop offset="100%" stopColor="#070a10" />
              </linearGradient>
            </defs>

            {/* Outer hull vignette */}
            <rect width="1600" height="900" fill="url(#cupolaVignette)" />

            {/* 6 radial Cupola mullions framing the trapezoidal bays */}
            <g stroke="url(#cupolaStrut)" strokeWidth="26" strokeLinecap="round" fill="none">
              <line x1="800" y1="210" x2="800" y2="-40" />
              <line x1="800" y1="690" x2="800" y2="940" />
              <line x1="592" y1="330" x2="110" y2="40" />
              <line x1="1008" y1="330" x2="1490" y2="40" />
              <line x1="592" y1="570" x2="110" y2="860" />
              <line x1="1008" y1="570" x2="1490" y2="860" />
            </g>

            {/* Inner circular nadir window ring (80 cm main ISS Cupola pane) */}
            <circle
              cx="800"
              cy="450"
              r="244"
              fill="none"
              stroke="url(#cupolaStrut)"
              strokeWidth="22"
            />
            <circle
              cx="800"
              cy="450"
              r="233"
              fill="none"
              stroke="#64748b"
              strokeOpacity="0.32"
              strokeWidth="1.5"
            />
            <circle
              cx="800"
              cy="450"
              r="256"
              fill="none"
              stroke="#94a3b8"
              strokeOpacity="0.22"
              strokeWidth="1"
              strokeDasharray="6 14"
            />

            {/* Subtle glass reflection arc */}
            <path
              d="M 622 330 A 215 215 0 0 1 948 288"
              fill="none"
              stroke="#bae6fd"
              strokeOpacity="0.12"
              strokeWidth="3"
            />
          </svg>
        </div>
      )}

      {/* Cupola live orbital HUD banner */}
      <div
        data-hud-surface
        role="status"
        aria-live="polite"
        className="pointer-events-auto fixed left-1/2 top-[76px] z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-sky-400/45 bg-[#060d18]/92 px-4 py-2 font-mono text-[10.5px] text-sky-100 shadow-[0_0_28px_rgba(56,189,248,0.22)] backdrop-blur-xl"
      >
        <span aria-hidden="true">🪟</span>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className="font-semibold text-white">
            {view.label} · {t('Cupola', 'Cupola')}
          </span>
          {telemetry && (
            <span className="tabular-nums text-[9.5px] text-sky-200/85">
              {telemetry.alt.toFixed(0)} km · {telemetry.speed.toFixed(2)} km/s ·{' '}
              {fmtCoord(telemetry.lat, 'N', 'S')}, {fmtCoord(telemetry.lon, 'E', 'W')}
            </span>
          )}
          <span className="hidden text-[9px] text-slate-400 md:inline">
            {t('Sürükleyerek 360° incele', 'Drag to pan 360°')}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFrameVisible((v) => !v)}
            className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[9.5px] text-slate-200 transition-colors hover:bg-white/15"
          >
            {frameVisible
              ? t('Çerçeveyi Gizle', 'Hide Frame')
              : t('Çerçeveyi Göster', 'Show Frame')}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="rounded-full border border-sky-400/50 bg-sky-500/20 px-3 py-1 text-[9.5px] font-semibold uppercase tracking-wider text-sky-100 transition-colors hover:bg-sky-500/35"
          >
            {t('Yörüngeye Dön', 'Return to Orbit')}
          </button>
        </div>
      </div>
    </>
  )
}
