import * as T from 'three/webgpu'
import { beforeEach, expect, test, vi } from 'vitest'

vi.mock('./models.js', () => {
  const part = (name?: string) => [{
    geometry: new T.BoxGeometry(1, 1, 1),
    material: new T.MeshBasicMaterial({ name }),
  }]
  return { models: {
    'parked-car': part('paint'),
    'car-estate': part('paint'),
    'car-saloon': part('paint'),
    'car-suv': part('paint'),
    'car-van': part('paint'),
    'car-pickup': part('paint'),
    snowplough: [...part('paint'), ...part('beacon')],
    reindeer: part('coat'),
  } }
})

import { mount, nearest, place, rides, vehicle } from './driving.js'
import './placement.js'
import { setWinter } from './season.js'
import { traffic, trafficRoster } from './traffic.js'
import { deerContact, reindeerHerds } from './nightlife.js'

beforeEach(() => {
  setWinter(true)
  mount(rides.coupe)
  place(1000, 0)
})

test('traffic roster keeps 12 vehicles with one bus and one plough only in winter', () => {
  const winterRoster = trafficRoster(true)
  expect(winterRoster).toHaveLength(12)
  expect(winterRoster.filter(k => k === 'bus')).toHaveLength(1)
  expect(winterRoster.filter(k => k === 'plough')).toHaveLength(1)

  const summerRoster = trafficRoster(false)
  expect(summerRoster).toHaveLength(12)
  expect(summerRoster.filter(k => k === 'bus')).toHaveLength(1)
  expect(summerRoster.filter(k => k === 'plough')).toHaveLength(0)
})

test('live traffic swaps the plough for a car in summer and collides in winter', () => {
  const scene = new T.Scene()
  const coach = new T.Group()
  const t = traffic(scene, [coach])
  const wRoster = t.roster()
  expect(wRoster).toHaveLength(12)
  expect(wRoster.filter(k => k === 'bus')).toHaveLength(1)
  expect(wRoster.filter(k => k === 'plough')).toHaveLength(1)

  const p = t.plough()!
  expect(p.active).toBe(true)
  // Place player overlapping the plough side so step() detects contact and stops the vehicle.
  vehicle.pos.set(p.x + Math.cos(p.angle) * .8, p.y, p.z + Math.sin(p.angle) * .8)
  vehicle.angle = p.angle
  vehicle.speed = 6
  t.step(1 / 120, vehicle, nearest)
  expect(vehicle.speed).toBe(0)

  setWinter(false)
  const sRoster = t.roster()
  expect(sRoster).toHaveLength(12)
  expect(sRoster.filter(k => k === 'bus')).toHaveLength(1)
  expect(sRoster.filter(k => k === 'plough')).toHaveLength(0)
  expect(t.plough()!.active).toBe(false)
})

test('traffic meets the tail boom of a landed helicopter, not only its cabin', () => {
  const t = traffic(new T.Scene(), [new T.Group()]), p = t.plough()!
  mount(rides.heli)
  // The plough stands across the boom, 4.5 m behind the rotor.
  vehicle.angle = p.angle + Math.PI / 2
  vehicle.pos.set(p.x + Math.sin(vehicle.angle) * 4.5, p.y, p.z - Math.cos(vehicle.angle) * 4.5)
  vehicle.speed = 1
  t.step(1 / 120, vehicle, nearest)
  expect(vehicle.speed).toBe(0)
})

test('traffic stops for someone on a crossing', () => {
  const t = traffic(new T.Scene(), [new T.Group()]), car = t.cars[0], { x, y, z } = car.mesh.position
  const ahead = (d: number) => ({ x: x + Math.sin(car.angle) * d, y, z: z - Math.cos(car.angle) * d })
  for (let i = 0; i < 1200; i++) t.step(1 / 120, vehicle, nearest, undefined, [ahead(20)])
  expect(car.speed).toBeLessThan(.1)
  expect(Math.hypot(car.mesh.position.x - x, car.mesh.position.z - z)).toBeLessThan(20 - car.half - 1)
})

test('traffic waits behind a car left on the road', () => {
  const t = traffic(new T.Scene(), [new T.Group()]), [car] = t.cars, { x, z } = car.mesh.position
  const left = { pos: car.mesh.position.clone().set(x + Math.sin(car.angle) * 14, car.mesh.position.y, z - Math.cos(car.angle) * 14), ride: rides['car-suv'] }
  const drive = () => { for (let i = 0; i < 6 * 120; i++) t.step(1 / 120, vehicle, nearest, undefined, [], [left]) }
  drive()
  const { x: u, z: w } = car.mesh.position
  expect(car.speed).toBeLessThan(.1)
  expect(Math.hypot(left.pos.x - u, left.pos.z - w)).toBeGreaterThan(car.half + left.ride.box.tail)
  left.pos.x += 100
  drive()
  expect(Math.hypot(car.mesh.position.x - u, car.mesh.position.z - w)).toBeGreaterThan(10)
})

test('reindeer herds stay small, on outer roads, and solid in both seasons', () => {
  const total = reindeerHerds.reduce((sum, h) => sum + h.members.length, 0)
  expect(total).toBeGreaterThan(0)
  expect(total).toBeLessThanOrEqual(15)
  for (const h of reindeerHerds) {
    expect(Math.hypot(h.x - 1150, h.z + 400)).toBeGreaterThan(450)
  }
  const h = reindeerHerds[0], nx = -h.dz, nz = h.dx
  const dx = h.x + h.dx * h.members[0].along + nx * h.members[0].cross
  const dz = h.z + h.dz * h.members[0].along + nz * h.members[0].cross
  vehicle.pos.set(dx + 1.0, 30, dz)
  vehicle.angle = 0
  expect(deerContact(vehicle, dx, dz)).toBeTruthy()
  setWinter(false)
  expect(deerContact(vehicle, dx, dz)).toBeTruthy()
})

test('traffic on the bridge passes over a car on the ice below', () => {
  const t = traffic(new T.Scene(), [new T.Group()]), p = t.plough()!
  vehicle.pos.set(p.x, p.y - 9, p.z)
  vehicle.speed = 6
  t.step(1 / 120, vehicle, nearest)
  expect(vehicle.speed).toBe(6)
})
