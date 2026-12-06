import { parseDeepLink } from './deep-link.ts'
import type { UiLanguage } from './ui-language.ts'

export const OBSERVATORY_HASH = '#observatory'

export function shouldSkipLanding(search: string, hash: string): boolean {
  if (hash.trim().toLowerCase() === OBSERVATORY_HASH) return true

  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`)
  if (params.get('view')?.trim().toLowerCase() === 'observatory') return true

  const deepLink = parseDeepLink(search)
  return (
    deepLink.body !== undefined ||
    deepLink.sat !== undefined ||
    deepLink.timeMs !== undefined ||
    deepLink.speed !== undefined ||
    deepLink.theme !== undefined ||
    deepLink.layers.length > 0
  )
}

export function buildObservatoryUrl(currentHref: string, language: UiLanguage): string {
  const url = new URL(currentHref, 'https://astrobender.kutluhangil.dev')
  if (language === 'en') {
    url.searchParams.set('lang', 'en')
  } else if (url.searchParams.get('lang') === 'en') {
    url.searchParams.delete('lang')
  }
  url.hash = OBSERVATORY_HASH
  return `${url.pathname}${url.search}${url.hash}`
}
