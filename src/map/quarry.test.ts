import {beforeEach,expect,test} from 'vitest'
import {coast,drive,mount,place,rides,vehicle} from '../rides/driving.js'
import type {Input} from '../rides/rides.js'
import {createWalker,stepWalk} from '../people/walking.js'
import {setWinter} from '../weather/season.js'
import {fallen} from '../snow/snowpack.js'
import '../town/placement.js'
import {WATERLINE,onPond,pier,pierTop,quarrySolids} from './quarry.js'
import {cover,groundHeight,pointBlocked} from './surfaces.js'
import town from './town.js'

const p=vehicle.pos
const run=(seconds:number,input:Partial<Input>)=>{for(let t=0;t<seconds;t+=1/120)drive(1/120,{...coast,...input})}
const set=(x:number,z:number,angle:number,speed=0)=>{p.set(x,groundHeight(x,z),z);vehicle.angle=angle;vehicle.speed=speed}
beforeEach(()=>{setWinter(false);mount(rides.coupe)})

test('a car drives from where Kivalontie used to end down to the yard at Tikanmonttu and the beach',()=>{
  const way=['Kivalontie','Tikantie'].flatMap(street=>town.roads.filter(([,name,[[,z]]])=>name===street&&z>8880&&z<10841.5)).flatMap(([,name,coords])=>name==='Kivalontie'&&coords[0][0]>12300?[]:coords)
  place(10328.3,8883.1);vehicle.angle=2.2
  for(const [x,z] of [...way,[11949,11517],[11932,11513],[11921,11507]])for(let left=30;Math.hypot(x-p.x,z-p.z)>6;left-=.1){
    const off=Math.atan2(x-p.x,p.z-z)-vehicle.angle,near=Math.hypot(x-p.x,z-p.z)<60
    run(.1,{gas:vehicle.speed<(near||Math.abs(Math.sin(off))>.2?9:25),brake:near&&vehicle.speed>12,steer:Math.max(-1,Math.min(1,3*Math.atan2(Math.sin(off),Math.cos(off))))})
    if(left<0||vehicle.airborne)throw Error(`Stuck or in the air at ${p.x.toFixed()}, ${p.z.toFixed()} on the way to ${x}, ${z}`)
  }
  // On down the sand the water stops it, as elsewhere.
  run(5,{gas:true})
  expect(onPond(p.x,p.z)).toBe(false)
  expect(Math.abs(p.y-WATERLINE)).toBeLessThan(1.2)
},45_000)

test('the pond freezes, and its rock lets nobody up from the ice but many a sled down on it',()=>{
  setWinter(true)
  for(const ride of [rides.coupe,rides.skidoo])for(const [x,z,angle] of [[11870,11510,0],[11870,11512,Math.PI],[11840,11508,-Math.PI/2]]){
    mount(ride);set(x,z,angle,8)
    expect(cover(x,z)).toBe('ice')
    run(6,{gas:true})
    expect(onPond(p.x,p.z)).toBe(true)
    expect(p.y).toBeLessThan(WATERLINE+.9)
  }
  // Between the trees on the north side.
  const x=Array.from({length:60},(_,i)=>11835+i).find(x=>[-.9,0,.9].every(a=>Array.from({length:14},(_,i)=>11478+i).every(z=>!pointBlocked(x+a,z,groundHeight(x,z)))))!
  mount(rides.skidoo);set(x,11479,Math.PI,12)
  const high=p.y
  for(let t=0;t<4&&!(onPond(p.x,p.z)&&!vehicle.airborne);t+=.1)run(.1,{gas:true})
  expect(onPond(p.x,p.z)).toBe(true)
  expect(high-p.y).toBeGreaterThan(1)
  expect(fallen(11860,11512)).toBeGreaterThan(.05)
  // By the beach one drives up again.
  mount(rides.skidoo);set(11903,11504,1.6,6);run(4,{gas:true})
  expect(onPond(p.x,p.z)).toBe(false)
})

test('one walks out along the pier to its end and no farther, and what stands by the pond is on dry land',()=>{
  const w=createWalker(),dx=-Math.sin(pier.yaw),dz=-Math.cos(pier.yaw)
  for(const winter of [false,true]){
    setWinter(winter)
    const x=pier.x-3*dx,z=pier.z-3*dz
    w.pos.set(x,groundHeight(x,z),z);w.yaw=Math.atan2(dx,-dz)
    for(let t=0;t<9;t+=1/120)stepWalk(w,1/120,{forward:1,right:0,sprint:false,jump:false})
    if(!winter){
      expect(pierTop(w.pos.x,w.pos.z)).toBeCloseTo(w.pos.y,1)
      expect((w.pos.x-pier.x)*dx+(w.pos.z-pier.z)*dz).toBeGreaterThan(9.5)
    }
  }
  setWinter(false)
  for(const [x,z] of quarrySolids){expect(onPond(x,z)).toBe(false);expect(pointBlocked(x,z)).toBe(true)}
})
