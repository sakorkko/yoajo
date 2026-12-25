import {expect,test} from 'vitest'
import {coast,drive,mount,nearest,rides,vehicle} from './driving.js'
import {tractorAt} from '../town/farm.js'
import {tractor} from '../town/placement.js'
import {setWinter} from '../weather/season.js'
import {blocked,cover,groundHeight} from '../map/surfaces.js'

test('the parked tractor is solid until the player takes it, and drives out of the yard from there',()=>{
  const {x,z,angle}=tractorAt
  mount(rides.tractor)
  vehicle.pos.set(x,groundHeight(x,z),z);vehicle.angle=angle
  expect(blocked(x,z,angle,vehicle)).toBe(true)
  tractor.take()
  expect(blocked(x,z,angle,vehicle)).toBe(false)
  const ways=[true,false].map(gas=>{
    mount(rides.tractor);vehicle.pos.set(x,groundHeight(x,z),z);vehicle.angle=angle
    for(let i=0;i<240;i++)drive(1/120,{...coast,gas,brake:!gas})
    return Math.hypot(vehicle.pos.x-x,vehicle.pos.z-z)
  })
  expect(Math.max(...ways)).toBeGreaterThan(4)
  tractor.putBack()
})

test('the tractor does 40 km/h on the road and keeps most of it on a field and half in deep snow',()=>{
  const top=(x:number,z:number,ground:string)=>{
    mount(rides.tractor);vehicle.angle=ground==='road'?nearest(x,z).street.angle:0
    for(let i=0;i<2400;i++){
      vehicle.pos.set(x,groundHeight(x,z),z)
      if(!i)expect(cover(x,z,vehicle.pos.y)).toBe(ground)
      drive(1/120,{...coast,gas:true,shift:true})
    }
    expect(vehicle.lift).toBe(0)
    return vehicle.speed*3.6
  }
  for(const winter of [true,false]){
    setWinter(winter)
    const road=top(247,80.2,'road')
    expect(road).toBeGreaterThan(37);expect(road).toBeLessThan(43)
    expect(top(2075,-1935,winter?'snow':'grass')).toBeGreaterThan(winter?16:28)
  }
})
