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
import {ease} from './sledding.js'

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
  const jump=(input:Partial<Input>,held:number,pro=true)=>{
    stand(1);v.loose=pro?rides.skidoo.loose:undefined;land.edge=-v.pos.z+5;v.speed=24
    run(3,{gas:true},()=>v.airborne);v.vy=13
    let turned=0,was=v.pitch
    const count=()=>{turned+=wrapAngle(v.pitch-was);was=v.pitch;return !v.airborne}
    run(held,input,count);run(4,{},count)
    const {speed}=v
    run(1.5)
    return {turned:turned/2/Math.PI,speed,pitch:Math.abs(v.pitch)}
  }
  for(const [input,pro,way] of [[{gas:true,clutch:true},true,1],[{brake:true,shift:true},true,-1],[{gas:true,shift:true},false,1]] as const){
    const {turned,speed,pitch}=jump(input,1.2,pro)
    expect(turned*way).toBeGreaterThan(.85);expect(turned*way).toBeLessThan(1.15)
    expect(speed).toBeGreaterThan(15);expect(pitch).toBeLessThan(.3)
  }
  expect(Math.abs(jump({gas:true},9).turned)).toBeLessThan(.2)
  // Down on its back it all but stops, and is soon upright again.
  stand(1);Object.assign(v,{airborne:true,vy:-6,pitch:3,speed:24});v.pos.y+=1
  run(1,{gas:true,clutch:true},()=>!v.airborne)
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

