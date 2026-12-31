import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useDialogFocus } from '@/hooks/useDialogFocus'
import { CELESTIAL_FACTS } from '@/lib/celestial-facts'
import type { CelestialBodyId } from '@/lib/planets'
import {
  TELESCOPE_OPTICS_SOURCE_URL,
  TELESCOPE_PRESETS,
  computeEyepieceObservation,
  formatAngularSize,
  isTelescopeTargetSupported,
  type TelescopePresetId,
} from '@/lib/telescope-optics'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface TelescopeEyepieceModalProps {
  initialBodyId: CelestialBodyId
  simTimeMs: number
  onClose: () => void
  language?: UiLanguage
}

const TARGET_CHOICES: readonly CelestialBodyId[] = [
  'moon',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'mercury',
  'sun',
]

const BODY_PALETTE: Record<string, { base: string; band1: string; band2: string }> = {
  sun: { base: '#fff9f0', band1: '#fff1db', band2: '#fde2b8' },
  mercury: { base: '#9e9b95', band1: '#7d7a74', band2: '#b6b3ad' },
  venus: { base: '#f3e7c9', band1: '#e6d3aa', band2: '#faf3e1' },
  moon: { base: '#d2d4d6', band1: '#8e9296', band2: '#e4e6e8' },
  mars: { base: '#d67448', band1: '#a44b2b', band2: '#e8a27c' },
  jupiter: { base: '#dfc7a5', band1: '#b57b52', band2: '#f0e2ca' },
  saturn: { base: '#e4cfa3', band1: '#c5ab7a', band2: '#f1e4c4' },
  uranus: { base: '#8fd8e3', band1: '#70becb', band2: '#b4ebf2' },
  neptune: { base: '#4a7be0', band1: '#355fb8', band2: '#759ef0' },
  pluto: { base: '#b9a696', band1: '#8d7b6c', band2: '#d5c6b8' },
}

function defaultPresetForBody(bodyId: CelestialBodyId): TelescopePresetId {
  if (bodyId === 'moon' || bodyId === 'sun') return 'refractor-90'
  return 'dobsonian-200'
}

