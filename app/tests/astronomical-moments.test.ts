import assert from 'node:assert/strict'
import test from 'node:test'
import { ASTRONOMICAL_MOMENTS } from '../src/lib/astronomical-moments.ts'

test('curated astronomical moments carry valid timestamps, unique ids, and primary sources', () => {
  assert.ok(ASTRONOMICAL_MOMENTS.length >= 8)
  const seen = new Set<string>()
  for (const moment of ASTRONOMICAL_MOMENTS) {
    assert.ok(!seen.has(moment.id), `Duplicate moment id: ${moment.id}`)
    seen.add(moment.id)
    assert.ok(Number.isFinite(moment.timestampMs))
    assert.ok(moment.recommendedSpeed >= 1)
    assert.ok(moment.sourceUrl.startsWith('https://'))
    assert.ok(moment.titleTr.length > 5 && moment.titleEn.length > 5)
  }
  assert.ok(seen.has('apophis-2029'))
  assert.ok(seen.has('eclipse-2027-08-02'))
  assert.ok(seen.has('voyager-grand-tour-1977'))
})
