import {fellFree,fellPlay,fellSolids,fellTracks} from './fellPlaces.js'
import {beforeAll,expect,test} from 'vitest'
import {drive,mount,place,vehicle as v} from '../rides/driving.js'
import {fell,fellHeight,fellPacked,fellRoad,fellRoads,fellSlope,fellSnow,fellStart,fellWind,fellWoods,loadFell,onFell} from './fell.js'
import {coast,rides,type Input,type RideName} from '../rides/rides.js'
import {best,toppled} from '../rides/sledding.js'
import {setWinter} from '../weather/season.js'
import {lands,press,smoothOver,snowTop} from '../snow/snowpack.js'
import {blocked,cover,groundHeight,inside,obstacle} from '../map/surfaces.js'

beforeAll(async()=>{setWinter(true);await loadFell();lands.push((x,z)=>onFell(x,z)?fellSnow(x,z):undefined)})
const put=(x:number,z:number,angle:number,speed=0)=>{place(x,z);v.pos.set(x,snowTop(x,z),z);Object.assign(v,{angle,speed})}
const run=(seconds:number,keys={gas:true} as Partial<Input>)=>{for(let t=0;t<seconds*120;t++)drive(1/120,{...coast,...keys})}
const mean=(all:number[])=>all.reduce((sum,v)=>sum+v,0)/all.length

// Real heights by the 1 m model: the wall's foot, its top, the plateau behind it, the valley's floor, halfway up the wall and Monsfjellet.
const HEIGHTS=[[7045,20841,247.1],[6732,19781,1006.4],[5000,19000,1091.8],[6840,21040,266.1],[6938,20480,546.2],[9350,21600,659.4]]
test('the land stands where the laser saw it, 400 m lower',()=>{
  for(const [x,z,real] of HEIGHTS)expect(Math.abs(fellHeight(x,z)+400-real),`${x}, ${z}`).toBeLessThan(.35)
})
test('the snow lies deepest in the woods, deep on the open walls, thin on the windy tops and not at all on cliffs and roads',()=>{
  const all:Record<'woods'|'walls'|'tops'|'cliffs',number[]>={woods:[],walls:[],tops:[],cliffs:[]}
  for(let x=fell.x+100;x<fell.x+fell.w;x+=47)for(let z=fell.z+100;z<fell.z+fell.h;z+=47){
    if(fellPacked(x,z)<4||fellRoad(x,z)<4)continue
    const slope=fellSlope(x,z),woods=fellWoods(x,z),snow=fellSnow(x,z)
    if(slope>1.65)all.cliffs.push(snow)
    else if(slope>1.1)continue
    else if(woods>.5)all.woods.push(snow)
    else if(woods<.05&&slope>.55)all.walls.push(snow)
    else if(fellWind(x,z)>.85)all.tops.push(snow)
  }
  expect(mean(all.woods)).toBeGreaterThan(2.3);expect(Math.max(...all.woods)).toBeLessThan(3)
  expect(mean(all.walls)).toBeGreaterThan(1.2);expect(mean(all.tops)).toBeLessThan(.6);expect(mean(all.cliffs)).toBeLessThan(.1)
  const [x,z]=fellRoads[0].line[20];expect([fellSnow(x,z),cover(x,z)]).toEqual([0,'road'])
})
test('one starts in the snow on level ground, with the wall ahead',()=>{
  const {x,z,angle}=fellStart
  expect([cover(x,z),fellSlope(x,z)<.2,fellSnow(x,z)>1.2,blocked(x,z,angle,{ride:rides.skidoo})]).toEqual(['snow',true,true,false])
  expect(fellHeight(x+Math.sin(angle)*1300,z-Math.cos(angle)*1300)-fellHeight(x,z)).toBeGreaterThan(600)
})
test('the fell is closed in summer, and its edge turns a sled back without a stop, on its steepest slopes too',()=>{
  setWinter(false);expect(inside(6732,19781)).toBe(false);setWinter(true)
  v.ride=rides.skidoo
  for(let a=300;a<4900;a+=650)for(const [x,z,angle] of [[fell.x+150,fell.z+a,-Math.PI/2],[fell.x+fell.w-150,fell.z+a,Math.PI/2],[fell.x+a,fell.z+150,0],[fell.x+a,fell.z+fell.h-150,Math.PI]]){
    put(x,z,angle,18);v.crash=undefined;run(12)
    expect([inside(v.pos.x,v.pos.z,1),v.crash],`from ${x}, ${z}`).toEqual([true,undefined])
  }
})
test('a car drives along the road, bogs down in the snow beside it and backs out again',()=>{
  v.ride=rides.coupe
  const {line}=fellRoads.at(-1)!,[x,z]=line[40],[u,w]=line[41],angle=Math.atan2(u-x,z-w)
  put(x,z,angle);run(3)
  expect(v.speed).toBeGreaterThan(8)
  put(x,z,angle+1.6,16);v.crash=undefined;run(6)
  expect([cover(v.pos.x,v.pos.z),fellRoad(v.pos.x,v.pos.z)<7,Math.abs(v.speed)<3,v.crash]).toEqual(['snow',true,true,undefined])
  for(let t=0;t<12&&cover(v.pos.x,v.pos.z)!=='road';t++)run(1,{brake:true})
  expect(cover(v.pos.x,v.pos.z)).toBe('road')
})

