import assert from 'node:assert/strict'
import test from 'node:test'
import { buildObservatoryUrl, shouldSkipLanding } from '../src/lib/landing-route.ts'

test('landing gate shows landing on root and language-only queries', () => {
  assert.equal(shouldSkipLanding('', ''), false)
  assert.equal(shouldSkipLanding('?lang=tr', ''), false)
  assert.equal(shouldSkipLanding('?lang=en', ''), false)
})

test('landing gate skips directly to observatory on observatory hash, view param, or deep links', () => {
  assert.equal(shouldSkipLanding('', '#observatory'), true)
  assert.equal(shouldSkipLanding('?view=observatory', ''), true)
  assert.equal(shouldSkipLanding('?body=mars', ''), true)
  assert.equal(shouldSkipLanding('?sat=25544', ''), true)
  assert.equal(shouldSkipLanding('?layers=transfer', ''), true)
  assert.equal(shouldSkipLanding('?theme=light', ''), true)
  assert.equal(shouldSkipLanding('?speed=60', ''), true)
  assert.equal(shouldSkipLanding('?t=2026-08-12T12:00:00Z', ''), true)
})

test('buildObservatoryUrl preserves chosen language and attaches observatory hash', () => {
  assert.equal(
    buildObservatoryUrl('https://astrobender.kutluhangil.dev/', 'tr'),
    '/#observatory',
  )
  assert.equal(
    buildObservatoryUrl('https://astrobender.kutluhangil.dev/', 'en'),
    '/?lang=en#observatory',
  )
  assert.equal(
    buildObservatoryUrl('https://astrobender.kutluhangil.dev/?lang=en', 'tr'),
    '/#observatory',
  )
})
