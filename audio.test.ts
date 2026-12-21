import { expect, test } from 'vitest'
import { engineParams, type VehicleKind } from './audio.js'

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

  expect(w124.clatter).toBeGreaterThan(0)
  expect(w124.blowoff).toBe(false)

  expect(trike.crankHz).toBeCloseTo(trike.fireHz * 2, 5)
  expect(trike.clatter).toBeGreaterThan(0)
  expect(trike.turboScale).toBe(0)

  expect(bus.fireHz).toBeLessThan(w124.fireHz)
  expect(bus.clatterHz).toBeLessThan(w124.clatterHz)
  expect(bus.blowoff).toBe(false)

  expect(skidoo.fireHz).toBeGreaterThan(lynx.fireHz)
  expect(skidoo.sledChar).toBe(0)
  expect(lynx.sledChar).toBe(1)
})
