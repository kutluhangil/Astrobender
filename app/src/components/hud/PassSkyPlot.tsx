import { useMemo } from 'react'
import type { OmmElements } from '@/lib/omm'
import {
  compassPoint,
  samplePassSkyTrack,
  type PassObserver,
  type SatellitePass,
} from '@/lib/satellite-passes'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface PassSkyPlotProps {
  elements: OmmElements
  observer: PassObserver
  pass: SatellitePass
  language: UiLanguage
}

const CENTER = 80
const RADIUS = 62

/** Polar stereographic-like linear zenith projection: elevation 90° at centre, 0° on rim. */
function projectPoint(azimuthDeg: number, elevationDeg: number): { x: number; y: number } {
  const r = RADIUS * (1 - Math.max(0, Math.min(90, elevationDeg)) / 90)
  // North = up (-y), East = left on sky-dome chart OR right? Standard azimuth radar (N up, E right)
  // makes compass headings immediately match the text arrow (N -> E -> S -> W).
  const rad = (azimuthDeg * Math.PI) / 180
  return {
    x: CENTER + r * Math.sin(rad),
    y: CENTER - r * Math.cos(rad),
  }
}

export default function PassSkyPlot({ elements, observer, pass, language }: PassSkyPlotProps) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)

  const track = useMemo(
    () => samplePassSkyTrack(elements, observer, pass, 10),
    [elements, observer, pass],
  )

  const fullPath = track
    .map((sample, index) => {
      const p = projectPoint(sample.azimuthDeg, sample.elevationDeg)
      return `${index === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`
    })
    .join(' ')

  const visibleSamples = track.filter((sample) => sample.visible)
  const visiblePath = visibleSamples
    .map((sample, index) => {
      const p = projectPoint(sample.azimuthDeg, sample.elevationDeg)
      return `${index === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`
    })
    .join(' ')

  const risePt = projectPoint(pass.rise.azimuthDeg, pass.rise.elevationDeg)
  const peakPt = projectPoint(pass.culmination.azimuthDeg, pass.culmination.elevationDeg)
  const setPt = projectPoint(pass.set.azimuthDeg, pass.set.elevationDeg)
  const cardinals = language === 'tr' ? ['K', 'D', 'G', 'B'] : ['N', 'E', 'S', 'W']

  return (
    <div
      className="mt-2 rounded-lg border border-sky-300/15 bg-black/35 p-2"
      aria-label={t(`${pass.name} kutupsal gökyüzü haritası`, `${pass.name} polar sky plot`)}
    >
      <div className="flex items-center gap-3">
        <svg viewBox="0 0 160 160" className="h-[116px] w-[116px] shrink-0" role="img" aria-hidden="true">
          {/* Horizon (0°), 30°, and 60° elevation rings */}
          <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="rgba(7,15,28,0.85)" stroke="rgba(148,163,184,0.28)" strokeWidth="1" />
          <circle cx={CENTER} cy={CENTER} r={RADIUS * (2 / 3)} fill="none" stroke="rgba(148,163,184,0.16)" strokeDasharray="2 2" strokeWidth="0.8" />
          <circle cx={CENTER} cy={CENTER} r={RADIUS / 3} fill="none" stroke="rgba(148,163,184,0.16)" strokeDasharray="2 2" strokeWidth="0.8" />
          {/* N-S and E-W crosshairs */}
          <line x1={CENTER} y1={CENTER - RADIUS} x2={CENTER} y2={CENTER + RADIUS} stroke="rgba(148,163,184,0.14)" strokeWidth="0.8" />
          <line x1={CENTER - RADIUS} y1={CENTER} x2={CENTER + RADIUS} y2={CENTER} stroke="rgba(148,163,184,0.14)" strokeWidth="0.8" />

          {/* Cardinal labels */}
          <text x={CENTER} y={12} textAnchor="middle" fill="#7dd3fc" fontSize="9" fontFamily="monospace">{cardinals[0]}</text>
          <text x={151} y={CENTER + 3} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">{cardinals[1]}</text>
          <text x={CENTER} y={155} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">{cardinals[2]}</text>
          <text x={9} y={CENTER + 3} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="monospace">{cardinals[3]}</text>

          {/* Elevation ring ticks */}
          <text x={CENTER + 3} y={CENTER - RADIUS * (2 / 3) + 8} fill="rgba(148,163,184,0.55)" fontSize="7" fontFamily="monospace">30°</text>
          <text x={CENTER + 3} y={CENTER - RADIUS / 3 + 8} fill="rgba(148,163,184,0.55)" fontSize="7" fontFamily="monospace">60°</text>

          {/* Full pass path (dim dashed) and visible sunlit arc (bright cyan) */}
          {fullPath && (
            <path d={fullPath} fill="none" stroke="rgba(148,163,184,0.45)" strokeWidth="1.4" strokeDasharray="3 2" />
          )}
          {visiblePath && (
            <path d={visiblePath} fill="none" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" />
          )}

          {/* Rise (emerald), Culmination (amber), Set (slate) */}
          <circle cx={risePt.x} cy={risePt.y} r="3" fill="#34d399" />
          <circle cx={peakPt.x} cy={peakPt.y} r="3.6" fill="#fbbf24" stroke="#082f49" strokeWidth="1" />
          <circle cx={setPt.x} cy={setPt.y} r="2.8" fill="#94a3b8" />
        </svg>

        <dl className="min-w-0 flex-1 space-y-1 font-mono text-[8px]">
          <div>
            <dt className="text-emerald-300/80">{t('Doğuş', 'Rise')}</dt>
            <dd className="text-slate-200">
              {Math.round(pass.rise.azimuthDeg)}° ({compassPoint(pass.rise.azimuthDeg, language)}) · {Math.round(pass.rise.elevationDeg)}°
            </dd>
          </div>
          <div>
            <dt className="text-amber-300/90">{t('Tepe noktası', 'Culmination')}</dt>
            <dd className="text-slate-100">
              {Math.round(pass.culmination.elevationDeg)}° · {compassPoint(pass.culmination.azimuthDeg, language)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">{t('Batış', 'Set')}</dt>
            <dd className="text-slate-200">
              {Math.round(pass.set.azimuthDeg)}° ({compassPoint(pass.set.azimuthDeg, language)})
            </dd>
          </div>
          <p className="pt-0.5 text-[7.5px] leading-snug text-slate-500">
            {t('Mavi yay güneş ışığında görünür bölümü, merkez 90° başucunu gösterir.', 'Blue arc shows the sunlit visible span; centre is 90° zenith.')}
          </p>
        </dl>
      </div>
    </div>
  )
}
