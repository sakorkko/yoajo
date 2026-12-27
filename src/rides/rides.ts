import {MathUtils} from 'three/webgpu'
import type {VehicleKind} from '../sound/audio.js'
import type {Vehicle} from './driving.js'
import type {Key} from '../page/i18n.js'
import {advance,snowAhead} from './moving.js'
import {body as felt,grounds,ride as proStep,specs,wheelspin,type Spec} from './pro.js'
import {onFell} from '../fell/fell.js'
import {winter} from '../weather/season.js'
import {skim} from './skimming.js'
import {ride as ridden,type Body} from './sledBody.js'
import {carve,type Build,type Loose} from './sledding.js'
import {depthAt,fallen} from '../snow/snowpack.js'
import {cover,groundHeight,inside} from '../map/surfaces.js'

// What each player ride is, free of models and the page: its size, handling and everything traffic, walkers, snow,
// sound and the HUD need to know about it. The vehicle carries its ride as `v.ride`, so nothing else asks which one
// it is. Lengths are metres from the ride's origin; rideModel.ts describes the visible half.
const {clamp,damp,smoothstep}=MathUtils

/** A key holds a pedal all the way down. A gamepad's trigger says how far, over 0 to 1: `open` for the gas and `press` for the brake, 1 if left out. Its stick puts the `weight` of a sled's rider, -1 fore to 1 aft. */
export type Input={gas:boolean,brake:boolean,hand:boolean,clutch:boolean,steer:number,shift:boolean,open?:number,press?:number,weight?:number}
export const coast:Input={gas:false,brake:false,hand:false,clutch:false,steer:0,shift:false}

type Spray={rate:number,gas:number,back:number,kick:number,fan:number,lift:number,wide:number,life:number,size:number,alpha:number,tail:readonly [y:number,z:number]}
export type Ride={
  // Whose engine it sounds like in audio.ts.
  voice:VehicleKind
  // Discs [ahead, radius] that collide with the map, and the height that must fit under bridges.
  discs:readonly (readonly number[])[],height:number
  // Half width and the reach of either end, for whatever meets the ride from outside; the door is this far ahead.
  // It is `tall` to its roof, for whoever flies over it. With a `boom`, only as much of the tail as the nose is long has the full width; the rest is this half width.
  box:{w:number,nose:number,tail:number,tall:number,boom?:number},door:number
  // Too wide for the centreline: spawns in its lane, and traffic keeps its distance even while it drives.
  wide?:boolean
  flies?:boolean
  // Has a seat for another player.
  seat?:boolean
  // On skis or runners it goes on top of the snow and climbs steeper shores.
  skis?:boolean
  // A snowmobile, whose body sledding.ts tilts.
  sled?:Build
  // Fastest turn, rad/s.
  pivot:number
  // Room traffic leaves: gap to stop at, distance ahead that keeps a stopped car waiting, and sideways margin.
  room:{gap:number,hold:number,side:number}
  // Fastest shove from a traffic hit, and how much of it spins a ride hit from the front.
  knock:{max:number,spin:number}
  spray?:Spray
  // Footprint of the contact shadow, as a share of a car's.
  shadow?:readonly [number,number]
  smokes?:boolean
  // Shift gives nitrous from the bottle instead of a wheelie.
  nos?:boolean
  // How far a landing squashes the body.
  squash:number
  options:readonly ('paint'|'livery')[]
  bulbHorn?:boolean
  // For rides with a clutch: km/h to each gear, and how many.
  gears?:readonly [span:number,count:number]
  // The pro handling, for rides that have it.
  pro?:Spec
  // The snowmobiles' two ways through loose snow: the easy one, and the pro one as a body (sledBody.ts).
  loose?:Loose,body?:Body
  // Volume of the engine left idling for a walker; without it a parked ride is silent.
  idle?:number
  words:Record<'resume'|'prompt'|'controls'|'shift'|'hand'|'on'|'off',Key>
  // Advances the vehicle and returns the distance travelled.
  step(v:Vehicle,dt:number,input:Input):number
  // What the dial shows and the engine sound follows.
  engine(v:Vehicle,input:Input):{rpm:number,gear:number,label:string,throttle:boolean}
}

