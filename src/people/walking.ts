import * as T from 'three/webgpu'
import {crust,depthAt,snowTop,wading} from '../snow/snowpack.js'
import {blocked,disc,perch,pointBlocked} from '../map/surfaces.js'
import {heave as swing} from '../rides/sledBody.js'
import {heave} from '../rides/sledding.js'
import type {Vehicle} from '../rides/driving.js'
import {move,recover} from '../map/collide.js'

export const WALK_SPEED=1.6
export const SPRINT_SPEED=5.5
export const JUMP_SPEED=6
export const GRAVITY=18
export const FOOT_RADIUS=.45
/** How high a step is taken without a jump. */
const STEP=.25
export const ENTER_RANGE=2.4
export const EXIT_MAX_SPEED=1.5

export type Walker={
  active:boolean
  pos:T.Vector3
  vy:number
  grounded:boolean
  facing:number
  yaw:number
  pitch:number
  speed:number
  sprint:boolean
  phase:number
  distance:number
  view:number
  camDist:number
}

export type FootInput={
  forward:number
  right:number
  sprint:boolean
  jump:boolean
}

export function createWalker():Walker{
  return {
    active:false,pos:new T.Vector3(),vy:0,grounded:true,
    facing:0,yaw:0,pitch:-.18,speed:0,sprint:false,
    phase:0,distance:0,view:0,camDist:3.4,
  }
}

const feet=[[0,FOOT_RADIUS]]
type Standing=Pick<Vehicle,'pos'|'angle'|'ride'>
// Offset from the nearest point of the parked vehicle's footprint.
export function carOffset(x:number,z:number,v:Standing){
  const dx=x-v.pos.x,dz=z-v.pos.z
  const c=Math.cos(v.angle),s=Math.sin(v.angle)
  const {w,nose,tail,boom}=v.ride.box
  const from=(w:number,tail:number)=>{
    const a=T.MathUtils.clamp(dx*c+dz*s,-w,w),b=T.MathUtils.clamp(dx*s-dz*c,-tail,nose)
    const ox=dx-a*c-b*s,oz=dz-a*s+b*c
    return {x:ox,z:oz,d:Math.hypot(ox,oz)}
  }
  if(!boom)return from(w,tail)
  const cabin=from(w,nose),thin=from(boom,tail)
  return cabin.d<thin.d?cabin:thin
}

function footHit(x:number,z:number,y?:number,v?:Standing){
  if(v){
    const offset=carOffset(x,z,v),d=offset.d
    if(d<FOOT_RADIUS)return {nx:d?offset.x/d:0,nz:d?offset.z/d:0,depth:FOOT_RADIUS-d}
  }
  return disc(x,z,FOOT_RADIUS,y)
}

export function footBlocked(x:number,z:number,y?:number,v?:Standing){
  return !!footHit(x,z,y,v)
}

export function canExitCar(v:Pick<Vehicle,'speed'>){
  return Math.abs(v.speed)<EXIT_MAX_SPEED
}

export function canEnterCar(w:Walker,v:Standing){
  return w.active&&carOffset(w.pos.x,w.pos.z,v).d<=ENTER_RANGE&&Math.abs(w.pos.y-v.pos.y)<3
}

// Place the player beside the parked vehicle on the driver's side, or with 1 as `side` on the other one, falling back around the perimeter.
export function exitCar(w:Walker,v:Vehicle,side=-1){
  if(w.active||!canExitCar(v))return false
  const {box:{w:cw,nose,tail},door}=v.ride
  const c=Math.cos(v.angle),s=Math.sin(v.angle)
  const spots:[number,number][]=[
    [side*(cw+.72),door],[-side*(cw+.72),door],[0,-(tail+.85)],[0,nose+.85],[-(cw+1.2),0],[cw+1.2,0],
  ]
  // Not up on a wall of snow while there is another side.
  for(const step of [.7,Infinity])for(const [lx,lz] of spots){
    const px=v.pos.x+lx*c+lz*s,pz=v.pos.z+lx*s-lz*c
    const py=wading(px,pz,v.pos.y)
    if(py-v.pos.y<step&&!footBlocked(px,pz,py,v)){
      v.speed=v.slip=v.steer=v.lift=v.spin=v.heft=0
      w.active=true;w.pos.set(px,py,pz)
      w.vy=0;w.grounded=true
      w.yaw=w.facing=v.angle;w.pitch=-.18
      w.speed=0;w.sprint=false;w.phase=0;w.view=0;w.camDist=3.4
      return true
    }
  }
  return false
}

export function enterCar(w:Walker,v:Standing,force=false){
  if(!w.active)return false
  if(!force&&!canEnterCar(w,v))return false
  w.active=false;w.vy=0;w.speed=0;w.sprint=false;w.grounded=true
  return true
}

function wrapAngle(a:number){
  return Math.atan2(Math.sin(a),Math.cos(a))
}

