import {expect,test} from 'vitest'
import {createDrift,worth} from './drift.js'
import {coast,drive,mount,place,rides,vehicle as v} from './driving.js'
import {body} from './pro.js'
import type {Input,RideName} from './rides.js'
import {setThick,setWinter} from '../weather/season.js'
import {groundHeight} from '../map/surfaces.js'
import '../town/placement.js'

// On the wide river ice by default, where there is room to slide.
let drift=createDrift()
function ready(name:RideName,pro:boolean,winter:boolean,speed:number,[x,z,angle]:readonly [number,number,number]=[760,-600,0]){
  // Another test file may have left more snow in the storage they share, which lies in drifts on the ice.
  setWinter(winter);setThick(false);mount(rides[name]);place(x,z)
  Object.assign(body,{yaw:0,wheel:speed,ax:0,ay:0,hands:0,foot:0,sway:0,crank:0,open:false,kick:0})
  v.pos.set(x,groundHeight(x,z),z);v.angle=angle;v.speed=speed;v.pro=pro?v.ride.pro:undefined
  drift=createDrift();drift.step(v,1/60);drift.reset()
}
function run(seconds:number,input:Partial<Input>){
  for(let t=0;t<seconds;t+=1/60){
    for(let i=0;i<2;i++)drive(1/120,{...coast,...input})
    const end=drift.step(v,1/60)
    if(end)return end
  }
  return
}
const slide={gas:true,hand:true,steer:1}

test('a held slide scores for as long as it is held, until going round and round wears off',()=>{
  for(const pro of [false,true]){
    ready('coupe',pro,true,17)
    const hold=pro?{gas:true,steer:1}:slide
    expect(run(3,hold)).toBeUndefined()
    const early=drift.pot
    expect(early).toBeGreaterThan(400)
    run(3,hold)
    expect(drift.pot).toBeGreaterThan(early*1.6)
  }
  ready('coupe',false,true,17)
  run(40,slide)
  const pot=drift.pot
  run(20,slide)
  expect(drift.pot).toBeLessThan(pot*1.01)
  expect(drift.times).toBe(1)
})
test('neither a straight run, an ordinary bend nor a slow circle scores',()=>{
  for(const pro of [false,true]){
    ready('coupe',pro,true,20)
    run(3,{gas:true})
    run(2,{steer:.4})
    expect(drift.pot).toBe(0)
    ready('coupe',pro,true,3)
    run(1,{hand:true,steer:1})
    expect(drift.pot).toBe(0)
  }
})
test('rolling straight banks the pot, once',()=>{
  ready('coupe',false,true,17)
  run(1.5,slide)
  const pot=drift.pot
  expect(run(4,{gas:true})).toBe('banked')
  expect(worth(drift)).toBeGreaterThanOrEqual(Math.round(pot/10)*10)
  drift.reset()
  expect(run(4,{gas:true})).toBeUndefined()
})
test('swinging from side to side raises the multiplier',()=>{
  ready('coupe',false,true,20)
  for(const [steer,times] of [[1,1],[-1,2],[1,3]] as const){
    run(1.6,{...slide,steer})
    expect(drift.times).toBe(times)
  }
  expect(worth(drift)).toBeGreaterThan(drift.pot*2.9)
})
test('a crash in the middle of a slide loses the pot, and so does being put elsewhere',()=>{
  // On Keskustie, sliding off into what stands beside it.
  ready('coupe',false,false,17,[1010,-10,.3])
  expect(run(3,slide)).toBe('lost')
  ready('coupe',false,true,17)
  run(1.5,slide)
  place(1170,-629)
  expect(drift.step(v,1/60)).toBe('lost')
})
test('snowmobiles leave no score',()=>{
  ready('lynx',false,true,17)
  run(3,{gas:true,steer:1})
  expect(drift.pot).toBe(0)
})
