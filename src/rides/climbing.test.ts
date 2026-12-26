import {beforeEach,expect,test,vi} from 'vitest'
// A field to the north that turns into a slope `long` metres long, and ends in another field, in place of the town. `trod` is as in sledding.test.ts.
const land=vi.hoisted(()=>{
  const land={depth:1,rise:0,long:200,trod:new Map<string,number>(),cell:(x:number,z:number)=>Math.round(x*5)+','+Math.round(z*5),
    // It bends over BEND metres at either end.
    height:(_x:number,z:number)=>{
      const {rise,long}=land,bend=8,ramp=(d:number)=>d<=0?0:d<bend?d*d/2/bend:d-bend/2,at=-z
      return 50+rise*(ramp(at)-ramp(at-long))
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
import {best,toppled} from './sledding.js'
import {free,stuck} from './stuck.js'

type Rider=()=>Partial<Input>
beforeEach(()=>setWinter(true))
const DT=1/120
function go(seconds:number,rider:Rider,until=()=>false){
  let i=0
  for(;i<seconds/DT&&!until();i++){
    v.ride.step(v,DT,{...coast,...rider()})
    if(i%4)continue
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
  go(45,rider,()=>{const at=-v.pos.z;far=Math.max(far,at);return toppled()||at>206||at<far-6||far>2&&v.speed<.2})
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
test('with full gas and the weight back the nose rises slowly and goes over, and weight forward or no gas brings it down in time',()=>{
  for(const degrees of [33,38]){
    const rise=()=>{on(degrees);return go(12,hung,()=>v.nose>.35)}
    rise()
    expect(toppled()).toBe(false)
    expect(go(5,hung,toppled)).toBeGreaterThan(.5);expect(toppled()).toBe(true)
    for(const save of [bent,()=>({})] as Rider[]){rise();go(4,save,()=>v.nose<.05);expect([toppled(),v.nose<.05],`${degrees}`).toEqual([false,true])}
  }
  for(const degrees of [0,15,25]){on(degrees);let most=0;go(8,hung,()=>{most=Math.max(most,v.nose);return false});expect(most).toBeLessThan(.15)}
})
test('across a steep slope it rolls over without the rider uphill or in a hard turn up it, and with them there it holds the line',()=>{
  const across=(degrees:number,input:Partial<Input>)=>{on(degrees,Math.PI/2);go(2.4,()=>({gas:true,...input}),toppled);return toppled()}
  expect(across(45,{})).toBe(true);expect(across(45,{steer:-1})).toBe(true)
  const {y}=(on(33,Math.PI/2),v.pos.clone());go(3,()=>({gas:true,steer:-.5,shift:true}),toppled)
  expect(toppled()).toBe(false);expect(v.pos.y).toBeGreaterThan(y)
})
test('a fall goes down the slope, farther the steeper it is, and ends within two seconds of lying still on its feet, from where it rides on unhurt',()=>{
  const fall=(degrees:number,angle:number,rider:Rider)=>{
    on(degrees,angle);go(12,rider,toppled)
    expect(toppled()).toBe(true)
    const {y}=v.pos;let still=0
    expect(go(20,lazy,()=>{if(Math.abs(v.speed)<.05)still+=DT;return !toppled()})).toBeLessThan(12)
    expect(still).toBeLessThan(2);expect([v.nose,v.tip,v.crash,v.broken]).toEqual([0,0,undefined,false])
    const down=y-v.pos.y,at=v.pos.clone()
    go(4,()=>({gas:true}));expect(v.pos.distanceTo(at)).toBeGreaterThan(8);expect(toppled()).toBe(false)
    return down
  }
  const [low,high]=[33,45].map(degrees=>fall(degrees,0,hung))
  expect(low).toBeGreaterThan(3);expect(high).toBeGreaterThan(low*1.5)
  expect(fall(45,Math.PI/2,lazy)).toBeGreaterThan(8)
})
test('the button frees a fallen sled at once, wherever it lies',()=>{
  on(38);go(12,hung,toppled);go(1,lazy)
  expect(stuck(v,DT,coast,true)).toBe(true)
  free(v)
  expect([toppled(),stuck(v,DT,coast,true),v.nose,v.tip,v.pitch,v.roll]).toEqual([false,false,0,0,0,0])
})
test('stopped on a steep pitch it digs in under gas, and rocked round it leaves downhill',()=>{
  on(35);v.speed=0;go(4,lazy)
  expect(v.speed).toBeLessThan(.3);expect(v.sink).toBeGreaterThan(.4)
  const {y}=v.pos;let t=0
  go(9,()=>{t+=DT;return t<3?{steer:Math.floor(t/.52)%2?1:-1}:{gas:t%.3<.15,steer:Math.abs(v.angle)<2.6?Math.sign(v.angle):0}},toppled)
  expect(toppled()).toBe(false);expect(v.pos.y).toBeLessThan(y-3)
})
