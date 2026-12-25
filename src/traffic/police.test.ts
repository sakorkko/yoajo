import {beforeEach,expect,test,vi} from 'vitest'
vi.mock('../render/models.js',()=>({models:{}}))
import {coast,drive,mount,nearest,place,rides,vehicle as v} from '../rides/driving.js'
import {limitAt,locate,loops,trips,type Lane} from './network.js'
import '../town/placement.js'
import {AWAY,CAUGHT,createPolice,fine,limitOn,sees,spots,type About,type Police} from './police.js'
import {setWinter} from '../weather/season.js'
import {blocked,cover,groundHeight} from '../map/surfaces.js'

const DT=1/60
const nobody:About={cars:[],crossing:[],hides:()=>true,off:false}
const far=(a:{x:number,z:number},b:{x:number,z:number})=>Math.hypot(a.x-b.x,a.z-b.z)
const nelostie=trips[0].lane
/** Puts the player on a lane, `u` metres along. */
function onto(lane:Lane,u:number,speed=0){
  const a={x:0,y:0,z:0},b={...a}
  locate(lane,u,a);locate(lane,u+4,b)
  v.pos.set(a.x,groundHeight(a.x,a.z),a.z);v.angle=Math.atan2(b.x-a.x,a.z-b.z);v.speed=speed;v.slip=v.steer=0;v.road=nearest(a.x,a.z)
}
/** Drives the player along a lane, `over` times as fast as the traffic, and calls `each` after every step. Returns how far along they got. */
function run(police:Police,lane:Lane,u:number,seconds:number,over:number,each=()=>{},about=nobody){
  const to={x:0,y:0,z:0}
  for(let t=0;t<seconds;t+=DT){
    for(let d=0;d<12;d++){locate(lane,u,to);if(far(to,v.pos)<Math.max(7,v.speed*.4))u+=1}
    const off=Math.atan2(to.x-v.pos.x,v.pos.z-to.z)-v.angle,turn=Math.atan2(Math.sin(off),Math.cos(off)),want=limitAt(lane,u)*over
    drive(DT,{...coast,gas:v.speed<want,brake:v.speed>want+3,steer:Math.max(-1,Math.min(1,turn*4))})
    police.step(DT,about);each()
  }
  return u
}
/** A patrol car that stands beside the lane `ahead` metres on, facing across it. */
function waits(lane:Lane,u:number){
  const police=createPolice(v,()=>.5),a={x:0,y:0,z:0}
  // Found on its spot, since a car comes about only by chance.
  locate(lane,u,a)
  spots.push([a.x,a.z,v.angle,3]);const all=spots.splice(0,spots.length-1)
  for(let t=0;t<60&&!police.cars.length;t+=.25)police.step(.25,nobody)
  spots.splice(0,1,...all)
  return police
}

beforeEach(()=>{setWinter(false);mount(rides.coupe);place(0,0)})

test('they stand on paved ground with room to leave, and nowhere twice',()=>{
  for(const [x,z,angle] of spots)expect([x,z,blocked(x,z,angle,{ride:rides['car-estate']}),cover(x,z)]).toEqual([x,z,false,'road'])
  expect(limitOn('Keskustie',{x:1150,z:-300})).toBe(50)
  expect(limitOn('Nelostie',{x:5000,z:-5200})).toBe(100)
  expect(fine(45)).toBeLessThan(fine(90))
})

test('only going far over the limit before their eyes starts a chase, and nothing does while they are off',()=>{
  const start=(kmh:number,about=nobody)=>{
    onto(nelostie,3000)
    const police=waits(nelostie,3080)
    expect(police.cars).toHaveLength(1)
    for(let i=0;i<30;i++){onto(nelostie,3000,kmh/3.6);police.step(DT,about)}
    return police.chasing.length
  }
  expect(start(130)).toBe(0)
  expect(start(150)).toBe(1)
  expect(start(150,{...nobody,off:true})).toBe(0)
  onto(nelostie,3000)
  const police=waits(nelostie,3080)
  mount(rides.heli)
  for(let i=0;i<30;i++){onto(nelostie,3000,45);police.step(DT,nobody)}
  expect(police.chasing).toHaveLength(0)
})