// Up the wall from its foot, 1105 m along and 759 m up, on the snow alone.
const FOOT=[7045,20841],TOP=[6732,19781],LONG=Math.hypot(TOP[0]-FOOT[0],TOP[1]-FOOT[1])
type Rider=()=>Partial<Input>
/** How many metres of it a rider gets before the sled hangs, stands or falls. */
function climb(ride:RideName,rider:Rider){
  const dx=(TOP[0]-FOOT[0])/LONG,dz=(TOP[1]-FOOT[1])/LONG
  smoothOver();mount(rides[ride]);v.loose=v.ride.loose
  let far=0,still=0,x=FOOT[0]-60*dx,z=FOOT[1]-60*dz
  v.pos.set(x,snowTop(x,z),z);Object.assign(v,{angle:Math.atan2(dx,-dz),speed:14})
  for(let i=0;i<200*120&&far<LONG-3&&still<3&&!toppled();i++){
    const on=(v.pos.x-FOOT[0])*dx+(v.pos.z-FOOT[1])*dz,aim=Math.min(LONG+20,Math.max(0,on)+60),off=Math.atan2(FOOT[0]+dx*aim-v.pos.x,v.pos.z-FOOT[1]-dz*aim)-v.angle
    drive(1/120,{...coast,...rider(),steer:Math.max(-1,Math.min(1,Math.atan2(Math.sin(off),Math.cos(off))*3))});v.crash=undefined
    if(i%6===0){if(!v.airborne)press(x,z,v.pos.x,v.pos.z,1.1,Math.max(0,v.pos.y-groundHeight(v.pos.x,v.pos.z)));({x,z}=v.pos)}
    far=Math.max(far,on);still=Math.abs(v.speed)<.4?still+1/120:0
  }
  return far
}
const good:Rider=()=>{
  const {x,z}=v.pos,up=(fellHeight(x+3*Math.sin(v.angle),z-3*Math.cos(v.angle))-fellHeight(x,z))/3
  return {gas:v.nose<.7,weight:-Math.min(1,(up>.3?best(up):0)+2*v.nose)}
}
test('a good rider gets a mountain sled up the wall, one who only gives gas stops low on it, and the work sled is too weak',()=>{
  for(const ride of ['skidoo','lynx'] as const){
    expect(climb(ride,good),ride).toBeGreaterThan(LONG-5)
    expect(climb(ride,()=>({gas:true})),ride).toBeLessThan(300)
  }
  expect(climb('worksled',good)).toBeLessThan(400)
})
test('a sled that falls on the wall comes to rest on its feet',()=>{
  for(const [x,z] of [[6938,20480],[6860,20200],[6500,20500],[8250,18950]]){
    const up=Math.atan2(fellHeight(x+4,z)-fellHeight(x-4,z),fellHeight(x,z-4)-fellHeight(x,z+4)),t={fell:0,rest:0}
    mount(rides.skidoo);v.loose=v.ride.loose;v.pos.set(x,snowTop(x,z),z);Object.assign(v,{angle:up,speed:10})
    for(;t.fell<12&&!toppled();t.fell+=1/120)drive(1/120,{...coast,gas:true,clutch:true})
    expect(toppled(),`${x}, ${z}`).toBe(true)
    for(;t.rest<25&&toppled();t.rest+=1/120)drive(1/120,coast)
    expect(t.rest,`${x}, ${z}`).toBeLessThan(20)
  }
})
test('what is built keeps the snow and the woods off it',()=>{
  for(const solid of fellSolids(fellHeight))obstacle(...solid)
  const free=fellFree(fellPacked,fellRoad),[x,z]=fellSolids(fellHeight)[0]
  expect([free(x,z),free(...fellRoads[0].line[20])]).toEqual([false,false])
  for(const [,line] of fellTracks)for(const [x,z] of line.filter(([x,z])=>onFell(x,z,20)&&fellSlope(x,z)<1)){expect(fellSnow(x,z)).toBeLessThan(.2);expect(free(x,z)).toBe(false)}
  // A sled leaves a kicker's lip with the nose up, though the ground there breaks off before it.
  for(const {x,z,angle,high} of fellPlay.filter(play=>play.kind==='kicker').slice(0,1)){
    const at=(d:number)=>fellHeight(x+Math.cos(angle)*d,z+Math.sin(angle)*d)
    expect(at(-.1)-at(1.5)).toBeGreaterThan(high*.6)
    v.ride=rides.skidoo;put(x-Math.cos(angle)*9,z-Math.sin(angle)*9,Math.atan2(Math.cos(angle),-Math.sin(angle)),16)
    for(let i=0;i<240&&!v.airborne;i++)run(1/120)
    expect([v.airborne,v.pitch>.05]).toEqual([true,true])
  }
})
