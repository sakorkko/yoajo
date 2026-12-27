import {beforeEach,expect,test,vi} from 'vitest'
// An endless slope to the north in place of the town, under snow that remembers what pressed it.
const land=vi.hoisted(()=>{
  const land={depth:1,rise:0,bump:0,trod:new Map<number,number>(),cell:(x:number,z:number)=>Math.round(x*10)*1e6+Math.round(z*10),
    height:(x:number,z:number)=>50-land.rise*z+land.bump*(Math.sin(x*.7+z*.45)+Math.sin(z*.8-x*.3+1))}
  return land
})
vi.mock('../map/surfaces.js',async real=>({...await real<typeof import('../map/surfaces.js')>(),
  cover:()=>land.depth?'snow':'road',groundHeight:land.height,vehicleHit:()=>undefined,blocked:()=>false,perch:()=>undefined}))
vi.mock('../snow/snowpack.js',()=>({fallen:()=>land.depth,depthAt:(x:number,z:number)=>land.trod.get(land.cell(x,z))??land.depth,crust:()=>0,firmAt:land.height}))
import {coast,mount,rides,vehicle as v} from './driving.js'
import type {Input,RideName} from './rides.js'
import {sledTune} from './sledding.js'
import {setWinter} from '../weather/season.js'
import {wrapAngle} from '../missions/ghost.js'
import {state} from './sledBody.js'

const G=9.81,D=180/Math.PI,EAST=90
type Keys=Partial<Input>|((t:number)=>Partial<Input>)
/** Puts a sled on a slope of so many degrees, turned so many from straight up it. */
function put(degrees:number,from=0,speed=0,depth=1,ride:RideName='skidoo'){
  Object.assign(land,{depth,bump:0,rise:Math.tan(degrees/D)});land.trod.clear()
  mount(rides[ride]);v.body=v.ride.body;v.airborne=false
  v.pos.set(0,50+depth*.75,0);Object.assign(v,{angle:from/D,speed})
}
function go(seconds:number,keys:Keys={},until:()=>unknown=()=>false,rate=120){
  let i=0
  for(;i<seconds*rate&&!until();i++){
    v.ride.step(v,1/rate,{...coast,...typeof keys==='function'?keys(i/rate):keys})
    if(v.airborne||v.down||i%2)continue
    // Its trench, as trails.ts presses it: round-ended, aslant with the sled, and walls that slope out from it.
    const s=Math.sin(v.angle),c=Math.cos(v.angle),{x,y,z}=v.pos,left=Math.max(.03,y-land.height(x,z)),dug=(land.height(x-c/2,z-s/2)-land.height(x+c/2,z+s/2)+Math.tan(Math.max(-1.2,Math.min(1.2,v.roll))))
    for(const [lx,lz,r,clear] of [[0,0,.55,.1],[-.46,-1.05,.09,0],[.46,-1.05,.09,0],[0,.75,.19,0]])for(let a=-.7;a<=.7;a+=.1)for(let b=-.7;b<=.7;b+=.1){
      const off=Math.hypot(a,b),px=x+lx*c-lz*s+a,pz=z+lx*s+lz*c+b,at=land.cell(px,pz),bottom=Math.max(.03,left+clear+Math.max(-.8,Math.min(.8,dug))*(lx+(a*c+b*s)*Math.min(1,r/(off||1))))
      const to=bottom+(land.depth-bottom)*Math.min(1,Math.max(0,(off-r+.15)/.3));if(to<(land.trod.get(at)??land.depth))land.trod.set(at,to)
    }
  }
  return i/rate
}
const over=()=>v.down>0,gas={gas:true},level=()=>-v.roll*D
beforeEach(()=>setWinter(true))

