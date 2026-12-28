import {groundHeight,blocked,inside,onRiver,waterAt} from '../map/surfaces.js'
import {Vector3, MathUtils} from 'three/webgpu'
import {point,routeStart,section,length} from '../render/stage.js'
import town from '../map/town.js'
import {causeway,laneOffset,roads,type Profile} from '../map/roads.js'
import {fell,fellRoads,onFell} from '../fell/fell.js'
import type {Crash} from './moving.js'
import {SUNK} from './skimming.js'
import {coast,rides,type Input,type Ride} from './rides.js'
import type {Spec} from './pro.js'
import {settle,type Body} from './sledBody.js'
import {lift,type Loose} from './sledding.js'
// main.ts takes these from here, so that an edit to rides.ts swaps in live with this module.
export {coast,rides}

export const network=new Path2D()
export const mainRoad=new Path2D()
/** The small ways without a name, and the footpaths and running tracks, for the maps. */
export const lanes=new Path2D(),paths=new Path2D()
type Segment={half:number,x:number,z:number,dx:number,dz:number,d:number,name:string,angle:number,
  // Old, patched asphalt, which is paler.
  worn:boolean,
  // How far from its middle the mown verge ends.
  edge:number}
export const segments:Segment[]=[]
// Where each line has got to: one unbroken line draws several times faster than as many loose pieces.
const ends=new Map<Path2D,string>()
function connect(x:number,z:number,u:number,v:number,name:string,{half,shoulder,verge,tint}:Profile,path?:Path2D){
  const dx=u-x,dz=v-z,d=dx*dx+dz*dz
  if(!d||d>500**2)return
  if(path){
    if(ends.get(path)!==`${x},${z}`)path.moveTo(x,z)
    path.lineTo(u,v);ends.set(path,`${u},${v}`)
  }
  segments.push({half,x,z,dx,dz,d,name,angle:Math.atan2(dx,-dz),worn:tint[0]>1.25,edge:half+shoulder+verge})
}
for(let s=routeStart;s<length+38;s+=3){
  const a=point(s),b=point(s+3)
  connect(a.x,a.z,b.x,b.z,s<184?'Kurjentie':'Keskustie',section(s),mainRoad)
}
connect(...town.bridge[0] as [number,number],...town.bridge[1] as [number,number],'Siltatie',causeway,network)
for(const {kind,name,coords,profile} of roads){
  const foot=profile.surface==='chips'||kind==='path',small=kind==='bridleway'||!name&&(kind==='service'||kind==='track')
  if(foot||small)coords.forEach(([x,z],i)=>(foot?paths:lanes)[i?'lineTo':'moveTo'](x,z))
  // The roundabout's north legs lie under the route, which is connected already.
  if(foot||kind==='bridleway'||kind==='cycleway'||kind==='footway'||kind==='service'&&!name||name&&profile.rank>8)continue
  for(let i=1;i<coords.length;i++)if(inside(...coords[i-1])&&inside(...coords[i]))connect(...coords[i-1],...coords[i],name||(kind==='track'?'':'Keskusta'),profile,small?undefined:network)
}
for(const {name,half,line} of fellRoads)for(let i=1;i<line.length;i++)connect(...line[i-1],...line[i],name,{...causeway,half},network)

