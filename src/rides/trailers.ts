import {MathUtils,Vector3} from 'three/webgpu'
import type {Vehicle} from './driving.js'
import {body as felt} from './pro.js'
import {rides,type Ride,type RideName} from './rides.js'
import {winter} from '../weather/season.js'
import {crust,depthAt,fallen,firmAt} from '../snow/snowpack.js'
import {cover,groundHeight,movableObstacle,vehicleHit} from '../map/surfaces.js'
import {TYRE,type Contact} from '../snow/trails.js'

// The trailers and how they follow what tows them, without the page; trailerModel.ts draws them. A trailer's place is the
// middle of its axle, which rolls only the way it points, while the ball on the car drags its coupling along.
const {clamp,damp,lerp,smoothstep}=MathUtils

/** Lengths in metres: the coupling is `pole` ahead of the axle and `high` above the ground, the wheels `track` to each side. `fold` is how far it turns on the ball, in radians, and `mass` its share of a car's. */
type Make={pole:number,high:number,track:number,tyre:number,fold:number,mass:number,ride:Ride}
function make(pole:number,high:number,track:number,tyre:number,fold:number,mass:number,w:number,nose:number,tail:number,tall:number,by=rides['car-estate']):Make{
  const r=w-.05,n=Math.ceil((nose+tail-2*r)/r)
  return {pole,high,track,tyre,fold,mass,ride:{...by,discs:Array.from({length:n+1},(_,i)=>[r-tail+(nose+tail-2*r)*i/n,r]),height:tall+.3,box:{w,nose,tail,tall},room:{gap:tail+2,hold:tail+2.6,side:1.1}}}
}
export const makes={
  plain:make(2.66,.41,.765,.29,1,.12,.87,1.39,1.25,.8),
  wood:make(2.66,.41,.765,.29,1,.35,.87,1.39,1.25,1.15),
  boat:make(3.55,.41,.765,.29,1.1,.25,.87,2.5,1.8,1.35),
  sled:make(2.93,.41,.765,.29,1,.28,.87,1.8,1.55,1.9),
  farm:make(4.05,.62,1.02,.48,.8,.3,1.2,2.71,2.05,2.3),
}
export type TrailerName=keyof typeof makes
export type Trailer=ReturnType<typeof trailer>
/** How far behind their middle the vehicles that can tow have the ball. */
export const balls:Partial<Record<RideName,number>>={w124:2.72,felicia:2,'car-estate':2.48,'car-suv':2.4,'car-van':2.56,'car-pickup':2.84,'car-bora':2.26,tractor:2.42}
const towers=new Map((Object.keys(balls) as (keyof typeof balls)[]).map(name=>[rides[name],{name,back:balls[name]!}]))
/** Which vehicle this is, if it can tow, and where its ball is. */
export const towerOf=({ride}:{ride:Ride})=>towers.get(ride)

type Place={x:number,z:number,angle:number}
function trailer(name:TrailerName,home:Place){
  const solid=movableObstacle()
  const t={
    name,home,...makes[name],
    pos:new Vector3(home.x,0,home.z),angle:home.angle,vy:0,
    // How it leans to the right, how fast it goes and how far its wheels have rolled.
    roll:0,speed:0,rolled:0,
    // How far it swings off the way it follows, how fast, and how fast that way turned.
    wag:0,wagging:0,turning:0,
    // Where the ball was, and how far the coupling still is from it just after it was hooked up.
    ball:{x:0,z:0},slack:{x:0,z:0},
    /** Whether it stands clear of all solids. */
    clear:true,
    /** The vehicle that moved it last, unless it stands where the town left it. */
    by:undefined as RideName|undefined,
    model:undefined,
    /** Makes it solid where it is, or lets the car that tows it through. */
    stand(there:boolean){
      const {box:{w,nose,tail,tall}}=t.ride,ahead=(nose-tail)/2
      solid(there?[t.pos.x+Math.sin(t.angle)*ahead,t.pos.z-Math.cos(t.angle)*ahead,2*w,nose+tail,tall,t.angle]:undefined,false,t.pos.y)
    },
    /** Stands it somewhere, as train.ts does with what it has pushed aside. */
    leave(at:{x:number,y:number,z:number},angle:number){t.pos.copy(at);t.angle=angle;t.stand(t!==hooked)},
  }
  t.pos.y=groundHeight(home.x,home.z);t.stand(true)
  return t
}
/** Every trailer there is, wherever it stands. placement.ts puts them there. */
export const trailers:Trailer[]=[]
export function addTrailer(name:TrailerName,home:Place){const t=trailer(name,home);trailers.push(t);return t}
let hooked:Trailer|undefined
/** The trailer the player tows. */
export const towing=()=>hooked
/** Those that are towed or were left somewhere, for the traffic, the trains and the map. */
export const astray=()=>trailers.filter(t=>t.by)

