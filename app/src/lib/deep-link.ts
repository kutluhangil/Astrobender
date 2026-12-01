import { getAllBodyIds, type CelestialBodyId } from './planets.ts'
import type { UiLanguage } from './ui-language.ts'

export const DEEP_LINK_LAYER_IDS = [
  'orbits',
  'probes',
  'constellations',
  'asteroids',
  'comets',
  'lagrange',
  'earth',
  'small-bodies',
  'nasa',
  'skywatch',
  'timeline',
  'transfer',
] as const

export type DeepLinkLayerId = (typeof DEEP_LINK_LAYER_IDS)[number]

export const DEEP_LINK_SPEEDS = [-240, -60, -10, 1, 10, 60, 240] as const

export interface DeepLinkState {
  body?: CelestialBodyId
  timeMs?: number
  speed?: number
  sat?: number
  layers: DeepLinkLayerId[]
  lang?: UiLanguage
  theme?: 'dark' | 'light'
}

const VALID_BODIES = new Set<string>(getAllBodyIds())
const VALID_LAYERS = new Set<string>(DEEP_LINK_LAYER_IDS)
const VALID_SPEEDS = new Set<number>(DEEP_LINK_SPEEDS)

export function parseDeepLink(search: string): DeepLinkState {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`)
  const state: DeepLinkState = { layers: [] }

  const body = params.get('body')?.trim().toLowerCase()
  if (body && VALID_BODIES.has(body)) {
    state.body = body as CelestialBodyId
  }

  const timeRaw = params.get('t')?.trim()
  if (timeRaw) {
    const parsed = Date.parse(timeRaw)
    if (Number.isFinite(parsed)) state.timeMs = parsed
  }

  const speedRaw = params.get('speed')
  if (speedRaw !== null && /^-?\d+$/.test(speedRaw.trim())) {
    const speed = Number(speedRaw.trim())
    if (VALID_SPEEDS.has(speed)) state.speed = speed
  }

  const satRaw = params.get('sat')
  if (satRaw !== null && /^\d+$/.test(satRaw.trim())) {
    const norad = Number(satRaw.trim())
    if (norad > 0) state.sat = norad
  }

  const layersRaw = params.get('layers')
  if (layersRaw) {
    const unique = new Set<DeepLinkLayerId>()
    for (const token of layersRaw.split(',')) {
      const normalized = token.trim().toLowerCase()
      if (VALID_LAYERS.has(normalized)) unique.add(normalized as DeepLinkLayerId)
    }
    state.layers = [...unique]
  }

  const lang = params.get('lang')?.trim().toLowerCase()
  if (lang === 'tr' || lang === 'en') state.lang = lang

  const theme = params.get('theme')?.trim().toLowerCase()
  if (theme === 'dark' || theme === 'light') state.theme = theme

  return state
}

export interface SerializeDeepLinkInput {
  body: CelestialBodyId
  timeMs?: number
  speed?: number
  sat?: number | null
  layers?: readonly DeepLinkLayerId[]
  lang?: UiLanguage
  theme?: 'dark' | 'light'
}

/** Builds a clean shareable query string omitting default values to keep links short. */
export function buildDeepLinkSearch(input: SerializeDeepLinkInput): string {
  const params = new URLSearchParams()
  if (input.body !== 'earth') params.set('body', input.body)
  if (input.timeMs !== undefined && Number.isFinite(input.timeMs)) {
    params.set('t', new Date(input.timeMs).toISOString().replace(/\.\d{3}Z$/, 'Z'))
  }
  if (input.speed !== undefined && input.speed !== 1 && VALID_SPEEDS.has(input.speed)) {
    params.set('speed', String(input.speed))
  }
  if (input.sat !== undefined && input.sat !== null && Number.isInteger(input.sat) && input.sat > 0) {
    params.set('sat', String(input.sat))
  }
  if (input.layers && input.layers.length > 0) {
    const filtered = [...new Set(input.layers.filter((id) => VALID_LAYERS.has(id)))]
    if (filtered.length > 0) params.set('layers', filtered.join(','))
  }
  if (input.lang === 'en') params.set('lang', 'en')
  if (input.theme === 'light') params.set('theme', 'light')
  const query = params.toString()
  return query ? `?${query}` : ''
}
