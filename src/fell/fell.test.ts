import {fellFree,fellPlay,fellSolids,fellTracks} from './fellPlaces.js'
import {beforeAll,expect,test} from 'vitest'
import {drive,mount,place,vehicle as v} from '../rides/driving.js'
import {fell,fellHeight,fellPacked,fellRoad,fellRoads,fellSlope,fellSnow,fellStart,fellWind,fellWoods,loadFell,onFell} from './fell.js'
import {coast,rides,type Input,type RideName} from '../rides/rides.js'
import {wrapAngle} from '../missions/ghost.js'
import data from './fellPlaces.json'
import {best} from '../rides/sledding.js'
import {setWinter} from '../weather/season.js'
import {hills} from '../../server/hills.js'
import {crust,fallen,lands,press,smoothOver,snowTop} from '../snow/snowpack.js'
import {blocked,cover,groundHeight,inside,obstacle} from '../map/surfaces.js'

beforeAll(async()=>{setWinter(true);await loadFell();lands.push((x,z)=>onFell(x,z)?fellSnow(x,z):undefined)})
const put=(x:number,z:number,angle:number,speed=0)=>{place(x,z);v.pos.set(x,snowTop(x,z),z);Object.assign(v,{angle,speed})}
const run=(seconds:number,keys={gas:true} as Partial<Input>)=>{for(let t=0;t<seconds*120;t++)drive(1/120,{...coast,...keys})}
const mean=(all:number[])=>all.reduce((sum,v)=>sum+v,0)/all.length

