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
    'timber-lorry': part('paint'),
    'timber-trailer': part('tailglow'),
    reindeer: part('coat'),
  } }
})
vi.mock('./wipers.js', () => ({
  screens: {}, need: () => 0, Beat: class { tick() { return false } }, glassOf() {}, createWipers: () => ({ mesh: new T.Mesh(), lay() {} }),
}))

import { mount, nearest, place, rides, vehicle } from './driving.js'
import './placement.js'
import { setWinter } from './season.js'
import { inside } from './surfaces.js'
import { SIGHT, struck, traffic, trafficRoster } from './traffic.js'
import { errands } from './errandPlaces.js'
import { ahead, locate, stops, trips } from './network.js'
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

// Those out on the roads outside the town, and whether two bodies stand in each other.
type Traffic = ReturnType<typeof traffic>
type Car = Traffic['cars'][number]
const outside = (t: Traffic) => t.cars.filter(c => c.trip)
const parts = (c: Car) => c.trailer ? [c, c.trailer] : [c]
function overlap(a: ReturnType<typeof parts>[number], b: ReturnType<typeof parts>[number]) {
  const dx = b.mesh.position.x - a.mesh.position.x, dz = b.mesh.position.z - a.mesh.position.z
  if (Math.hypot(dx, dz) > a.half + b.half + 3) return false
  return [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2].every(way => {
    const x = Math.cos(way), z = Math.sin(way)
    const reach = (o: typeof a) => o.width * Math.abs(Math.cos(way - o.angle)) + o.half * Math.abs(Math.sin(way - o.angle))
    return Math.abs(dx * x + dz * z) < reach(a) + reach(b)
  })
}
const crashes = (t: Traffic) => t.cars.flatMap((a, i) => t.cars.slice(i + 1).filter(b => parts(a).some(p => parts(b).some(q => overlap(p, q)))))
// Beside the road at a place, out of everyone's way.
function watch(x: number, z: number) {
  place(x, z)
  vehicle.pos.x += Math.cos(vehicle.angle) * 25
  vehicle.pos.z += Math.sin(vehicle.angle) * 25
}

test('outside the town vehicles keep to the right half of their road and to its surface', () => {
  for (const [x, z] of [[4600, -5170], [14357, -8530], [8018, -6840], [-740, -90]]) {
    const t = traffic(new T.Scene(), [new T.Group()])
    watch(x, z)
    let met = 0
    for (let i = 0; i < 60 * 30; i++) {
      t.step(1 / 30, vehicle, nearest)
      if (i % 15) continue
      for (const { mesh: { position: p }, angle, width, lane, u } of outside(t)) {
        const road = nearest(p.x, p.z), { name, angle: way } = road.street
        // Past the open land and in the mouths of side roads another road is nearest.
        if (!inside(p.x, p.z, 200) || name !== 'Nelostie' && name !== 'Ossauksentie' || Math.abs(Math.sin(way - angle)) > .3) continue
        const off = (p.x - road.x) * Math.cos(angle) + (p.z - road.z) * Math.sin(angle)
        expect(road.distance + width).toBeLessThan(road.street.half + .4)
        // A turn at a junction crosses the middle.
        const turning = lane.limit[Math.round(u / 3)] < 14 || lane.limit[Math.round(u / 3) + 8] < 14
        if (!turning) expect(off - width).toBeGreaterThan(0)
        met++
      }
    }
    expect(met).toBeGreaterThan(50)
  }
}, 30_000)

test('they neither run into each other nor appear or vanish in sight, whether the player stands, races past or jumps elsewhere', () => {
  const t = traffic(new T.Scene(), [new T.Group()]), { lane } = trips[0], far = 70
  const known = new Map<Car, { x: number, z: number, d: number }>()
  let jumped = true, passed = 0
  const go = (seconds: number, move: (time: number) => void) => {
    for (let i = 0; i < seconds * 30; i++) {
      move(i / 30)
      t.step(1 / 30, vehicle, nearest)
      const now = new Set(outside(t)), { x, z } = vehicle.pos
      for (const car of [...known.keys(), ...now]) {
        const { x: a, z: b } = car.mesh.position, d = Math.hypot(a - x, b - z), before = known.get(car)
        if (!jumped && (!before || !now.has(car) || Math.hypot(a - before.x, b - before.z) > 3)) {
          if (before) expect(Math.hypot(before.x - x, before.z - z)).toBeGreaterThan(SIGHT)
          if (now.has(car)) expect(d).toBeGreaterThan(SIGHT - 1)
        }
        if (before && before.d > 80 && d <= 80) passed++
        if (now.has(car)) known.set(car, { x: a, z: b, d })
        else known.delete(car)
      }
      jumped = false
      if (i % 5 === 0) expect(crashes(t)).toEqual([])
    }
  }
  for (const [x, z] of [[-740, -90], [16860, -7950]]) {
    jumped = true
    watch(x, z)
    go(60, () => {})
  }
  // At 250 km/h up Nelostie, 60 m over the road as the helicopter would.
  jumped = true
  passed = 0
  go(120, time => { locate(lane, 4000 + far * time, vehicle.pos); vehicle.pos.y += 60 })
  expect(passed).toBeGreaterThan(8)
}, 60_000)