const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const ballOf=(v:Vehicle,back:number)=>({x:v.pos.x-back*Math.sin(v.angle),z:v.pos.z+back*Math.cos(v.angle)})
/** Where its coupling is. */
export const couplingOf=({pos,angle,pole}:Trailer)=>({x:pos.x+pole*Math.sin(angle),z:pos.z-pole*Math.cos(angle)})

// So near to the ball, and so little askew, a coupling can be hooked up.
const REACH=1.1,ASKEW=.8
/** The trailer whose coupling is at the ball of a vehicle that stands. */
export function offered(v:Vehicle){
  const tower=towerOf(v)
  if(hooked||!tower||v.airborne||Math.abs(v.speed)>.6)return
  const ball=ballOf(v,tower.back),away=(t:Trailer)=>{const c=couplingOf(t);return Math.hypot(c.x-ball.x,c.z-ball.z)}
  return trailers.filter(t=>(t.name!=='farm'||tower.name==='tractor')&&Math.abs(t.pos.y-v.pos.y)<1.5&&Math.abs(wrap(v.angle-t.angle))<Math.min(ASKEW,t.fold)&&away(t)<REACH).sort((a,b)=>away(a)-away(b))[0]
}
/** Hooks one up, from wherever it is. */
export function hook(t:Trailer,v:Vehicle){
  const tower=towerOf(v)
  if(!tower)return
  unhook()
  const ball=ballOf(v,tower.back),at=couplingOf(t)
  hooked=t;t.by=tower.name;t.ball=ball;t.slack={x:at.x-ball.x,z:at.z-ball.z}
  t.wag=t.wagging=t.turning=t.vy=0;t.stand(false)
}
/** Puts one back where the town has it. */
export function sendHome(t:Trailer){
  const {x,z,angle}=t.home
  if(t===hooked)unhook()
  t.by=undefined;t.leave({x,y:groundHeight(x,z),z},angle)
}
/** Lets go of it where it is. */
export function unhook(){
  const t=hooked
  if(!t)return
  hooked=undefined
  t.angle=wrap(t.angle);t.speed=t.wag=t.wagging=0;t.stand(true)
}

const point=(t:Trailer,x:number,z:number,angle:number)=>({x:x-t.pole*Math.sin(angle),z:z+t.pole*Math.cos(angle)})
// Its wheels sink into two thirds of loose snow, or stand on what is left in a track.
const under=(x:number,z:number,y:number)=>firmAt(x,z,y)+Math.min(Math.max(0,depthAt(x,z,y)-crust(x,z,y)),(fallen(x,z,y)-crust(x,z,y))*.35)
function ground(t:Trailer){
  const {x,y,z}=t.pos,c=t.track*Math.cos(t.angle),s=t.track*Math.sin(t.angle),left=under(x-c,z-s,y),right=under(x+c,z+s,y)
  t.roll=Math.atan2(right-left,2*t.track)
  return (left+right)/2
}
/** Puts one that stands down on the ground as it is now, or back home if the ice has gone from under it. */
export function settle(t:Trailer){
  const {x,y,z}=t.pos
  if(!winter&&cover(x,z,y)==='solid'&&t.by){t.by=undefined;t.pos.set(t.home.x,groundHeight(t.home.x,t.home.z),t.home.z);t.angle=t.home.angle}
  t.pos.y=ground(t)
}
// Behind a vehicle that has come from somewhere else it stands straight, or as straight as there is room for.
function straighten(t:Trailer,v:Vehicle,ball:{x:number,z:number}){
  const y=v.pos.y,free=[0,.15,-.15,.3,-.3,.5,-.5,.75,-.75].find(turn=>{const {x,z}=point(t,ball.x,ball.z,v.angle+turn);return !vehicleHit(x,z,v.angle+turn,t,groundHeight(x,z,y))})
  t.angle=v.angle+(free??0);t.clear=free!==undefined
  t.wag=t.wagging=t.turning=t.vy=0;t.slack={x:0,z:0}
  const {x,z}=point(t,ball.x,ball.z,t.angle)
  t.pos.set(x,y,z);t.pos.y=ground(t)
}