// The closest point can switch streets at any junction, regardless of heading.
export function nearest(x:number,z:number){
  let best=Infinity,street!:Segment,x0!:number,z0!:number
  for(const seg of segments){
    const t=MathUtils.clamp(((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.d,0,1)
    const a=seg.x+seg.dx*t,b=seg.z+seg.dz*t,d=(x-a)**2+(z-b)**2
    if(d<best){best=d;street=seg;x0=a;z0=b}
  }
  return {x:x0,z:z0,street,distance:Math.sqrt(best)}
}

/** Where a pick on a map goes: onto a road up to `reach` metres away, ever less towards it up to twice as far, and past that where it is. So it never jumps as the pointer moves away from a road. */
export function pull(x:number,z:number,reach:number){
  const road=nearest(x,z),free=MathUtils.clamp(road.distance/reach-1,0,1)
  return {x:road.x+(x-road.x)*free,z:road.z+(z-road.z)*free,road,free}
}
/** The closest place to this one, at most 30 m off, where a vehicle fits. */
export function clearing(x:number,z:number,angle:number,v:{ride:Ride}){
  for(let r=0;r<=30;r+=3)for(let i=0;i<(r?12:1);i++){
    const u=x+r*Math.sin(i*Math.PI/6),w=z-r*Math.cos(i*Math.PI/6)
    if(inside(u,w)&&!blocked(u,w,angle,v))return {x:u,z:w}
  }
}

export type Vehicle={
  ride:Ride,pos:Vector3,speed:number,vy:number,airborne:boolean,dip:number,angle:number,steer:number,slip:number,lift:number,km:number,road?:ReturnType<typeof nearest>
  // Metres above the landing surface while flying.
  height:number
  // How deep each front corner ploughs into a snowbank.
  clip:{left:number,right:number}
  // The angle at which the tyres of a ride on wheels slide over the ground, next to 0 while they roll.
  skid:number
  // Whether a hit is what set them sliding, until they roll again.
  knocked:boolean
  // The hardest hit since the ride's model last took note of one and cleared it.
  crash?:Crash
  // Whether it is a wreck, as its model says, which only limps along.
  broken?:boolean
  // The snowmobiles' engine speed, or how far through a kick (0-1) the kick-sled's rider is, and whether a snowmobile runs on snow or grass.
  rpm:number,soft:boolean
  // In loose snow: how far below its top the ride is, in metres, how the rider leans (-1 left to 1 right), and how much faster the track runs than the ground, in m/s.
  sink:number,lean:number,spin:number
  // How many metres of a sled are under open water.
  under:number
  // Where a snowmobile's rider has thrown their weight: -1 forward, 1 back.
  heft:number
  // The side that a stuck snowmobile was just rocked to, -1 or 1, until snowfx.ts has let the snow fall off it.
  shake:number
  // The slope it climbs in the snow, forwards, besides that of the ground.
  ramp:number
  // How a snowmobile lies on the ground or flies, in radians: nose up and right side up. The model adds the rider's lean.
  pitch:number,roll:number
  // What of that is its nose reared up on its tail on a climb, and its uphill side lifted on a slope, over which it goes in the end.
  nose:number,tip:number
  // How many seconds ago a snowmobile went over, and for how many it has lain still since, or 0. tumbling.ts moves it meanwhile, or sledBody.ts on the pro way.
  down:number,rest:number
  // Where snow bursts up under a fallen sled or its rider, with how hard in m/s, until snowfx.ts has thrown it.
  bursts:[x:number,y:number,z:number,hard:number][]
  // What is left in the nitrous bottle (0-1), whether it feeds the engine now, and whether it ran dry and waits for the key to come up.
  bottle:number,boost:boolean,dry:boolean
  // Set while the ride is driven the pro way.
  pro?:Spec
  // Set while a snowmobile is ridden the easy way, and the pro way. Without either it rides as if no snow were loose.
  loose?:Loose,body?:Body
}
export const vehicle:Vehicle={ride:rides.coupe,pos:new Vector3(),speed:0,vy:0,airborne:false,dip:0,angle:0,steer:0,slip:0,lift:0,km:0,height:0,clip:{left:0,right:0},skid:0,knocked:false,rpm:.15,soft:false,sink:0,under:0,ramp:0,lean:0,heft:0,shake:0,spin:0,pitch:0,roll:0,nose:0,tip:0,down:0,rest:0,bursts:[],bottle:1,boost:false,dry:false}
function rest(v:Vehicle){
  v.speed=v.steer=v.slip=v.skid=v.lift=v.vy=v.dip=v.height=v.sink=v.under=v.ramp=v.lean=v.heft=v.shake=v.spin=v.pitch=v.roll=v.nose=v.tip=v.down=v.rest=v.clip.left=v.clip.right=0
  v.boost=v.broken=false;v.crash=undefined
  lift();settle()
}
// Swaps the ride at a standstill, wherever the vehicle is.
export function mount(ride:Ride){
  rest(vehicle)
  vehicle.ride=ride;vehicle.rpm=.15;vehicle.soft=false;vehicle.pro=vehicle.loose=vehicle.body=undefined
}
/** Where a vehicle that faces `angle` stands on its road: on the right, out of the way of whoever comes the other way. */
export function lane({x,z,street:{half}}:ReturnType<typeof nearest>,angle:number,v:{ride:Ride}){
  const offset=Math.max(0,Math.min(half/2,laneOffset(half,v.ride.box.w))),u=x+offset*Math.cos(angle),w=z+offset*Math.sin(angle)
  return blocked(u,w,angle,v)?{x,z}:{x:u,z:w}
}
export function place(x:number,z:number,reverse=false){
  const v=vehicle
  v.road=nearest(x,z)
  v.angle=v.road.street.angle+(reverse?Math.PI:0)
  rest(v)
  v.airborne=false
  ;({x,z}=lane(v.road,v.angle,v))
  v.pos.set(x,groundHeight(x,z),z)
}

// The fell has no fence. Over the last metres before its edge a ride slows down on its way out and turns along it.
const HEED=90
function ease(v:Vehicle,dt:number){
  const {x,z}=v.pos
  if(!onFell(x,z)||!v.speed)return
  const way=v.angle-v.slip,dx=Math.sin(way)*Math.sign(v.speed),dz=-Math.cos(way)*Math.sign(v.speed)
  for(const [left,out,turn] of [[x-fell.x,-dx,dz*Math.sign(dx)],[fell.x+fell.w-x,dx,dz*Math.sign(dx)],[z-fell.z,-dz,-dx*Math.sign(dz)],[fell.z+fell.h-z,dz,-dx*Math.sign(dz)]]){
    if(left>HEED||out<=0)continue
    const most=Math.max(.4,(left-4)*.3),fast=Math.abs(v.speed)*out
    if(fast>most)v.speed=MathUtils.damp(v.speed,v.speed*most/fast,4,dt)
    v.angle+=Math.sign(turn||1)*(out+.2)*(1-left/HEED)*Math.min(1,Math.abs(v.speed)/6)*1.4*dt
  }
}
/** Puts a sled that has sunk on the closest land, facing away from the water with some metres free ahead. */
function ashore(v:Vehicle){
  const {x,z}=v.pos
  for(let r=1;r<700;r+=1.5)for(let i=0,n=Math.ceil(r*3);i<n;i++){
    const angle=i/n*2*Math.PI,s=Math.sin(angle),c=-Math.cos(angle),u=x+r*s,w=z+r*c
    // What bridges the water is no land.
    if(!inside(u,w)||onRiver(u,w)||waterAt(u,w,-Infinity)!==undefined||[0,4,8].some(d=>blocked(u+d*s,w+d*c,angle,v)))continue
    rest(v);v.airborne=false;v.angle=angle;v.pos.set(u,groundHeight(u,w),w)
    return
  }
  place(x,z)
}
export function drive(dt:number,input:Input){
  const v=vehicle
  ease(v,dt)
  const travelled=v.ride.step(v,dt,input)
  if(v.under>=SUNK)ashore(v)
  v.road=nearest(v.pos.x,v.pos.z)
  return travelled
}