export default function TelescopeEyepieceModal({
  initialBodyId,
  simTimeMs,
  onClose,
  language = 'tr',
}: TelescopeEyepieceModalProps) {
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)
  const titleId = useId()
  const dialogRef = useDialogFocus(onClose)

  const initialTarget: CelestialBodyId = isTelescopeTargetSupported(initialBodyId)
    ? initialBodyId
    : 'saturn'

  const [targetId, setTargetId] = useState<CelestialBodyId>(initialTarget)
  const [presetId, setPresetId] = useState<TelescopePresetId>(() =>
    defaultPresetForBody(initialTarget),
  )
  const [seeingArcsec, setSeeingArcsec] = useState<number>(1.2)
  const [barlow, setBarlow] = useState<number>(1)
  const [showMoonLabels, setShowMoonLabels] = useState<boolean>(true)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const preset = useMemo(
    () => TELESCOPE_PRESETS.find((p) => p.id === presetId) ?? TELESCOPE_PRESETS[3],
    [presetId],
  )

  const observation = useMemo(
    () => computeEyepieceObservation(targetId, simTimeMs),
    [targetId, simTimeMs],
  )

  const effectiveFovArcsec = preset.trueFovArcsec / barlow

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const size = 340
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    ctx.save()
    ctx.scale(dpr, dpr)

    const cx = size * 0.5
    const cy = size * 0.5
    const eyepieceR = size * 0.44

    // Outer baffle dark frame
    ctx.fillStyle = '#03050a'
    ctx.fillRect(0, 0, size, size)

    // Clip inside circular eyepiece field stop
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, eyepieceR, 0, Math.PI * 2)
    ctx.clip()

    // Sky background inside eyepiece
    const bgGrad = ctx.createRadialGradient(cx, cy, eyepieceR * 0.1, cx, cy, eyepieceR)
    bgGrad.addColorStop(0, preset.spaceBased ? '#02040a' : '#060c18')
    bgGrad.addColorStop(1, '#010205')
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, size, size)

    // Deterministic background field stars
    for (let i = 0; i < 42; i++) {
      const h1 = Math.sin(i * 127.1 + targetId.length * 31.7) * 43758.5453
      const h2 = Math.sin(i * 269.5 + 17.3) * 43758.5453
      const h3 = Math.sin(i * 419.2 + 9.1) * 43758.5453
      const fx = (h1 - Math.floor(h1)) * size
      const fy = (h2 - Math.floor(h2)) * size
      const br = 0.2 + (h3 - Math.floor(h3)) * 0.55
      ctx.fillStyle = `rgba(215, 228, 255, ${br.toFixed(2)})`
      ctx.fillRect(fx, fy, 1.1, 1.1)
    }

    const pxPerArcsec = (eyepieceR * 2) / effectiveFovArcsec
    const discRadiusPx = (observation.angularDiameterArcsec * 0.5) * pxPerArcsec
    const drawR = Math.max(1.6, discRadiusPx)

    // Effective PSF blur from diffraction + atmospheric seeing (zero for Hubble)
    const effectiveSeeing = preset.spaceBased ? 0 : seeingArcsec
    const psfArcsec = Math.hypot(preset.dawesLimitArcsec, effectiveSeeing)
    const blurPx = Math.min(5.5, Math.max(0, psfArcsec * pxPerArcsec * 0.28))

    const palette = BODY_PALETTE[observation.bodyId] ?? BODY_PALETTE.saturn
    const oblateness =
      observation.bodyId === 'saturn' ? 0.902 : observation.bodyId === 'jupiter' ? 0.935 : 1.0

    // Helper to draw Saturn rings (front or back half)
    const drawSaturnRings = (half: 'back' | 'front') => {
      if (observation.bodyId !== 'saturn' || drawR < 2.2) return
      const tiltDeg = observation.saturnRingTiltDeg ?? 14
      const sinB = Math.max(0.055, Math.abs(Math.sin((tiltDeg * Math.PI) / 180)))
      const ringBands = [
        { inner: 1.24, outer: 1.52, color: 'rgba(182, 165, 134, 0.32)' }, // C ring
        { inner: 1.525, outer: 1.95, color: 'rgba(235, 218, 182, 0.88)' }, // B ring
        { inner: 2.025, outer: 2.27, color: 'rgba(216, 199, 166, 0.68)' }, // A ring
      ]
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(-0.18)
      for (const band of ringBands) {
        const mid = (band.inner + band.outer) * 0.5 * drawR
        const width = Math.max(0.8, (band.outer - band.inner) * drawR)
        ctx.strokeStyle = band.color
        ctx.lineWidth = width
        ctx.beginPath()
        ctx.ellipse(
          0,
          0,
          mid,
          mid * sinB,
          0,
          half === 'back' ? Math.PI : 0,
          half === 'back' ? Math.PI * 2 : Math.PI,
        )
        ctx.stroke()
      }
      ctx.restore()
    }

    // Apply optical PSF blur to target + rings + moons
    ctx.save()
    if (blurPx > 0.25) {
      ctx.filter = `blur(${blurPx.toFixed(2)}px)`
    }

    // 1) Saturn back ring half
    drawSaturnRings('back')

    // 2) Target planet / Moon / Sun disc
    if (drawR <= 2.4) {
      // Unresolved star-like Airy point
      const glow = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, 8)
      glow.addColorStop(0, '#ffffff')
      glow.addColorStop(0.35, palette.base)
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(cx, cy, 8, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.save()
      ctx.translate(cx, cy)
      if (observation.bodyId === 'saturn') ctx.rotate(-0.18)
      ctx.scale(1, oblateness)

      // Clip to planetary disc
      ctx.beginPath()
      ctx.arc(0, 0, drawR, 0, Math.PI * 2)
      ctx.clip()

      // Base illuminated globe with subtle limb darkening
      const discGrad = ctx.createRadialGradient(-drawR * 0.22, -drawR * 0.18, drawR * 0.1, 0, 0, drawR)
      discGrad.addColorStop(0, palette.band2)
      discGrad.addColorStop(0.65, palette.base)
      discGrad.addColorStop(1, palette.band1)
      ctx.fillStyle = discGrad
      ctx.fillRect(-drawR, -drawR, drawR * 2, drawR * 2)

      // Body-specific telescopic markings
      if (observation.bodyId === 'jupiter' || observation.bodyId === 'saturn') {
        const bands =
          observation.bodyId === 'jupiter'
            ? [
                [-0.55, 0.14, 'rgba(155, 102, 68, 0.45)'],
                [-0.24, 0.16, 'rgba(168, 96, 58, 0.55)'],
                [0.2, 0.15, 'rgba(160, 92, 56, 0.52)'],
                [0.52, 0.12, 'rgba(136, 98, 72, 0.40)'],
              ]
            : [
                [-0.38, 0.14, 'rgba(176, 148, 102, 0.32)'],
                [0.18, 0.16, 'rgba(182, 152, 104, 0.28)'],
              ]
        for (const [yFrac, hFrac, fill] of bands as [number, number, string][]) {
          ctx.fillStyle = fill
          ctx.fillRect(-drawR, yFrac * drawR, drawR * 2, hFrac * drawR)
        }
        if (observation.bodyId === 'jupiter' && drawR > 10) {
          // Great Red Spot
          ctx.fillStyle = 'rgba(198, 86, 52, 0.78)'
          ctx.beginPath()
          ctx.ellipse(drawR * 0.26, drawR * 0.28, drawR * 0.19, drawR * 0.11, 0, 0, Math.PI * 2)
          ctx.fill()
        }
      } else if (observation.bodyId === 'mars' && drawR > 6) {
        // Polar ice cap + dark Syrtis albedo patch
        ctx.fillStyle = 'rgba(248, 250, 252, 0.85)'
        ctx.beginPath()
        ctx.ellipse(0, -drawR * 0.86, drawR * 0.36, drawR * 0.16, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(92, 42, 24, 0.38)'
        ctx.beginPath()
        ctx.ellipse(-drawR * 0.18, drawR * 0.12, drawR * 0.34, drawR * 0.22, -0.3, 0, Math.PI * 2)
        ctx.fill()
      } else if (observation.bodyId === 'moon' && drawR > 8) {
        // Major lunar maria silhouettes
        const maria: [number, number, number, number][] = [
          [-0.28, -0.22, 0.28, 0.22],
          [0.24, -0.18, 0.24, 0.18],
          [0.14, 0.12, 0.2, 0.14],
          [-0.36, 0.16, 0.18, 0.16],
        ]
        ctx.fillStyle = 'rgba(72, 76, 84, 0.42)'
        for (const [mx, my, rx, ry] of maria) {
          ctx.beginPath()
          ctx.ellipse(mx * drawR, my * drawR, rx * drawR, ry * drawR, 0.2, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Physical phase terminator shadow (Mercury, Venus, Moon, Mars)
      if (observation.bodyId !== 'sun' && observation.phaseFraction < 0.992) {
        const f = observation.phaseFraction
        // Terminator ellipse semi-minor axis: cos(phaseAngle) = 2*f - 1
        const termX = (2 * f - 1) * drawR
        ctx.fillStyle = 'rgba(2, 4, 9, 0.92)'
        ctx.beginPath()
        // Dark hemisphere on the left (-X)
        ctx.arc(0, 0, drawR + 1, Math.PI * 0.5, Math.PI * 1.5, false)
        if (termX >= 0) {
          // Gibbous: subtract illuminated sliver bulging left
          ctx.ellipse(0, 0, termX, drawR + 1, 0, Math.PI * 1.5, Math.PI * 0.5, true)
        } else {
          // Crescent: extend shadow ellipse toward right
          ctx.ellipse(0, 0, -termX, drawR + 1, 0, Math.PI * 1.5, Math.PI * 0.5, false)
        }
        ctx.closePath()
        ctx.fill()
      }

      ctx.restore()
    }

    // 3) Saturn front ring half
    drawSaturnRings('front')

    // 4) Jupiter's 4 Galilean moons at true sky-plane arcsec offsets
    if (observation.bodyId === 'jupiter') {
      for (const moon of observation.galileanMoons) {
        if (moon.behindPlanet) continue
        const mx = cx + moon.xArcsec * pxPerArcsec
        const my = cy - moon.yArcsec * pxPerArcsec
        const distFromCenter = Math.hypot(mx - cx, my - cy)
        if (distFromCenter > eyepieceR - 4) continue
        ctx.fillStyle = '#fff9e6'
        ctx.beginPath()
        ctx.arc(mx, my, Math.max(1.8, Math.min(3.2, pxPerArcsec * 0.9)), 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.restore() // end PSF blur

    // Crisp Galilean moon labels (outside PSF filter)
    if (observation.bodyId === 'jupiter' && showMoonLabels) {
      ctx.font = '9.5px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillStyle = 'rgba(186, 230, 253, 0.85)'
      for (const moon of observation.galileanMoons) {
        if (moon.behindPlanet) continue
        const mx = cx + moon.xArcsec * pxPerArcsec
        const my = cy - moon.yArcsec * pxPerArcsec
        if (Math.hypot(mx - cx, my - cy) > eyepieceR - 14) continue
        ctx.fillText(moon.label[0], mx + 5, my - 5)
      }
    }

    // Subtle crosshair ticks at eyepiece edge
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(cx - eyepieceR, cy)
    ctx.lineTo(cx - eyepieceR + 12, cy)
    ctx.moveTo(cx + eyepieceR - 12, cy)
    ctx.lineTo(cx + eyepieceR, cy)
    ctx.moveTo(cx, cy - eyepieceR)
    ctx.lineTo(cx, cy - eyepieceR + 12)
    ctx.moveTo(cx, cy + eyepieceR - 12)
    ctx.lineTo(cx, cy + eyepieceR)
    ctx.stroke()

    ctx.restore() // end eyepiece circular clip

    // Eyepiece metal bezel ring
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(cx, cy, eyepieceR, 0, Math.PI * 2)
    ctx.stroke()

    // Angular scale bar at bottom
    const barArcsecCandidates = [5, 10, 20, 30, 60, 120, 300, 600, 1800, 3600]
    const targetBarArcsec = effectiveFovArcsec * 0.22
    const barArcsec =
      barArcsecCandidates.find((v) => v >= targetBarArcsec) ??
      barArcsecCandidates[barArcsecCandidates.length - 1]
    const barPx = Math.min(110, Math.max(24, barArcsec * pxPerArcsec))
    const barX = 16
    const barY = size - 16
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.85)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(barX, barY)
    ctx.lineTo(barX + barPx, barY)
    ctx.moveTo(barX, barY - 3)
    ctx.lineTo(barX, barY + 3)
    ctx.moveTo(barX + barPx, barY - 3)
    ctx.lineTo(barX + barPx, barY + 3)
    ctx.stroke()
    ctx.fillStyle = 'rgba(186, 230, 253, 0.9)'
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.fillText(formatAngularSize(barArcsec), barX, barY - 6)

    // TFOV readout at top-right
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(148, 163, 184, 0.8)'
    ctx.fillText(`FOV ${formatAngularSize(effectiveFovArcsec)}`, size - 14, 18)

    ctx.restore()
  }, [barlow, effectiveFovArcsec, observation, preset, seeingArcsec, showMoonLabels, targetId])

  const targetName = (id: CelestialBodyId) => {
    const f = CELESTIAL_FACTS[id]
    return f ? (language === 'tr' ? f.nameTr : f.name) : id
  }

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
        className="flex max-h-[90vh] w-full max-w-[780px] flex-col overflow-hidden rounded-2xl border border-cyan-400/25 bg-[#070c15]/96 shadow-[0_0_50px_rgba(34,211,238,0.15)]"
      >
        <header className="flex items-start justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <div className="font-mono text-[9px] uppercase tracking-[0.24em] text-cyan-300/75">
              {t('Gerçek Açısal Çap · Optik Oküler Simülatörü', 'True Angular Diameter · Optical Eyepiece Simulator')}
            </div>
            <h2 id={titleId} className="mt-0.5 font-mono text-base font-bold tracking-[0.08em] text-cyan-100">
              🔭 {t('TELESKOP & DÜRBÜN OKÜLERİ', 'TELESCOPE & BINOCULAR EYEPIECE')} — {targetName(observation.bodyId)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Teleskop okülerini kapat', 'Close telescope eyepiece')}
            className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-xs text-slate-300 hover:bg-white/10"
          >
            ✕
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-[340px_1fr]">
          {/* Left: Circular eyepiece view */}
          <div className="flex flex-col items-center">
            <canvas
              ref={canvasRef}
              className="h-[340px] w-[340px] max-w-full rounded-xl border border-white/10 bg-[#03050a]"
            />
            {observation.bodyId === 'sun' && (
              <p className="mt-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[9px] text-amber-200">
                {t(
                  '⚠️ Gerçek hayatta ISO 12312-2 onaylı güneş filtresi olmadan Güneş’e asla teleskop veya dürbünle bakmayın.',
                  '⚠️ Never look at the Sun through real optics without a certified ISO 12312-2 solar filter.',
                )}
              </p>
            )}
          </div>

          {/* Right: Optics controls & real ephemeris telemetry */}
          <div className="flex flex-col gap-3">
            {/* Target selector */}
            <div>
              <div className="mb-1 font-mono text-[8.5px] uppercase tracking-[0.18em] text-slate-400">
                {t('Hedef Gök Cismi', 'Target Body')}
              </div>
              <div className="flex flex-wrap gap-1">
                {TARGET_CHOICES.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setTargetId(id)
                      setPresetId(defaultPresetForBody(id))
                      setBarlow(1)
                    }}
                    className={`rounded-md border px-2 py-1 font-mono text-[9.5px] transition-colors ${
                      observation.bodyId === id
                        ? 'border-cyan-400/60 bg-cyan-400/20 font-semibold text-cyan-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {targetName(id)}
                  </button>
                ))}
              </div>
            </div>

            {/* Instrument selector */}
            <div>
              <div className="mb-1 font-mono text-[8.5px] uppercase tracking-[0.18em] text-slate-400">
                {t('Optik Alet', 'Optical Instrument')}
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {TELESCOPE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPresetId(p.id)
                      setBarlow(1)
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-left font-mono text-[9.5px] transition-colors ${
                      preset.id === p.id
                        ? 'border-cyan-400/60 bg-cyan-400/18 text-cyan-100 font-semibold'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div>{language === 'tr' ? p.nameTr : p.nameEn}</div>
                    <div className="text-[8px] text-slate-400">
                      D={p.apertureMm} mm · Dawes {p.dawesLimitArcsec}″
                    </div>
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">
                {language === 'tr' ? preset.noteTr : preset.noteEn}
              </p>
            </div>

            {/* Barlow zoom & atmospheric seeing */}
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
              <label className="font-mono text-[9px] text-slate-300">
                <span className="flex justify-between">
                  <span>{t('Oküler / Barlow', 'Eyepiece / Barlow')}</span>
                  <span className="text-cyan-200">{barlow.toFixed(1)}×</span>
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={3}
                  step={0.5}
                  value={barlow}
                  onChange={(e) => setBarlow(Number(e.currentTarget.value))}
                  className="mt-1 w-full accent-cyan-400"
                />
              </label>
              <label className="font-mono text-[9px] text-slate-300">
                <span className="flex justify-between">
                  <span>{t('Atmosferik Görüş', 'Atm. Seeing')}</span>
                  <span className="text-cyan-200">
                    {preset.spaceBased ? t('0″ (Uzay)', '0″ (Space)') : `${seeingArcsec.toFixed(1)}″`}
                  </span>
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={3.5}
                  step={0.1}
                  disabled={preset.spaceBased}
                  value={seeingArcsec}
                  onChange={(e) => setSeeingArcsec(Number(e.currentTarget.value))}
                  className="mt-1 w-full accent-cyan-400 disabled:opacity-40"
                />
              </label>
            </div>

            {/* Real ephemeris metrics */}
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[9.5px]">
              <div className="rounded-lg border border-white/8 bg-black/35 px-2.5 py-1.5">
                <div className="text-[7.5px] uppercase text-slate-500">{t('Gerçek Açısal Çap', 'Angular Diameter')}</div>
                <div className="mt-0.5 text-sm font-bold text-cyan-100">
                  {formatAngularSize(observation.angularDiameterArcsec)}
                </div>
              </div>
              <div className="rounded-lg border border-white/8 bg-black/35 px-2.5 py-1.5">
                <div className="text-[7.5px] uppercase text-slate-500">{t('Aydınlanma / Kadir', 'Phase / Magnitude')}</div>
                <div className="mt-0.5 text-sm font-bold text-amber-100">
                  {Math.round(observation.phaseFraction * 100)}% · {observation.magnitude.toFixed(1)} mag
                </div>
              </div>
              <div className="rounded-lg border border-white/8 bg-black/35 px-2.5 py-1.5">
                <div className="text-[7.5px] uppercase text-slate-500">{t("Dünya'dan Uzaklık", 'Distance from Earth')}</div>
                <div className="mt-0.5 text-slate-200">
                  {observation.distanceAu < 0.02
                    ? `${Math.round(observation.distanceKm).toLocaleString()} km`
                    : `${observation.distanceAu.toFixed(3)} AU`}
                </div>
              </div>
              <div className="rounded-lg border border-white/8 bg-black/35 px-2.5 py-1.5">
                <div className="text-[7.5px] uppercase text-slate-500">
                  {observation.saturnRingTiltDeg !== null
                    ? t('Halka Eğimi (B)', 'Ring Tilt (B)')
                    : t('Etkin Büyütme', 'Effective Power')}
                </div>
                <div className="mt-0.5 text-slate-200">
                  {observation.saturnRingTiltDeg !== null
                    ? `${observation.saturnRingTiltDeg >= 0 ? '+' : ''}${observation.saturnRingTiltDeg.toFixed(1)}°`
                    : `${Math.round(preset.magnification * barlow)}×`}
                </div>
              </div>
            </div>

            {observation.bodyId === 'jupiter' && (
              <div className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-1.5 font-mono text-[9px] text-slate-300">
                <span>
                  {t('Galilei Uyduları:', 'Galilean Moons:')}{' '}
                  {observation.galileanMoons
                    .map((m) => `${m.label[0]}=${m.xArcsec >= 0 ? '+' : ''}${Math.round(m.xArcsec)}″`)
                    .join(' · ')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowMoonLabels((v) => !v)}
                  className="ml-2 shrink-0 rounded border border-white/15 px-1.5 py-0.5 text-[8px] text-cyan-200"
                >
                  {showMoonLabels ? t('Etiketleri Gizle', 'Hide Labels') : t('Etiketleri Göster', 'Show Labels')}
                </button>
              </div>
            )}

            <div className="mt-auto flex items-center justify-between border-t border-white/5 pt-2 font-mono text-[8px] text-slate-500">
              <span>{t('Anlık efemeris: astronomy-engine / JPL Horizons', 'Live ephemeris: astronomy-engine / JPL Horizons')}</span>
              <a href={TELESCOPE_OPTICS_SOURCE_URL} target="_blank" rel="noreferrer" className="text-cyan-300/80 hover:text-cyan-200">
                JPL Horizons ↗
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
