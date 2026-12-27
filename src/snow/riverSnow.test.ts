import {Scene} from 'three/webgpu'
import {afterEach,beforeEach,expect,test} from 'vitest'
import {courses} from '../missions/courses.js'
import {coast,mount,rides,vehicle as v} from '../rides/driving.js'
import {onIceTrack} from '../map/iceTrack.js'
import {WATER_Y} from '../map/pier.js'
import {along,pistes} from '../map/pistes.js'
import '../town/placement.js'
import {fishermanSolids} from '../secrets/river.js'
import type {RideName} from '../rides/rides.js'
import {setThick,setWinter} from '../weather/season.js'
import {fallen,firmAt,shovelled,smoothOver,snowTop} from './snowpack.js'
import {cover,groundHeight,onStream,ploughed,vehicleHit} from '../map/surfaces.js'
import {SKI,TRACK,trails} from './trails.js'
import {createWalker} from '../people/walking.js'

beforeEach(()=>{setWinter(true);setThick(true);smoothOver()})
afterEach(()=>setThick(false))
const ICE=WATER_Y+.1
// Straight ways over nothing but ice, in all directions.
const ways=(()=>{
  const all:{x:number,z:number,angle:number}[]=[],LONG=450
  setWinter(true)
  for(let k=0;k<8;k++)for(let x=-150,n=0;x<750&&n<2;x+=60)for(let z=-500;z<1500&&n<2;z+=60){
    const angle=k*Math.PI/4
    let open=true
    for(let d=-10;open&&d<LONG+10;d+=5)for(const o of [-15,0,15]){const u=x+d*Math.sin(angle)+o*Math.cos(angle),w=z-d*Math.cos(angle)+o*Math.sin(angle);open&&=cover(u,w,ICE)==='ice'&&cover(u,w)!=='road'&&Math.hypot(u-765,w+328)>270}
    if(open&&all.every(a=>a.angle!==angle||Math.hypot(a.x-x,a.z-z)>150)){all.push({x,z,angle});n++}
  }
  return all
})()
function ride(name:RideName,way:typeof ways[number],top:number,pro=false,body=false){
  const {x,z,angle}=way,out={air:0,time:0,drop:0,high:0,slowest:Infinity,tilt:0,flights:0,longest:0}
  mount(rides[name]);v.loose=pro?rides[name].loose:undefined;v.body=body?rides[name].body:undefined
  v.pos.set(x,snowTop(x,z),z);v.angle=angle;v.speed=v.slip=v.vy=0;v.airborne=false
  let peak=0,up=0
  for(let t=0;t<60&&Math.hypot(v.pos.x-x,v.pos.z-z)<440;t+=1/120){
    const off=Math.sin(angle-v.angle+v.slip),flew=v.airborne
    v.ride.step(v,1/120,{...coast,gas:v.speed<top,steer:Math.max(-1,Math.min(1,2*off))});v.crash=undefined
    out.time+=1/120
    if(t>5)out.slowest=Math.min(out.slowest,v.speed)
    if(!v.airborne)out.tilt=Math.max(out.tilt,Math.abs(v.pitch))
    if(v.airborne){
      out.air+=1/120;up+=1/120;peak=Math.max(peak,v.pos.y);out.high=Math.max(out.high,v.pos.y-snowTop(v.pos.x,v.pos.z,v.pos.y));out.longest=Math.max(out.longest,up)
    }else if(flew){out.drop=Math.max(out.drop,peak-v.pos.y);if(up>.3)out.flights++;peak=up=0}
  }
  return {...out,far:Math.hypot(v.pos.x-x,v.pos.z-z)}
}

test('with much snow a sled at full speed is thrown up now and then and never gets stuck, and a slow one stays down',{timeout:60_000},()=>{
  expect(ways.length).toBeGreaterThan(5)
  for(const [name,pro,few] of [['skidoo',false,16],['skidoo',true,5],['worksled',false,6]] as const){
    const runs=ways.slice(0,few).map(way=>ride(name,way,99,pro)),sum=(f:(r:typeof runs[number])=>number)=>runs.reduce((all,r)=>all+f(r),0),share=sum(r=>r.air)/sum(r=>r.time)
    for(const r of runs){expect(r.far).toBeGreaterThan(430);expect(r.slowest).toBeGreaterThan(.5)}
    if(name==='skidoo'){expect(share).toBeGreaterThan(.08);expect(share).toBeLessThan(.5);expect(Math.max(...runs.map(r=>r.high))).toBeLessThan(5)}
  }
  const slow=ways.slice(0,4).map(way=>ride('skidoo',way,5))
  for(const r of slow)expect(r.air/r.time).toBeLessThan(.02)
})

// To be met later: at full speed on the pro way it falls on some of the drifts.
test.fails('on the pro way it stays on its feet over the drifts at full speed',{timeout:60_000},()=>{
  for(const way of ways.slice(0,5)){const r=ride('skidoo',way,99,false,true);expect(r.far).toBeGreaterThan(430);expect(r.slowest).toBeGreaterThan(.5)}
})