// Rears up while Shift is held.
function rear(v:Vehicle,dt:number,{shift,brake}:Input){
  const raised=shift&&!v.ride.nos&&!brake&&v.speed>1
  v.lift=damp(v.lift,raised?1:0,raised?4:6,dt)
}

// Loose snow holds a car back the more, the deeper it is and the faster the car, down to a crawl from which it can always
// drive on, more easily `back` along its own ruts: one that pushes with `push` m/s² comes through half a metre at 20 km/h, and with four-wheel drive faster.
type Snow=ReturnType<typeof snowAhead>
const wade=(powder:number,speed:number,push:number,back:boolean,rough=1,cap=1.15)=>Math.min(cap*push,Math.min(1.7,powder/.55)*(2.4+.65*speed)*rough*(back?.4:1)*push/9.3)
// Wheels press the snow down to a third, or as far as the floor lets them. They climb it by the metre, and dig themselves down to a road ahead.
function bedded({ride,speed}:Vehicle,{left,powder,full,ends}:Snow){
  const most=Math.min(.6,ride.box.tall*.42),quick=Math.abs(speed)
  return {left,sink:ends?left:Math.min(most,.67*powder),rise:.3+.16*quick,fall:4+.6*quick,firm:ends?0:Math.max(.2*full,full-most)}
}

// Handling shared by everything on wheels. `roll` updates the speed and returns the yaw rate and the slip of rolling tyres.
type Roll=(v:Vehicle,dt:number,i:Input,s:{speed:number,grass:boolean,snow:Snow,ice:boolean,slide:number,combo:boolean,steering:number})=>readonly [yaw:number,slip:number]
const wheeled=(roll:Roll,limit:number,from:number,to:number,handSlides:boolean)=>(v:Vehicle,dt:number,i:Input)=>{
  const p=v.pos,snow=snowAhead(v)
  if(v.airborne){v.clip.left=v.clip.right=0;return advance(v,dt,v.angle,bedded(v,snow))}
  const speed=Math.abs(v.speed),oldAngle=v.angle
  v.steer=damp(v.steer,i.steer,10,dt)
  const on=cover(p.x,p.z,p.y),ground=on==='ice'&&snow.full>.1?'snow':on,grass=ground==='grass'||ground==='snow',ice=ground==='ice'
  rear(v,dt,i)
  const combo=i.shift&&!v.ride.nos&&i.hand&&!i.brake
  const momentum=smoothstep(v.speed,from,to)
  const slide=combo||handSlides&&i.hand?momentum:0
  const steering=v.steer*(1-v.lift*(.78-.66*slide))
  const [yaw,rollingSlip]=roll(v,dt,i,{speed,grass,snow,ice,slide,combo,steering})
  // With the rear tyres sliding, the body rotates faster than the direction of travel.
  // As grip returns, split the correction between turning the body and pulling the path around.
  const grip=(slide?1.22:grass?3.2:4.6)*(ice?.35:1)
  const slip=clamp(v.slip+yaw*slide*dt,-limit,limit)
  v.slip=damp(slip,rollingSlip,grip,dt)
  // Only the handbrake breaks the tyres loose; they slide until the slip is back to what rolling gives.
  v.skid=slide||v.skid&&Math.abs(v.slip-rollingSlip)>.05?Math.abs(v.slip):0
  if(!i.hand)v.angle-=clamp(slip-v.slip,-.53*dt,.53*dt)*momentum
  v.angle+=yaw*dt
  return advance(v,dt,oldAngle,bedded(v,snow))
}

// How deep each front corner, `hw` to the side and `front` ahead, is in the snow beside a road, and how hard that holds the
// ride back, in m/s². Once its middle is in too, `wade` does.
// `fade` and `air` are what the push loses with speed and its square, which sets the top speed.
// `rough` is how much of the drag of soft ground and snowbanks it feels, all of it unless given.
type Motor={push:number,fade:number,air:number,turn:number,drift:number,hw:number,front:number,rough?:number}
function clip(v:Vehicle,speed:number,{left:inside}:Snow,{hw,front}:Motor){
  const {x,z}=v.pos,c=Math.cos(v.angle),s=Math.sin(v.angle)
  const depth=(side:number)=>{
    const d=winter&&speed>4&&!inside?Math.min(.5,depthAt(x+side*c+front*s,z+side*s-front*c,v.pos.y)):0
    return d<.05?0:d
  }
  const left=v.clip.left=depth(-hw),right=v.clip.right=depth(hw)
  return Math.max(left,right)*(1.35+speed*.18)
}

