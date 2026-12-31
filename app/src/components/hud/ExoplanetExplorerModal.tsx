import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useDialogFocus } from '@/hooks/useDialogFocus'
import {
  EXOPLANET_SOURCE_URL,
  NEARBY_EXOPLANET_SYSTEMS,
  type ExoplanetSpec,
  type NearbyExoplanetSystem,
} from '@/lib/exoplanet-systems'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface ExoplanetExplorerModalProps {
  initialSystemId?: string
  onClose: () => void
  onAimSky: (system: NearbyExoplanetSystem) => void
  language?: UiLanguage
}

const MERCURY_ORBIT_AU = 0.3871

function hzBadge(status: ExoplanetSpec['hzStatus'], t: (tr: string, en: string) => string) {
  switch (status) {
    case 'conservative-hz':
      return {
        label: t('Yaşanabilir Kuşak', 'Habitable Zone'),
        cls: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
      }
    case 'inner-edge':
      return {
        label: t('İç Sınır', 'Inner Edge'),
        cls: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
      }
    case 'outer-edge':
      return {
        label: t('Dış Sınır', 'Outer Edge'),
        cls: 'border-sky-400/45 bg-sky-500/15 text-sky-200',
      }
    case 'too-hot':
      return {
        label: t('Çok Sıcak', 'Too Hot'),
        cls: 'border-orange-400/35 bg-orange-500/10 text-orange-200',
      }
    default:
      return {
        label: t('Soğuk / Buzlu', 'Cold / Icy'),
        cls: 'border-slate-400/35 bg-slate-500/10 text-slate-300',
      }
  }
}