test('a held turn leans it into the turn a little, tighter and farther over with the weight thrown in, and never spins it',()=>{
  for(const steer of [-1,1])for(const speed of [8,14,20]){
    const [wide,tight]=[false,true].map(shift=>{
      put(0,0,speed);go(2.5,{...gas,steer,shift});const from=v.angle;let far=0,roll=0
      go(2,{...gas,steer,shift},()=>{far+=v.speed/120;roll=Math.max(roll,level()*steer);return over()})
      expect(over()).toBe(false);expect(Math.abs(v.slip)*D).toBeLessThan(45)
      return {roll,radius:far/(v.angle-from)*steer}
    })
    expect(wide.roll).toBeGreaterThan(8);expect(wide.roll).toBeLessThan(25);expect(tight.roll).toBeGreaterThan(wide.roll);expect(tight.roll).toBeLessThan(40)
    expect(wide.radius).toBeLessThan(45);expect(tight.radius).toBeGreaterThan(5);expect(tight.radius).toBeLessThan(wide.radius)
  }
})
test('nobody tips it over on the flat by turning, braking and giving gas as they like, not over bumps either',()=>{
  let seed=7;const chance=()=>(seed=seed*16807%2147483647)/2147483647
  for(const bump of [0,.15])for(const speed of [8,20]){
    put(0,0,speed);land.bump=bump;let until=0,keys:Partial<Input>={}
    go(30,t=>{if(t>=until){until=t+.2+chance()*1.1;const brake=chance()<.1;keys={gas:!brake&&chance()<.9,brake,steer:Math.floor(chance()*3)-1,shift:chance()<.15}}return keys},over,60)
    expect(over(),`${bump} at ${speed}`).toBe(false)
  }
})
test('twice the power takes it faster through deep snow, and up a hill from a stop, without its nose diving or going over',()=>{
  const ends=[1,2].map(power=>{sledTune.power=power;put(0);let low=0;go(8,gas,()=>{low=Math.min(low,v.nose);return over()});expect(low*D).toBeGreaterThan(-8);return v.speed*3.6})
  sledTune.power=1
  expect(ends[0]).toBeGreaterThan(85);expect(ends[1]).toBeGreaterThan(ends[0]+5)
  put(25,0,0,1.6);go(5,gas,over);expect(v.speed*3.6).toBeGreaterThan(50)
})
test('the rider moves first, then the sled rolls and comes round',()=>{
  put(0,0,10);go(1,gas)
  const at={body:0,roll:0,turn:0};let t=0
  const from=v.angle
  go(1.5,{...gas,steer:1},()=>{t+=1/120;if(!at.body&&v.lean>.2)at.body=t;if(!at.roll&&level()>8)at.roll=t;if(!at.turn&&v.angle-from>2/D)at.turn=t})
  expect(at.body).toBeGreaterThan(0);expect(at.roll).toBeGreaterThan(at.body);expect(at.turn).toBeGreaterThan(.1);expect(at.turn).toBeLessThan(.5)
})
test('across a slope of loose snow it lies about level, and with straight bars it holds its line',()=>{
  put(30,EAST,7);const {y}=v.pos;go(3,gas,over)
  expect(over()).toBe(false);expect(Math.abs(level())).toBeLessThan(15)
  expect(v.angle*D).toBeGreaterThan(80);expect(v.angle*D).toBeLessThan(110);expect(Math.abs(v.pos.y-y)).toBeLessThan(8)
})
test('down a slope, round and up again on one held key, on its side',()=>{
  for(const steer of [-1,1]){
    put(30,180,8);const {x,y}=v.pos;let low=y,roll=0
    const time=go(8,t=>({gas:t>1.2,steer:t>.3?steer:0,shift:t>.3}),()=>{low=Math.min(low,v.pos.y);roll=Math.max(roll,Math.abs(v.roll));return over()||Math.cos(v.angle)>.7})
    expect(over()).toBe(false);expect(time).toBeLessThan(7);expect(Math.abs(v.pos.x-x)).toBeLessThan(28);expect(y-low).toBeLessThan(20)
    expect(roll*D).toBeGreaterThan(25);expect(v.speed).toBeGreaterThan(1)
  }
})
test('gas alone gets it up a climb as well as weight forward, weight back does not, and the work sled is weak',()=>{
  const up=(degrees:number,keys:Partial<Input>,ride:RideName='skidoo')=>{put(degrees,0,9,1,ride);let far=0;go(12,{...gas,...keys},()=>{far=Math.max(far,-v.pos.z/Math.cos(degrees/D));return over()||v.speed<-.5});return far}
  expect(up(36,{shift:true})).toBeGreaterThan(up(36,{})*.95);expect(up(36,{})).toBeGreaterThan(up(36,{clutch:true})*1.2)
  expect(up(30,{shift:true},'worksled')).toBeLessThan(up(30,{shift:true}))
})
test('parked across a slope it stays there, and gas takes it off again',()=>{
  for(const degrees of [15,25,30]){
    put(degrees,EAST,6);go(6,t=>({gas:t<1,brake:t>1.2&&v.speed>.3}),over);go(4)
    const {x,z}=v.pos;go(10)
    expect(over(),`${degrees}`).toBe(false);expect(Math.hypot(v.pos.x-x,v.pos.z-z),`${degrees}`).toBeLessThan(.05)
    go(5,gas,over);expect(over(),`${degrees}`).toBe(false);expect(Math.hypot(v.pos.x-x,v.pos.z-z),`${degrees}`).toBeGreaterThan(10)
  }
})
test('it only loses energy with the engine off, at any rate of pictures',()=>{
  for(const rate of [30,60,144])for(const [degrees,from,speed] of [[0,0,15],[30,EAST,9],[30,180,8]]){
    put(degrees,from,speed);go(.2,{},()=>false,rate)
    // The rider's own moving gives a little.
    const energy=()=>v.speed**2/2+G*v.pos.y;let last=energy(),most=0
    for(let t=0;t<3;t+=.25){go(.25,{steer:t>1?1:0},over,rate);const now=energy();most=Math.max(most,now-last);last=now}
    expect(most,`${degrees} ${from} at ${rate}`).toBeLessThan(2.5)
  }
})
test('it rides alike at 30, 60 and 144 pictures a second',()=>{
  const ends=[30,60,144].map(rate=>{put(0,0,10);go(4,t=>({gas:true,steer:t<.5?0:t<2?1:-1}),over,rate);expect(over(),`${rate}`).toBe(false);return [v.pos.x,v.pos.z,v.speed]})
  for(const [x,z,speed] of ends){expect(Math.hypot(x-ends[2][0],z-ends[2][1])).toBeLessThan(5);expect(Math.abs(speed-ends[2][2])).toBeLessThan(1.5)}
})
test('speed carries it on the snow, and it sets off from a stop',()=>{
  for(const ride of ['skidoo','lynx','worksled'] as const)for(const depth of [.3,.56,1,1.7]){
    if(ride==='worksled'&&depth>1)continue
    put(0,0,3,depth,ride);go(3);const still=v.sink
    expect(go(8,gas,()=>v.speed>5),`${ride} in ${depth} m`).toBeLessThan(5)
    go(8,gas,over);expect(over(),`${ride} in ${depth} m`).toBe(false);if(depth>.5)expect(v.sink).toBeLessThan(still)
  }
})
test('in the air the weight kept at one end takes it right round, and it lands on its track',()=>{
  for(const [keys,way] of [[{gas:true,clutch:true},1],[{brake:true,shift:true},-1]] as const){
    put(0,0,20);v.pos.y+=1.5;Object.assign(v,{airborne:true,vy:11,pitch:.2})
    let turned=0,was=v.pitch
    const count=()=>{turned+=wrapAngle(v.pitch-was);was=v.pitch;return !v.airborne}
    go(1,keys,count);go(4,{},count)
    expect(turned*way/2/Math.PI).toBeGreaterThan(.8);expect(turned*way/2/Math.PI).toBeLessThan(1.2)
    go(1.5);expect(over()).toBe(false)
  }
})
test('gas catches a sled that lies deep in the snow and slides back down a slope',()=>{
  for(const [degrees,sunk,speed] of [[20,1.2,-3],[31,1.2,-3],[31,.6,-5]]){
    put(degrees,0,speed,1.5);v.pos.y+=1.5*.25-sunk
    go(6,gas,over,48);expect(over()).toBe(false);expect(v.speed*3.6,`${degrees} ${sunk}`).toBeGreaterThan(20)
  }
})
test('weight held forward since before a jump starts no flip',()=>{
  put(0,0,20);go(1,{...gas,shift:true});v.pos.y+=1;Object.assign(v,{airborne:true,vy:8})
  let low=0;go(3,{...gas,shift:true},()=>{low=Math.min(low,v.pitch);return over()})
  expect(over()).toBe(false);expect(low*D).toBeGreaterThan(-40)
})
test('a fall ends on its feet, from where it rides on',()=>{
  for(const [degrees,from,rate] of [[30,0,120],[30,0,30],[35,EAST,60]]){
    put(degrees,from,8);v.airborne=true;v.roll=1.7;go(2,{gas:true},over,rate)
    expect(over(),`${degrees} ${from}`).toBe(true)
    const time=go(20,{},()=>!over(),rate);expect(time).toBeLessThan(18);expect(time).toBeGreaterThan(2)
    const {x,z}=v.pos;go(5,{...gas,steer:Math.sin(v.angle)>0?1:-1});expect(Math.hypot(v.pos.x-x,v.pos.z-z)).toBeGreaterThan(5)
  }
})
test('its weight, its hold and the bars are the rider\'s own: they stay within what a body reaches',()=>{
  put(30,EAST,8);go(6,t=>({gas:true,steer:Math.sin(t*2)>0?-1:1,shift:t%3>2}),()=>{expect(Math.abs(state.rider[0])).toBeLessThan(.75);expect(Math.abs(v.steer)).toBeLessThanOrEqual(1);return over()})
})