// The pro way, on snow that remembers where the sled has gone.
type Keys=(t:number)=>Partial<Input>
const USUAL=.56,TRIPLE=1.7,sleds=['skidoo','lynx'] as const,WORK='parked-snowmobile'
const pin:Keys=()=>({gas:true}),tap:Keys=t=>({gas:t%.3<.15}),back:Keys=t=>({...tap(t),clutch:true}),away=()=>v.speed>(v.ride===rides[WORK]?3:5)
function trample(left:number,from:number,to:number,half:number){
  const s=Math.sin(v.angle),c=Math.cos(v.angle)
  for(let a=from;a<=to;a+=.15)for(let b=-half;b<=half;b+=.15){
    const at=land.cell(v.pos.x+a*s+b*c,v.pos.z-a*c+b*s)
    land.trod.set(at,Math.min(land.trod.get(at)??land.depth,left))
  }
}
function go(seconds:number,keys:Keys,until=()=>false){
  let i=0
  for(;i<seconds*120&&!until();i++){
    v.ride.step(v,1/120,{...coast,...keys(i/120)})
    if(i%4===0&&land.depth&&!v.airborne)trample(v.pos.y-50+Math.tan(land.slope)*v.pos.z+.1,-1.6,1.6,.6)
  }
  return i/120
}
// Rides in slowly and comes to rest.
function halt(ride:RideName,depth:number,degrees=0){
  Object.assign(land,{depth,slope:degrees*Math.PI/180,edge:Infinity,kind:'snow'});land.trod.clear()
  mount(rides[ride]);v.loose=v.ride.loose;v.pos.set(0,50+depth,0);v.angle=0;v.airborne=false;v.speed=8
  go(9,()=>({}),()=>!v.speed)
}
// In the usual snow it takes a slope too, and always for a strong sled.
function stick(ride:RideName,depth:number,degrees=ride===WORK?depth<1?15:0:depth<1?25:15){
  halt(ride,depth,degrees)
  go(6,pin)
  expect(v.speed).toBeLessThan(.3);expect(v.spin).toBeGreaterThan(9)
}
test('pro: speed carries a sled over a field of any snow',()=>{
  for(const ride of sleds)for(const depth of [USUAL,TRIPLE]){
    halt(ride,depth);v.speed=12
    let least=99
    go(10,pin,()=>{least=Math.min(least,v.speed);return false})
    expect(least).toBeGreaterThan(9);expect(v.sink).toBeLessThan(.2)
  }
})
test('pro: from a stop on the flat the strong sleds ride off however deep it is, and a pinned throttle digs the work sled in nose up',()=>{
  for(const ride of sleds)for(const depth of [USUAL,TRIPLE])for(const keys of [pin,tap]){halt(ride,depth);expect(go(8,keys,away)).toBeLessThan(2)}
  halt(WORK,TRIPLE)
  const rested=v.sink
  go(3,pin)
  expect(v.speed).toBeLessThan(.5);expect(v.sink).toBeGreaterThan(rested+.2);expect(v.pitch).toBeGreaterThan(.2)
  const then=v.sink
  go(5,pin)
  expect(v.speed).toBeLessThan(.3);expect(v.sink).toBeGreaterThanOrEqual(then-.01)
  halt(WORK,TRIPLE);expect(go(8,back,away)).toBeLessThan(4)
  halt(WORK,USUAL);expect(go(8,pin,away)).toBeLessThan(3)
})
test('pro: who gets stuck by the same foolish and the same sensible ride',()=>{
  const stuck=(keys:Keys,depth:number,degrees:number)=>([...sleds,WORK] as const).filter(ride=>{halt(ride,depth,degrees);go(8,keys,away);return !away()})
  // Full throttle from a standstill, and a gentle one with the weight back.
  expect([[USUAL,0],[USUAL,15],[TRIPLE,0],[TRIPLE,8],[TRIPLE,15]].map(([depth,degrees])=>stuck(pin,depth,degrees))).toEqual([[],[WORK],[WORK],[WORK],[...sleds,WORK]])
  expect([[USUAL,0],[USUAL,15],[TRIPLE,0],[TRIPLE,8],[TRIPLE,15]].map(([depth,degrees])=>stuck(back,depth,degrees))).toEqual([[],[],[],[],[WORK]])
})
test('the work sled is slow, on either way',()=>{
  for(const pro of [false,true]){
    const run30=(ride:RideName)=>{stand(0,0,ride);v.loose=pro?v.ride.loose:undefined;const t=go(20,pin,()=>v.speed>18);go(30,pin);return [t,v.speed*3.6]}
    const [soon,fast]=run30('skidoo'),[late,slow]=run30(WORK)
    expect(late).toBeGreaterThan(soon*2);expect(slow).toBeGreaterThan(70);expect(slow).toBeLessThan(80);expect(fast).toBeGreaterThan(140)
  }
})
const every=(half:number,gas:Keys=()=>({})):Keys=>t=>({...gas(t),steer:Math.floor(t/half)%2?1:-1})
test('pro: three to five swings of the bars free a sled from its deepest pit, for a gentle throttle and not for a full one',()=>{
  for(const ride of [...sleds,WORK] as const)for(const depth of [USUAL,TRIPLE])for(const degrees of ride===WORK?depth===USUAL?[15]:[0,15]:[depth===USUAL?25:15])for(const half of [.5,.7])for(const gas of [undefined,tap]){
    const name=`${ride} in ${depth} m at ${degrees} degrees, ${half} s${gas?' with gas':''}`
    const after=(swings:number,then:Keys)=>{stick(ride,depth,degrees);go(half*(swings+1),every(half,gas));go(6,then,away);return away()}
    // Straight up 25 degrees nobody starts, freed or not.
    if(degrees<25){const least=[1,2,3,4,5].find(n=>after(n,tap));expect(least,name).toBeGreaterThanOrEqual(2);expect(least,name).toBeLessThanOrEqual(4)}
    // A full throttle digs it in again, unless it has come round across the slope by then.
    if(!gas)expect(after(degrees?1:3,pin),name).toBe(false)
    stick(ride,depth,degrees);go(2.6,every(.52,pin));expect(Math.abs(v.speed),name).toBeLessThan(.5)
  }
})
test('pro: on a climb the bars bring the nose round downhill, and five swings get any sled away',()=>{
  for(const ride of [...sleds,WORK] as const)for(const degrees of [15,20,25]){
    stick(ride,TRIPLE,degrees);go(2.6,every(.52))
    expect(Math.abs(v.angle),`${ride} at ${degrees} degrees`).toBeGreaterThan(.5)
    const {x,z}=v.pos
    go(4,tap);expect(Math.hypot(v.pos.x-x,v.pos.z-z),`${ride} at ${degrees} degrees`).toBeGreaterThan(5)
  }
  for(const keys of [()=>({steer:1}),(t:number)=>({...every(.52)(t),gas:true}),(t:number)=>({shift:t%1<.5,clutch:t%1>=.5})]){
    stick('skidoo',TRIPLE,20);go(2.6,keys)
    expect(Math.abs(v.angle)).toBeLessThan(.2)
  }
})
test('pro: bars held to one side free nothing, and an analogue stick counts as keys do',()=>{
  const freed=(steer:(t:number)=>number)=>{stick(WORK,TRIPLE);go(3,t=>({steer:steer(t)}));return go(6,tap,away)<6}
  expect(freed(()=>1)).toBe(false);expect(freed(t=>.7*Math.sin(t*Math.PI/.55))).toBe(true)
})
test('pro: every way out of a hole takes some seconds, and holding the throttle is none',()=>{
  const ways:Record<string,()=>number>={
    reverse:()=>{const z=v.pos.z;return go(15,()=>({brake:true}),()=>v.pos.z-z>4)+go(10,back,away)},
    sides:()=>go(15,t=>t<3?every(.5)(t):back(t),away),
    weight:()=>go(15,t=>t<4?{shift:t%1<.5,clutch:t%1>=.5}:back(t),away),
    // Eight steps beside the sled and before it, which take about as many seconds.
    feet:()=>{trample(land.depth*.5,1.6,2.8,.8);for(let i=0;i<8;i++)ease();return 8+go(7,tap,away)},
  }
  for(const depth of [USUAL,TRIPLE]){
    for(const [name,way] of Object.entries(ways)){
      stick(WORK,depth)
      const t=way()
      expect(t,`${name} in ${depth} m`).toBeGreaterThan(2);expect(t,`${name} in ${depth} m`).toBeLessThan(14)
    }
    stick(WORK,depth);expect(go(15,pin,away)).toBeGreaterThanOrEqual(15)
  }
})
test('pro: dropped uphill into untouched deep snow, with no track behind it, a sled that has dug in still comes out',()=>{
  for(const ride of sleds){
    halt(ride,1.9,14);land.trod.clear();go(6,pin)
    expect(v.speed).toBeLessThan(.3)
    for(const at of land.trod.keys())if(Number(at.split(',')[1])/5>v.pos.z+1.6)land.trod.delete(at)
    const z=v.pos.z
    expect(go(12,t=>t<4?{shift:t%1<.5,clutch:t%1>=.5}:{brake:true},()=>v.pos.z-z>4)).toBeLessThan(10)
  }
})
test('pro: weight forward carries a climb, and hung at the back it ends dug in, from where one gets down backwards',()=>{
  for(const ride of sleds){
    const up=(keys:Keys)=>{halt(ride,USUAL,30);v.speed=16;const from=v.pos.z;go(8,keys,()=>v.speed<.3);return from-v.pos.z}
    const forward=up(()=>({gas:true,shift:true})),none=up(pin),hung=up(()=>({gas:true,clutch:true}))
    expect(forward).toBeGreaterThan(none*1.3);expect(none).toBeGreaterThan(hung)
    go(2,pin);expect(v.speed).toBeLessThan(.3);expect(v.sink).toBeGreaterThan(.3)
    const z=v.pos.z
    expect(go(10,()=>({brake:true}),()=>v.pos.z-z>4)).toBeLessThan(5)
  }
})
test('pro: in the air Shift drops the nose and Ctrl lifts it, and on a sidehill either holds the line with the steering',()=>{
  const jump=(input:Partial<Input>)=>{halt('skidoo',USUAL);land.edge=-v.pos.z+5;v.speed=20;run(3,input,()=>v.airborne);run(.5,input);return v.pitch}
  expect(jump({clutch:true})).toBeGreaterThan(jump({shift:true})+.3)
  const across=(input:Partial<Input>)=>{halt('skidoo',USUAL,25);v.angle=Math.PI/2;v.speed=11;const z=v.pos.z;go(1.5,()=>({gas:true,...input}));return z-v.pos.z}
  expect(across({})).toBeLessThan(-.8)
  // Steered uphill it lies past level, and with the rider's weight on it well onto its side.
  expect(across({steer:-1})).toBeGreaterThan(0);const {roll}=v
  for(const weight of [{shift:true},{clutch:true}]){expect(across({steer:-1,...weight})).toBeGreaterThan(0);expect(v.roll).toBeGreaterThan(roll+.15)}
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
