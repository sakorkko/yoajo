import {beforeEach,expect,test,vi} from 'vitest'
// An endless slope to the north under snow of any depth, in place of the town. `trod` is what lies in the cells where something has gone.
const land=vi.hoisted(()=>({depth:0,slope:0,edge:Infinity,kind:'snow',trod:new Map<string,number>(),cell:(x:number,z:number)=>Math.round(x*5)+','+Math.round(z*5)}))
vi.mock('../map/surfaces.js',async real=>({...await real<typeof import('../map/surfaces.js')>(),
  cover:()=>land.kind,groundHeight:(_x:number,z:number)=>50-Math.tan(land.slope)*z-(-z>land.edge?4:0),vehicleHit:()=>undefined,blocked:()=>false,perch:()=>undefined}))
vi.mock('../snow/snowpack.js',()=>({fallen:()=>land.depth,depthAt:(x:number,z:number)=>land.trod.get(land.cell(x,z))??land.depth,
  crust:()=>0,firmAt:(_x:number,z:number)=>50-Math.tan(land.slope)*z-(-z>land.edge?4:0)}))
import {coast,mount,rides,vehicle as v} from './driving.js'
import type {Input,RideName} from './rides.js'
import {setWinter} from '../weather/season.js'
import {wrapAngle} from '../missions/ghost.js'

function run(seconds:number,input:Partial<Input>={},until=()=>false){
  let t=0
  for(;t<seconds&&!until();t+=1/120)v.ride.step(v,1/120,{...coast,...input})
  return t
}
function stand(depth:number,degrees=0,ride:RideName='skidoo'){
  Object.assign(land,{depth,slope:degrees*Math.PI/180,edge:Infinity,kind:depth?'snow':'road'})
  land.trod.clear()
  mount(rides[ride]);v.pos.set(0,50,0);v.angle=0;v.airborne=false
  run(1.5,{hand:true})
}
beforeEach(()=>setWinter(true))

test('a sled sinks in where it stands and floats up with speed, slower the deeper the snow',()=>{
  const top=[0,.55,1.2].map(depth=>{
    stand(depth)
    const still=v.sink
    run(15,{gas:true})
    if(depth){expect(still).toBeGreaterThan(depth*.4);expect(v.sink).toBeLessThan(still*.4)}
    return v.speed
  })
  expect(top[1]).toBeLessThan(top[0]*.85);expect(top[2]).toBeLessThan(top[1])
})
test('a sled standing in very deep snow digs in for a moment, and Shift gets it out sooner',()=>{
  const out=(depth:number,shift:boolean)=>{stand(depth);return run(10,{gas:true,shift},()=>v.speed>3)}
  expect(out(.55,false)).toBeLessThan(1)
  expect(out(1.4,false)).toBeGreaterThan(1);expect(out(1.4,false)).toBeLessThan(2)
  expect(out(1.4,true)).toBeLessThan(out(1.4,false)*.7)
})
test('three times the snow carries a sled, a metre above the ground, however it is ridden',()=>{
  const low=(seconds:number,input:Partial<Input>)=>{
    let least=9
    run(seconds,input,()=>{least=Math.min(least,v.pos.y-50);return false})
    return least
  }
  stand(1.7);run(2,{hand:true})
  expect(low(2,{})).toBeGreaterThan(1.2)
  expect(low(4,{gas:true})).toBeGreaterThan(1.05)
  expect(low(3,{gas:true})).toBeGreaterThan(1.45)
  v.pos.y+=5;v.airborne=true
  expect(low(3,{})).toBeGreaterThan(1)
})
test('under the handbrake a sled slides on the way it went, never back or faster, and stops',()=>{
  for(const depth of [0,.56,1.7])for(const speed of [5,15,30])for(const steer of [0,1,-1])for(const gas of [false,true]){
    stand(depth);v.speed=speed
    run(.3,{gas:true,steer})
    const {x,z}=v.pos,way=v.angle-v.slip
    let along=0
    const t=run(5,{hand:true,steer,gas},()=>{
      const now=(v.pos.x-x)*Math.sin(way)-(v.pos.z-z)*Math.cos(way),back=now<along-1e-9||v.speed<0||Math.abs(v.slip)>1.3
      along=now
      return back||!v.speed
    })
    expect(t).toBeLessThan(4);expect(v.speed).toBe(0);expect(Math.abs(v.slip)).toBeLessThan(1.3)
  }
})
test('a sled climbs 25 degrees from a standstill, slides back off 45 and holds there on the brake',()=>{
  stand(.55,25);run(8,{gas:true})
  expect(-v.pos.z).toBeGreaterThan(20)
  stand(0,45);run(2)
  expect(v.speed).toBeLessThan(-3)
  stand(0,30);run(2,{hand:true})
  expect(Math.abs(v.speed)).toBeLessThan(.01)
})
test('across a slope a sled runs off downhill unless the rider leans the other way',()=>{
  const across=(steer:number)=>{stand(.55,25);v.angle=Math.PI/2;v.speed=11;run(1.5,{gas:true,steer});return -v.pos.z}
  expect(across(0)).toBeLessThan(-.5);expect(across(-1)).toBeGreaterThan(1)
})
test('laid on its side with Shift a sled turns tighter in powder',()=>{
  const turned=(shift:boolean)=>{stand(.8);v.speed=9;run(1.2,{gas:true,steer:1,shift});return v.angle}
  expect(turned(true)).toBeGreaterThan(turned(false)*1.08)
})
test('in a jump the throttle lifts the nose and the brake drops it, and powder takes the landing',()=>{
  const jump=(depth:number,input:Partial<Input>)=>{
    stand(depth);land.edge=-v.pos.z+5;v.speed=20
    run(3,input,()=>v.airborne)
    expect(v.airborne).toBe(true)
    run(.5,input)
    const {pitch}=v
    let dip=0
    run(2,{},()=>{dip=Math.max(dip,v.dip);return false})
    return {pitch,dip}
  }
  expect(jump(1,{gas:true}).pitch).toBeGreaterThan(jump(1,{brake:true}).pitch+.3)
  expect(jump(1,{}).dip).toBeLessThan(jump(0,{}).dip)
})
test('with the weight kept at one end a sled goes right round in the air, and comes down badly only on its back',()=>{
  const jump=(input:Partial<Input>,held:number)=>{
    stand(1);land.edge=-v.pos.z+5;v.speed=24
    run(3,{gas:true},()=>v.airborne);v.vy=13
    let turned=0,was=v.pitch
    const count=()=>{turned+=wrapAngle(v.pitch-was);was=v.pitch;return !v.airborne}
    run(held,input,count);run(4,{},count)
    const {speed}=v
    run(1.5)
    return {turned:turned/2/Math.PI,speed,pitch:Math.abs(v.pitch)}
  }
  for(const [input,way] of [[{gas:true,shift:true},1],[{brake:true,shift:true},-1]] as const){
    const {turned,speed,pitch}=jump(input,1.2)
    expect(turned*way).toBeGreaterThan(.85);expect(turned*way).toBeLessThan(1.15)
    expect(speed).toBeGreaterThan(15);expect(pitch).toBeLessThan(.3)
  }
  expect(Math.abs(jump({gas:true},9).turned)).toBeLessThan(.2)
  // Down on its back it all but stops, and is soon upright again.
  stand(1);Object.assign(v,{airborne:true,vy:-6,pitch:3,speed:24});v.pos.y+=1
  run(1,{gas:true,shift:true},()=>!v.airborne)
  expect(v.airborne).toBe(false);expect(v.speed).toBeLessThan(9)
  run(1.5)
  expect(Math.abs(v.pitch)).toBeLessThan(.3)
})
test('a car bogs down in deep snow but always crawls on, and four-wheel drive copes better',()=>{
  const crawl=(ride:'coupe'|'car-suv'|'bus')=>{
    stand(1.5);mount(rides[ride]);v.pos.set(0,50,0);v.speed=20;run(8,{gas:true})
    return v.speed
  }
  const coupe=crawl('coupe')
  expect(coupe).toBeGreaterThan(.4);expect(coupe).toBeLessThan(3)
  expect(crawl('bus')).toBeGreaterThan(.1)
  expect(crawl('car-suv')).toBeGreaterThan(coupe*1.5)
})


