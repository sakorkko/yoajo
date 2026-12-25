import {beforeAll,expect,test} from 'vitest'
import {rides} from '../rides/rides.js'
import type {Body} from './spots.js'

let d:typeof import('../rides/driving.js'),spots:typeof import('./spots.js'),blocked:typeof import('../map/surfaces.js').blocked
beforeAll(async()=>{await import('../town/placement.js');d=await import('../rides/driving.js');spots=await import('./spots.js');({blocked}=await import('../map/surfaces.js'))})
const body=(ride:Body['ride'],x:number,z:number,angle=0):Body=>({ride,pos:{x,z},angle})

test('vehicles meet by their outlines, however they are turned',()=>{
  const {bus,coupe}=rides
  expect(spots.meets(body(coupe,0,0),body(coupe,0,4.3))).toBe(true)
  expect(spots.meets(body(coupe,0,0),body(coupe,0,4.5))).toBe(false)
  expect(spots.meets(body(coupe,0,0),body(coupe,2.1,0))).toBe(false)
  expect(spots.meets(body(coupe,0,0),body(coupe,2.1,0),.5)).toBe(true)
  expect(spots.meets(body(bus,0,0,Math.PI/2),body(coupe,6,0))).toBe(true)
  expect(spots.meets(body(bus,0,0),body(coupe,6,0))).toBe(false)
})
test('eight who come to one place stand free of each other on the road, near by',()=>{
  const v=d.vehicle,taken:Body[]=[]
  for(const name of ['coupe','bus','felicia','tractor','w124','trike','heli','coupe'] as const){
    d.mount(rides[name]);d.place(1190,-355)
    spots.makeRoom(v,taken)
    expect(blocked(v.pos.x,v.pos.z,v.angle,v)).toBe(false)
    expect(d.nearest(v.pos.x,v.pos.z).distance).toBeLessThan(4)
    expect(Math.hypot(v.pos.x-1190,v.pos.z+355)).toBeLessThan(80)
    expect(taken.some(o=>spots.meets(v,o))).toBe(false)
    taken.push(body(v.ride,v.pos.x,v.pos.z,v.angle))
  }
})
test('whoever stands free stays where they are',()=>{
  const v=d.vehicle;d.mount(rides.coupe);d.place(1190,-355)
  const {x,z}=v.pos;spots.makeRoom(v,[body(rides.coupe,x+8,z)])
  expect([v.pos.x,v.pos.z]).toEqual([x,z])
})
test('a grid of eight fits behind the start of the time trial',()=>{
  d.mount(rides.coupe)
  const {street}=d.nearest(1170.7,-629.1),angle=street.angle+(Math.cos(street.angle)<0?Math.PI:0)
  const all=Array.from({length:8},(_,i)=>{const [x,z,a]=spots.gridSpot(1170.7,-629.1,angle,i,d.vehicle);return body(rides.coupe,x,z,a)})
  all.forEach((a,i)=>{
    expect(blocked(a.pos.x,a.pos.z,a.angle,d.vehicle)).toBe(false)
    expect(Math.cos(a.angle-angle)).toBeGreaterThan(.6)
    expect(all.some((b,k)=>k!==i&&spots.meets(a,b))).toBe(false)
  })
})
