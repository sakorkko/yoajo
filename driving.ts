import {cover,groundHeight,blocked,vehicleHit} from './surfaces.js'
import {move,recover} from './collide.js'
import {Vector3, MathUtils} from 'three/webgpu'
import {altitude} from './elevation.js'
import {bankHeight} from './sideroads.js'
import {winter} from './season.js'
import {point,routeStart,section,length,mainBankHeight} from './stage.js'
import town from './town.js'
import {causeway,laneOffset,roads,type Profile} from './roads.js'
import {body,grounds,ride,type Spec} from './pro.js'

export const network=new Path2D()
export const mainRoad=new Path2D()
type Segment={half:number,x:number,z:number,dx:number,dz:number,d:number,name:string,angle:number}
const segments:Segment[]=[]
function connect(x:number,z:number,u:number,v:number,name:string,{half}:Profile,main=false){
  const dx=u-x,dz=v-z,d=dx*dx+dz*dz
  if(!d||d>500**2||Math.max(x,u)>2420||Math.min(z,v)<-1140||Math.max(z,v)>540)return
  const path=main?mainRoad:network
  path.moveTo(x,z);path.lineTo(u,v)
  segments.push({half,x,z,dx,dz,d,name,angle:Math.atan2(dx,-dz)})
}
for(let s=routeStart;s<length+38;s+=3){
  const a=point(s),b=point(s+3)
  connect(a.x,a.z,b.x,b.z,s<184?'Kurjentie':'Keskustie',section(s),true)
}
connect(...town.bridge[0] as [number,number],...town.bridge[1] as [number,number],'Siltatie',causeway)
for(const {kind,name,coords,profile} of roads){
  // The roundabout's north legs lie under the route, which is connected already.
  if(kind==='cycleway'||kind==='footway'||kind==='service'&&!name||name&&profile.rank>8)continue
  for(let i=1;i<coords.length;i++)connect(...coords[i-1],...coords[i],name||'Keskusta',profile)
}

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

export type Vehicle={pos:Vector3,speed:number,vy:number,airborne:boolean,dip:number,angle:number,steer:number,slip:number,lift:number,km:number,road?:ReturnType<typeof nearest>,bus:boolean,cycling:boolean,sled:boolean,pro?:Spec}
export const vehicle:Vehicle={pos:new Vector3(),speed:0,vy:0,airborne:false,dip:0,angle:0,steer:0,slip:0,lift:0,km:0,bus:false,cycling:false,sled:false}
export const bankClip={left:0,right:0}
// Most speed a hit against something solid took off since main.ts last cleared it, for the bump sound.
export const impact={speed:0}
function bankDepth(x:number,z:number){
  const sb=bankHeight(x,z),mb=mainBankHeight(x,z)
  if(!Number.isFinite(sb)&&!Number.isFinite(mb))return 0
  const base=altitude(x,z)
  const sRise=Number.isFinite(sb)?sb-(base-.78):0
  const mRise=Number.isFinite(mb)?mb-(base-.52):0
  return Math.max(0,Math.min(1,Math.max(sRise,mRise)))
}
// How deep each front corner is in a winter snowbank, and how hard that holds the car back, in m/s².
function clip(v:Vehicle,speed:number,soft:boolean){
  let left=0,right=0
  if(winter&&!v.sled&&speed>4){
    const {x,z}=v.pos,c=Math.cos(v.angle),s=Math.sin(v.angle)
    const hw=v.bus?1.17:.82,fz=v.bus?-3.65:-1.35
    left=bankDepth(x-hw*c-fz*s,z-hw*s+fz*c)
    right=bankDepth(x+hw*c-fz*s,z+hw*s+fz*c)
    if(left<.05)left=0
    if(right<.05)right=0
  }
  bankClip.left=left;bankClip.right=right
  return Math.max(left,right)*(1.35+speed*.18)*(soft?.4:1)
}
export function place(x:number,z:number,reverse=false){
  const v=vehicle
  v.road=nearest(x,z)
  v.angle=v.road.street.angle+(reverse?Math.PI:0)
  v.speed=v.steer=v.slip=v.lift=v.vy=v.dip=0
  v.airborne=false
  bankClip.left=bankClip.right=0
  x=v.road.x;z=v.road.z
  // The coach straddles both traffic lanes when spawned on the centreline.
  if(v.bus){
    const offset=laneOffset(v.road.street.half,1.31)
    const u=x+offset*Math.cos(v.angle),w=z+offset*Math.sin(v.angle)
    if(!blocked(u,w,v.angle,v)){x=u;z=w}
  }
  v.pos.set(x,groundHeight(x,z),z)
}