test('they wait behind a vehicle left in their lane and at a place in `stops`', () => {
  const t = traffic(new T.Scene(), [new T.Group()])
  watch(4600, -5170)
  t.step(1 / 30, vehicle, nearest)
  // Everyone within reach comes to stand, and drives on once the way is clear.
  const [car] = outside(t).filter(c => c.lane.length - c.u > 2000), at = new T.Vector3()
  const drive = (seconds: number) => { for (let i = 0; i < seconds * 30; i++) t.step(1 / 30, vehicle, nearest, undefined, [], left) }
  let left: { pos: T.Vector3, ride: typeof rides.coupe }[] = []
  locate(car.lane, car.u + 200, at)
  left = [{ pos: at.clone(), ride: rides['car-suv'] }]
  drive(25)
  expect(car.speed).toBeLessThan(.1)
  expect(ahead(car.lane, car.u, at.x, at.z, 2, 50)).toBeGreaterThan(car.half + left[0].ride.box.tail)
  left = []
  drive(2)
  expect(car.speed).toBeGreaterThan(1)
  locate(car.lane, car.u + 150, at)
  const stop = { x: at.x, z: at.z, clear: 6 }
  stops.add(stop)
  drive(25)
  expect(car.speed).toBeLessThan(.1)
  expect(ahead(car.lane, car.u, at.x, at.z, 2, 50)).toBeGreaterThan(car.half + 5)
  stops.delete(stop)
  drive(3)
  expect(car.speed).toBeGreaterThan(3)
})
test('the car to tail comes past the start in time, with an open road and no turning round for 90 seconds', () => {
  const [x, z] = errands.find(e => e.tail)!.start
  for (const winter of [true, false]) {
    setWinter(winter)
    const t = traffic(new T.Scene(), [new T.Group()])
    place(x, z)
    vehicle.pos.set(x, vehicle.pos.y, z)
    const go = (seconds: number) => { for (let i = 0; i < seconds * 20; i++) t.step(1 / 20, vehicle, nearest) }
    // The second start comes after so long that the cars have closed up behind the plough.
    for (const before of [0, 900]) {
      go(before)
      const { car, touched, end } = t.tail(x, z), from = car.mesh.position.clone()
      expect([car.bus, car.plough, car.trip]).toEqual([false, false, undefined])
      expect(Math.hypot(from.x - x, from.z - z)).toBeGreaterThan(30)
      go(3)
      expect(Math.hypot(car.mesh.position.x - x, car.mesh.position.z - z)).toBeLessThan(25)
      let long = 0
      for (let s = 0; s < 90; s++) {
        const { x: a, z: b } = car.mesh.position
        go(1)
        long += Math.hypot(car.mesh.position.x - a, car.mesh.position.z - b)
        for (const other of t.cars) if (other !== car && !other.trip) {
          const d = ahead(car.lane, car.u, other.mesh.position.x, other.mesh.position.z, 2, 150)
          expect(d).toBeUndefined()
        }
      }
      expect(long).toBeGreaterThan(1000)
      // It is on the bridge, still on its way west, and has not turned at the far end.
      expect(car.lane.limit[Math.round(car.u / 3)]).toBeGreaterThan(13)
      expect(Math.sin(car.angle)).toBeLessThan(-.9)
      expect(touched()).toBe(false)
      vehicle.pos.copy(car.mesh.position)
      go(.05)
      expect(touched()).toBe(true)
      end()
      vehicle.pos.set(x, from.y, z)
      go(20)
      expect(car.speed).toBeLessThan(14.1)
    }
  }
}, 40_000)
test('a crash dents the part of the vehicle that met the other car, however far off that one\'s middle is',()=>{
  const v={pos:new T.Vector3(),angle:0,ride:rides.coupe},{nose,w}=v.ride.box,at=(x:number,z:number,angle:number)=>struck(v,{half:2.2,width:.9,angle,mesh:{position:{x,z}}})
  // Into the flank of a car whose middle is off to the left: the whole nose.
  const flank=at(-1.1,-nose-.8,Math.PI/2)
  expect(flank.x).toBeCloseTo(0,1);expect(flank.z).toBeCloseTo(-nose,1)
  // A car that comes in the next lane and catches the right corner, and one that runs into the left door.
  const corner=at(1.5,-nose-2.1,Math.PI)
  expect(corner.x).toBeGreaterThan(.6);expect(corner.z).toBeCloseTo(-nose,1)
  const side=at(-w-2.1,.2,Math.PI/2)
  expect(side.x).toBeCloseTo(-w,1);expect(side.z).toBeCloseTo(.2,0)
})
