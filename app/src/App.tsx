import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import LandingPage from './pages/LandingPage'
import { parseDeepLink } from './lib/deep-link'
import { buildObservatoryUrl, shouldSkipLanding } from './lib/landing-route'
import type { UiLanguage } from './lib/ui-language'

const loadHome = () => import('./pages/Home')
const Home = lazy(loadHome)

// Start fetching the observatory chunk immediately on deep links / #observatory
// so it downloads in parallel with initial React hydration instead of waiting
// for the first render pass.
if (
  typeof window !== 'undefined' &&
  shouldSkipLanding(window.location.search, window.location.hash)
) {
  void loadHome()
}

export default function App() {
  const [view, setView] = useState<'landing' | 'observatory'>(() =>
    shouldSkipLanding(window.location.search, window.location.hash) ? 'observatory' : 'landing',
  )
  const [language, setLanguage] = useState<UiLanguage>(
    () => parseDeepLink(window.location.search).lang ?? 'tr',
  )

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  useEffect(() => {
    const syncFromLocation = () => {
      setView(
        shouldSkipLanding(window.location.search, window.location.hash)
          ? 'observatory'
          : 'landing',
      )
      const urlLang = parseDeepLink(window.location.search).lang
      if (urlLang) setLanguage(urlLang)
    }
    window.addEventListener('popstate', syncFromLocation)
    window.addEventListener('hashchange', syncFromLocation)
    return () => {
      window.removeEventListener('popstate', syncFromLocation)
      window.removeEventListener('hashchange', syncFromLocation)
    }
  }, [])

  const handleToggleLanguage = useCallback(() => {
    setLanguage((prev) => (prev === 'tr' ? 'en' : 'tr'))
  }, [])

  const handlePrefetchObservatory = useCallback(() => {
    void loadHome()
  }, [])

  const handleEnterObservatory = useCallback(() => {
    void loadHome()
    const nextUrl = buildObservatoryUrl(window.location.href, language)
    window.history.pushState(null, '', nextUrl)
    setView('observatory')
  }, [language])

  if (view === 'landing') {
    return (
      <LandingPage
        language={language}
        onToggleLanguage={handleToggleLanguage}
        onEnter={handleEnterObservatory}
        onPrefetch={handlePrefetchObservatory}
      />
    )
  }

  return (
    <Suspense fallback={<div className="h-[100svh] w-full bg-black" aria-busy="true" />}>
      <Home initialLanguage={language} />
    </Suspense>
  )
}
