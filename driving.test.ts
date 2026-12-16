import {beforeEach,expect,test} from 'vitest'
import {drive,place,vehicle} from './driving.js'
import {point} from './stage.js'

function run(seconds:number,{gas=false,brake=false,hand=false,input=0}={}){
  let travelled=0
  for(let t=0;t<seconds;t+=1/120)travelled+=drive(1/120,gas,brake,hand,input)
  return travelled
}

beforeEach(()=>{
  vehicle.bus=vehicle.cycling=false
  const start=point(432)
  place(start.x,start.z)
})

test('accelerating follows the main road',()=>{
  expect(run(3,{gas:true})).toBeGreaterThan(10)
  expect(vehicle.speed).toBeGreaterThan(8)
  expect(vehicle.road?.street.name).toBe('Keskustie')
})

test('holding the brake at a standstill reverses',()=>{
  run(1,{brake:true})
  expect(vehicle.speed).toBeLessThan(0)
})

test('a handbrake turn at speed slides the rear',()=>{
  run(3,{gas:true})
  run(.4,{gas:true,hand:true,input:1})
  expect(Math.abs(vehicle.slip)).toBeGreaterThan(.05)
})

test('driving off the road stops at the first obstacle',()=>{
  vehicle.angle+=Math.PI/2
  run(20,{gas:true})
  expect(vehicle.speed).toBe(0)
})