const motor=(m:Motor):Roll=>(v,dt,{gas,brake,hand,shift,open=1,press=1},{speed,grass,snow,ice,slide,combo,steering})=>{
  const rough=m.rough??1,bankDrag=clip(v,speed,snow,m)*rough
  const push=brake?(v.speed>0?-17:-5)*press:gas?(v.speed<0?15:m.push-speed*m.fade+(v.boost?6+speed*.075:0))*open:0
  const handDrag=combo&&gas?2.8:9-slide*(gas?6.2:3)
  const drag=(hand?handDrag:.84)+speed*speed*m.air+(grass?1.2+speed*.19:0)*rough+bankDrag+wade(snow.powder,speed,m.push,brake&&v.speed<.4,rough)
  // What a pose online can say (server/protocol.ts), which only nitrous comes near.
  v.speed=clamp(v.speed+push*(ice?.45:1)*dt,-9,120)
  v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),drag*dt)
  const turn=steering*Math.sign(v.speed)*Math.min(speed*m.turn,v.ride.pivot,22/Math.max(1,speed))
  return [turn*(grass?.78:1)*(1+slide*m.drift)+(v.clip.right-v.clip.left)*Math.sign(v.speed)*Math.min(1,speed/12)*.48,
    steering*Math.min(ice?.4:.2,speed*(grass?.012:ice?.02:.004))]
}

const pedals:Roll=(v,dt,{gas,brake,hand,open=1,press=1},{speed,grass,snow:{powder},slide,combo,steering})=>{
  const effort=brake?(v.speed>0?-5:-2)*press:gas?2.45*open:0
  const resistance=.15+speed*speed*.023+(grass?.7:0)+Math.min(1.35,powder*2)*(brake&&v.speed<.4?.4:1)
  v.speed=Math.max(-2,v.speed+effort*dt)
  v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),dt*(hand&&!combo?5:resistance+slide*.6))
  return [steering*Math.sign(v.speed)*Math.min(speed*.39,1.52),0]
}

// The kick-sled's rider pushes during the first `KICK` of each kick and glides through the rest. What the runners run on
// sets how freely: `still` and `fast` are the drag at a standstill and what it gains with the square of the speed.
export const KICK=.4
const kicks:Roll=(v,dt,{gas,brake,hand,shift,open=1,press=1},{speed,grass,snow:{powder},ice,slide,steering})=>{
  const [still,fast,top]=ice?[.1,.002,8.1]:grass?[1.1+Math.min(.4,powder*.5),.1,6]:winter?[.22,.012,6]:[.9,.1,6]
  const pushing=gas&&!brake&&!hand,hurry=shift?1.25:1
  if(pushing||v.rpm){const next=v.rpm+dt*(.85+.06*speed)*hurry;v.rpm=next<1?next:pushing?next-1:0}
  const push=brake?(v.speed>0?-3:v.speed>-1?-2:0)*press:pushing&&v.rpm<KICK?1.8/KICK*hurry*Math.max(0,1-v.speed/(top*hurry))*(.6+.4*open):0
  v.speed+=push*dt
  v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),(still+speed*speed*fast+(hand?ice?1.7:3.6:0))*dt)
  return [steering*Math.sign(v.speed)*Math.min(speed*.55,1.7)*(1+slide*.5),steering*Math.min(ice?.4:.1,speed*(ice?.07:.02))]
}

// Seconds of nitrous in a full bottle, and to fill an empty one.
const BURN=3,FILL=9
function inject(v:Vehicle,dt:number,i:Input){
  if(!i.shift)v.dry=false
  v.boost=i.shift&&!v.dry&&i.gas&&!freed(v,i)&&!v.airborne&&(!i.brake||!!v.pro)&&v.speed>-.4
  v.bottle=clamp(v.bottle+dt/(v.boost?-BURN:FILL),0,1)
  if(!v.bottle)v.dry=true
}

