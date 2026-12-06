import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  JUPITER_MAIN_RING_INNER,
  JUPITER_MAIN_RING_OUTER,
  JUPITER_RING_DUST_COUNT,
  JUPITER_RING_INNER_RATIO,
  JUPITER_RING_OUTER_RATIO,
  JUPITER_RING_ROCK_COUNT,
  buildJupiterRingDustBuffers,
  buildJupiterRingRockSamples,
  jupiterRingDensity,
} from '../src/lib/jupiter-ring.ts'

const JUPITER_RADIUS = 10.97

test('jupiter ring rocks are deterministic and stay within PDS ring bounds', () => {
  const first = buildJupiterRingRockSamples(JUPITER_RADIUS)
  const second = buildJupiterRingRockSamples(JUPITER_RADIUS)

  assert.equal(first.length, JUPITER_RING_ROCK_COUNT)
  assert.deepEqual(first, second)

  const minR = JUPITER_RING_INNER_RATIO * JUPITER_RADIUS
  const maxR = JUPITER_RING_OUTER_RATIO * JUPITER_RADIUS
  for (const rock of first) {
    assert.ok(rock.radius >= minR - 1e-6 && rock.radius <= maxR + 1e-6, `Rock radius ${rock.radius} out of bounds`)
    assert.ok(Number.isFinite(rock.size) && rock.size > 0)
    assert.ok(Number.isFinite(rock.zOffset))
    for (const ch of rock.color) {
      assert.ok(ch >= 0 && ch <= 1)
    }
  }
})

test('jupiter ring dust buffers are deterministic and main ring density peaks over gossamer bands', () => {
  const first = buildJupiterRingDustBuffers(JUPITER_RADIUS)
  const second = buildJupiterRingDustBuffers(JUPITER_RADIUS)

  assert.equal(first.orbit.length, JUPITER_RING_DUST_COUNT * 4)
  assert.equal(first.tones.length, JUPITER_RING_DUST_COUNT)
  assert.deepEqual(first.orbit, second.orbit)
  assert.deepEqual(first.tones, second.tones)

  const mainMid = (JUPITER_MAIN_RING_INNER + JUPITER_MAIN_RING_OUTER) / 2
  assert.ok(jupiterRingDensity(mainMid) > jupiterRingDensity(1.55))
  assert.ok(jupiterRingDensity(mainMid) > jupiterRingDensity(2.2))
  assert.ok(jupiterRingDensity(mainMid) > jupiterRingDensity(2.85))
  assert.equal(jupiterRingDensity(1.1), 0)
  assert.equal(jupiterRingDensity(3.5), 0)
})

test('jupiter ring module stays deterministic without Math.random', () => {
  const source = readFileSync('src/lib/jupiter-ring.ts', 'utf8')
  assert.doesNotMatch(source, /Math\.random\(/)
})
