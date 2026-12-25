import {fellFree,fellPlay,fellSolids,fellTracks} from './fellPlaces.js'
import {beforeAll,expect,test} from 'vitest'
import {drive,place,vehicle as v} from '../rides/driving.js'
import {fell,fellHeight,fellPacked,fellRoad,fellSnow,loadFell,onFell} from './fell.js'
import {coast,rides,type Input} from '../rides/rides.js'
import {setWinter} from '../weather/season.js'
import {lands} from '../snow/snowpack.js'
import {cover,groundHeight,inside,obstacle} from '../map/surfaces.js'

beforeAll(async()=>{setWinter(true);await loadFell();lands.push((x,z)=>onFell(x,z)?fellSnow(x,z):undefined)})
const put=(x:number,z:number,angle:number,speed=0)=>{place(x,z);v.pos.set(x,groundHeight(x,z),z);Object.assign(v,{angle,speed})}
const run=(seconds:number,keys={gas:true} as Partial<Input>)=>{for(let t=0;t<seconds*120;t++)drive(1/120,{...coast,...keys})}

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
test('a car drives along the road, bogs down in the snow beside it and backs out again',()=>{
  v.ride=rides.coupe
  put(7606,21612.5,2.11);run(3)
  expect(v.speed).toBeGreaterThan(8)
  put(7606,21612.5,.4,16);v.crash=undefined;run(6)
  expect([cover(v.pos.x,v.pos.z),fellRoad(v.pos.x,v.pos.z)<7,Math.abs(v.speed)<3,v.crash]).toEqual(['snow',true,true,undefined])
  for(let t=0;t<12&&cover(v.pos.x,v.pos.z)!=='road';t++)run(1,{brake:true})
  expect(cover(v.pos.x,v.pos.z)).toBe('road')
})
test('what is built stands on the ground, and what is groomed lies thin and even',()=>{
  // Pallas Gate's yard is level, and a kicker ends in a drop.
  expect(Math.max(...[[7566,21530],[7580,21540],[7560,21522]].map(([x,z])=>Math.abs(fellHeight(x,z)-57.9)))).toBeLessThan(.15)
  const {x,z,angle,high}=fellPlay[0],at=(d:number)=>fellHeight(x+Math.cos(angle)*d,z+Math.sin(angle)*d)
  expect(at(-.1)-at(1.5)).toBeGreaterThan(high*.8)
  // A sled leaves its lip with the nose up, though the ground there breaks off before it.
  v.ride=rides.skidoo;put(x-Math.cos(angle)*9,z-Math.sin(angle)*9,Math.atan2(Math.cos(angle),-Math.sin(angle)),16)
  while(!v.airborne)run(1/120)
  expect(v.pitch).toBeGreaterThan(.1)
  const [,line]=fellTracks[0]
  for(const [x,z] of line)expect(fellSnow(x,z)).toBeLessThan(.16)
})
test('nothing grows in the hotel, on a road, a trail or a jump',()=>{
  for(const solid of fellSolids(fellHeight))obstacle(...solid)
  const free=fellFree(fellPacked,fellRoad),[,[on]]=fellTracks[0],[x,z]=fellSolids(fellHeight)[0]
  expect([[x,z],[7606,21612.5],on,[fellPlay[0].x,fellPlay[0].z],[6700,21900]].map(([x,z])=>free(x,z))).toEqual([false,false,false,false,true])
})