export function drive(dt:number,gas:boolean,brake:boolean,hand:boolean,input:number,wheelie=false){
  const v=vehicle,p=v.pos
  if(v.airborne){
    bankClip.left=bankClip.right=0
    const angle=v.angle
    // A pro car keeps turning in the air, on an unchanged course.
    if(v.pro){v.angle+=body.yaw*dt;v.slip+=body.yaw*dt}
    return advance(v,dt,angle)
  }
  const speed=Math.abs(v.speed)
  const oldAngle=v.angle
  const ground=cover(p.x,p.z,p.y),grass=ground==='grass'||ground==='snow',ice=ground==='ice'
  const raised=wheelie&&!brake&&v.speed>1
  v.lift=MathUtils.damp(v.lift,raised?1:0,raised?4:6,dt)
  if(v.pro){
    const drag=clip(v,speed,grass),nudge=(bankClip.right-bankClip.left)*Math.min(1,speed/12)*1.4
    ride(v,v.pro,grounds[ground==='road'||ground==='solid'?winter?'winter':'summer':ground],{gas,brake,hand,input,lift:v.lift,drag,nudge},dt)
    const before=v.speed,step=advance(v,dt,oldAngle)
    // advance changes the speed only on a hit, which also knocks the spin out of the car.
    if(v.speed!==before){body.yaw*=.3;body.wheel=v.speed}
    return step
  }
  v.steer=MathUtils.damp(v.steer,input,10,dt)
  const combo=wheelie&&hand&&!brake
  const momentum=v.cycling?MathUtils.smoothstep(v.speed,1,5):MathUtils.smoothstep(v.speed,3,12)
  const slide=combo||(!v.cycling&&hand)?momentum:0
  const steering=v.steer*(1-v.lift*(.78-.66*slide))
  let yaw,rollingSlip=0
  if(v.cycling){
    bankClip.left=bankClip.right=0
    const effort=brake?(v.speed>0?-5:-2):gas?2.45:0
    const resistance=.15+speed*speed*.023+(grass?.7:0)
    v.speed=Math.max(-2,v.speed+effort*dt)
    v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),dt*(hand&&!combo?5:resistance+slide*.6))
    yaw=steering*Math.sign(v.speed)*Math.min(speed*.39,1.52)
  }else{
    const bankDrag=clip(v,speed,grass)
    const push=brake?(v.speed>0?-17:-5):gas?(v.speed<0?15:(v.bus?5.8:9.3)-speed*.1):0
    const handDrag=combo&&gas?2.8:9-slide*(gas?6.2:3)
    const drag=(hand?handDrag:.84)+speed*speed*.0027+(grass?1.2+speed*.19:0)+bankDrag
    v.speed=MathUtils.clamp(v.speed+push*(ice?.45:1)*dt,-9,50)
    v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),drag*dt)

    const turn=steering*Math.sign(v.speed)*Math.min(speed*(v.bus?.098:.217),v.bus?.92:1.9,22/Math.max(1,speed))
    yaw=turn*(grass?.78:1)*(1+slide*(v.bus?.86:.33))+(bankClip.right-bankClip.left)*Math.sign(v.speed)*Math.min(1,speed/12)*.48
    rollingSlip=steering*Math.min(ice?.4:.2,speed*(grass?.012:ice?.02:.004))
  }
  // With the rear tyres sliding, the body rotates faster than the direction of travel.
  // As grip returns, split the correction between turning the body and pulling the path around.
  const grip=(slide?1.22:grass?3.2:4.6)*(ice?.35:1)
  const limit=v.bus?.88:.76
  const slip=MathUtils.clamp(v.slip+yaw*slide*dt,-limit,limit)
  v.slip=MathUtils.damp(slip,rollingSlip,grip,dt)
  if(!hand)v.angle-=MathUtils.clamp(slip-v.slip,-.53*dt,.53*dt)*momentum
  v.angle+=yaw*dt
  return advance(v,dt,oldAngle)
}

export function advance(v:Vehicle,dt:number,oldAngle:number){
  const p=v.pos
  recover(p,(x,z)=>blocked(x,z,oldAngle,v,p.y))
  const x=p.x,z=p.z,d=v.speed*dt,dir=v.angle-v.slip
  const hit=move(p,d*Math.sin(dir),-d*Math.cos(dir),(x,z)=>vehicleHit(x,z,v.angle,v,p.y),true)
  const step=Math.sign(d)*Math.hypot(p.x-x,p.z-z),was=Math.abs(v.speed)
  if(hit){
    if(hit.dx||hit.dz){
      v.speed=Math.sign(d)*Math.hypot(hit.dx,hit.dz)/dt
      const slip=v.angle-Math.atan2(hit.dx/d,-hit.dz/d)
      v.slip=Math.atan2(Math.sin(slip),Math.cos(slip))
    }else{
      // At a dead stop normal steering has no yaw. Let the driven wheels
      // turn the nose clear, provided the tail can swing the other way.
      v.angle=oldAngle
      if(!v.airborne&&Math.abs(v.speed)<1){
        const turn=oldAngle+Math.sign(d)*v.steer*dt*(v.bus?.92:1.9)
        if(!blocked(p.x,p.z,turn,v,p.y))v.angle=turn
      }
      v.slip=v.lift=0
      v.speed=Math.abs(v.speed)>4?-Math.sign(v.speed)*Math.min(1.6,Math.abs(v.speed)*.09):0
    }
    impact.speed=Math.max(impact.speed,was-Math.abs(v.speed))
  }
  v.road=nearest(p.x,p.z)
  v.km+=Math.abs(step)*.001

  const floor=groundHeight(p.x,p.z,p.y,v.sled)
  const gravity=9.81
  const y=p.y+(v.vy-gravity*dt/2)*dt
  v.vy-=gravity*dt
  v.dip=MathUtils.damp(v.dip,0,9,dt)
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
  return step
}
