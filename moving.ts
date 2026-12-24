import {MathUtils} from 'three/webgpu'
import {move,recover} from './collide.js'
import type {Vehicle} from './driving.js'
import {depthAt,fallen} from './snowpack.js'
import {blocked,groundHeight,perch,vehicleHit} from './surfaces.js'

// Moves a vehicle over the ground, through loose snow and the air, and against the map. How fast it goes is for its
// ride's `step` in rides.ts.
const {damp,clamp}=MathUtils

/** A hit in the world: where on the vehicle, which way it pushed, the speed that took in m/s, and what was hit, as in collide.ts' `Hit`. */
export type Crash={x:number,z:number,dx:number,dz:number,lost:number,tall:number,pole:boolean}
export function crashed(v:Vehicle,crash:Crash){if(!v.crash||crash.lost>v.crash.lost)v.crash=crash}

/**
 * The snow a vehicle is about to run on: `left` metres of it, of which `powder` are still loose. It is felt just ahead of
 * the way it goes, since what lies under it is its own track.
 */
export function snowAhead(v:Vehicle){
  const here=fallen(v.pos.x,v.pos.z,v.pos.y)
  // On a road it feels none, however near the edge its nose is.
  if(!here)return {left:0,powder:0}
  const {nose,tail}=v.ride.box,way=v.speed<0?-1:1,reach=way*((way>0?nose:tail)+.3),dir=v.angle-v.slip
  let x=v.pos.x+Math.sin(dir)*reach,z=v.pos.z-Math.cos(dir)*reach,full=fallen(x,z,v.pos.y)
  if(!full){x=v.pos.x;z=v.pos.z;full=here}
  const left=depthAt(x,z,v.pos.y)
  // Pressed to under half of its depth, it carries.
  return {left,powder:left*clamp((left/full-.45)/.5,0,1)}
}
/** `sink` is how deep in `left` metres of snow a vehicle settles, and `rise` how fast it comes up from below that, per second. */
export type Bed={left:number,sink:number,rise:number}

/** Moves it by its speed and direction. On a slope its speed is along the ground, and `level` the share of that which shows on the map. */
export function advance(v:Vehicle,dt:number,oldAngle:number,{left,sink,rise}:Bed,level=1){
  const p=v.pos
  recover(p,(x,z)=>blocked(x,z,oldAngle,v,p.y))
  // What it rides on in the snow is this high above the bare ground.
  const carried=left&&p.y-groundHeight(p.x,p.z,p.y,false)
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
  const y=p.y+(v.vy-gravity*dt/2)*dt,bare=left?groundHeight(p.x,p.z,p.y,false):0
  let floor=groundHeight(p.x,p.z,p.y,!!v.ride.skis)
  if(left){
    // The faster it comes down, the deeper it goes in, and the snow slows it on the way.
    if(v.airborne&&p.y<bare+left)v.vy*=Math.exp(-4*dt)
    const settled=left-sink
    floor=Math.max(floor,bare+(v.airborne?Math.max(0,settled+Math.min(0,v.vy*.05)):clamp(damp(carried,settled,settled>carried?rise:4,dt),0,left)))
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
    v.vy=v.airborne?0:Math.min((floor-p.y)/dt,v.vy+60*dt)
    v.airborne=false
    p.y=floor
  }
  v.sink=left&&Math.max(0,bare+left-p.y)
  return step
}
