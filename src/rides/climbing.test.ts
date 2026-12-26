import {beforeEach,expect,test,vi} from 'vitest'
// A field to the north that turns into a slope `long` metres long, and ends in another field, in place of the town. `trod` is as in sledding.test.ts.
const land=vi.hoisted(()=>{
  const land={depth:1,rise:0,long:200,ledge:0,trod:new Map<string,number>(),cell:(x:number,z:number)=>Math.round(x*5)+','+Math.round(z*5),
    // It bends over BEND metres at either end.
    height:(_x:number,z:number)=>{
      const {rise,long}=land,bend=8,ramp=(d:number)=>d<=0?0:d<bend?d*d/2/bend:d-bend/2,at=-z
      return 50+rise*(ramp(at)-ramp(at-long))+land.ledge*Math.min(1,Math.max(0,(at-68)/1.2))
    }}
  return land
})
vi.mock('../map/surfaces.js',async real=>({...await real<typeof import('../map/surfaces.js')>(),
  cover:()=>'snow',groundHeight:land.height,vehicleHit:()=>undefined,blocked:()=>false,perch:()=>undefined}))
vi.mock('../snow/snowpack.js',()=>({fallen:()=>land.depth,depthAt:(x:number,z:number)=>land.trod.get(land.cell(x,z))??land.depth,
  snowTop:(x:number,z:number)=>land.height(x,z)+(land.trod.get(land.cell(x,z))??land.depth),press:()=>{},crust:()=>0,firmAt:land.height}))
import {coast,mount,rides,vehicle as v} from './driving.js'
import type {Input,RideName} from './rides.js'
import {setWinter} from '../weather/season.js'
import {best} from './sledding.js'
import {free,stuck} from './stuck.js'

const over=()=>v.down>0
type Rider=()=>Partial<Input>
beforeEach(()=>setWinter(true))
const DT=1/120
function go(seconds:number,rider:Rider,until=()=>false){
  let i=0
  for(;i<seconds/DT&&!until();i++){
    v.ride.step(v,DT,{...coast,...rider()})
    if(i%4||v.down)continue
    const s=Math.sin(v.angle),c=Math.cos(v.angle),left=v.pos.y-land.height(v.pos.x,v.pos.z)+.1
    if(!v.airborne)for(let a=-1.6;a<=1.6;a+=.2)for(let b=-.6;b<=.6;b+=.2){
      const at=land.cell(v.pos.x+a*s+b*c,v.pos.z-a*c+b*s)
      land.trod.set(at,Math.min(land.trod.get(at)??land.depth,left))
    }
  }
  return i*DT
}
function put(ride:RideName,degrees:number,at:number,speed=0,angle=0,depth=1){
  Object.assign(land,{depth,rise:Math.tan(degrees*Math.PI/180)});land.trod.clear()
  mount(rides[ride]);v.loose=v.ride.loose;v.airborne=false;v.pos.set(0,land.height(0,-at)+depth*.8,-at);Object.assign(v,{angle,speed})
}
const slope=()=>Math.max(0,(land.height(0,v.pos.z-1)-land.height(0,v.pos.z+1))/2)
const lean=()=>Math.max(-1,Math.min(1,-v.angle*3))
// Keeps the weight where the slope wants it, farther forward as the nose comes up, and lets the gas go if that is not enough.
const good:Rider=()=>({gas:v.nose<.7,weight:-Math.min(1,(slope()>.3?best(slope()):0)+2*v.nose),steer:lean()})
// The same on a keyboard, which knows only all or nothing.
const keys:Rider=()=>({gas:v.nose<.7,shift:slope()>.3&&-v.heft<best(slope())+2*v.nose,steer:lean()})
const lazy:Rider=()=>({gas:true}),hung:Rider=()=>({gas:true,clutch:true}),bent:Rider=()=>({gas:true,shift:true})

