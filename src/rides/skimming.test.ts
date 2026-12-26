import {beforeEach,expect,test} from 'vitest'
import {coast,drive,mount,rides,vehicle as v} from './driving.js'
import type {Input,RideName} from './rides.js'
import '../town/placement.js'
import {setThick,setWinter} from '../weather/season.js'
import {blocked,groundHeight,waterAt} from '../map/surfaces.js'
import {WATERLINE} from '../map/quarry.js'
import {quarry} from '../map/strips.js'
import {PLANES,afloat} from './skimming.js'
import {sledTune} from './sledding.js'

// The middle of the Kemijoki where it is widest, some 300 m from any shore.
const river={x:720,z:-440}
beforeEach(()=>{setWinter(false);setThick(false);sledTune.sinks=.6})
function put(name:RideName,speed:number,at=river,angle=0,pro=true){
  mount(rides[name]);v.loose=pro?v.ride.loose:undefined;v.airborne=false
  v.pos.set(at.x,waterAt(at.x,at.z,0)!,at.z);v.angle=angle;v.speed=speed
}
/** Rides until it is off the water, and tells how many seconds that took. */
function ride(seconds:number,input:Partial<Input>){
  let t=0
  for(;t<seconds&&(v.airborne||afloat(v));t+=1/120)drive(1/120,{...coast,...input})
  return t
}

test('a sled stays up on the water on full gas and gets faster, and holds a full turn if it is strong',()=>{
  for(const name of ['skidoo','lynx','worksled'] as const)for(const pro of [true,false]){
    const weak=name==='worksled'
    put(name,18,river,0,pro)
    expect(ride(4,{gas:true})).toBeGreaterThan(3.9)
    expect(v.speed).toBeGreaterThan(weak?18:23);expect(v.under).toBe(PLANES)
    const before=v.angle
    expect(ride(5,{gas:true,steer:weak?.5:1})).toBeGreaterThan(4.9)
    expect(v.angle-before).toBeGreaterThan(weak?1.5:4);expect(v.under).toBe(PLANES)
  }
})

test('one that stops sinks and stands on the closest land, with room ahead',()=>{
  put('skidoo',20)
  const t=ride(20,{})
  expect(t).toBeGreaterThan(3);expect(t).toBeLessThan(10)
  expect(waterAt(v.pos.x,v.pos.z,v.pos.y)).toBeUndefined()
  expect(blocked(v.pos.x,v.pos.z,v.angle,v,v.pos.y)).toBe(false)
  expect(v.speed).toBe(0);expect(v.under).toBe(0)
  const {x,z}=v.pos
  for(let i=0;i<120;i++)drive(1/120,{...coast,gas:true})
  expect(Math.hypot(v.pos.x-x,v.pos.z-z)).toBeGreaterThan(1.5)
  // From a standstill no gas saves it.
  put('skidoo',0)
  expect(ride(9,{gas:true})).toBeLessThan(3)
})

test('the slider sets the speed at which it sinks',()=>{
  const slowest=(sinks:number)=>{sledTune.sinks=sinks;put('skidoo',25);do drive(1/120,coast);while(v.under<=PLANES);return v.speed*3.6}
  expect(slowest(.35)).toBeCloseTo(35,0);expect(slowest(.6)).toBeCloseTo(60,0)
})

test('it rides off a beach onto the water of the quarry, and off the water onto the land',()=>{
  const [[a,b],[c,d]]=quarry.beach!,x=(a+c)/2,z=(b+d)/2,side=Math.hypot(c-a,d-b)
  // Out over the water from the middle of the beach, from ten metres up on the land.
  const angle=[1,-1].map(s=>Math.atan2(s*(d-b)/side,s*(c-a)/side)).find(o=>waterAt(x+15*Math.sin(o),z-15*Math.cos(o),0)!==undefined)!
  mount(rides.skidoo);v.loose=v.ride.loose;v.angle=angle;v.airborne=false
  v.pos.set(x-10*Math.sin(angle),0,z+10*Math.cos(angle));v.pos.y=groundHeight(v.pos.x,v.pos.z);v.speed=17
  for(let i=0;i<180;i++)drive(1/120,{...coast,gas:true})
  expect(afloat(v)).toBe(true);expect(v.pos.y).toBeCloseTo(WATERLINE-PLANES);expect(v.under).toBe(PLANES)
  // West over the river to its bank and up that.
  put('skidoo',18,river,-Math.PI/2)
  ride(60,{gas:true})
  expect(waterAt(v.pos.x,v.pos.z,v.pos.y)).toBeUndefined()
  drive(1/120,coast)
  expect(v.under).toBe(0)
})

test('no land lies across the river north of Kaissaari',()=>{
  for(let z=515;z<545;z++)expect([z,waterAt(96,z,0)]).toEqual([z,waterAt(river.x,river.z,0)])
})

test('nothing else gets onto the water, nobody is put there, and in winter it is ice',()=>{
  put('skidoo',0)
  expect(blocked(river.x,river.z,0,v)).toBe(true)
  expect(blocked(river.x,river.z,0,v,v.pos.y)).toBe(false)
  expect(blocked(river.x,river.z,0,{ride:rides.coupe},v.pos.y)).toBe(true)
  setWinter(true)
  expect(waterAt(river.x,river.z,27)).toBeUndefined()
})
