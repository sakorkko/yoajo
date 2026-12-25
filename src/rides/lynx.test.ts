import {expect,test} from 'vitest'
import {coast,drive,mount,rides,vehicle} from './driving.js'
import {lynxAt} from '../town/farm.js'
import {lynx} from '../town/placement.js'
import {setWinter} from '../weather/season.js'
import {blocked,cover,groundHeight,inside,pointBlocked} from '../map/surfaces.js'
import {createWalker,stepWalk} from '../people/walking.js'
import {reachable} from './parked.js'

const {x,z,angle}=lynxAt
test('the Lynx stands on the gravel of its bay, solid and clear of all else, and one can walk up to it and ride it away in both seasons',()=>{
  expect([inside(x,z,40),cover(x,z)]).toEqual([true,'road'])
  for(const winter of [true,false]){
    setWinter(winter);lynx.putBack();mount(rides.lynx)
    expect(blocked(x,z,angle,vehicle)).toBe(true)
    for(const side of [-1,1]){
      const w=createWalker(),u=x+side*1.4*Math.cos(angle),t=z+side*1.4*Math.sin(angle)
      w.active=true;w.pos.set(u,groundHeight(u,t),t);vehicle.pos.set(0,0,0)
      expect(reachable(w,vehicle,[lynx])).toBe(lynx)
    }
    lynx.take()
    expect(blocked(x,z,angle,vehicle)).toBe(false)
    vehicle.pos.set(x,groundHeight(x,z),z);vehicle.angle=angle
    for(let i=0;i<360;i++)drive(1/120,{...coast,gas:true})
    expect(Math.hypot(vehicle.pos.x-x,vehicle.pos.z-z)).toBeGreaterThan(8)
  }
})

test('a car can drive up to the barn, whose bay has walls on three sides, and one walks in from the yard',()=>{
  lynx.putBack();mount(rides.felicia)
  for(let u=10246;u>10199.6;u-=.5)expect(blocked(u,8549.2,-Math.PI/2,vehicle),String(u)).toBe(false)
  expect([[10190.8,8549.2],[10194,8546.6],[10194,8551.9],[10194,8547.9],[10198,8549.2]].map(([u,t])=>pointBlocked(u,t))).toEqual([true,true,true,false,false])
  const w=createWalker()
  w.active=true;w.pos.set(10201,groundHeight(10201,8547.95),8547.95);w.yaw=-Math.PI/2
  vehicle.pos.set(0,0,0)
  for(let i=0;i<240;i++)stepWalk(w,1/60,{forward:1,right:0,sprint:false,jump:false})
  expect(w.pos.x).toBeLessThan(10195)
  expect(reachable(w,vehicle,[lynx])).toBe(lynx)
})

test('it stands there no more once it is the player’s own',()=>{
  lynx.spot=undefined;lynx.putBack()
  expect(lynx.standing).toBe(false)
})
