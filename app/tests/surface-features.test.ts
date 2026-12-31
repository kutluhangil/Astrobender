import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SURFACE_FEATURES,
  getSurfaceFeaturesForBody,
  surfaceFeatureKindLabel,
} from '../src/lib/surface-features.ts'

test('IAU surface features cover Moon, Mars, Mercury, Venus, and Titan with valid coordinates', () => {
  assert.ok(SURFACE_FEATURES.length >= 40)
  const ids = new Set<string>()
  for (const f of SURFACE_FEATURES) {
    assert.ok(!ids.has(f.id), `Duplicate surface feature id ${f.id}`)
    ids.add(f.id)
    assert.ok(f.lat >= -90 && f.lat <= 90, `${f.id} latitude out of range`)
    assert.ok(f.lon >= -180 && f.lon <= 180, `${f.id} longitude out of range`)
    assert.ok(f.diameterKm > 0)
    assert.ok(surfaceFeatureKindLabel(f.kind, 'tr').length > 0)
    assert.ok(surfaceFeatureKindLabel(f.kind, 'en').length > 0)
  }

  assert.ok(getSurfaceFeaturesForBody('moon').some((f) => f.name.includes('Tycho')))
  assert.ok(getSurfaceFeaturesForBody('mars').some((f) => f.name.includes('Olympus Mons')))
  assert.ok(getSurfaceFeaturesForBody('mars').some((f) => f.name.includes('Valles Marineris')))
  assert.ok(getSurfaceFeaturesForBody('mercury').some((f) => f.name.includes('Caloris')))
  assert.ok(getSurfaceFeaturesForBody('venus').some((f) => f.name.includes('Maxwell')))
  assert.ok(getSurfaceFeaturesForBody('titan').some((f) => f.name.includes('Kraken Mare')))
})
