import { expect, test } from 'vitest'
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

test('surfaceMix separates studded winter tyres, snow crunch and summer tyre roar', () => {
  const summerRoad = surfaceMix('road', false, 20, 0, false)
  const winterRoad = surfaceMix('road', true, 20, 0, false)
  const winterRoadFast = surfaceMix('road', true, 35, 0, false)
  const ice = surfaceMix('ice', true, 20, 0, false)
  const snow = surfaceMix('snow', true, 20, .3, true)

  expect(summerRoad.stud).toBe(0)
  expect(summerRoad.crunch).toBe(0)
  expect(summerRoad.roadBody).toBeGreaterThan(0)

  expect(winterRoad.stud).toBeGreaterThan(0)
  expect(winterRoad.crunch).toBe(0)
  expect(winterRoadFast.studHz).toBeGreaterThan(winterRoad.studHz)
  expect(ice.stud).toBeGreaterThan(winterRoad.stud)

  expect(snow.crunch).toBeGreaterThan(0)
  expect(snow.stud).toBe(0)
  expect(snow.squeal).toBe(0)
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