// Advance on-foot horizontal movement, wall sliding, ground following and jump physics.
export function stepWalk(w:Walker,dt:number,input:FootInput,v?:Standing&Partial<Pick<Vehicle,'loose'|'body'>>){
  const lift=w.grounded?STEP:0
  recover(w.pos,(x,z)=>footBlocked(x,z,w.pos.y+lift,v))
  let f=input.forward,r=input.right
  const mag=Math.hypot(f,r)
  if(mag>1){f/=mag;r/=mag}
  const moving=mag>.01
  const top=input.sprint?SPRINT_SPEED:WALK_SPEED
  // Loose snow is slow to wade.
  const moveSpeed=moving?top*Math.min(1,mag)/(1+Math.min(2,2.2*Math.max(0,depthAt(w.pos.x,w.pos.z,w.pos.y)-crust(w.pos.x,w.pos.z,w.pos.y)))):0
  w.sprint=moving&&input.sprint
  let moved=0
  if(moving){
    const dx=f*Math.sin(w.yaw)+r*Math.cos(w.yaw)
    const dz=-f*Math.cos(w.yaw)+r*Math.sin(w.yaw)
    const ox=w.pos.x,oz=w.pos.z
    move(w.pos,dx*moveSpeed*dt,dz*moveSpeed*dt,(x,z)=>footHit(x,z,w.pos.y+lift,v))
    moved=Math.hypot(w.pos.x-ox,w.pos.z-oz)
    w.distance+=moved
    // Whoever walks against the nose or the tail of a snowmobile pulls it round.
    if((v?.loose||v?.body)&&w.grounded&&carOffset(w.pos.x,w.pos.z,v).d<FOOT_RADIUS+.05){
      const across=(w.pos.x-v.pos.x)*dz-(w.pos.z-v.pos.z)*dx,turn=Math.sign(across)*T.MathUtils.smoothstep(Math.abs(across),.5,1.4)*.25*dt
      if(turn&&!blocked(v.pos.x,v.pos.z,v.angle+turn,v,v.pos.y))(v.body?swing:heave)(v,turn)
    }
    if(moved>1e-5)w.phase+=moved*(w.sprint?2.1:3.2)
    const targetFacing=Math.atan2(dx,-dz)
    w.facing+=wrapAngle(targetFacing-w.facing)*(1-Math.exp(-14*dt))
  }else if(w.view===1){
    w.facing=w.yaw
  }
  const actualSpeed=dt>0?moved/dt:0
  w.speed=T.MathUtils.damp(w.speed,actualSpeed,moving?18:16,dt)

  // A walker can stand on whatever they come down on.
  const ground=wading(w.pos.x,w.pos.z,w.pos.y)
  const {x,y,z}=w.pos,gh=Math.max(ground,y+lift>ground&&perch({x,y:y+lift,z},feet)?.top||ground)
  if(w.grounded){
    if(input.jump){
      w.vy=JUMP_SPEED
      w.grounded=false
    }else if(w.pos.y-gh>.35){
      w.grounded=false
    }else{
      w.pos.y=Math.abs(w.pos.y-gh)<.005?gh:T.MathUtils.damp(w.pos.y,gh,26,dt)
      w.vy=0
    }
  }
  if(!w.grounded){
    w.vy-=GRAVITY*dt
    w.pos.y+=w.vy*dt
    if(w.vy<=0&&w.pos.y<=gh){
      w.pos.y=gh;w.vy=0;w.grounded=true
    }
  }
  return moved
}

// Position the camera for third-person (with wall pull-in) or first-person walking.
export function updateFootCamera(w:Walker,camera:T.PerspectiveCamera,dt:number,zoom=1){
  const cp=Math.cos(w.pitch),sp=Math.sin(w.pitch)
  const fx=Math.sin(w.yaw)*cp,fy=sp,fz=-Math.cos(w.yaw)*cp
  if(w.view===1){
    const bob=w.grounded&&w.speed>.2?Math.sin(w.phase*2)*(w.sprint?.035:.018):0
    const eyeY=w.pos.y+1.62+bob
    camera.position.set(w.pos.x,eyeY,w.pos.z)
    camera.lookAt(w.pos.x+fx*10,eyeY+fy*10,w.pos.z+fz*10)
    camera.fov=T.MathUtils.damp(camera.fov,w.sprint?68:64,10,dt)
    camera.updateProjectionMatrix()
    return
  }
  const pivotX=w.pos.x,pivotY=w.pos.y+1.26,pivotZ=w.pos.z
  const want=(3.5+Math.max(0,1-camera.aspect)*1.4)*zoom
  let maxDist=want
  for(let d=.4;d<=want;d+=.2){
    if(pointBlocked(pivotX-fx*d,pivotZ-fz*d,pivotY)){
      maxDist=Math.max(.55,d-.35)
      break
    }
  }
  w.camDist=T.MathUtils.damp(w.camDist,maxDist,maxDist<w.camDist?24:9,dt)
  const cx=pivotX-fx*w.camDist,cz=pivotZ-fz*w.camDist
  // Up over a wall of snow that would stand between.
  let rise=0
  for(let d=1;d<w.camDist;d+=.4)rise=Math.max(rise,(snowTop(pivotX-fx*d,pivotZ-fz*d,pivotY)+.2-pivotY)/d)
  const cy=Math.max(pivotY-fy*w.camDist,snowTop(cx,cz,pivotY)+.28,pivotY+Math.min(1.1,rise)*w.camDist)
  camera.position.set(cx,cy,cz)
  camera.lookAt(pivotX+fx*6,pivotY+.14+fy*6,pivotZ+fz*6)
  camera.fov=T.MathUtils.damp(camera.fov,w.sprint?58:54,10,dt)
  camera.updateProjectionMatrix()
}