// The ways cleared up the climbing lines, each after its run-up: the middle and half the width at each point.
const gaps=data.gaps as [x:number,z:number,half:number][][],LINES={1:[0,1],2:[3,4],5:[12,13]}
// Real heights by the 1 m model: the wall's foot, its top, the plateau behind it, the valley's floor, halfway up the wall and Monsfjellet.
const HEIGHTS=[[7045,20841,247.1],[6732,19781,1006.4],[5000,19000,1091.8],[6840,21040,266.1],[6938,20480,546.2],[9350,21600,659.4]]
test('the land stands where the laser saw it, 400 m lower',()=>{
  for(const [x,z,real] of HEIGHTS)expect(Math.abs(fellHeight(x,z)+400-real),`${x}, ${z}`).toBeLessThan(.35)
})
test('the snow lies deepest in the woods, deep on the open walls, thin on the windy tops and not at all on cliffs and roads',()=>{
  const all:Record<'woods'|'walls'|'tops'|'cliffs',number[]>={woods:[],walls:[],tops:[],cliffs:[]}
  for(let x=fell.x+100;x<fell.x+fell.w;x+=47)for(let z=fell.z+100;z<fell.z+fell.h;z+=47){
    if(fellPacked(x,z)<4||fellRoad(x,z)<4)continue
    const slope=Math.hypot(fellHeight(x+6,z)-fellHeight(x-6,z),fellHeight(x,z+6)-fellHeight(x,z-6))/12,woods=fellWoods(x,z),snow=fellSnow(x,z)
    if(slope>1.75)all.cliffs.push(snow)
    else if(slope>1.1)continue
    else if(woods>.5)all.woods.push(snow)
    else if(woods<.05&&slope>.55)all.walls.push(snow)
    else if(slope<.35&&fellWind(x,z)>.85)all.tops.push(snow)
  }
  expect(mean(all.woods)).toBeGreaterThan(2.3);expect(Math.max(...all.woods)).toBeLessThan(5.2)
  expect(mean(all.walls)).toBeGreaterThan(1.2);expect(mean(all.tops)).toBeLessThan(.6);expect(mean(all.cliffs)).toBeLessThan(.1)
  // A metre and more of it is loose, on the walls, in the woods and up the climbing lines.
  const loose=(x:number,z:number)=>fallen(x,z)-crust(x,z)
  for(const line of [1,2,5] as const)for(const [x,z] of gaps[LINES[line][1]])expect(loose(x,z),`line ${line} at ${x}, ${z}`).toBeGreaterThan(.9)
  for(const {slug,foot:[x,z],top:[u,w]} of hills){
    const all=Array.from({length:60},(_,i)=>loose(x+(u-x)*i/59,z+(w-z)*i/59))
    expect(mean(all),slug).toBeGreaterThan(1.2)
  }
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

type Rider=()=>Partial<Input>
/** What share of a line's way a rider gets up before the sled hangs or falls. They steer for a point `look` metres on, `keen` or not, and lean uphill if the sled tips. */
function climb(line:keyof typeof LINES,ride:RideName,rider:Rider,look=15,keen=1.5,pro=false){
  const [run,up]=LINES[line].map(n=>gaps[n]),way=[...run,...up],at=[0]
  for(let i=1;i<way.length;i++)at.push(at[i-1]+Math.hypot(way[i][0]-way[i-1][0],way[i][1]-way[i-1][1]))
  const foot=at[run.length],end=at.at(-1)!
  smoothOver();mount(rides[ride]);if(pro)v.body=v.ride.body;else v.loose=v.ride.loose
  let [x,z]=way[0],on=0,far=0,still=0
  v.pos.set(x,snowTop(x,z),z);Object.assign(v,{angle:Math.atan2(way[1][0]-x,z-way[1][1]),speed:8})
  for(let i=0;i<200*120&&far<end-3&&still<3&&!v.down;i++){
    let near=Infinity,next=on
    for(let k=1;k<way.length;k++)if(at[k]>on-15&&at[k-1]<on+25){
      const [a,b]=way[k-1],[c,d]=way[k],l=at[k]-at[k-1]||1,t=Math.min(1,Math.max(0,((v.pos.x-a)*(c-a)+(v.pos.z-b)*(d-b))/l/l)),off=Math.hypot(a+(c-a)*t-v.pos.x,b+(d-b)*t-v.pos.z)
      if(off<near){near=off;next=at[k-1]+l*t}
    }
    on=next
    const to=Math.min(end,on+look),k=Math.max(1,at.findIndex(d=>d>=to)),t=(to-at[k-1])/(at[k]-at[k-1]||1),[a,b]=way[k-1],[c,d]=way[k]
    const off=wrapAngle(Math.atan2(a+(c-a)*t-v.pos.x,v.pos.z-b-(d-b)*t)-v.angle),keys=rider()
    // It slows down for the bends.
    drive(1/120,{...coast,...keys,gas:!!keys.gas&&(Math.abs(off)<.45||v.speed<11),steer:Math.abs(v.tip)>.06?Math.sign(v.tip):Math.max(-1,Math.min(1,off*keen))});v.crash=undefined
    if(i%6===0){if(!v.airborne)press(x,z,v.pos.x,v.pos.z,1.1,Math.max(0,v.pos.y-groundHeight(v.pos.x,v.pos.z)));({x,z}=v.pos)}
    far=Math.max(far,on);still=Math.abs(v.speed)<.4?still+1/120:0
  }
  return far>=end-3?1:(far-foot)/(end-foot)
}
const good:Rider=()=>{
  const {x,z}=v.pos,up=(snowTop(x+3*Math.sin(v.angle),z-3*Math.cos(v.angle))-snowTop(x,z))/3
  return {gas:v.nose<.7,weight:-Math.min(1,(up>.3?best(up):0)+2*v.nose)}
}
const lazy:Rider=()=>({gas:true})
/** The best of nine tries, each ridden a little otherwise. */
const tries=(line:keyof typeof LINES,ride:RideName)=>{
  let far=0
  for(const look of [12,16,20])for(const keen of [1.5,2.2,3])if(far<1)far=Math.max(far,climb(line,ride,good,look,keen))
  return far
}
test('a good rider gets a mountain sled up the second line at once, and up the first and the fifth in a few tries',()=>{
  for(const ride of ['skidoo','lynx'] as const)expect(climb(2,ride,good),ride).toBe(1)
  expect(tries(1,'skidoo')).toBe(1);expect(tries(5,'lynx')).toBe(1)
})
test('one who only gives gas stops low on every line, and the work sled is too weak',()=>{
  for(const line of [1,2,5] as const){
    for(const ride of ['skidoo','lynx'] as const)expect(climb(line,ride,lazy),`${ride} ${line}`).toBeLessThan(.55)
    expect(climb(line,'worksled',good),`worksled ${line}`).toBeLessThan(.65)
  }
})
test('on the easy way one sets off from a stop in the deep snow wherever it is not steep, and gets off the wall with gas and the bars',{timeout:60_000},()=>{
  const seen={flat:0,steep:0}
  for(let x=fell.x+400;x<fell.x+fell.w-400;x+=610)for(let z=fell.z+400;z<fell.z+fell.h-400;z+=610){
    const steep=fellSlope(x,z),up=Math.atan2(fellHeight(x+4,z)-fellHeight(x-4,z),fellHeight(x,z-4)-fellHeight(x,z+4))
    if(fellSnow(x,z)<1||steep>.8)continue
    for(const turn of steep<.25?[0,2,4]:[Math.PI/2]){
      smoothOver();mount(rides.skidoo);v.loose=undefined;put(x,z,up+turn);const from=v.pos.clone()
      for(let t=0;t<12;t+=.05){run(.05,{gas:true,steer:steep<.25?0:Math.sign(wrapAngle(up+Math.PI-v.angle))});v.crash=undefined}
      expect(v.pos.distanceTo(from),`${x}, ${z}, slope ${steep.toFixed(2)}, turned ${turn}`).toBeGreaterThan(20)
      seen[steep<.25?'flat':'steep']++
    }
  }
  expect(Math.min(seen.flat,seen.steep)).toBeGreaterThan(8)
})
test('a sled that falls on the wall comes to rest on its feet',()=>{
  for(const [x,z] of [[6938,20480],[6900,20350],[6500,20500],[8250,18950]]){
    const up=Math.atan2(fellHeight(x+4,z)-fellHeight(x-4,z),fellHeight(x,z-4)-fellHeight(x,z+4)),t={fell:0,rest:0}
    mount(rides.skidoo);v.loose=v.ride.loose;v.pos.set(x,snowTop(x,z),z);Object.assign(v,{angle:up,speed:10})
    for(;t.fell<12&&!v.down;t.fell+=1/120)drive(1/120,{...coast,gas:true,clutch:true})
    expect(v.down>0,`${x}, ${z}`).toBe(true)
    for(;t.rest<25&&v.down>0;t.rest+=1/120)drive(1/120,coast)
    expect(t.rest,`${x}, ${z}`).toBeLessThan(20)
  }
})
// To be met once the pro way is tuned for the lines.
test.fails('on the pro way a good rider gets a mountain sled up the second line',()=>{
  expect(climb(2,'skidoo',good,15,1.5,true)).toBe(1)
})
test('on the pro way a sled that falls on the wall comes to rest on its feet',()=>{
  for(const [x,z] of [[6938,20480],[6900,20350],[6500,20500],[8250,18950]]){
    const up=Math.atan2(fellHeight(x+4,z)-fellHeight(x-4,z),fellHeight(x,z-4)-fellHeight(x,z+4)),t={fell:0,rest:0}
    mount(rides.skidoo);v.body=v.ride.body;v.pos.set(x,snowTop(x,z),z);Object.assign(v,{angle:up,speed:10,airborne:true,roll:1.7})
    for(;t.fell<12&&!v.down;t.fell+=1/120)drive(1/120,{...coast,gas:true})
    expect(v.down>0,`${x}, ${z}`).toBe(true)
    for(;t.rest<25&&v.down>0;t.rest+=1/120)drive(1/120,coast)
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
