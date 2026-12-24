import {fellPlay,fellTracks} from './fellPlaces.js'
import {beforeAll,expect,test} from 'vitest'
import {drive,place,vehicle as v} from './driving.js'
import {fell,fellHeight,fellSnow,loadFell} from './fell.js'
import {coast,rides} from './rides.js'
import {setWinter} from './season.js'
import {cover,groundHeight,inside} from './surfaces.js'

beforeAll(async()=>{setWinter(true);await loadFell()})
const put=(x:number,z:number,angle:number,speed=0)=>{place(x,z);v.pos.set(x,groundHeight(x,z),z);Object.assign(v,{angle,speed})}
const run=(seconds:number)=>{for(let t=0;t<seconds*120;t++)drive(1/120,{...coast,gas:true})}

test('the tops stand where the survey has them, 400 m lower',()=>{
  for(const [x,z,real] of [[7260,18341,809],[6363,19499,762]])expect(Math.abs(fellHeight(x,z)+400-real)).toBeLessThan(2)
  expect(cover(7480,21560)).toBe('road')
  expect(cover(7265,18330)).toBe('snow')
  expect([fellSnow(7600,21609),fellSnow(7265,18330)<.4,fellSnow(5000,22300)>1]).toEqual([0,true,true])
})
test('the fell is closed in summer, and its edge turns a sled back without a stop',()=>{
  setWinter(false);expect(inside(7265,18330)).toBe(false);setWinter(true)
  v.ride=rides.skidoo
  for(const [x,z,angle] of [[fell.x+200,20000,-1.2],[fell.x+fell.w-200,20000,1.9],[7000,fell.z+200,.3],[6000,fell.z+fell.h-200,2.8]]){
    put(x,z,angle,20);run(25)
    expect(inside(v.pos.x,v.pos.z,1)).toBe(true);expect(Math.abs(v.speed)).toBeGreaterThan(3)
  }
})
test('a car stays on the ploughed ground, which it can drive away from',()=>{
  v.ride=rides.coupe
  put(7606,21612.5,.4,12);run(6)
  expect(cover(v.pos.x,v.pos.z)).toBe('road')
  put(7606,21612.5,2.11);run(3)
  expect(v.speed).toBeGreaterThan(8)
})
test('what is built stands on the ground, and what is groomed lies thin and even',()=>{
  // Pallas Gate's yard is level, and a kicker ends in a drop.
  expect(Math.max(...[[7566,21530],[7580,21540],[7560,21522]].map(([x,z])=>Math.abs(fellHeight(x,z)-57.9)))).toBeLessThan(.15)
  const {x,z,angle,high}=fellPlay[0],at=(d:number)=>fellHeight(x+Math.cos(angle)*d,z+Math.sin(angle)*d)
  expect(at(-.1)-at(1.5)).toBeGreaterThan(high*.8)
  const [,line]=fellTracks[0]
  for(const [x,z] of line)expect(fellSnow(x,z)).toBeLessThan(.16)
})