// In pro.ts the handbrake opens the clutch too.
const freed=(v:Vehicle,i:Input)=>i.clutch||!!v.pro&&i.hand
// How fast a wreck goes, in m/s.
const LIMP=6
// What is left of the gas in a wreck, which slows down to that speed.
function limp(v:Vehicle,dt:number,i:Input):Input{
  if(!v.airborne)v.speed=damp(v.speed,clamp(v.speed,-3,LIMP),1.6,dt)
  return {...i,gas:i.gas&&v.speed<LIMP}
}
// The easy handling, or pro.ts's while the vehicle carries a spec.
function motorised(m:Motor,limit:number):Ride['step']{
  const easy=wheeled(motor(m),limit,3,12,true)
  return (v,dt,i)=>{
    if(v.broken)i={...limp(v,dt,i),shift:false}
    if(v.ride.nos)inject(v,dt,i)
    // With the clutch in, the engine revs by itself and the wheels roll.
    if(freed(v,i)){const {gear,span}=inGear(v,true);felt.crank=damp(felt.crank,i.gas?(gear*span+5)/3.6*(i.open??1):0,i.gas?6:3,dt)}
    else if(!v.pro)felt.crank=Math.abs(v.speed)
    const step=v.pro?pro(v,v.pro,dt,i,m):easy(v,dt,i.clutch?{...i,gas:false,brake:i.brake&&v.speed>0}:i)
    if(i.hand)v.knocked=false
    return step
  }
}
function pro(v:Vehicle,spec:Spec,dt:number,i:Input,m:Motor){
  const p=v.pos,angle=v.angle,snow=snowAhead(v)
  if(v.airborne){
    v.clip.left=v.clip.right=0
    // A pro car keeps turning in the air, on an unchanged course.
    v.angle+=felt.yaw*dt;v.slip+=felt.yaw*dt
    return advance(v,dt,angle,bedded(v,snow))
  }
  const speed=Math.abs(v.speed),on=cover(p.x,p.z,p.y),ground=on==='ice'&&snow.full>.1?'snow':on
  rear(v,dt,i)
  const drag=clip(v,speed,snow,m)+wade(snow.powder,speed,4.2,i.brake&&v.speed<.4,m.rough,2),nudge=(v.clip.right-v.clip.left)*Math.min(1,speed/12)*1.4
  proStep(v,spec,grounds[ground==='road'||ground==='solid'?winter?'winter':'summer':ground],{...i,nos:v.boost,input:i.steer,lift:v.lift,drag,nudge},dt)
  v.skid=felt.skid
  const before=v.speed,step=advance(v,dt,angle,bedded(v,snow))
  // advance changes the speed only on a hit, which also knocks the spin out of the car.
  if(v.speed!==before){felt.yaw*=.3;felt.wheel=v.speed}
  return step
}

function fly(v:Vehicle,dt:number,{gas,brake,hand,steer,shift,open=1,press=1}:Input){
  const p=v.pos,forward=Number(gas)*open-Number(brake)*press,climb=Number(hand)-Number(shift)
  v.steer=damp(v.steer,steer,6,dt)
  v.angle+=v.steer*dt*1.35
  v.speed=damp(v.speed,forward*(forward>0?42:19)*Math.min(1,v.height),forward?1.1:2.6,dt)
  let x=p.x+Math.sin(v.angle)*v.speed*dt,z=p.z-Math.cos(v.angle)*v.speed*dt
  if(!inside(x,p.z))x=p.x
  if(!inside(x,z))z=p.z
  v.km+=Math.hypot(x-p.x,z-p.z)*.001
  // Ease into the landing and stay above the river even where the DEM dips below the water.
  const high=onFell(x,z),floor=Math.max(high?-Infinity:27.04,groundHeight(x,z,p.y)+Math.max(0,fallen(x,z,p.y)-.3)),ceiling=high?1100:145
  v.vy=damp(v.vy,climb*(climb>0?12:Math.min(12,1+v.height*1.5)),6,dt)
  p.set(x,clamp(p.y+v.vy*dt,floor,ceiling),z)
  v.height=p.y-floor
  if(!v.height)v.vy=v.speed=0
  if(p.y===ceiling)v.vy=0
  return 0
}

