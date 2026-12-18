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

test('normal driving stays grounded along Keskustie',()=>{
  const start=point(200,2)
  vehicle.pos.set(start.x,groundHeight(start.x,start.z),start.z)
  for(let i=1;i<=5000;i++){
    const p=point(200+i/5,2)
    vehicle.angle=Math.atan2(p.x-vehicle.pos.x,vehicle.pos.z-p.z)
    vehicle.speed=24
    drive(1/120,false,false,false,0)
    if(vehicle.airborne)throw Error('Airborne at '+p.x+', '+p.z)
  }
  expect(vehicle.pos.distanceTo(point(1200,2))).toBeLessThan(2)
})

test('speed carries a jump farther off the winter bank south of Siltatie',()=>{
  function jump(speed:number){
    place(730,420)
    vehicle.pos.set(730,groundHeight(730,420),420)
    vehicle.angle=-Math.PI/2
    vehicle.speed=speed
    let peak=0
    for(let i=0;i<600;i++){
      const flying=vehicle.airborne,before=vehicle.speed
      drive(1/120,true,false,flying,flying?1:0)
      const {x,y,z}=vehicle.pos
      if(flying){
        expect(vehicle.speed).toBe(before)
        expect(vehicle.angle).toBe(-Math.PI/2)
      }
      if(vehicle.airborne)peak=Math.max(peak,y-groundHeight(x,z,y))
      if(flying&&!vehicle.airborne){
        expect(y).toBeCloseTo(groundHeight(x,z,y),4)
        break
      }
      if(!peak&&cover(x,z,y)==='ice')break
    }
    expect(vehicle.airborne).toBe(false)
    return {peak,distance:730-vehicle.pos.x}
  }
  const slow=jump(6),fast=jump(38)
  expect(fast.peak).toBeGreaterThan(1)
  expect(fast.distance).toBeGreaterThan(slow.distance+5)
})

test('Siltatie holds the car across the full span',()=>{
  const [[x,z],[u,w]]=town.bridge
  vehicle.angle=Math.atan2(u-x,z-w)
  const start=x-28*Math.sin(vehicle.angle),north=z+28*Math.cos(vehicle.angle)
  vehicle.pos.set(start,groundHeight(start,north),north)
  for(let i=0;i<3000;i++){
    vehicle.speed=22
    drive(1/120,false,false,false,0)
    if(vehicle.airborne||vehicle.pos.y<30)throw Error('Lost the deck at '+vehicle.pos.x)
  }
  expect(vehicle.pos.x).toBeGreaterThan(u+26)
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
