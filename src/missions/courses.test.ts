import {afterEach,expect,test} from 'vitest'
import {courses,suits} from './courses.js'
import {coast,drive,mount,nearest,place,rides,vehicle as v} from '../rides/driving.js'
import '../town/placement.js'
import type {RideName} from '../rides/rides.js'
import {setWinter} from '../weather/season.js'
import {smoothOver,snowTop} from '../snow/snowpack.js'
import {blocked} from '../map/surfaces.js'
import {advance,checkpoints} from './trials.js'

type Place=[x:number,z:number]
const far=([x,z]:Place,[u,w]:Place)=>Math.hypot(x-u,z-w)
const turned=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))

/** Drives a course through its gates, no faster than `top` m/s and in the bends `side` m/s² sideways, and returns the seconds and the hits. */
function lap(slug:string,ride:RideName,top:number,side:number,pro=false,body=false){
  const c=courses.find(c=>c.slug===slug)!,[x,z,angle]=c.start,dt=1/60
  setWinter(!!c.season);smoothOver();mount(rides[ride])
  if(pro)v.loose=v.ride.loose
  if(body)v.body=v.ride.body
  const gates=checkpoints(c.gates)
  place(x,z,Math.cos(nearest(x,z).street.angle-Math.atan2(gates[0].x-x,z-gates[0].z))<0)
  if(angle!==undefined){v.pos.set(x,snowTop(x,z),z);v.angle=angle}
  expect(blocked(v.pos.x,v.pos.z,v.angle,v,v.pos.y)).toBe(false)
  const points:Place[]=[[v.pos.x,v.pos.z],...Array.from({length:c.laps??1},()=>c.way).flat()],path:Place[]=[]
  points.slice(1).forEach((q,i)=>{
    const p=points[i],n=Math.max(1,Math.round(far(p,q)/2))
    for(let k=0;k<n;k++)path.push([p[0]+(q[0]-p[0])*k/n,p[1]+(q[1]-p[1])*k/n])
  })
  path.push(points.at(-1)!)
  const last=path.length-1,at=(i:number)=>path[Math.max(0,Math.min(last,i))],mean=(i:number,k:0|1)=>[-3,-2,-1,0,1,2,3].reduce((sum,d)=>sum+at(i+d)[k],0)/7
  const line=path.map((p,i):Place=>i<3?p:[mean(i,0),mean(i,1)])
  const limit=line.map((p,i)=>{
    const a=line[Math.max(0,i-3)],b=line[Math.min(last,i+3)]
    return Math.min(top,Math.max(4,Math.sqrt(side/Math.max(1e-4,Math.abs(turned(Math.atan2(b[0]-p[0],p[1]-b[1])-Math.atan2(p[0]-a[0],a[1]-p[1])))/6))))
  })
  for(let i=last-1;i>=0;i--)limit[i]=Math.min(limit[i],Math.sqrt(limit[i+1]**2+2.8*side))
  let i=0,next=0,time=0,hits=0
  for(;next<gates.length&&time<c.par*1.5;time+=dt){
    const here:Place=[v.pos.x,v.pos.z]
    while(i<last&&far(line[i+1],here)<=far(line[i],here))i++
    const to=line[Math.min(last,i+Math.round(Math.max(3,v.speed*.35)))],off=turned(Math.atan2(to[0]-here[0],here[1]-to[1])-v.angle+v.slip)
    drive(dt,{...coast,gas:v.speed<limit[i]-.5,brake:v.speed>limit[i]+1,steer:Math.max(-1,Math.min(1,3*off))})
    if(v.crash){hits++;v.crash=undefined}
    next=advance(gates,next,v.pos)
  }
  expect([slug,next]).toEqual([slug,gates.length])
  return {time,hits,par:c.par}
}
afterEach(()=>{setWinter(true)})

// A script that goes along the middle of the way comes in somewhat after the target.
test.for([
  ['kylan-kierros','felicia',40,5],['jaarata','w124',40,3],['jaarata','skidoo',30,4],['hankikierros','skidoo',24,4],['hankikierros','skidoo',24,4,true],['ossauskosken-lenkki','w124',42,5],
] as const)('%s can be driven in the %s without a hit, near its target',{timeout:60_000},([slug,ride,top,side,pro])=>{
  const {time,hits,par}=lap(slug,ride,top,side,pro)
  expect(hits).toBe(0)
  expect(time/par).toBeGreaterThan(.97);expect(time/par).toBeLessThan(1.25)
})

// To be met later: the script cannot bring a sled on the pro way round the tight bends in deep snow.
test.fails('hankikierros can be driven in the skidoo on the pro way',{timeout:60_000},()=>{
  expect(lap('hankikierros','skidoo',24,4,false,true).hits).toBe(0)
})

test('every course starts and ends at one gate, passes the way in order, and lends a ride that suits it',()=>{
  for(const c of courses){
    const [x,z]=c.gates[0]
    expect(c.gates.at(-1)).toEqual(c.gates[0])
    expect(suits(c,c.lends)).toBe(true)
    for(const [u,w] of [c.way[0],c.way.at(-1)!])expect(Math.hypot(u-x,w-z)).toBeLessThan(3)
  }
  expect(new Set(courses.map(c=>c.slug)).size).toBe(courses.length)
})
