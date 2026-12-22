import { expect, test } from 'vitest'
import { firings } from './firings.js'
import { flutter, sigh, surfaceMix, weatherMix } from './audio.js'

test('rolling has at most one texture over it, and every surface its own', () => {
  const textures = (...args: Parameters<typeof surfaceMix>) => { const { studs, crunch } = surfaceMix(...args); return [studs > 0, crunch > 0] }
  expect(textures('road', false, 20)).toEqual([false, false])
  expect(textures('road', true, 20)).toEqual([true, false])
  expect(textures('ice', true, 20)).toEqual([true, false])
  expect(textures('snow', true, 20)).toEqual([false, true])
})

test('weatherMix drives blizzard wind and fog low-pass without affecting summer', () => {
  expect(weatherMix(.4, .0046, true)).toEqual({ wind: 0, fog: 0 })
  expect(weatherMix(4.2, .0115, false)).toEqual({ wind: 0, fog: 0 })
  const blizzard = weatherMix(4.2, .0115, true)
  const fog = weatherMix(.4, .0135, true)
  expect(blizzard.wind).toBeCloseTo(1, 5)
  expect(fog.wind).toBe(0)
  expect(fog.fog).toBeCloseTo(1, 5)
  expect(fog.fog).toBeGreaterThan(blizzard.fog)
})

test('firings cuts a recording at every knock and lines up six that match', () => {
  const rate = 48000, every = 1600, take = new Float32Array(rate * 3)
  // Knocks that ring for a few milliseconds, every third one at another pitch.
  for (let k = 0; k * every < take.length; k++) for (let i = 0; i < 900 && k * every + i < take.length; i++) {
    take[k * every + i] = Math.exp(-i / 200) * Math.sin(i * (k % 3 ? .3 : .47))
  }
  const { starts, lengths, six } = firings(take, rate, 30)
  expect(starts.length).toBeGreaterThan(80)
  for (const length of lengths) expect(Math.abs(length - every)).toBeLessThan(30)
  expect(six.length).toBe(6)
  for (const start of six) expect(Math.abs((start - six[0] + every / 2) % every - every / 2)).toBeLessThan(12)
  expect(new Set(six.map(start => Math.round((start + 192) / every) % 3 > 0)).size).toBe(1)
})

test('a shut throttle flutters slower and softer, longer after more boost, and briefly on an upshift', () => {
  const beats = flutter(1, false), gaps = beats.slice(1).map(({ at }, i) => at - beats[i].at)
  expect(beats.length).toBeGreaterThan(5)
  gaps.slice(2).forEach((gap, i) => expect(gap).toBeGreaterThan(gaps[i + 1]))
  beats.slice(1).forEach(({ at, level }, i) => {
    expect(level).toBeLessThan(beats[i].level)
    expect(at).toBeGreaterThan(beats[i].at + beats[i].hold)
  })
  expect(flutter(.4, false).length).toBeLessThan(beats.length)
  expect(flutter(1, true).length).toBe(2)
})

test('a sigh is one breath, longer on a lift than on an upshift', () => {
  const [lift] = sigh(1, false), [shift] = sigh(1, true)
  expect(lift.hold + lift.fade).toBeGreaterThan(3 * (shift.hold + shift.fade))
})
