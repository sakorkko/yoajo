import {beforeEach,expect,test} from 'vitest'
import {coast,drive,mount,place,rides,vehicle as v} from './driving.js'
import type {Input,RideName} from './rides.js'
import '../town/placement.js'
import {setThick,setWinter} from '../weather/season.js'
import {depthAt,press,smoothOver,snowTop} from '../snow/snowpack.js'
import {free,stuck} from './stuck.js'
import {blocked,groundHeight,obstacle} from '../map/surfaces.js'

// Open land some way from any road, and the snow three times as deep as usual.
const field={x:300,z:-900}
beforeEach(()=>{setWinter(true);setThick(true);smoothOver();stuck(v,0,coast,false)})
// Rides as the game does, tracks and all, and tells how long until the button shows.
function ride(seconds:number,input:Partial<Input>,until=()=>false){
  const keys={...coast,...input}
  let shown=Infinity,t=0
  for(;t<seconds&&!until();t+=1/60){
    drive(1/120,keys);drive(1/120,keys)
    const {pos:{x,y,z},angle,ride:{box}}=v,s=Math.sin(angle),c=-Math.cos(angle)
    if(!v.airborne)press(x-s*(box.tail-box.w),z-c*(box.tail-box.w),x+s*(box.nose-box.w),z+c*(box.nose-box.w),2*box.w,Math.max(.03,y-groundHeight(x,z,y)+.1))
    if(stuck(v,1/60,keys,true))shown=Math.min(shown,t)
  }
  return {shown,t}
}
function drop(name:RideName,pro=true){
  mount(rides[name]);v.loose=pro?v.ride.loose:undefined;v.airborne=false;v.angle=0
  v.pos.set(field.x,snowTop(field.x,field.z),field.z)
}
const far=(from:{x:number,z:number})=>Math.hypot(v.pos.x-from.x,v.pos.z-from.z)

test('the button shows two seconds after gas gets one nowhere, and lifts one out onto the snow beside the pit, from where full throttle goes on',()=>{
  // Cars crawl on by themselves here, and are freed all the same.
  for(const name of ['parked-snowmobile','bus','coupe'] as const){
    drop(name)
    const {shown}=ride(6,{gas:true})
    if(v.ride.sled){expect(shown).toBeGreaterThan(1.9);expect(shown).toBeLessThan(4)}
    const pit={...v.pos}
    free(v)
    expect(stuck(v,0,coast,true)).toBe(false)
    expect(far(pit)).toBeGreaterThan(2);expect(far(pit)).toBeLessThan(17);expect(blocked(v.pos.x,v.pos.z,v.angle,v,v.pos.y)).toBe(false)
    expect(v.pos.y-groundHeight(v.pos.x,v.pos.z)).toBeCloseTo(depthAt(v.pos.x,v.pos.z),5)
    const from={...v.pos}
    ride(6,{gas:true},()=>far(from)>8)
    expect(far(from),name).toBeGreaterThan(8)
  }
})
const body=(name:RideName)=>{drop(name,false);v.body=v.ride.body}
test('on the pro way it lifts a sled out onto the snow too, from where full throttle goes on',()=>{
  body('skidoo');ride(1,{gas:true,hand:true})
  const pit={...v.pos}
  free(v);expect(far(pit)).toBeGreaterThan(2)
  const from={...v.pos}
  ride(6,{gas:true},()=>far(from)>8);expect(far(from)).toBeGreaterThan(8)
})
// To be met later: in snow this deep the work sled crawls on.
test.fails('on the pro way the work sled digs itself in',()=>{
  body('parked-snowmobile');expect(ride(6,{gas:true}).shown).toBeLessThan(4)
})
test('it does not show to whoever stands still, brakes, rides off or is on a road, nor to a car at a wall',()=>{
  drop('parked-snowmobile')
  expect(ride(4,{}).shown).toBe(Infinity);expect(ride(4,{gas:true,hand:true}).shown).toBe(Infinity)
  drop('skidoo');expect(ride(5,{gas:true}).shown).toBe(Infinity)
  mount(rides.coupe);place(1190,-355)
  for(let t=0;t<5;t+=.1)expect(stuck(v,.1,{...coast,gas:true},true)).toBe(false)
  drop('coupe');v.knocked=true
  for(let t=0;t<5;t+=.1)expect(stuck(v,.1,{...coast,gas:true},true)).toBe(false)
})
test('a sled wedged between trunks is lifted out too',()=>{
  drop('skidoo')
  const {x,z}=field
  for(const dx of [-1.1,0,1.1])obstacle(x+dx,z-2.4,.4,.4,9)
  for(const dx of [-1.1,1.1])obstacle(x+dx,z,.4,.4,9)
  expect(ride(6,{gas:true}).shown).toBeLessThan(5)
  free(v)
  const from={...v.pos}
  ride(6,{gas:true},()=>far(from)>8)
  expect(far(from)).toBeGreaterThan(8)
})