export default function ExoplanetExplorerModal({
  initialSystemId = 'trappist-1',
  onClose,
  onAimSky,
  language = 'tr',
}: ExoplanetExplorerModalProps) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const titleId = useId()
  const dialogRef = useDialogFocus(onClose)
  const [selectedId, setSelectedId] = useState(initialSystemId)
  const [selectedPlanetId, setSelectedPlanetId] = useState<string | null>(null)
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1)
  const [showMercuryScale, setShowMercuryScale] = useState<boolean>(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const system = useMemo(
    () =>
      NEARBY_EXOPLANET_SYSTEMS.find((item) => item.id === selectedId) ??
      NEARBY_EXOPLANET_SYSTEMS[0],
    [selectedId],
  )

  const activePlanet = useMemo(() => {
    if (system.planets.length === 0) return null
    return (
      system.planets.find((planet) => planet.id === selectedPlanetId) ??
      system.planets.find((planet) => planet.hzStatus === 'conservative-hz') ??
      system.planets[0]
    )
  }, [selectedPlanetId, system])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let simDays = 0
    let lastTs = performance.now()
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const draw = (now: number) => {
      const dtS = Math.min(0.08, Math.max(0, (now - lastTs) / 1000))
      lastTs = now

      const minPeriod = system.planets.length > 0
        ? Math.min(...system.planets.map((p) => p.periodDays))
        : 10
      // Scale simulation days/s so the innermost planet completes an orbit cleanly.
      const baseDaysPerSec = Math.max(0.35, minPeriod / 5.5)
      if (!reducedMotion && speedMultiplier > 0) {
        simDays += dtS * baseDaysPerSec * speedMultiplier
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = canvas.getBoundingClientRect()
      const width = Math.max(240, Math.round(rect.width))
      const height = Math.max(220, Math.round(rect.height))
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr)
        canvas.height = Math.round(height * dpr)
      }

      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.fillStyle = '#050810'
      ctx.fillRect(0, 0, width, height)

      const cx = width * 0.5
      const cy = height * 0.5
      const maxDrawableR = Math.min(width, height) * 0.43

      const maxPlanetAu = system.planets.reduce(
        (acc, planet) => Math.max(acc, planet.semiMajorAxisAu),
        0.06,
      )
      const hzOuterAu = system.habitableZoneAu ? system.habitableZoneAu[1] : 0
      const referenceMaxAu = showMercuryScale && maxPlanetAu < MERCURY_ORBIT_AU * 0.7
        ? MERCURY_ORBIT_AU * 1.08
        : Math.max(maxPlanetAu, hzOuterAu) * 1.18

      const auToPx = (au: number) => (au / referenceMaxAu) * maxDrawableR

      // Subtle polar grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)'
      ctx.lineWidth = 1
      for (let ring = 1; ring <= 4; ring++) {
        ctx.beginPath()
        ctx.arc(cx, cy, (maxDrawableR * ring) / 4, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Habitable zone annulus
      if (system.habitableZoneAu) {
        const innerR = Math.max(10, auToPx(system.habitableZoneAu[0]))
        const outerR = Math.min(maxDrawableR * 1.05, auToPx(system.habitableZoneAu[1]))
        if (outerR > innerR + 1) {
          const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR)
          grad.addColorStop(0, 'rgba(52, 211, 153, 0.04)')
          grad.addColorStop(0.5, 'rgba(52, 211, 153, 0.19)')
          grad.addColorStop(1, 'rgba(56, 189, 248, 0.04)')
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.arc(cx, cy, outerR, 0, Math.PI * 2)
          ctx.arc(cx, cy, innerR, 0, Math.PI * 2, true)
          ctx.fill()
        }
      }

      // Optional Mercury orbit comparison ring for ultra-compact systems like TRAPPIST-1
      if (showMercuryScale && maxPlanetAu < MERCURY_ORBIT_AU * 0.7) {
        const mercR = auToPx(MERCURY_ORBIT_AU)
        ctx.save()
        ctx.setLineDash([4, 4])
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.arc(cx, cy, mercR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
        ctx.fillStyle = 'rgba(253, 230, 138, 0.85)'
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
        ctx.fillText(
          pickLanguage(language, 'Merkür yörüngesi (0.387 AU)', 'Mercury orbit (0.387 au)'),
          cx - mercR + 8,
          cy - mercR + 14,
        )
      }

      // Host star glow
      const starGlow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 24)
      starGlow.addColorStop(0, '#ffffff')
      starGlow.addColorStop(0.28, system.starColorHex)
      starGlow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = starGlow
      ctx.beginPath()
      ctx.arc(cx, cy, 24, 0, Math.PI * 2)
      ctx.fill()

      // Planets & orbits
      system.planets.forEach((planet, idx) => {
        const orbitR = Math.max(16 + idx * 6, auToPx(planet.semiMajorAxisAu))
        const isSelected = activePlanet?.id === planet.id

        ctx.strokeStyle = isSelected
          ? 'rgba(103, 232, 249, 0.55)'
          : 'rgba(255, 255, 255, 0.14)'
        ctx.lineWidth = isSelected ? 1.4 : 0.9
        ctx.beginPath()
        ctx.arc(cx, cy, orbitR, 0, Math.PI * 2)
        ctx.stroke()

        const phase0 = idx * 1.17
        const angle = phase0 + (simDays / planet.periodDays) * Math.PI * 2
        const px = cx + Math.cos(angle) * orbitR
        const py = cy + Math.sin(angle) * orbitR
        const dotR = Math.max(3.2, Math.min(8.5, 2.8 + Math.log2(planet.radiusEarth + 1) * 2.1))

        if (isSelected) {
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(px, py, dotR + 4.5, 0, Math.PI * 2)
          ctx.stroke()
        }

        ctx.fillStyle = planet.colorHex
        ctx.beginPath()
        ctx.arc(px, py, dotR, 0, Math.PI * 2)
        ctx.fill()

        const shortTag = planet.name.split(' ').slice(-1)[0]
        ctx.fillStyle = isSelected ? '#e0f2fe' : 'rgba(226, 232, 240, 0.78)'
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
        ctx.fillText(shortTag, px + dotR + 4, py + 3)
      })

      // Scale legend in bottom-left
      ctx.fillStyle = 'rgba(148, 163, 184, 0.75)'
      ctx.font = '9.5px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillText(
        `${system.spectralType} · ${system.starTempK.toLocaleString()} K · ${system.distanceLy.toFixed(2)} ${pickLanguage(language, 'ışık yılı', 'ly')}`,
        10,
        height - 10,
      )
      if (system.habitableZoneAu) {
        ctx.fillStyle = 'rgba(110, 231, 183, 0.85)'
        ctx.fillText(
          `${pickLanguage(language, 'Yaşanabilir kuşak', 'Habitable zone')}: ${system.habitableZoneAu[0]}–${system.habitableZoneAu[1]} AU`,
          10,
          16,
        )
      }

      ctx.restore()
      rafId = requestAnimationFrame(draw)
    }

    rafId = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafId)
  }, [activePlanet, language, showMercuryScale, speedMultiplier, system])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-[920px] flex-col overflow-hidden rounded-2xl border border-cyan-400/25 bg-[#080d16]/96 shadow-[0_0_50px_rgba(34,211,238,0.14)]"
      >
        <header className="flex items-start justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.26em] text-cyan-300/75">
              {t('NASA Exoplanet Archive · Gaia DR3', 'NASA Exoplanet Archive · Gaia DR3')}
            </div>
            <h2 id={titleId} className="mt-0.5 font-mono text-base font-bold tracking-[0.08em] text-cyan-100">
              {t('YAKIN YILDIZLAR & ÖTEGEZEGEN SİSTEMLERİ', 'NEARBY STARS & EXOPLANET SYSTEMS')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Ötegezegen penceresini kapat', 'Close exoplanet explorer')}
            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-xs text-slate-300 hover:bg-white/10"
          >
            ✕
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[270px_1fr]">
          {/* System selector sidebar */}
          <aside className="border-b border-white/10 p-3 md:border-b-0 md:border-r md:overflow-y-auto">
            <div className="space-y-1.5">
              {NEARBY_EXOPLANET_SYSTEMS.map((item) => {
                const active = item.id === system.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id)
                      setSelectedPlanetId(null)
                    }}
                    className={`w-full rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-cyan-400/55 bg-cyan-400/15 text-cyan-50'
                        : 'border-white/7 bg-white/[0.03] text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ background: item.starColorHex, boxShadow: `0 0 6px ${item.starColorHex}` }}
                        />
                        {language === 'tr' ? item.nameTr : item.name}
                      </span>
                      <span className="font-mono text-[9px] text-slate-400">
                        {item.distanceLy.toFixed(1)} ly
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[8.5px] text-slate-400">
                      <span>{item.spectralType}</span>
                      <span>
                        {item.planets.length > 0
                          ? `${item.planets.length} ${t('gezegen', 'planets')}`
                          : t('yakın yıldız', 'nearby star')}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </aside>

          {/* Main orbital simulator & physical profile */}
          <div className="flex flex-col gap-3 p-4 md:overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-mono text-sm font-bold text-white">
                  {language === 'tr' ? system.nameTr : system.name}
                </h3>
                <p className="font-mono text-[9px] text-slate-400">
                  J2000 RA {system.raDeg.toFixed(2)}° · Dec {system.decDeg >= 0 ? '+' : ''}
                  {system.decDeg.toFixed(2)}° · {system.constellation}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onAimSky(system)}
                  className="rounded-lg border border-cyan-400/50 bg-cyan-400/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-100 hover:bg-cyan-400/25"
                >
                  🔭 {t('3B Gökkürede Yönel', 'Aim 3D Sky Camera')}
                </button>
                <a
                  href={system.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:bg-white/10"
                >
                  NASA Archive ↗
                </a>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              {language === 'tr' ? system.summaryTr : system.summaryEn}
            </p>

            {/* Interactive 2D orbital canvas */}
            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#050810]">
              <canvas ref={canvasRef} className="h-[250px] w-full block" />
              <div className="absolute right-2.5 top-2.5 flex gap-1">
                {([
                  [0, '⏸'],
                  [1, '1×'],
                  [5, '5×'],
                ] as const).map(([spd, lbl]) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setSpeedMultiplier(spd)}
                    className={`rounded border px-2 py-0.5 font-mono text-[9px] ${
                      speedMultiplier === spd
                        ? 'border-cyan-400/60 bg-cyan-400/20 text-cyan-100'
                        : 'border-white/10 bg-black/60 text-slate-400 hover:text-white'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
                {system.planets.length > 0 &&
                  Math.max(...system.planets.map((p) => p.semiMajorAxisAu)) < MERCURY_ORBIT_AU * 0.7 && (
                    <button
                      type="button"
                      onClick={() => setShowMercuryScale((v) => !v)}
                      className={`rounded border px-2 py-0.5 font-mono text-[9px] ${
                        showMercuryScale
                          ? 'border-amber-400/60 bg-amber-400/20 text-amber-100'
                          : 'border-white/10 bg-black/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      {t('Merkür Ölçeği', 'Mercury Scale')}
                    </button>
                  )}
              </div>
            </div>

            {/* Planet pills & details */}
            {system.planets.length > 0 ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {system.planets.map((planet) => {
                    const selected = activePlanet?.id === planet.id
                    return (
                      <button
                        key={planet.id}
                        type="button"
                        onClick={() => setSelectedPlanetId(planet.id)}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] transition-colors ${
                          selected
                            ? 'border-cyan-400/60 bg-cyan-400/20 text-cyan-100 font-semibold'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                        }`}
                      >
                        <span
                          className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle"
                          style={{ background: planet.colorHex }}
                        />
                        {planet.name}
                      </button>
                    )
                  })}
                </div>

                {activePlanet && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-white">
                        {activePlanet.name}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[9px] ${
                          hzBadge(activePlanet.hzStatus, t).cls
                        }`}
                      >
                        {hzBadge(activePlanet.hzStatus, t).label}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                      {language === 'tr' ? activePlanet.noteTr : activePlanet.noteEn}
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[9.5px] text-slate-300 sm:grid-cols-4">
                      <div className="rounded-lg bg-black/30 px-2 py-1">
                        <div className="text-[8px] text-slate-500">{t('Yörünge Süresi', 'Period')}</div>
                        <div>{activePlanet.periodDays.toFixed(2)} {t('gün', 'd')}</div>
                      </div>
                      <div className="rounded-lg bg-black/30 px-2 py-1">
                        <div className="text-[8px] text-slate-500">{t('Yarı Büyük Eksen', 'Semi-major')}</div>
                        <div>{activePlanet.semiMajorAxisAu.toFixed(4)} AU</div>
                      </div>
                      <div className="rounded-lg bg-black/30 px-2 py-1">
                        <div className="text-[8px] text-slate-500">{t('Yarıçap', 'Radius')}</div>
                        <div>{activePlanet.radiusEarth.toFixed(2)} R⊕</div>
                      </div>
                      <div className="rounded-lg bg-black/30 px-2 py-1">
                        <div className="text-[8px] text-slate-500">{t('Denge Sıcaklığı', 'Eq. Temp')}</div>
                        <div>{activePlanet.eqTempK} K ({activePlanet.eqTempK - 273}°C)</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 font-mono text-[10px] text-slate-400">
                {t(
                  'Bu yakın yıldız sisteminde doğrulanmış bir ötegezegen henüz bulunmuyor; gökküredeki gerçek J2000 konumunu 3B kamerayla inceleyebilirsiniz.',
                  'No confirmed exoplanet has been validated in this nearby system yet; use the sky camera to inspect its exact J2000 position.',
                )}
              </div>
            )}

            <div className="flex items-center justify-between border-t border-white/5 pt-2 font-mono text-[8.5px] text-slate-500">
              <span>{t('Kaynak: NASA Exoplanet Archive & Agol et al. (2021)', 'Source: NASA Exoplanet Archive & Agol et al. (2021)')}</span>
              <a href={EXOPLANET_SOURCE_URL} target="_blank" rel="noreferrer" className="text-cyan-300/80 hover:text-cyan-200">
                exoplanetarchive.ipac.caltech.edu ↗
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
