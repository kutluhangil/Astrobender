import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import {
  LIGHT_PULSE_PRESETS,
  SPEED_OF_LIGHT_KM_S,
  computeLightTravelMetrics,
  createLightPulseRuntime,
} from '../src/lib/light-pulse.ts'

test('Earth-Moon and Sun-Earth light travel times match physical speed of light', () => {
  const epoch = Date.UTC(2026, 6, 1, 12, 0, 0)
  const earthMoon = computeLightTravelMetrics('earth', 'moon', epoch)
  assert.ok(
    earthMoon.lightSeconds > 1.15 && earthMoon.lightSeconds < 1.4,
    `Earth-Moon light time should be ~1.28 s, got ${earthMoon.lightSeconds.toFixed(3)} s`,
  )

  const sunEarth = computeLightTravelMetrics('sun', 'earth', epoch)
  assert.ok(
    sunEarth.lightSeconds > 485 && sunEarth.lightSeconds < 515,
    `Sun-Earth light time should be ~499 s, got ${sunEarth.lightSeconds.toFixed(1)} s`,
  )

  const voyager = computeLightTravelMetrics('earth', 'voyager1', epoch)
  assert.ok(
    voyager.lightSeconds > 75_000,
    `Earth-Voyager 1 light time should exceed 21 h, got ${(voyager.lightSeconds / 3600).toFixed(2)} h`,
  )
  assert.equal(SPEED_OF_LIGHT_KM_S, 299_792.458)
  assert.ok(LIGHT_PULSE_PRESETS.length >= 5)
})

test('createLightPulseRuntime propagates photon pulse cleanly from 0 to arrival', () => {
  const runtime = createLightPulseRuntime()
  const epoch = Date.UTC(2026, 6, 1, 12, 0, 0)
  const init = runtime.start('earth', 'moon', epoch, 1)
  assert.equal(init.progress, 0)
  assert.equal(runtime.group.visible, true)

  const resolve = (id: string, out: THREE.Vector3) => {
    if (id === 'earth') out.set(0, 0, 0)
    else out.set(60, 0, 0)
    return true
  }

  const mid = runtime.update(0.6, resolve)
  assert.ok(mid && mid.progress > 0.3 && mid.progress < 0.7)
  assert.equal(mid.arrived, false)

  const done = runtime.update(2.0, resolve)
  assert.ok(done && done.progress === 1 && done.arrived)

  runtime.stop()
  assert.equal(runtime.group.visible, false)
  assert.equal(runtime.getState(), null)
})