const kmh=(v:Vehicle)=>Math.round(Math.abs(v.speed)*3.6)
// The gearbox follows the driven wheels, so it shifts up for a spinning pair, but not for an engine on the clutch.
function inGear(v:Vehicle,clutch:boolean){
  const [span,count]=v.ride.gears!,turning=kmh(v)+(clutch?0:wheelspin(v)*3.6)
  return {span,turning,gear:Math.min(count,1+Math.floor(turning/span))}
}
const geared:Ride['engine']=(v,i)=>{
  const clutch=freed(v,i),km=kmh(v),{span,turning,gear}=inGear(v,clutch),rpm=((clutch?felt.crank*3.6:turning)+.158*(span+5))/(gear*span+5)
  return {rpm:Math.min(1,clutch?Math.max(.158,rpm):rpm),gear,label:(v.pro?felt.wheel:v.speed)<0?'R':km?String(gear):'N',throttle:i.gas}
}

// Overlapping discs give rounded bumpers and a narrow front wheel on the trike.
const body=(l:number,r:number,n:number)=>Array.from({length:n+1},(_,i)=>[(l-r)*(2*i/n-1),r])
const spray:Spray={rate:34,gas:1,back:0,kick:.16,fan:1.15,lift:1,wide:.2,life:1,size:.38,alpha:1,tail:[.68,2.35]}

