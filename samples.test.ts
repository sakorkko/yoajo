import { expect, test } from 'vitest'
import { seamless, skidMix } from './samples.js'

test('seamless trims padding, levels the take and wraps without a jump', () => {
  const take = (n: number, hz: number, amp: number) => {
    const c = new Float32Array(n + 200)
    for (let i = 0; i < n; i++) c[100 + i] = amp * Math.cos(i * hz)
    return [c, c.slice()]
  }
  const [left] = seamless(take(4000, .05, .5), 100)
  expect(left.length).toBe(4000 - 100)
  const rms = Math.sqrt(left.reduce((s, v) => s + v * v, 0) / left.length)
  expect(rms).toBeCloseTo(.1, 1)
  // Every step, the wrap included, stays within what the sine itself moves per sample, up to √2 louder mid-crossfade.
  let jump = 0
  for (let i = 0; i < left.length; i++) jump = Math.max(jump, Math.abs(left[(i + 1) % left.length] - left[i]))
  expect(jump).toBeLessThan(.2 * .05)
})

test('tyres skid by surface, only past ordinary cornering or on the handbrake', () => {
  expect(skidMix('road', false, .19, 20, false).skid).toBe(0)
  expect(skidMix('road', false, -.4, 20, false)).toEqual({ sound: 'skid-corner', skid: expect.closeTo(.667, 2) })
  expect(skidMix('road', false, 0, 20, true).skid).toBeGreaterThan(.4)
  expect(skidMix('road', false, .6, 0, true).skid).toBe(0)
  expect(skidMix('ice', true, .4, 20, false).skid).toBe(0)
  expect(skidMix('ice', true, .5, 20, false).sound).toBe('skid-ice')
  expect(skidMix('grass', true, .5, 20, false).sound).toBe('skid-snow')
  expect(skidMix('grass', false, .5, 20, true).skid).toBe(0)
  // Turning tightly at walking pace or in reverse.
  expect(skidMix('road', false, .3, 3, false).skid).toBe(0)
  expect(skidMix('road', false, .3, -6, false).skid).toBe(0)
})
