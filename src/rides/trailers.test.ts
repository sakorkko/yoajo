import {beforeEach,expect,test} from 'vitest'
import {coast,drive,mount,place,rides,vehicle as v} from './driving.js'
import {bays} from '../town/placement.js'
import type {Input} from './rides.js'
import {setThick,setWinter} from '../weather/season.js'
import {smoothOver} from '../snow/snowpack.js'
import {point} from '../render/stage.js'
import {blocked,groundHeight,obstacle,vehicleHit} from '../map/surfaces.js'
import {balls,couplingOf,hook,makes,offered,towed,towerOf,towing,trailers,unhook,type TrailerName} from './trailers.js'

const DT=1/120,wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
function run(seconds:number,input:Partial<Input>={},each=()=>{}){
  for(let t=0;t<seconds;t+=DT){towed(v,DT,()=>drive(DT,{...coast,...input}));each()}
}
const bend=()=>wrap(v.angle-towing()!.angle)
const gap=()=>{const c=couplingOf(towing()!),{back}=towerOf(v)!;return Math.hypot(c.x-v.pos.x+back*Math.sin(v.angle),c.z-v.pos.z-back*Math.cos(v.angle))}
// The straight, level end of a field with nothing on it, by summer.
const field={x:2075,z:-1935}
/** Lets go, and takes all out of the way. */
function home(){unhook();for(const t of trailers)if(t.by){t.by=undefined;t.leave({...t.home,y:groundHeight(t.home.x,t.home.z)},t.home.angle)}}
function tow(name:TrailerName,ride:keyof typeof balls='w124',angle=0,at=field){
  home();mount(rides[ride])
  v.pos.set(at.x,groundHeight(at.x,at.z),at.z);v.angle=angle;v.airborne=false
  const t=trailers.find(t=>t.name===name)!
  hook(t,v);t.pos.set(at.x,v.pos.y,at.z)
  // From wherever it was: a jump puts it straight behind.
  t.ball={x:0,z:0}
  run(.1)
  return t
}
beforeEach(()=>{home();setWinter(false);setThick(false);smoothOver()})