// 40 km/h on the road and nearly that across a field or through snow. Shift lifts the bucket, not the front wheels.
const haul=motorised({push:5,fade:.37,air:.0004,turn:.25,drift:.3,hw:.9,front:1.3,rough:.25},.6)
const saloon:Motor={push:9.3,fade:.1,air:.0027,turn:.217,drift:.33,hw:.82,front:1.35}
// The Felicia's and other small cars', and that of what is tall and heavy: 130 km/h, reached slowly.
const small=motorised({...saloon,push:8,air:.0023,hw:.72,front:1.2},.7)
const heavy:Motor={...saloon,push:7.2,air:.002,turn:.195,front:1.45}
// With four-wheel drive, soft ground and snowbanks hold it back half as much.
const offroad=motorised({...heavy,rough:.5},.66)
const car:Ride={
  voice:'w124',
  discs:body(2.15,.9,5),height:1.9,box:{w:.97,nose:2.22,tail:2.22,tall:1.4},door:.1,
  seat:true,pivot:1.9,room:{gap:3.4,hold:4,side:1.1},knock:{max:3,spin:0},
  spray,shadow:[1,1],smokes:true,squash:.6,options:['paint'],
  words:{resume:'resumeDrive',prompt:'promptBus',controls:'controlsBus',shift:'lift',hand:'hb',on:'getIn',off:'getOut'},
  step:motorised(saloon,.76),gears:[33,6],engine:geared,
}
const sled:Ride={
  voice:'skidoo',
  discs:body(1.55,.59,5),height:1.9,box:{w:.59,nose:1.6,tail:1.6,tall:1.3},door:.1,skis:true,sled:{power:1,torque:1,turn:1},
  pivot:2.1,room:{gap:3.4,hold:4,side:1.1},knock:{max:3,spin:0},
  spray:{rate:48,gas:1.45,back:.36,kick:.34,fan:1.6,lift:1.35,wide:.34,life:1.2,size:.48,alpha:1.15,tail:[.68,1.55]},
  shadow:[.34,.66],squash:0,options:[],idle:.34,
  // A mountain sled, on a track 3.91 x .406 m with lugs of 76 mm.
  loose:{still:.95,planes:4.4,digs:.13,slow:1.74,fast:1.22,power:1.3,snap:1.8},body:{power:129e3,pull:7600,mass:250,lugs:2.44,digs:1,snap:1.6},
  words:{resume:'resumeRide',prompt:'promptSled',controls:'controlsSled',shift:'lift',hand:'brake',on:'getOn',off:'getOff'},
  step(v,dt,i){const told=v.broken&&!(v.body&&v.down)?limp(v,dt,i):i;return skim(v,dt,told,()=>(v.body?ridden:carve)(v,dt,told))},
  engine:(v,{gas,brake,hand})=>({rpm:v.rpm,gear:1,label:v.speed<0?'R':'D',throttle:!hand&&(brake?v.speed<0:gas)}),
}
// The work sled: heavy, on a track half a metre wide with low lugs, and with a small engine that never revs high.
const workSled:Ride={
  ...sled,voice:'worksled',sled:{power:.26,torque:.95,turn:.72},pivot:1.5,loose:{still:1,planes:6,digs:2.4,slow:1.1,fast:.95,power:1,snap:.8},body:{power:48e3,pull:5200,mass:300,lugs:1.7,digs:1.3,snap:.8},
  discs:body(1.62,.55,5),box:{w:.56,nose:1.62,tail:1.62,tall:1.3},spray:{...sled.spray!,tail:[.75,1.6]},
  engine:(v,i)=>({...sled.engine(v,i),rpm:v.rpm*.7}),
}
// The bus keeps the wheelie.
const fast:Ride={...car,nos:true,words:{...car.words,prompt:'promptCar',controls:'controlsCar',shift:'nos'}}
// A car that stands parked in the town, by the model's width, length and height, with nothing the garage adds.
const parked=(width:number,length:number,tall:number,height:number,own:Partial<Ride>={}):Ride=>{
  const w=width/2,l=length/2
  return {...car,discs:body(l,w-.03,6),height,box:{w:w+.02,nose:l,tail:l,tall},spray:{...spray,tail:[.8*w,l+.1]},shadow:[w/.89,l/2.22],options:[],pro:specs.w124,...own}
}
/** The rides in the garage, each with a button of its name in index.html. */
export type GarageName='coupe'|'w124'|'felicia'|'trike'|'bus'|'heli'|'skidoo'|'lynx'|'potkuri'|'tractor'|'worksled'
/** Vehicles found in the town, by their models. The tractor is one too. */
export type CarName='parked-car'|'car-estate'|'car-saloon'|'car-suv'|'car-van'|'car-pickup'|'car-model3'|'car-jimny'|'car-bora'
export type RideName=GarageName|CarName|'parked-snowmobile'
export const rides:Record<RideName,Ride>={
  // 250 km/h, on five gears.
  coupe:{...fast,voice:'coupe',step:motorised({...saloon,fade:.05,air:.00104},.76),gears:[50,5],pro:specs.coupe},
  w124:{...fast,pro:specs.w124},
  // 150 km/h, and shorter and narrower than the others.
  felicia:{
    ...fast,voice:'felicia',discs:body(1.86,.8,5),height:1.8,box:{w:.86,nose:1.96,tail:1.86,tall:1.4},
    spray:{...spray,tail:[.58,1.98]},shadow:[.93,.82],
    step:small,gears:[30,5],pro:specs.felicia,
  },
  trike:{
    voice:'trike',
    discs:[[-.41,.56],[.1,.26],[.4,.2],[.76,.2]],height:1.9,box:{w:.56,nose:.97,tail:.97,tall:1.1},door:.1,
    pivot:1.9,room:{gap:3.4,hold:4,side:1.1},knock:{max:7,spin:.92},
    spray:{...spray,tail:[.68,.85]},squash:.6,options:['paint'],bulbHorn:true,
    words:{resume:'resumeRide',prompt:'promptTrike',controls:'controlsTrike',shift:'lift',hand:'hb',on:'getOn',off:'getOff'},
    step:wheeled(pedals,.76,1,5,false),
    engine:(v,{gas})=>({rpm:kmh(v)/36,gear:1,label:'P',throttle:gas}),
  },
  bus:{
    ...car,voice:'bus',discs:body(6,1.3,16),height:3.5,box:{w:1.31,nose:6,tail:6,tall:3.2},door:4.2,wide:true,
    pivot:.92,room:{gap:7.5,hold:8,side:1.4},
    spray:{...spray,rate:30,wide:.32,size:.58,tail:[.94,6.05]},shadow:undefined,squash:.25,options:['livery'],
    step:motorised({push:5.8,fade:.1,air:.0027,turn:.098,drift:.86,hw:1.17,front:3.65},.88),pro:specs.bus,
  },
  heli:{
    voice:'heli',
    // A round cabin with a thin tail boom.
    discs:[...body(2.1,1,4),...Array.from({length:6},(_,i)=>[-1.5-.8*i,.4])],height:3,box:{w:1,nose:2.1,tail:5.9,tall:2.9,boom:.4},door:.1,flies:true,seat:true,
    pivot:0,room:{gap:7.1,hold:7.7,side:1.1},knock:{max:3,spin:0},squash:0,options:[],
    words:{resume:'resumeFlight',prompt:'promptFly',controls:'controlsFly',shift:'down',hand:'up',on:'getIn',off:'getOut'},
    step:fly,
    engine:(v,{gas})=>({rpm:kmh(v)/152,gear:1,label:Math.round(v.height)+' M',throttle:gas}),
  },
  skidoo:sled,
  // Its track of 3.7 x .381 m with lugs of 64 mm digs less and pulls it off gently, but it needs more speed to float and climbs less.
  lynx:{...sled,voice:'lynx',loose:{still:.84,planes:5.2,digs:.1,slow:1.7,fast:1.14,power:1.15,snap:1.45},body:{power:117e3,pull:7000,mass:240,lugs:2.1,digs:.9,snap:1.4}},
  potkuri:{
    voice:'potkuri',
    discs:body(.98,.3,4),height:1.9,box:{w:.28,nose:1.05,tail:.82,tall:.92},door:-.4,skis:true,
    pivot:1.7,room:{gap:3.4,hold:4,side:1.1},knock:{max:7,spin:.92},
    squash:.4,options:[],bulbHorn:true,
    words:{resume:'resumeRide',prompt:'promptKick',controls:'controlsKick',shift:'run',hand:'brake',on:'getOn',off:'getOff'},
    step:wheeled(kicks,.6,2,6,true),
    engine:(v,{gas})=>({rpm:Math.min(1,kmh(v)/36),gear:1,label:'P',throttle:gas&&v.rpm<KICK}),
  },
  tractor:{
    // From the linkage at the back to the rim of the bucket.
    ...car,voice:'tractor',discs:Array.from({length:6},(_,i)=>[.82*i-1.25,1.14]),height:3,box:{w:1.13,nose:4,tail:2.4,tall:3},door:-.3,
    seat:false,pivot:1.5,room:{gap:5.2,hold:5.8,side:1.2},
    spray:{...spray,wide:.32,size:.55,tail:[.85,2.1]},shadow:[1.2,1.3],squash:.3,options:[],
    words:{...car.words,prompt:'promptTractor',controls:'controlsTractor',shift:'bucket'},
    step:(v,dt,i)=>haul(v,dt,{...i,shift:false}),gears:[10,4],
  },
  'parked-car':parked(1.68,3.98,1.47,1.8,{voice:'felicia',step:small,gears:[30,5],pro:specs.felicia}),
  'car-estate':parked(1.84,4.72,1.49,1.8),
  'car-saloon':parked(1.74,4.54,1.41,1.8),
  'car-suv':parked(1.9,4.58,1.67,2.1,{voice:'suv',step:offroad,gears:[28,5],pro:specs.heavy}),
  'car-van':parked(1.94,4.9,1.98,2.4,{voice:'van',step:motorised(heavy,.66),gears:[28,5],pro:specs.heavy}),
  'car-pickup':parked(1.9,5.44,1.85,2.2,{voice:'van',step:offroad,gears:[28,5],pro:specs.heavy}),
  // Electric: one gear, and no revs while it stands.
  'car-model3':parked(1.85,4.69,1.44,1.8,{voice:'electric',step:motorised({...saloon,push:11,fade:.07,air:.0017},.76),gears:[225,1],pro:specs.model3,engine:(v,{gas})=>({rpm:Math.min(1,kmh(v)/225),gear:1,label:v.speed<0?'R':'D',throttle:gas})}),
  'car-jimny':parked(1.6,3.68,1.68,2.1,{voice:'felicia',step:motorised({...heavy,hw:.68,front:1.12,rough:.4},.66),gears:[28,5],pro:specs.jimny}),
  'car-bora':parked(1.74,4.38,1.45,1.8),
  'parked-snowmobile':workSled,
  worksled:workSled,
}
