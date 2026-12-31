import { useCallback, useEffect, useRef, useState } from 'react'
import AsteroidBeltPlanet, { type BeltPlanetParams } from '@/components/ui/asteroid-belt-planet'
import { pickLanguage, type UiLanguage } from '@/lib/ui-language'

interface LandingPageProps {
  language: UiLanguage
  onToggleLanguage: () => void
  onEnter: () => void
  onPrefetch?: () => void
}

const LANDING_PLANET_PARAMS: Partial<BeltPlanetParams> = {
  ink: '#f2f0ea',
  background: '#000000',
  center: [0.66, 0.47],
  size: 0.94,
  stipple: 'dither',
  levels: 4,
  stars: 1.4,
}

const EXIT_DURATION_MS = 320

export default function LandingPage({
  language,
  onToggleLanguage,
  onEnter,
  onPrefetch,
}: LandingPageProps) {
  const [entering, setEntering] = useState(false)
  const timerRef = useRef<number | null>(null)
  const t = (tr: string, en: string) => pickLanguage(language, tr, en)

  const handleEnter = useCallback(() => {
    if (entering) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      onEnter()
      return
    }
    setEntering(true)
    timerRef.current = window.setTimeout(() => {
      onEnter()
    }, EXIT_DURATION_MS)
  }, [entering, onEnter])

  useEffect(() => {
    if (!onPrefetch) return
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => onPrefetch(), { timeout: 2200 })
      return () => win.cancelIdleCallback?.(idleId)
    }
    const timeoutId = window.setTimeout(() => onPrefetch(), 1400)
    return () => window.clearTimeout(timeoutId)
  }, [onPrefetch])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.metaKey || event.ctrlKey || event.altKey) return
      const active = document.activeElement
      if (
        active instanceof HTMLElement &&
        active.closest('button, a, input, textarea, select, [role="button"]')
      ) {
        return
      }
      event.preventDefault()
      handleEnter()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleEnter])

  return (
    <main
      className={`relative h-[100svh] w-full overflow-hidden bg-black text-[#f2f0ea] transition-all duration-300 ${
        entering ? 'scale-[1.01] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      <AsteroidBeltPlanet
        height="100svh"
        interactive
        shatter
        reform={9000}
        params={LANDING_PLANET_PARAMS}
        aria-label={t(
          'Astrobender etkileşimli 3B kraterli gezegen ve asteroit kuşağı sahnesi',
          'Astrobender interactive 3D cratered planet and asteroid belt scene',
        )}
      >
        {/* Top bar */}
        <header className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-5 sm:p-8">
          <div className="font-mono text-[11px] uppercase tracking-[0.28em] text-[#f2f0ea]/75">
            ASTROBENDER // SOL-03
          </div>
          <div className="pointer-events-auto flex items-center gap-3">
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.22em] text-[#f2f0ea]/45 sm:inline">
              {t('Sürükle · Taş fırlat', 'Drag · Throw rocks')}
            </span>
            <button
              type="button"
              onClick={onToggleLanguage}
              className="rounded-full border border-[#f2f0ea]/20 bg-black/60 px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f2f0ea]/85 backdrop-blur-md transition-colors hover:border-[#f2f0ea]/55 hover:text-[#f2f0ea] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2f0ea]"
              aria-label={
                language === 'tr' ? 'Arayüzü İngilizce yap' : 'Switch interface to Turkish'
              }
            >
              {language === 'tr' ? 'TR / EN' : 'EN / TR'}
            </button>
          </div>
        </header>

        {/* Bottom-left hero block */}
        <div className="pointer-events-none absolute bottom-0 left-0 max-w-2xl p-6 sm:p-10 lg:p-12">
          <p
            data-shatter
            className="w-fit font-mono text-[11px] uppercase tracking-[0.3em] text-[#f2f0ea]/55"
          >
            {t(
              'ASTROBENDER · 3B GÜNEŞ SİSTEMİ GÖZLEMEVİ',
              'ASTROBENDER · 3D SOLAR SYSTEM OBSERVATORY',
            )}
          </p>
          <h1
            data-shatter
            className="mt-3 w-fit max-w-[16ch] font-mono text-3xl font-light leading-[1.08] tracking-tight text-[#f2f0ea] sm:text-5xl lg:text-[3.5rem]"
          >
            {t(
              'Kendi yörüngesi olan bir gözlemevi.',
              'An observatory with its own gravity.',
            )}
          </h1>
          <p
            data-shatter
            className="mt-4 max-w-[44ch] font-mono text-xs leading-relaxed text-[#f2f0ea]/65 sm:text-[13px]"
          >
            {t(
              'Canlı CelesTrak uydu yörüngeleri, JPL gezegen efemerisleri ve 8.404 kataloglu yıldızla gerçek zamanlı Güneş Sistemi.',
              'Real-time Solar System driven by live CelesTrak satellite orbits, JPL planetary ephemerides, and 8,404 catalogued stars.',
            )}
          </p>

          <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={handleEnter}
              onPointerEnter={onPrefetch}
              onFocus={onPrefetch}
              disabled={entering}
              className="group inline-flex items-center gap-3 rounded-full border border-[#f2f0ea]/45 bg-[#f2f0ea]/[0.08] px-6 py-3 font-mono text-xs font-medium uppercase tracking-[0.22em] text-[#f2f0ea] backdrop-blur-md transition-all duration-300 hover:border-[#f2f0ea] hover:bg-[#f2f0ea] hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2f0ea] disabled:opacity-60"
            >
              <span>{t('Gözlemevine Gir', 'Enter Observatory')}</span>
              <kbd className="rounded border border-current/30 px-1.5 py-0.5 text-[9px] tracking-[0.14em] opacity-70">
                ENTER
              </kbd>
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5"
              >
                <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.22em] text-[#f2f0ea]/40">
            {t(
              'JPL EFEMERİS · CELESTRAK GP/OMM · 8.404 YILDIZ',
              'JPL EPHEMERIS · CELESTRAK GP/OMM · 8,404 STARS',
            )}
          </p>
        </div>
      </AsteroidBeltPlanet>
    </main>
  )
}