// Backwards it turns against the car only half as fast as it really would, so that keys can hold it, and with the wheel
// left alone one that is nearly straight stays so. Nobody backs up faster than `BACK` m/s with one.
const KIND=.5,NEAR=.22,CALM=.55,BACK=3.5
/** Swings it after the ball, clear of what is in its way. Says no if it cannot go there. */
function follow(t:Trailer,v:Vehicle,back:number,dt:number){
  const ball=ballOf(v,back),dx=ball.x-t.ball.x,dz=ball.z-t.ball.z
  if(Math.hypot(dx,dz)>1.5){straighten(t,v,ball);t.ball=ball;return true}
  let way=t.angle-t.wag
  const along=dx*Math.sin(way)-dz*Math.cos(way),turn=(dx*Math.cos(way)+dz*Math.sin(way))/t.pole*(along<0?KIND:1)
  way+=turn
  const off=wrap(v.angle-way)
  if(along<0&&Math.abs(v.steer)<.15&&Math.abs(off)<NEAR)way+=off*Math.min(1,-along*CALM)
  // Fast, a bend taken in a hurry sets it swinging.
  const fast=Math.abs(v.speed),rate=turn/dt,spring=4.4
  t.wagging+=(-spring*spring*t.wag-2*spring*lerp(.8,.13,smoothstep(fast,18,40))*t.wagging)*dt-(rate-t.turning)*.55*smoothstep(fast,15,32)
  t.turning=rate
  let wag=clamp(t.wag+t.wagging*dt,-.13,.13)
  // Folded all the way it goes round with the car, which can hardly push it backwards then.
  const bent=wrap(v.angle-way-wag)
  if(Math.abs(bent)>t.fold){way=v.angle-Math.sign(bent)*t.fold;wag=t.wagging=0;if(v.speed<0)v.speed*=Math.exp(-14*dt)}
  let angle=way+wag,at=point(t,ball.x+t.slack.x,ball.z+t.slack.z,angle),hit=vehicleHit(at.x,at.z,angle,t,t.pos.y)
  if(hit&&t.clear){
    // What it scrapes turns it aside on the ball.
    for(let i=0;hit&&i<5;i++){
      const {disc,nx,nz,depth}=hit,arm=disc?(ball.x-disc.x)*Math.sin(angle)-(ball.z-disc.z)*Math.cos(angle):0,side=-(nx*Math.cos(angle)+nz*Math.sin(angle))*arm
      if(!depth||Math.abs(side)<.3*arm||arm<=0)return false
      angle+=clamp((depth+.002)/side,-.12,.12)
      if(Math.abs(wrap(v.angle-angle))>t.fold)return false
      at=point(t,ball.x+t.slack.x,ball.z+t.slack.z,angle);hit=vehicleHit(at.x,at.z,angle,t,t.pos.y)
    }
    if(hit)return false
    wag=t.wagging=0;v.speed*=Math.exp(-1.5*dt)
  }
  t.clear=!hit
  t.angle=angle;t.wag=wag;t.ball=ball;t.pos.x=at.x;t.pos.z=at.z
  t.slack.x=damp(t.slack.x,0,7,dt);t.slack.z=damp(t.slack.z,0,7,dt)
  t.rolled+=along;t.speed=along/dt
  // Over a crest it flies like the car does.
  t.vy-=9.81*dt
  const {y}=t.pos,floor=ground(t)
  if(y+t.vy*dt>floor)t.pos.y+=t.vy*dt
  else{t.vy=clamp((floor-y)/dt,-3,3);t.pos.y=floor}
  return true
}
/** Runs a step of driving, `drive`, with what is towed. It changes nothing when that is nothing. */
export function towed(v:Vehicle,dt:number,drive:()=>number){
  const t=hooked,tower=t&&towerOf(v)
  if(!t||!tower)return drive()
  const {x,y,z}=v.pos,{angle,speed}=v,travelled=drive(),change=v.speed-speed
  // Its weight takes its share of every push and every braking, but a wall stops both.
  if(Math.abs(change)<50*dt)v.speed=speed+change/(1+t.mass)
  const deep=fallen(t.pos.x,t.pos.z,t.pos.y)-crust(t.pos.x,t.pos.z,t.pos.y)
  v.speed*=1-Math.min(.5,t.mass*(.03+.0022*Math.abs(v.speed)+1.1*deep)*dt)
  if(v.speed<-BACK)v.speed=damp(v.speed,-BACK,5,dt)
  if(follow(t,v,tower.back,dt))return travelled
  // It stands against something: the car is held where it was, from where both can go the other way.
  v.pos.x=x;v.pos.z=z;v.angle=angle
  if(!v.airborne)v.pos.y=y
  v.speed=v.slip=felt.yaw=felt.wheel=t.speed=t.wagging=t.turning=0
  return 0
}
/** Where its wheels touch the ground, as a `RideModel` of the car would say. */
export function wheelsOf(t:Trailer,v:Vehicle):Contact[]{
  const c=Math.cos(v.angle),s=Math.sin(v.angle)
  return [-t.track,t.track].map(side=>{
    const x=t.pos.x+side*Math.cos(t.angle)-v.pos.x,z=t.pos.z+side*Math.sin(t.angle)-v.pos.z
    return [x*c+z*s,z*c-x*s,t.name==='farm'?.3:.17,TYRE]
  })
}