test.each([['the town',loops.car,300,1.7],['Nelostie',nelostie,9000,1.1],['gravel and winter',trips[8].lane,2600,.8]] as const)('a car keeps after the player through %s without getting stuck',(name,lane,from,over)=>{
  setWinter(name.includes('winter'))
  onto(lane,from,12)
  const police=createPolice(v,()=>.5)
  const u=run(police,lane,from,3,1)
  police.start()
  let near=0,still=0,most=0,steps=0
  run(police,lane,u,100,over,()=>{
    const [car]=police.chasing
    if(!car)return
    steps++
    if(far(car.v.pos,v.pos)<SIGHTED)near++
    still=Math.abs(car.v.speed)<1&&Math.abs(v.speed)>8?still+DT:0;most=Math.max(most,still)
  })
  const got=[steps*DT,near/steps,most]
  expect(got[0],String(got)).toBeGreaterThan(60)
  expect(got[1],String(got)).toBeGreaterThan(.5)
  expect(got[2],String(got)).toBeLessThan(4)
})
const SIGHTED=150

test('from every spot a car gets onto the road and after whoever tears past',()=>{
  const lanes=[...trips.map(t=>t.lane),loops.car]
  for(const spot of [...spots]){
    const [x,z,angle,out]=spot,gate={x:x+out*Math.sin(angle),z:z-out*Math.cos(angle)}
    const near=lanes.flatMap(lane=>[...lane.x].map((at,i)=>({lane,u:i*lane.length/lane.x.length,d:far({x:at,z:lane.z[i]},gate)}))).filter(({lane,u})=>u>150&&u<lane.length-500).sort((a,b)=>a.d-b.d)[0]
    // The end of Keskustie has no lane.
    if(near.d>8)continue
    onto(near.lane,near.u-130,10)
    const police=createPolice(v,()=>.5),all=spots.splice(0,spots.length)
    spots.push(spot)
    for(let t=0;t<60&&!police.cars.length;t+=.25)police.step(.25,nobody)
    spots.splice(0,1,...all)
    v.speed=45;police.step(DT,nobody);police.step(.25,nobody)
    run(police,near.lane,near.u-120,16,1)
    const [car]=police.cars
    expect([x,z,car.doing,far(car.v.pos,{x,z})>60]).toEqual([x,z,'chase',true])
  }
})

test('standing still beside them ends it with a fine, and the player goes on',()=>{
  onto(nelostie,3000)
  const police=waits(nelostie,3060)
  for(let i=0;i<20;i++){onto(nelostie,3000,45);police.step(DT,nobody)}
  expect(police.chasing).toHaveLength(1)
  let news
  for(let t=0;t<30&&!news;t+=DT){drive(DT,{...coast,brake:v.speed>1});if(v.speed<1)v.speed=0;police.step(DT,nobody);news=police.news()}
  expect(news).toMatchObject({end:'caught',cars:1,kmh:162})
  expect([police.held,police.chasing.length]).toEqual([true,0])
  for(let t=0;t<4;t+=DT)police.step(DT,nobody)
  expect(police.held).toBe(false)
  expect(CAUGHT).toBeLessThan(3)
})

test('out of their sight for long enough one has got away, and a wall hides one',()=>{
  onto(nelostie,3000)
  const police=waits(nelostie,3060)
  for(let i=0;i<20;i++){onto(nelostie,3000,45);police.step(DT,nobody)}
  // As if they had stopped: the player leaves in leaps that count as driving.
  let news,seconds=0
  for(let u=3000;u<9000&&!news;u+=2){onto(nelostie,u,120);police.step(DT,nobody);seconds+=DT;news=police.news()}
  expect(news).toMatchObject({end:'away'})
  expect(seconds).toBeGreaterThan(AWAY)
  // Across the town hall.
  expect(sees({x:1070,z:-354},{x:1165,z:-354})).toBe(false)
})

test('one that comes the other way does not run into the player',()=>{
  onto(nelostie,3000,25)
  const police=waits(nelostie,3160),[car]=police.cars
  onto(nelostie,3000,45);car.v.angle=v.angle+Math.PI;car.gate=undefined
  car.v.pos.x-=3.6*Math.cos(v.angle);car.v.pos.z-=3.6*Math.sin(v.angle)
  let least=99
  run(police,nelostie,3000,8,1.1,()=>{least=Math.min(least,v.speed)})
  expect(police.chasing).toHaveLength(1)
  expect(least).toBeGreaterThan(22)
})

test('a chase started from code brings two cars and ends when told',()=>{
  onto(loops.car,300)
  const police=createPolice(v),about={...nobody,off:true}
  const u=run(police,loops.car,300,4,1,()=>{},about)
  police.start(2)
  run(police,loops.car,u,6,1,()=>{},about)
  expect(police.chasing).toHaveLength(2)
  for(const {v:{pos}} of police.chasing)expect(far(pos,v.pos)).toBeLessThan(500)
  police.stop()
  expect([police.chasing.length,police.news()]).toEqual([0,undefined])
})
