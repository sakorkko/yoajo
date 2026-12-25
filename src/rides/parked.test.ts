import {beforeEach,expect,test} from 'vitest'
import {mount,rides,vehicle} from './driving.js'
import {reachable,type Parked} from './parked.js'
import {vehicles} from '../town/placement.js'
import {setWinter} from '../weather/season.js'
import {blocked,groundHeight} from '../map/surfaces.js'
import {createWalker,exitCar,footBlocked} from '../people/walking.js'

beforeEach(()=>{
  setWinter(true)
  for(const p of vehicles)p.putBack()
  mount(rides.coupe)
  vehicle.pos.set(0,0,0)
})
const car=vehicles.find(p=>p.name==='car-suv')!,sled=vehicles.find(p=>p.spot!.winter)!
// Someone standing a metre from the side of a vehicle.
function beside({pos:{x,z},angle,ride}:Parked,side=1){
  const w=createWalker(),out=side*(ride.box.w+1),u=x+Math.cos(angle)*out,t=z+Math.sin(angle)*out
  w.active=true;w.pos.set(u,groundHeight(u,t),t)
  return w
}

test('every kind of vehicle in the town can be got into, the nearest first',()=>{
  expect(new Set(vehicles.map(p=>p.name)).size).toBe(11)
  for(const p of vehicles)expect(reachable(beside(p),vehicle,vehicles)).toBeTruthy()
  const w=beside(car)
  expect(reachable(w,vehicle,vehicles)).toBe(car)
  vehicle.pos.copy(w.pos)
  expect(reachable(w,vehicle,vehicles)).toBe(vehicle)
})

test('a parked car is solid until it is taken, then where it is left, and in its bay again once put back',()=>{
  const {x,y,z}=car.pos,{angle}=car,solid=(x:number,z:number)=>blocked(x,z,angle,vehicle)
  mount(car.ride)
  expect(solid(x,z)).toBe(true)
  car.take()
  expect(solid(x,z)).toBe(false)
  expect(reachable(beside(car),vehicle,vehicles)).not.toBe(car)
  // Out of the bays along the car's own way.
  const u=x+Math.sin(angle)*9,t=z-Math.cos(angle)*9
  expect(solid(u,t)).toBe(false)
  car.leave(vehicle.pos.set(u,y,t),angle)
  vehicle.pos.set(0,0,0)
  expect([solid(x,z),solid(u,t)]).toEqual([false,true])
  expect(reachable(beside(car),vehicle,vehicles)).toBe(car)
  car.putBack()
  expect([solid(x,z),solid(u,t)]).toEqual([true,false])
})

test('one gets out of every kind of vehicle where it stands, clear of its neighbours',()=>{
  for(const p of new Map(vehicles.map(p=>[p.name,p])).values()){
    p.take();mount(p.ride)
    vehicle.pos.set(p.pos.x,groundHeight(p.pos.x,p.pos.z),p.pos.z);vehicle.angle=p.angle
    const w=createWalker()
    expect(exitCar(w,vehicle),p.name).toBe(true)
    expect(footBlocked(w.pos.x,w.pos.z,w.pos.y,vehicle),p.name).toBe(false)
    p.putBack()
  }
})

test('a yard snowmobile is there in winter only, unless someone left it elsewhere',()=>{
  const {x,z}=sled.pos,there=()=>[reachable(beside(sled),vehicle,vehicles)===sled,blocked(sled.pos.x,sled.pos.z,sled.angle,{ride:sled.ride})]
  expect(there()).toEqual([true,true])
  setWinter(false)
  expect(there()).toEqual([false,false])
  sled.take();sled.leave(vehicle.pos.clone().set(x+1,sled.pos.y,z),sled.angle)
  expect(there()).toEqual([true,true])
})
