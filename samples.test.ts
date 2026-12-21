import { expect, test } from 'vitest'
import type { VehicleKind } from './audio.js'
import { engineMix, seamless, tyreMix } from './samples.js'

test('engine loops crossfade from idle to cruise and never stretch past 0.6–1.8x', () => {
  for (const v of ['coupe', 'w124', 'trike', 'bus', 'skidoo', 'lynx'] as VehicleKind[]) {
    const idle = engineMix(v, .158, false), high = engineMix(v, 1, true)
    expect(idle.idle).toBeCloseTo(1, 5)
    expect(idle.idleRate).toBeCloseTo(1, 1)
    expect(high.cruise).toBeGreaterThan(.95)
    let last = -1
    for (let r = .1; r <= 1; r += .05) {
      const m = engineMix(v, r, false)
      expect(m.cruise).toBeGreaterThanOrEqual(last)
      last = m.cruise
      for (const rate of [m.idleRate, m.cruiseRate]) expect(rate >= .6 && rate <= 1.8).toBe(true)
      expect(m.idle ** 2 + m.cruise ** 2).toBeCloseTo(1, 5)
    }
  }
  expect(engineMix('coupe', Number.NaN, false).idleRate).toBeGreaterThanOrEqual(.6)
})

test('tyre layers follow season and cover, silent at a standstill', () => {
  expect(tyreMix('ice', true, 20).layer).toBe('ice')
  expect(tyreMix('grass', true, 20).layer).toBe('snow')
  expect(tyreMix('road', true, 20).layer).toBe('studs')
  expect(tyreMix('road', false, 20).layer).toBe('summer')
  expect(tyreMix('road', true, 0).level).toBe(0)
  expect(tyreMix('road', true, 30).level).toBeGreaterThan(tyreMix('road', true, 10).level)
})

test('seamless trims padding, levels takes and wraps without a jump', () => {
  const take = (n: number, hz: number, amp: number) => {
    const c = new Float32Array(n + 200)
    for (let i = 0; i < n; i++) c[100 + i] = amp * Math.cos(i * hz)
    return [c, c.slice()]
  }
  const [left] = seamless([take(4000, .05, .5), take(3000, .031, .02)], 100)
  expect(left.length).toBe(4000 + 3000 - 200)
  const rms = Math.sqrt(left.reduce((s, v) => s + v * v, 0) / left.length)
  expect(rms).toBeCloseTo(.1, 1)
  // Every step, the wrap included, stays within what the sines themselves move per sample.
  let jump = 0
  for (let i = 0; i < left.length; i++) jump = Math.max(jump, Math.abs(left[(i + 1) % left.length] - left[i]))
  expect(jump).toBeLessThan(.15 * .05)
})