/** How far up the slope it gets, or whether to the top, from `run` metres before it. */
function climb(ride:RideName,degrees:number,rider:Rider,run=90){
  put(ride,degrees,-run,8);land.long=200
  let far=-run
  go(45,rider,()=>{const at=-v.pos.z;far=Math.max(far,at);return over()||at>206||at<far-6||far>2&&v.speed<.2})
  return far
}
/** Rides at a slope that is long enough to fall on, from its middle. */
function on(degrees:number,angle=0,ride:RideName='skidoo'){land.long=400;put(ride,degrees,60,10,angle)}
const TOP=205

test('the strong sleds reach the top of 200 m at 35 and 38 degrees with good weight, on keys too, and not with gas alone or the weight at a wrong end',()=>{
  for(const ride of ['skidoo','lynx'] as const)for(const degrees of [35,38]){
    for(const rider of [good,keys])expect(climb(ride,degrees,rider),`${ride} ${degrees}`).toBeGreaterThan(TOP)
    for(const rider of [lazy,hung,bent])expect(climb(ride,degrees,rider),`${ride} ${degrees}`).toBeLessThan(100)
  }
})
test('at 45 degrees momentum takes one up a short pitch, a run-up counts, and the work sled gets much less far',()=>{
  for(const ride of ['skidoo','lynx'] as const){const far=climb(ride,45,good);expect(far).toBeGreaterThan(40);expect(far).toBeLessThan(100)}
  expect(climb('lynx',41,good)).toBeGreaterThan(climb('lynx',41,good,12)*1.15)
  expect(climb('worksled',30,good)).toBeLessThan(50)
})
test('gas alone lifts the skis and goes over backwards, sooner the steeper it is, from a run or a stall, and not where it is less steep',()=>{
  for(const ride of ['skidoo','lynx'] as const){
    const times=[33,35,38,45].map(degrees=>{
      for(const speed of [0,10]){
        on(degrees,0,ride);v.speed=speed
        go(8,lazy,()=>v.nose>.12);expect(over(),`${ride} ${degrees}`).toBe(false)
        // From when one sees the skis rise there is time to do something.
        expect(go(5,lazy,over)).toBeGreaterThan(degrees<40?.6:.4);expect(over(),`${ride} ${degrees}`).toBe(true)
      }
      on(degrees,0,ride);return go(8,lazy,over)
    })
    expect(times).toEqual([...times].sort((a,b)=>b-a));expect(times[1]).toBeLessThan(5)
  }
  for(const rider of [lazy,hung])for(const degrees of [0,15,25,28]){on(degrees);let most=0;go(8,rider,()=>{most=Math.max(most,v.nose);return false});expect(most,`${degrees}`).toBeLessThan(.15)}
})
test('weight forward or no gas saves it as long as the skis are not far up',()=>{
  for(const degrees of [33,35,38])for(const rider of [lazy,hung])for(const save of [bent,()=>({})] as Rider[]){
    on(degrees);go(12,rider,()=>v.nose>.3);expect(v.nose).toBeGreaterThan(.3)
    go(4,save,()=>v.nose<.05);expect([over(),v.nose<.05],`${degrees}`).toEqual([false,true])
  }
})
test('a ledge on a climb kicks the nose up',()=>{
  // Harder on whoever does not lean forward.
  const most=(ledge:number,rider:Rider)=>{on(30);land.ledge=ledge;v.speed=8;let high=0;go(2.5,rider,()=>{high=Math.max(high,v.nose);return over()});land.ledge=0;return high}
  for(const rider of [lazy,good])expect(most(1,rider)).toBeGreaterThan(most(0,rider)+.08)
  expect(most(1,lazy)).toBeGreaterThan(most(1,good)*1.5)
})
test('across a steep slope it tips over down the hill without the rider uphill, and with them there it holds the line',()=>{
  const across=(degrees:number,input:Partial<Input>)=>{on(degrees,Math.PI/2);go(3,()=>({gas:true,...input}),over);return over()}
  for(const degrees of [28,33,45])expect(across(degrees,{}),`${degrees}`).toBe(true)
  // A turn throws it outwards.
  expect([across(33,{steer:1}),across(45,{steer:-1})]).toEqual([true,true])
  for(const degrees of [15,22])expect(across(degrees,{}),`${degrees}`).toBe(false)
  const {y}=(on(33,Math.PI/2),v.pos.clone());go(3,()=>({gas:true,steer:-.5,shift:true}),over)
  expect(over()).toBe(false);expect(v.pos.y).toBeGreaterThan(y)
})
test('a fall is quicker and quicker, stays on the snow, goes farther the steeper it is, and ends on its feet, from where it rides on unhurt',()=>{
  const fall=(degrees:number,angle:number,rate=120)=>{
    on(degrees,angle);go(12,lazy,over)
    expect(over()).toBe(true)
    const {y}=v.pos,start=v.pitch,turned=()=>Math.abs(v.pitch-start)
    let still=0,lowest=9,highest=-9,time=0,half=0,last=v.pos.clone(),leap=0,seen=false
    while(over()&&time<16){
      v.ride.step(v,1/rate,coast);time+=1/rate
      const up=v.pos.y+.44-land.height(v.pos.x,v.pos.z)
      lowest=Math.min(lowest,up);highest=Math.max(highest,up)
      if(seen&&over())leap=Math.max(leap,v.pos.distanceTo(last)*rate);seen=true;last.copy(v.pos)
      if(v.rest)still+=1/rate
      if(!half&&!angle&&turned()>.5)half=time
      if(half>0&&!angle&&turned()>1.5){expect(time-half).toBeLessThan(half*1.6);half=-1}
    }
    expect(time).toBeLessThan(13);expect(still).toBeGreaterThan(2);expect(still).toBeLessThan(4)
    expect(lowest).toBeGreaterThan(.1);expect(highest).toBeLessThan(4.5);expect(leap).toBeLessThan(30)
    expect([v.nose,v.tip,v.rest,v.crash,v.broken]).toEqual([0,0,0,undefined,false])
    const down=y-v.pos.y,at=v.pos.clone()
    // Nose down the hill or across it.
    expect(Math.cos(v.angle)).toBeLessThan(.45)
    go(4,()=>({gas:true,steer:Math.sin(v.angle)>0?1:-1}));expect(v.pos.distanceTo(at)).toBeGreaterThan(6);expect(over()).toBe(false)
    return down
  }
  for(const rate of [120,60,30]){
    const [low,high]=[35,45].map(degrees=>fall(degrees,0,rate))
    expect(low).toBeGreaterThan(1.5);expect(low).toBeLessThan(9);expect(high).toBeGreaterThan(low*2)
    expect(fall(45,Math.PI/2,rate)).toBeGreaterThan(10);fall(30,Math.PI/2,rate)
  }
})
test('the button frees a fallen sled at once, wherever it lies',()=>{
  on(38);go(12,lazy,over);go(1,lazy)
  expect(stuck(v,DT,coast,true)).toBe(true)
  free(v)
  expect([over(),stuck(v,DT,coast,true),v.nose,v.tip,v.pitch,v.roll]).toEqual([false,false,0,0,0,0])
})
test('stopped on a steep pitch it digs in under gas, and rocked round it leaves downhill',()=>{
  on(35);v.speed=0;go(4,()=>({gas:v.nose<.1}))
  expect(v.speed).toBeLessThan(.3);expect(v.sink).toBeGreaterThan(.4)
  const {y}=v.pos;let t=0
  go(9,()=>{t+=DT;return t<3?{steer:Math.floor(t/.52)%2?1:-1}:{gas:t%.3<.15,steer:Math.abs(v.angle)<2.6?Math.sign(v.angle):0}},over)
  expect(over()).toBe(false);expect(v.pos.y).toBeLessThan(y-3)
})
