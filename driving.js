import {onGrass,groundHeight,blocked} from './surfaces.js'
import {Vector3, MathUtils} from 'three'
import {point,length} from './stage.js'
import town from './town.json' with {type:'json'}

export const network=new Path2D()
export const mainRoad=new Path2D()
const segments=[]
function connect(x,z,u,v,name,main=false){
  const dx=u-x,dz=v-z,d=dx*dx+dz*dz
  if(!d||d>500**2||Math.max(x,u)>1700||Math.min(z,v)<-1140||Math.max(z,v)>480)return
  const path=main?mainRoad:network
  path.moveTo(x,z);path.lineTo(u,v)
  segments.push({x,z,dx,dz,d,name,angle:Math.atan2(dx,-dz)})
}
for(let s=-70;s<length+38;s+=3){
  const a=point(s),b=point(s+3)
  connect(a.x,a.z,b.x,b.z,s<184?'Kurjentie':s<1088?'Keskustie':s<1133?'Kirkkokuja':'M.A. Castrenintie',true)
}
connect(...town.bridge[0],...town.bridge[1],'Siltatie')
for(const [type,name,coords] of town.roads){
  if(type==='cycleway'||type==='footway'||type==='service'&&!name)continue
  for(let i=1;i<coords.length;i++)connect(...coords[i-1],...coords[i],name||'Keskusta')
}

// The closest point can switch streets at any junction, regardless of heading.
export function nearest(x,z){
  let best=Infinity,street,x0,z0
  for(const seg of segments){
    const t=MathUtils.clamp(((x-seg.x)*seg.dx+(z-seg.z)*seg.dz)/seg.d,0,1)
    const a=seg.x+seg.dx*t,b=seg.z+seg.dz*t,d=(x-a)**2+(z-b)**2
    if(d<best){best=d;street=seg;x0=a;z0=b}
  }
  return {x:x0,z:z0,street,distance:Math.sqrt(best)}
}

export const vehicle={pos:new Vector3(),speed:0,angle:0,steer:0,slip:0,lift:0,km:0}
export function place(x,z,reverse=false){
  const v=vehicle
  v.road=nearest(x,z)
  v.angle=v.road.street.angle+(reverse?Math.PI:0)
  v.speed=v.steer=v.slip=v.lift=0
  x=v.road.x;z=v.road.z
  // The coach straddles both traffic lanes when spawned on the centreline.
  if(v.bus){
    const offset=v.road.street.name==='Siltatie'?1.43:1.74
    const u=x+offset*Math.cos(v.angle),w=z+offset*Math.sin(v.angle)
    if(!blocked(u,w,v.angle,v)){x=u;z=w}
  }
  v.pos.set(x,groundHeight(x,z),z)
}

export function drive(dt,gas,brake,hand,input,wheelie=false){
  const v=vehicle,p=v.pos
  const speed=Math.abs(v.speed)
  v.steer=MathUtils.damp(v.steer,input,10,dt)
  const oldAngle=v.angle
  const grass=onGrass(p.x,p.z)
  const raised=wheelie&&!brake&&!hand&&v.speed>1
  v.lift=MathUtils.damp(v.lift,raised?1:0,raised?4:6,dt)
  const steering=v.steer*(1-.78*v.lift)
  if(v.cycling){
    const effort=gas?2.45:0
    const resistance=.15+speed*speed*.023+(grass?.7:0)
    v.speed=Math.max(0,v.speed+dt*(brake||hand?-5:effort-resistance))
    v.angle+=steering*Math.min(speed*.39,1.52)*dt
  }else{
    const push=brake?(v.speed>0?-17:-5):gas?(v.speed<0?15:(v.bus?5.8:9.3)-speed*.1):0
    const drag=(hand?9:.84)+speed*speed*.0027+(grass?1.2+speed*.19:0)
    v.speed=MathUtils.clamp(v.speed+push*dt,-9,50)
    v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),drag*dt)
    const turn=steering*Math.sign(v.speed)*Math.min(speed*(v.bus?.098:.217),v.bus?.92:1.9,22/Math.max(1,speed))
    v.angle+=turn*dt*(hand?1.52:grass?.78:1)
    v.slip=MathUtils.damp(v.slip,steering*Math.min(v.bus?.22:.61,speed*(hand?.028:grass?.012:.004)),hand?4:6,dt)
  }
  const step=v.speed*dt
  const x=p.x+step*Math.sin(v.angle-v.slip),z=p.z-step*Math.cos(v.angle-v.slip)
  if(blocked(x,z,v.angle,v)){
    v.angle=oldAngle
    v.slip=0
    v.speed=v.lift=0
    return 0
  }
  p.x=x;p.z=z
  v.road=nearest(x,z)
  v.km+=Math.abs(step)*.001
  p.y=MathUtils.damp(p.y,groundHeight(x,z),26,dt)
  return step
}
