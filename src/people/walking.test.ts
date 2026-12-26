import {beforeEach,expect,test} from 'vitest'
import {coast,drive,mount,place,rides,vehicle} from '../rides/driving.js'
import '../town/placement.js'
import {setThick,setWinter} from '../weather/season.js'
import {point} from '../render/stage.js'
import {fence,groundHeight,obstacle} from '../map/surfaces.js'
import {canEnterCar,createWalker,enterCar,exitCar,footBlocked,stepWalk} from './walking.js'

function walk(w:ReturnType<typeof createWalker>,seconds:number,{forward=0,right=0,sprint=false,jump=false}={},car?:typeof vehicle){
  let moved=0
  for(let t=0;t<seconds;t+=1/120)moved+=stepWalk(w,1/120,{forward,right,sprint,jump},car)
  return moved
}

beforeEach(()=>{
  mount(rides.coupe)
  const start=point(432)
  place(start.x,start.z)
})

test('walking into a wall stops you',()=>{
  const w=createWalker()
  expect(exitCar(w,vehicle)).toBe(true)
  // Face east off Keskustie directly towards the roadside buildings.
  w.yaw=Math.PI/2
  walk(w,15,{forward:1,sprint:true},vehicle)
  const lastStep=stepWalk(w,1/120,{forward:1,right:0,sprint:true,jump:false},vehicle)
  expect(lastStep).toBe(0)
  expect(footBlocked(w.pos.x,w.pos.z,w.pos.y,vehicle)).toBe(false)
})

test('a walker inside a trunk can step clear and walk away',()=>{
  const w=createWalker()
  obstacle(100.25,400.25,.46,.46,8)
  w.pos.set(100.25,groundHeight(100.25,400.25),400.25)
  walk(w,.1)
  expect(footBlocked(w.pos.x,w.pos.z,w.pos.y)).toBe(false)
  w.yaw=Math.atan2(w.pos.x-100.25,400.25-w.pos.z)
  expect(walk(w,1,{forward:1})).toBeGreaterThan(1.5)
})

test('a jump rises roughly a metre and lands at ground height',()=>{
  const w=createWalker()
  expect(exitCar(w,vehicle)).toBe(true)
  const startY=groundHeight(w.pos.x,w.pos.z,w.pos.y)
  let peak=startY
  stepWalk(w,1/120,{forward:0,right:0,sprint:false,jump:true},vehicle)
  expect(w.grounded).toBe(false)
  for(let t=0;t<1.2;t+=1/120){
    stepWalk(w,1/120,{forward:0,right:0,sprint:false,jump:false},vehicle)
    if(w.pos.y>peak)peak=w.pos.y
  }
  expect(peak-startY).toBeGreaterThan(.9)
  expect(peak-startY).toBeLessThan(1.1)
  expect(w.grounded).toBe(true)
  expect(w.pos.y).toBeCloseTo(groundHeight(w.pos.x,w.pos.z,w.pos.y),4)
})

test('getting out then back in restores the parked car',()=>{
  const w=createWalker()
  const parkedX=vehicle.pos.x,parkedZ=vehicle.pos.z,parkedAngle=vehicle.angle
  vehicle.speed=5
  expect(exitCar(w,vehicle)).toBe(false)
  vehicle.speed=0
  expect(exitCar(w,vehicle)).toBe(true)
  expect(canEnterCar(w,vehicle)).toBe(true)

  // Walking away puts the car out of reach; walking back brings it in range again.
  w.yaw=vehicle.angle
  walk(w,2,{forward:1,sprint:true},vehicle)
  expect(canEnterCar(w,vehicle)).toBe(false)
  expect(enterCar(w,vehicle)).toBe(false)

  w.yaw=vehicle.angle+Math.PI
  walk(w,2,{forward:1,sprint:true},vehicle)
  expect(canEnterCar(w,vehicle)).toBe(true)
  expect(enterCar(w,vehicle)).toBe(true)
  expect(w.active).toBe(false)
  expect(vehicle.pos.x).toBe(parkedX)
  expect(vehicle.pos.z).toBe(parkedZ)
  expect(vehicle.angle).toBe(parkedAngle)

  let travelled=0
  for(let t=0;t<2;t+=1/120)travelled+=drive(1/120,{...coast,gas:true})
  expect(travelled).toBeGreaterThan(5)
})

test('the parked helicopter is solid along its tail boom and lets the pilot out clear of it',()=>{
  mount(rides.heli)
  const {pos,angle}=vehicle,behind=(d:number)=>footBlocked(pos.x-Math.sin(angle)*d,pos.z+Math.cos(angle)*d,pos.y,vehicle)
  expect(behind(5.5)).toBe(true)
  expect(behind(7)).toBe(false)
  expect(behind(-3)).toBe(false)
  const w=createWalker()
  expect(exitCar(w,vehicle)).toBe(true)
  expect(footBlocked(w.pos.x,w.pos.z,w.pos.y,vehicle)).toBe(false)
  // Walking back from the door and in towards the boom ends beside it.
  w.yaw=angle+Math.PI
  walk(w,2,{forward:1},vehicle)
  w.yaw=angle+Math.PI/2
  walk(w,3,{forward:1},vehicle)
  // The boom is far thinner than the cabin.
  const side=(w.pos.x-pos.x)*Math.cos(angle)+(w.pos.z-pos.z)*Math.sin(angle)
  expect(side).toBeLessThan(-.8)
  expect(side).toBeGreaterThan(-1)
})

test('a running jump clears a guard rail but no fence, and can end on top of a box',()=>{
  // Another test file may have left more snow in the storage they share.
  setWinter(true);setThick(false)
  fence([[60,400],[80,400]],.73,.4)
  fence([[60,380],[80,380]],1.4,.1)
  obstacle(100,380,3,3,.8)
  const w=createWalker(),leap=(x:number,z:number)=>{
    w.pos.set(x,groundHeight(x,z+2.2),z+2.2);w.vy=0;w.grounded=true;w.yaw=0
    walk(w,.1,{forward:1,sprint:true});walk(w,1/120,{forward:1,sprint:true,jump:true})
    walk(w,.75,{forward:1,sprint:true})
    return w.pos.z-z
  }
  expect(leap(70,400)).toBeLessThan(-1)
  expect(leap(70,380)).toBeGreaterThan(.4)
  leap(100,381)
  expect(w.grounded).toBe(true)
  expect(w.pos.y-groundHeight(100,380)).toBeCloseTo(.8,2)
})