test('a car comes across too',()=>{
  for(const way of ways.slice(0,4)){
    mount(rides.w124);v.pro=undefined
    v.pos.set(way.x,snowTop(way.x,way.z),way.z);v.angle=way.angle;v.speed=v.slip=v.vy=0;v.airborne=false
    let t=0
    for(;t<90&&Math.hypot(v.pos.x-way.x,v.pos.z-way.z)<150;t+=1/120)v.ride.step(v,1/120,{...coast,gas:true})
    expect(t).toBeLessThan(80)
  }
})

test('the drifts are uneven, the ice shows in places, and the usual snow leaves the river bare',()=>{
  const deep:number[]=[]
  for(const {x,z,angle} of ways)for(let d=0;d<440;d+=1.3)deep.push(fallen(x+d*Math.sin(angle),z-d*Math.cos(angle)))
  deep.sort((a,b)=>a-b)
  const at=(share:number)=>deep[Math.floor(share*(deep.length-1))]
  expect(at(.04)).toBeLessThan(.12);expect(at(.5)).toBeGreaterThan(.35);expect(at(.97)).toBeGreaterThan(1)
  setThick(false)
  for(const {x,z,angle} of ways)for(let d=0;d<440;d+=7){
    const u=x+d*Math.sin(angle),w=z-d*Math.cos(angle)
    expect([fallen(u,w),firmAt(u,w)]).toEqual([0,groundHeight(u,w)])
  }
})

test('the ice track, the way to it, the fisher’s place and what somebody shovels are bare',()=>{
  const track=courses.find(c=>c.slug==='jaarata')!
  for(let x=520;x<1010;x+=3)for(let z=-420;z<-235;z+=3)if(onIceTrack(x,z)&&cover(x,z,ICE)==='ice')expect(fallen(x,z)).toBe(0)
  for(const [x,z] of track.way)expect(fallen(x,z)).toBeLessThan(.01)
  // On the bank lies what the land has.
  const way=()=>Array.from({length:174},(_,i)=>fallen(925+3*Math.floor(i/3),-406+6*(i%3))),much=way()
  setThick(false);way().forEach((usual,i)=>expect(much[i]).toBeLessThan(3*usual+.01));setThick(true)
  for(const [x,z] of fishermanSolids)expect(fallen(x,z)).toBeLessThan(.25)
  const {x,z}=ways[0]
  shovelled.push([x+30,z+300,5,x+60,z+300])
  expect(fallen(x+45,z+300)).toBeLessThan(.4)
})

test('the snow meets the shore without a step beyond that of the bank',()=>{
  const steps:number[]=[]
  for(let z=-600;z<1350;z+=9)for(let x=-400;x<1100;x+=.5){
    if((cover(x,z,ICE)==='ice')===(cover(x+.5,z,ICE)==='ice')||![0,.5].some(d=>cover(x+d,z)==='snow')||vehicleHit(x,z,0,{ride:rides.skidoo}))continue
    const top=(d:number)=>snowTop(x+d,z)
    steps.push(Math.abs(top(-.2)-top(.7))-Math.abs(groundHeight(x-.2,z)-groundHeight(x+.7,z)))
  }
  steps.sort((a,b)=>a-b)
  expect(steps.length).toBeGreaterThan(100)
  expect(steps[Math.floor(steps.length*.95)]).toBeLessThan(.45)
})

test('the groomed trail over the river is calm to ride and has no wall beside it',()=>{
  // By a road lie its plough's banks, which are as steep on land.
  const icy=pistes.filter(p=>p.sled).flatMap(({line,half})=>[...along(line,1)].filter(({x,z,u,w})=>[0,1].every(d=>cover(x+u*d,z+w*d,ICE)==='ice'&&cover(x+u*d,z+w*d)==='ice'&&!onStream(x+u*d,z+w*d,ICE)&&ploughed(x,z)>3.9)).map(p=>({...p,half})))
  expect(icy.length).toBeGreaterThan(50)
  let steep=0,bumpy=0
  for(const {x,z,u,w,half} of icy){
    expect(fallen(x,z)).toBeLessThan(.6)
    bumpy=Math.max(bumpy,Math.abs(snowTop(x+u,z+w)-snowTop(x,z)))
    for(const side of [-1,1])for(let o=half-.4;o<half+4;o+=.4){const at=(o:number)=>snowTop(x-w*o*side,z+u*o*side);if([o,o+.4].every(o=>cover(x-w*o*side,z+u*o*side)==='ice'))steep=Math.max(steep,Math.abs(at(o+.4)-at(o))/.4)}
  }
  expect([steep<1.2,bumpy<.3,steep,bumpy]).toEqual([true,true,steep,bumpy])
})

test('tracks are pressed into the loose snow on the drifts, not through them',()=>{
  const tracks=trails(new Scene),walker=createWalker(),{x,z,angle}=ways[0]
  mount(rides.skidoo);v.pos.set(x,snowTop(x,z),z);v.angle=angle;v.speed=v.slip=v.vy=0;v.airborne=false
  let low=9
  for(let t=0;t<12;t+=1/120){
    v.ride.step(v,1/120,{...coast,gas:v.speed<6})
    tracks.update(v,[[-.5,-1,.17,SKI],[.5,-1,.17,SKI],[0,.6,.5,TRACK]],walker,false)
    if(!v.airborne)low=Math.min(low,v.pos.y-firmAt(v.pos.x,v.pos.z,v.pos.y))
  }
  expect(low).toBeGreaterThan(-.02)
})
