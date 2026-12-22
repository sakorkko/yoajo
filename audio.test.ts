import { expect, test } from 'vitest'
import { firings } from './firings.js'
import { engineParams, surfaceMix, weatherMix, type VehicleKind } from './audio.js'

const vehicles: VehicleKind[] = ['coupe', 'w124', 'trike', 'bus', 'heli', 'skidoo', 'lynx']

test('engineParams stays finite and rises with rpm for every vehicle', () => {
  for (const v of vehicles) {
    const idle = engineParams(v, .16, false)
    const high = engineParams(v, .95, true)
    for (const value of Object.values({ ...idle, ...high })) {
      if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true)
    }
    if (v !== 'heli') expect(high.fireHz).toBeGreaterThan(idle.fireHz)
    expect(engineParams(v, Number.NaN, true).fireHz).toBeGreaterThan(0)
  }
})

test('each ground vehicle has distinct firing pitch and character', () => {
  const coupe = engineParams('coupe', .7, true)
  const w124 = engineParams('w124', .7, true)
  const trike = engineParams('trike', .7, true)
  const bus = engineParams('bus', .7, true)
  const skidoo = engineParams('skidoo', .7, true)
  const lynx = engineParams('lynx', .7, true)

  expect(coupe.fireHz).toBeGreaterThan(w124.fireHz)
  expect(coupe.crankHz).toBeCloseTo(coupe.fireHz / 3, 5)
  expect(coupe.clatter).toBe(0)
  expect(coupe.blowoff).toBe(true)

  expect(w124.blowoff).toBe(false)

  expect(trike.crankHz).toBeCloseTo(trike.fireHz * 2, 5)
  expect(trike.clatter).toBeGreaterThan(0)
  expect(trike.turboScale).toBe(0)

  expect(bus.fireHz).toBeLessThan(w124.fireHz)
  expect(bus.blowoff).toBe(false)

  expect(skidoo.fireHz).toBeGreaterThan(lynx.fireHz)
  expect(skidoo.sledChar).toBe(0)
  expect(lynx.sledChar).toBe(1)
})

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
  const { starts, lengths, six } = firings(take, rate)
  expect(starts.length).toBeGreaterThan(80)
  for (const length of lengths) expect(Math.abs(length - every)).toBeLessThan(30)
  expect(six.length).toBe(6)
  for (const start of six) {
    expect(Math.abs((start - six[0] + every / 2) % every - every / 2)).toBeLessThan(12)
    expect(Math.round((start + 192) / every) % 3).not.toBe(0)
  }
})