test('a car that backs up to a trailer is offered it, and what cannot tow is not',()=>{
  const t=trailers.find(t=>t.name==='wood')!,c=couplingOf(t)
  const back=(name:keyof typeof rides,askew=0)=>{
    mount(rides[name]);v.angle=t.angle+askew
    const {back}=towerOf(v)??{back:2.3}
    v.pos.set(c.x+(back+.5)*Math.sin(v.angle),t.pos.y,c.z-(back+.5)*Math.cos(v.angle));v.airborne=false
    return offered(v)
  }
  for(const name of Object.keys(balls) as (keyof typeof balls)[])expect(back(name),name).toBe(t)
  for(const name of ['coupe','bus','trike','skidoo','car-saloon'] as const)expect(back(name),name).toBe(undefined)
  expect(back('w124',2)).toBe(undefined)
  back('w124');hook(offered(v)!,v)
  expect(towing()).toBe(t);expect(t.by).toBe('w124')
  run(1);expect(gap()).toBeLessThan(.02)
})
test('every trailer stands clear, with room for a car to back up to it from the front where one should',()=>{
  for(const t of trailers.filter(t=>t.name!=='plain')){
    t.stand(false)
    expect(vehicleHit(t.pos.x,t.pos.z,t.angle,t,t.pos.y),t.name).toBe(undefined)
    const ride=t.name==='farm'?rides.tractor:rides.w124,far=t.pole+balls[t.name==='farm'?'tractor':'w124']!
    for(const d of [0,2,4,6])expect(blocked(t.pos.x+(far+d)*Math.sin(t.angle),t.pos.z-(far+d)*Math.cos(t.angle),t.angle,{ride}),`${t.name} ${t.pos.x} ${d}`).toBe(false)
    t.stand(true)
  }
  expect(bays.length).toBeGreaterThan(0)
})
test('it follows on the ball, cuts the corner and comes straight again',()=>{
  const t=tow('wood')
  run(3,{gas:true});expect(Math.abs(bend())).toBeLessThan(.02)
  let most=0,off=0
  const car=()=>Math.hypot(v.pos.x,v.pos.z)
  run(2.5,{gas:true,steer:1},()=>{most=Math.max(most,bend());off=Math.max(off,gap())})
  expect(off).toBeLessThan(.02);expect(most).toBeGreaterThan(.2);expect(car()).toBeGreaterThan(0);expect(t.angle).toBeLessThan(v.angle)
  // Beyond that stands a house.
  run(1.5,{gas:true});expect(Math.abs(bend())).toBeLessThan(.02)
})
test('its weight slows both the start and the stop, and with none nothing changes at all',()=>{
  const go=(name?:TrailerName)=>{
    if(name)tow(name);else{home();mount(rides.w124);v.pos.set(field.x,groundHeight(field.x,field.z),field.z);v.angle=0;run(.1)}
    run(3,{gas:true});const fast=v.speed,z=v.pos.z;run(8,{brake:true},()=>{if(v.speed<.3)v.speed=0})
    return {fast,way:z-v.pos.z}
  }
  const alone=go(),plain=go('plain'),wood=go('wood')
  expect(plain.fast).toBeLessThan(alone.fast);expect(wood.fast).toBeLessThan(plain.fast)
  expect(wood.fast).toBeGreaterThan(.6*alone.fast)
  const both=[0,1].map(way=>{
    home();mount(rides.w124);place(1190,-355)
    for(let i=0;i<600;i++){const keys={...coast,gas:i<400,steer:i%200<60?1:0,hand:i>450};way?towed(v,DT,()=>drive(DT,keys)):drive(DT,keys)}
    return [v.pos.x,v.pos.y,v.pos.z,v.angle,v.speed,v.slip]
  })
  expect(both[0]).toEqual(both[1])
})
test('backwards it stays straight with the wheel left alone, turns against the car and can be caught again with the keys',()=>{
  for(const name of ['plain','wood','boat','sled'] as const){
    tow(name)
    const z=v.pos.z
    run(3,{brake:true});expect(Math.abs(bend()),name).toBeLessThan(.03);expect(v.pos.z-z,name).toBeGreaterThan(7)
    // The tail goes to the right, so the trailer's goes to the left.
    run(.6,{brake:true,steer:-1});const out=bend()
    expect(Math.abs(out),name).toBeGreaterThan(.1);expect(Math.abs(out),name).toBeLessThan(.8)
    // A player who steers after what they see gets it straight.
    for(let i=0;i<60;i++)run(.1,{brake:true,steer:Math.abs(bend())<.06?0:Math.sign(bend())})
    expect(Math.abs(bend()),name).toBeLessThan(.12)
  }
})
test('it never folds into what tows it, however one backs, and then comes free forwards',()=>{
  for(const [name,ride] of [['wood','w124'],['boat','felicia'],['sled','car-van'],['plain','car-pickup'],['farm','tractor']] as const)for(const steer of [-1,1]){
    const t=tow(name,ride),{fold,pole,ride:{box}}=t
    run(6,{brake:true,steer},()=>{if(Math.abs(bend())>fold+1e-6)throw Error(`${name} ${bend()}`)})
    // The front corners of its bed, from the car's middle: behind the car all the time.
    const front=name==='boat'?1.2:pole-{wood:1.27,plain:1.27,sled:1.12,farm:1.34}[name],half=name==='farm'?1.18:name==='boat'?.65:.68
    for(const side of [-1,1]){
      const x=t.pos.x+front*Math.sin(t.angle)+side*half*Math.cos(t.angle)-v.pos.x,z=t.pos.z-front*Math.cos(t.angle)+side*half*Math.sin(t.angle)-v.pos.z
      const back=z*Math.cos(v.angle)-x*Math.sin(v.angle),tail=balls[ride]!-(name==='farm'?.15:.12)
      expect(back,`${name} ${side}`).toBeGreaterThan(tail)
    }
    expect(Math.abs(bend())).toBeGreaterThan(.5)
    run(4,{gas:true});expect(Math.abs(bend()),name).toBeLessThan(.15);expect(box.w).toBeLessThan(1.3)
  }
})
test('fast, it sways a little in a jerk of the wheel, and settles',()=>{
  const t=tow('plain')
  // Held at its speed on the spot, since no field is long enough.
  const steady=(seconds:number,speed:number,steer=0)=>{let most=0;run(seconds,{gas:true,steer},()=>{v.speed=speed;v.pos.y=groundHeight(v.pos.x,v.pos.z);v.airborne=false;most=Math.max(most,Math.abs(t.wag))});return most}
  steady(.3,36);steady(.15,36,1)
  const swing=steady(1.2,36)
  expect(swing).toBeGreaterThan(.01);expect(swing).toBeLessThan(.131)
  tow('plain');steady(.3,12);steady(.2,12,1);expect(steady(1,12)).toBeLessThan(.002)
})
test('it does not go through walls, and the car gets away from one again',()=>{
  // One behind, and one beside that the trailer cuts into.
  const at={x:field.x+60,z:field.z}
  obstacle(at.x,at.z+16,8,.6,3);obstacle(at.x+7,at.z-14,.6,14,3)
  for(const winter of [false,true]){
    setWinter(winter)
    let t=tow('wood','w124',0,at)
    const clear=()=>{if(vehicleHit(t.pos.x,t.pos.z,t.angle,t,t.pos.y))throw Error(`in a wall at ${t.pos.x-at.x}, ${t.pos.z-at.z}`)}
    run(6,{brake:true},clear)
    expect(t.pos.z-at.z).toBeGreaterThan(12);expect(t.pos.z+t.ride.box.tail-at.z).toBeLessThan(15.9);expect(Math.abs(v.speed)).toBeLessThan(.5)
    const z=v.pos.z
    run(2,{gas:true},clear);expect(z-v.pos.z).toBeGreaterThan(4)
    t=tow('wood','w124',0,{x:at.x+3,z:at.z+2})
    let jump=0,last=v.pos.clone()
    run(5,{gas:true,steer:.5},()=>{clear();jump=Math.max(jump,v.pos.distanceTo(last));last=v.pos.clone()})
    expect(jump).toBeLessThan(.3)
    const from=v.pos.clone();run(3,{brake:true},clear);run(1,{gas:true},clear)
    expect(v.pos.distanceTo(from)).toBeGreaterThan(1)
  }
})
test('back on the road it stands straight behind, and left standing it is solid where it is',()=>{
  const t=tow('sled'),p=point(432)
  place(p.x,p.z);run(DT)
  expect(Math.abs(bend())).toBeLessThan(.16);expect(gap()).toBeLessThan(.02);expect(Math.abs(t.pos.y-v.pos.y)).toBeLessThan(.4)
  unhook()
  expect(towing()).toBe(undefined);expect(blocked(t.pos.x,t.pos.z,t.angle,v)).toBe(true)
  expect(makes.sled.ride.room.gap).toBeGreaterThan(3)
})
