import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDeepLinkSearch,
  parseDeepLink,
} from '../src/lib/deep-link.ts'

test('deep link parser extracts valid body, UTC time, speed, satellite, layers, language, and theme', () => {
  const parsed = parseDeepLink(
    '?body=saturn&t=2027-08-02T10:07:00Z&speed=60&sat=25544&layers=comets,lagrange,transfer,comets&lang=en&theme=light',
  )
  assert.equal(parsed.body, 'saturn')
  assert.equal(parsed.timeMs, Date.parse('2027-08-02T10:07:00Z'))
  assert.equal(parsed.speed, 60)
  assert.equal(parsed.sat, 25544)
  assert.deepEqual(parsed.layers, ['comets', 'lagrange', 'transfer'])
  assert.equal(parsed.lang, 'en')
  assert.equal(parsed.theme, 'light')
})

test('deep link parser ignores unknown or malformed query values safely', () => {
  const parsed = parseDeepLink(
    '?body=nibiru&t=not-a-date&speed=999&sat=-5&layers=unknown,orbits,bogus&lang=de&theme=neon',
  )
  assert.equal(parsed.body, undefined)
  assert.equal(parsed.timeMs, undefined)
  assert.equal(parsed.speed, undefined)
  assert.equal(parsed.sat, undefined)
  assert.deepEqual(parsed.layers, ['orbits'])
  assert.equal(parsed.lang, undefined)
  assert.equal(parsed.theme, undefined)
})

test('deep link serializer omits defaults and round-trips cleanly', () => {
  assert.equal(
    buildDeepLinkSearch({ body: 'earth', speed: 1, sat: null, layers: [], lang: 'tr', theme: 'dark' }),
    '',
  )

  const timeMs = Date.parse('2030-06-01T06:28:00Z')
  const search = buildDeepLinkSearch({
    body: 'mars',
    timeMs,
    speed: 240,
    sat: 48274,
    layers: ['orbits', 'transfer', 'orbits'],
    lang: 'en',
    theme: 'light',
  })
  const parsed = parseDeepLink(search)
  assert.equal(parsed.body, 'mars')
  assert.equal(parsed.timeMs, timeMs)
  assert.equal(parsed.speed, 240)
  assert.equal(parsed.sat, 48274)
  assert.deepEqual(parsed.layers, ['orbits', 'transfer'])
  assert.equal(parsed.lang, 'en')
  assert.equal(parsed.theme, 'light')
})
