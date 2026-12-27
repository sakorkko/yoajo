import {MathUtils} from 'three/webgpu'
import {move,recover} from '../map/collide.js'
import type {Vehicle} from './driving.js'
import {crust,depthAt,fallen,firmAt} from '../snow/snowpack.js'
import {blocked,cover,perch,vehicleHit,waterAt} from '../map/surfaces.js'

// Moves a vehicle over the ground, through loose snow and the air, and against the map. How fast it goes is for its
// ride's `step` in rides.ts.
const {damp,clamp}=MathUtils

/** A hit in the world: where on the vehicle, which way it pushed, the speed that took in m/s, and what was hit, as in collide.ts' `Hit`. */
export type Crash={x:number,z:number,dx:number,dz:number,lost:number,tall:number,pole:boolean}
export function crashed(v:Vehicle,crash:Crash){if(!v.crash||crash.lost>v.crash.lost)v.crash=crash}

// The snow's edge reaches a little way onto a road, where it only tugs at the wheels.
const lies=(x:number,z:number,y:number)=>cover(x,z,y)==='road'?0:fallen(x,z,y)-crust(x,z,y)
// Only so many metres of the snow's top are loose, and what lies deeper carries whoever has pressed down those.
const LOOSE=.9
/**
 * The snow a vehicle is about to run on: `left` metres of it, of which `powder` are still loose, out of the `full` that fell.
 * On the river the drifts under it count as ground. It is felt just ahead of the way it goes, since what lies under it is its own track. `ends` says that a road or ice comes there.
 */
export function snowAhead(v:Vehicle,way=v.speed<0?-1:1){
  const here=lies(v.pos.x,v.pos.z,v.pos.y)
  // On a road it feels none, however near the edge its nose is.
  if(!here)return {left:0,powder:0,full:0,ends:false}
  const {nose,tail}=v.ride.box,reach=way*((way>0?nose:tail)+.3),dir=v.angle-v.slip
  let x=v.pos.x+Math.sin(dir)*reach,z=v.pos.z-Math.cos(dir)*reach,full=lies(x,z,v.pos.y)
  const ends=!full
  if(ends){x=v.pos.x;z=v.pos.z;full=here}
  const left=Math.max(0,depthAt(x,z,v.pos.y)-crust(x,z,v.pos.y)),top=Math.min(full,LOOSE)
  // With its loose top pressed to under half, it carries.
  return {left,powder:left*clamp(((left-full)/top+.55)/.5,0,1),full,ends}
}
/**
 * `sink` is how deep in `left` metres of snow a vehicle settles, and `rise` and `fall` how fast it comes to that from below and above, per second.
 * It never goes under the `firm` lowest metres.
 */
export type Bed={left:number,sink:number,rise:number,fall?:number,firm:number}

/** Moves it by its speed and direction. On a slope its speed is along the ground, and `level` the share of that which shows on the map. */
export function advance(v:Vehicle,dt:number,oldAngle:number,{left,sink,rise,fall=4,firm}:Bed,level=1){
  const p=v.pos
  recover(p,(x,z)=>blocked(x,z,oldAngle,v,p.y))
  // What it rides on in the snow is this high above the bare ground.
  const carried=left&&p.y-firmAt(p.x,p.z,p.y)
  const x=p.x,z=p.z,d=v.speed*level*dt,dir=v.angle-v.slip
  const hit=move(p,d*Math.sin(dir),-d*Math.cos(dir),(x,z)=>vehicleHit(x,z,v.angle,v,p.y),true)
  const step=Math.sign(d)*Math.hypot(p.x-x,p.z-z)
  if(hit){
    const was=v.speed
    if(hit.dx||hit.dz){
      v.speed=Math.sign(d)*Math.hypot(hit.dx,hit.dz)/dt/level
      const slip=v.angle-Math.atan2(hit.dx/d,-hit.dz/d)
      v.slip=Math.atan2(Math.sin(slip),Math.cos(slip))
    }else{
      // At a dead stop normal steering has no yaw. Let the driven wheels
      // turn the nose clear, provided the tail can swing the other way.
      v.angle=oldAngle
      if(!v.airborne&&Math.abs(v.speed)<1){
        const turn=oldAngle+Math.sign(d)*v.steer*dt*v.ride.pivot
        if(!blocked(p.x,p.z,turn,v,p.y))v.angle=turn
      }
      v.slip=v.lift=0
      v.speed=Math.abs(v.speed)>4?-Math.sign(v.speed)*Math.min(1.6,Math.abs(v.speed)*.09):0
    }
    const now=v.angle-v.slip,x=v.speed*Math.sin(now)-was*Math.sin(dir),z=was*Math.cos(dir)-v.speed*Math.cos(now),lost=Math.hypot(x,z)
    const {disc,nx,nz,depth,tall=2,pole=false}=hit.first!,push=depth||!lost?{x:nx,z:nz}:{x:x/lost,z:z/lost}
    if(disc)crashed(v,{x:disc.x-push.x*disc.r,z:disc.z-push.z*disc.r,dx:lost?x/lost:nx,dz:lost?z/lost:nz,lost,tall,pole})
  }
  v.knocked=!!hit&&(v.airborne||v.skid<=.2)||v.knocked&&(!!hit||v.airborne||v.skid>.2)
  v.km+=Math.abs(step)*.001

  const gravity=9.81
  const y=p.y+(v.vy-gravity*dt/2)*dt,water=v.ride.sled&&waterAt(p.x,p.z,p.y),bare=typeof water==='number'?water-v.under:firmAt(p.x,p.z,p.y)
  let floor=bare
  if(left){
    // The faster it comes down, the deeper it goes in, and the snow slows it on the way.
    if(v.airborne&&p.y<bare+left)v.vy*=Math.exp(-4*dt)
    const settled=Math.max(Math.min(firm,left),left-sink),here=depthAt(p.x,p.z,p.y)-crust(p.x,p.z,p.y)
    floor=Math.max(floor,bare+(v.airborne?Math.min(here,Math.max(firm,settled+Math.min(0,v.vy*.05))):Math.min(damp(carried,settled,settled>carried?rise:fall,dt),Math.max(left,here))))
  }
  const rest=p.y>floor&&perch(p,v.ride.discs,v.angle)
  if(rest&&rest.top>=y&&rest.top>floor){
    floor=rest.top
    move(p,rest.nx*dt,rest.nz*dt,(x,z)=>vehicleHit(x,z,v.angle,v,floor))
  }
  v.vy-=gravity*dt
  v.dip=damp(v.dip,0,9,dt)
  if(y>floor){
    // Let the suspension extend over kerbs before the tyres lose grip.
    if(y-floor>.2)v.airborne=true
    p.y=y
  }else{
    if(v.airborne)v.dip=Math.min(.14,Math.abs(v.vy)*.018)
    // Follow the rise, limiting the kick from a single step up a kerb.
    // The snow that wheels climb gives way too much to throw them up, and so does what a sled on the easy way floats up in.
    v.vy=v.airborne?0:Math.min((left&&(!v.ride.skis||v.loose)?bare+carried-p.y:floor-p.y)/dt,v.vy+60*dt)
    v.airborne=false
    p.y=floor
  }
  // Climbing in it or going down tips the vehicle.
  v.ramp=damp(v.ramp,left&&!v.airborne&&Math.abs(step)>1e-4?clamp((p.y-firmAt(p.x,p.z,p.y)-carried)/step,-.4,.4):0,8,dt)
  v.sink=left&&Math.max(0,bare+left-p.y)
  return step
}
