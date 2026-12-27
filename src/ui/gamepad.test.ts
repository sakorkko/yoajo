import {beforeEach,expect,test,vi} from 'vitest'
// Endless level ground, in place of the town, that breaks off where `edge` says.
const land=vi.hoisted(()=>({edge:Infinity,kind:'road'}))
vi.mock('../map/surfaces.js',async real=>({...await real<typeof import('../map/surfaces.js')>(),
  cover:()=>land.kind,groundHeight:(_x:number,z:number)=>-z>land.edge?0:50,vehicleHit:()=>undefined,blocked:()=>false,perch:()=>undefined}))
import {coast,mount,rides,vehicle as v} from '../rides/driving.js'
import {axis,dress,trigger} from './gamepad.js'
import {createRecorder,decodeGhost,encodeGhost,keysAt} from '../missions/ghost.js'
import {t} from '../page/i18n.js'
import {body} from '../rides/pro.js'
import type {Input,RideName} from '../rides/rides.js'
import {setWinter} from '../weather/season.js'
import {settle} from '../rides/sledBody.js'
import {lift} from '../rides/sledding.js'

const run=(seconds:number,input:Partial<Input>)=>{for(let t=0;t<seconds;t+=1/120)v.ride.step(v,1/120,{...coast,...input})}
function stand(ride:RideName,pro=false){
  land.edge=Infinity;lift();settle()
  Object.assign(body,{skid:0,yaw:0,wheel:0,ax:0,ay:0,hands:0,foot:0,sway:0,crank:0,open:false,kick:0})
  mount(rides[ride]);v.pro=pro?rides[ride].pro:undefined;v.loose=pro?rides[ride].loose:undefined
  Object.assign(v,{angle:0,speed:0,slip:0,steer:0,pitch:0,roll:0,vy:0,airborne:false,height:0});v.pos.set(0,50,0)
}
beforeEach(()=>setWinter(false))

test('sticks rest in the middle and reach the end, gently at first',()=>{
  for(const [of,small] of [[axis,.1],[trigger,.04]] as const){
    expect(of(small)).toBeCloseTo(0,9)
    expect(of(1)).toBe(1)
    expect(of(.5)).toBeGreaterThan(.1);expect(of(.5)).toBeLessThan(.5)
  }
  expect(axis(-1)).toBe(-1)
})

test('a trigger pressed all the way drives as the key does, and halfway more slowly',()=>{
  for(const [ride,pro] of [['coupe',false],['coupe',true],['trike',false],['potkuri',false],['skidoo',false]] as const){
    const drive=(far:Partial<Input>)=>{stand(ride,pro);run(3,{gas:true,steer:.3,...far});const fast=v.speed;run(.3,{brake:true,...far});return [fast,fast-v.speed,v.pos.x,v.pos.z]}
    const key=drive({}),full=drive({open:1,press:1}),half=drive({open:.4,press:.4})
    expect(full,ride).toEqual(key)
    expect(half[0],ride).toBeLessThan(key[0]*.95);expect(half[0],ride).toBeGreaterThan(.2)
    expect(half[1],ride).toBeLessThan(key[1])
  }
})

test('the stick takes a sled round in the air on both ways of handling, back and forth',()=>{
  for(const pro of [false,true])for(const weight of [-1,1]){
    stand('skidoo',pro);v.speed=20;land.edge=10
    let turned=0,last=v.pitch
    for(let n=0;n<330;n++){
      run(1/120,{weight:v.airborne?weight:undefined})
      if(v.airborne)turned+=Math.atan2(Math.sin(v.pitch-last),Math.cos(v.pitch-last))
      last=v.pitch
    }
    expect(turned*weight,`${pro} ${weight}`).toBeGreaterThan(3)
  }
})

test('the stick takes a sled that is ridden as a body round in the air too',()=>{
  for(const weight of [-1,1]){
    stand('skidoo');v.body=v.ride.body;v.speed=20;land.edge=10
    let turned=0,last=v.pitch
    for(let n=0;n<330;n++){
      run(1/120,{weight:v.airborne?weight:undefined})
      if(v.airborne)turned+=Math.atan2(Math.sin(v.pitch-last),Math.cos(v.pitch-last))
      last=v.pitch
    }
    expect(turned*weight,`${weight}`).toBeGreaterThan(3)
  }
})

test('a ghost remembers how far the pedals and the wheel went, and keys as before',()=>{
  const recorder=createRecorder(),said:Input[]=[
    {...coast,gas:true,steer:-1},{...coast,brake:true,hand:true,shift:true,steer:1},{...coast,gas:true,steer:.4,open:.5,clutch:true},{...coast,brake:true,press:.02,steer:0},
  ]
  said.forEach((input,n)=>recorder.push(n*.1,n,0,0,0,input))
  const keys=recorder.keys()
  expect(keys.slice(0,2)).toBe(String.fromCharCode(48+1,48+2+4+16+64))
  const saved=decodeGhost(encodeGhost(1,[],recorder.samples(),keys),0),at=(n:number)=>keysAt({samples:saved.samples!,keys:saved.keys},n*.1)
  expect(at(0)).toEqual(said[0]);expect(at(1)).toEqual(said[1])
  expect(at(2)).toMatchObject({gas:true,brake:false,clutch:true,hand:false})
  expect(at(2).steer).toBeCloseTo(.4,1);expect(at(2).open).toBeCloseTo(.5,0)
  expect(at(3)).toMatchObject({gas:false,brake:true,steer:0})
})

test('the texts show the buttons of the pad, and leave out what it has none for',()=>{
  const shown=(key:Parameters<typeof t>[0],sony=false,foot=false)=>{const e=document.createElement('div');e.innerHTML=dress(t(key),sony,v,foot);return e}
  stand('coupe')
  const keys=[...shown('controlsCar').querySelectorAll('kbd')].map(k=>k.textContent)
  expect(keys).toEqual(['RT','LT','L','A','RB','LB','RT+LT','Y','X','','R'])
  expect(shown('controlsCar',true).querySelectorAll('kbd')[4].textContent).toBe('R1')
  expect(shown('controlsCar',true).querySelectorAll('kbd')[3].querySelector('svg')).toBeTruthy()
  expect(shown('promptWalk',false,true).querySelector('kbd')!.textContent).toBe('L')
  expect(shown('help').textContent).not.toMatch(/talli|Enter/)
  expect(shown('getIn').textContent).toBe('Y Nouse kyytiin')
  stand('skidoo',true)
  expect([...shown('controlsSledPro').querySelectorAll('kbd')].map(k=>k.textContent)).toContain('R↑')
  expect(shown('controlsSledPro').textContent).not.toMatch(/naputta/)
})
