import {beforeEach,expect,test} from 'vitest'
import {drive,place,vehicle} from './driving.js'
import {point} from './stage.js'
import {at,outlines} from './sideroads.js'
import {blocked,cover,groundHeight,onGrass,region} from './surfaces.js'
import {setWinter} from './season.js'
import town from './town.js'

function run(seconds:number,{gas=false,brake=false,hand=false,input=0}={}){
  let travelled=0
  for(let t=0;t<seconds;t+=1/120)travelled+=drive(1/120,gas,brake,hand,input)
  return travelled
}

beforeEach(()=>{
  setWinter(true)
  vehicle.bus=vehicle.cycling=false
  const start=point(432)
  place(start.x,start.z)
})

test('accelerating follows the main road',()=>{
  expect(run(3,{gas:true})).toBeGreaterThan(10)
  expect(vehicle.speed).toBeGreaterThan(8)
  expect(vehicle.road?.street.name).toBe('Keskustie')
})

test('holding the brake at a standstill reverses',()=>{
  run(1,{brake:true})
  expect(vehicle.speed).toBeLessThan(0)
})

test('a handbrake turn at speed slides the rear',()=>{
  run(3,{gas:true})
  run(.4,{gas:true,hand:true,input:1})
  expect(Math.abs(vehicle.slip)).toBeGreaterThan(.05)
})

test('driving off the road stops at the first obstacle',()=>{
  // Here that is the river, which only freezes over in winter.
  setWinter(false)
  vehicle.angle+=Math.PI/2
  run(20,{gas:true})
  expect(vehicle.speed).toBe(0)
})

test('every side road is paved out to its edges, flares included',()=>{
  const {x:left,z:top,w,h}=region
  const bare=outlines.flatMap(({line,rows})=>rows.filter(row=>row.w>1).flatMap(row=>[-1,1].map(side=>at(row,side*(row.w-.3)))
    .filter(([x,z])=>x>left&&x<2420&&z>top&&z<top+h&&x<left+w&&onGrass(x,z)).map(([x,z])=>`${line.id} at ${x.toFixed()}, ${z.toFixed()}`)))
  expect(bare).toEqual([])
})

test('driving east along Viiantie reaches the sawmill entrance',()=>{
  place(1740,-415)
  expect(vehicle.road?.street.name).toBe('Viiantie')
  expect(run(6,{gas:true})).toBeGreaterThan(25)
  expect(vehicle.pos.x).toBeGreaterThan(1760)
  place(1962.6,-337.3)
  expect(vehicle.road?.street.name).toBe('Viiantie')
  expect(onGrass(vehicle.pos.x,vehicle.pos.z)).toBe(false)
})

test('the fire station hose tower stops the car',()=>{
  vehicle.pos.set(1584,groundHeight(1584,-1119.8),-1119.8);vehicle.angle=-Math.PI/2
  run(6,{gas:true})
  expect(vehicle.speed).toBe(0)
  expect(vehicle.pos.x).toBeGreaterThan(1571)
})

test('the sawmill gate opens onto a paved yard that ends at the halls',()=>{
  place(1990,-338.5)
  run(10,{gas:true})
  expect(vehicle.pos.x).toBeGreaterThan(2030)
  expect(vehicle.pos.x).toBeLessThan(2140)
  expect(vehicle.speed).toBe(0)
  expect(onGrass(vehicle.pos.x,vehicle.pos.z)).toBe(false)
})

test('the frozen river is drivable in winter and solid in summer, under a bridge that stays a bridge',()=>{
  const [[x0,z0],[x1,z1]]=town.bridge,angle=Math.atan2(x1-x0,z0-z1)
  // 30 m downstream of the bridge's middle, heading across the river alongside it.
  const x=(x0+x1)/2-(z1-z0)/478*30,z=(z0+z1)/2+(x1-x0)/478*30
  setWinter(false)
  expect(blocked(x,z,angle,vehicle,groundHeight(x,z))).toBe(true)
  setWinter(true)
  vehicle.pos.set(x,groundHeight(x,z),z);vehicle.angle=angle
  expect(run(4,{gas:true})).toBeGreaterThan(10)
  expect(cover(vehicle.pos.x,vehicle.pos.z,vehicle.pos.y)).toBe('ice')
  expect(groundHeight((x0+x1)/2,(z0+z1)/2,36)).toBeGreaterThan(35)
  expect(groundHeight((x0+x1)/2,(z0+z1)/2,vehicle.pos.y)).toBeLessThan(28)
})