test('on Easy a sled rides as it always has, whatever Ctrl does',()=>{
  // Recorded before there was a pro way: x, y, z, angle, speed, sink and pitch after 15 s of the same keys.
  const was=[
    [0,0,[-63.964938991,50,-296.82130559,-.822771019,18.324355154,0,0]],
    [.56,0,[-80.111833674,50.345908603,-138.216263223,-1.579892236,1.503178182,.214091397,-.052653794]],
    [1.7,0,[-57.339109362,51.268566514,-83.80668292,-1.04294136,0,.431433486,-.075064951]],
    [.56,25,[5.826377329,61.718252654,-24.444827777,.824475624,0,.240557741,.308012319]],
    [1.7,20,[.151304655,55.875219962,-12.700882972,.559789749,0,.447523389,.314084664]],
  ] as const
  for(const [depth,degrees,want] of was)for(const clutch of [false,true]){
    Object.assign(land,{depth,slope:degrees*Math.PI/180,edge:Infinity,kind:depth?'snow':'road'});land.trod.clear()
    mount(rides.skidoo);v.pos.set(0,50,0);v.angle=0;v.airborne=false
    for(let i=0;i<1800;i++){const t=i/120;v.ride.step(v,1/120,{...coast,clutch,gas:t%5<3.5,brake:t%5>4,steer:t%4>3?1:t%4>2?-1:0,shift:t%7>5,hand:t>14})}
    const now=[v.pos.x,v.pos.y,v.pos.z,v.angle,v.speed,v.sink,v.pitch]
    want.forEach((n,i)=>expect(now[i]).toBeCloseTo(n,8))
  }
})

test('a wrecked sled only limps, on a road and in deep snow, and no jump is a crash',()=>{
  for(const [depth,way] of [[0,'skidoo'],[1.2,'skidoo'],[1.2,'worksled']] as const){
    stand(depth,0,way);v.broken=true;v.speed=20
    run(8,{gas:true})
    expect(v.speed).toBeGreaterThan(3);expect(v.speed).toBeLessThan(7)
  }
  stand(.3);v.speed=20;v.pos.y+=6;v.airborne=true
  run(3,{gas:true})
  expect([v.airborne,v.crash]).toEqual([false,undefined])
})
test('the work sled is slow',()=>{
  const run30=(ride:RideName)=>{stand(0,0,ride);const t=run(20,{gas:true},()=>v.speed>18);run(30,{gas:true});return [t,v.speed*3.6]}
  const [soon,fast]=run30('skidoo'),[late,slow]=run30('parked-snowmobile')
  expect(late).toBeGreaterThan(soon*2);expect(slow).toBeGreaterThan(70);expect(slow).toBeLessThan(80);expect(fast).toBeGreaterThan(140)
})
