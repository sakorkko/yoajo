import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {causeway,laneOffset} from './roads.js'
import {point,heading,island,kerbOffset,polar,routeStart,section,paint} from './stage.js'
import {blocked,groundHeight} from './surfaces.js'
import town from './town.js'
import {level} from './volume.js'
import {carDims} from './walking.js'
import type * as driving from './driving.js'

interface Car{mesh:T.Object3D,bus:boolean,half:number,width:number,rear:T.MeshBasicMaterial,u:number,cruise:number,speed:number,wait:number,angle:number,ahead?:Car}

// Build a single coloured mesh per body style, shared by every matching car.
function body(color:number,wagon:number){
  const pieces:T.BufferGeometry[]=[]
  function part(geometry:T.BufferGeometry,x:number,y:number,z:number,tint:number,angle=0){
    geometry.rotateX(angle).translate(x,y,z)
    const rgb=new T.Color(tint)
    const colors=new T.BufferAttribute(new Float32Array(geometry.attributes.position.count*3),3)
    for(let i=0;i<colors.count;i++)colors.setXYZ(i,rgb.r,rgb.g,rgb.b)
    geometry.setAttribute('color',colors)
    pieces.push(geometry)
  }
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number,a?:number)=>part(new T.BoxGeometry(w,h,d),x,y,z,c,a)
  const black=0x141820,glass=0x203345,chrome=0xadb5bd
  box(0,.35,0,1.72,.23,4.23,black)
  box(0,.62,0,1.78,.49,4.25,color)
  box(0,.84,.12,1.72,.15,3.8,color)
  box(0,.59,-2.14,.91,.26,.04,black)
  box(0,1.16,wagon?.54:.27,1.58,.54,wagon?2.59:2.05,glass)
  box(0,1.16,-.95,1.56,.075,.88,glass,-.76)
  box(0,1.16,wagon?1.87:1.51,1.56,.08,.8,glass,wagon?1.27:.83)
  box(0,1.46,wagon?.54:.26,1.62,.092,wagon?2.66:2.14,color)
  for(const s of [-1,1]){
    box(0,.49,s*2.15,.48,.12,.02,0xf5f6ef)
    box(.8*s,1.16,.22,.055,.56,.11,black)
    box(.8*s,1.16,-.97,.065,.09,.85,color,-.76)
    box(.8*s,1.16,wagon?1.87:1.51,.07,.14,.83,color,wagon?1.27:.83)
    box(.94*s,1,-.77,.21,.115,.16,color)
    for(const z of [-1.34,1.34]){
      part(new T.CylinderGeometry(.325,.325,.21,24).rotateZ(Math.PI/2),s*.83,.325,z,black)
      part(new T.CylinderGeometry(.205,.205,.218,16).rotateZ(Math.PI/2),s*.83,.325,z,chrome)
    }
  }
  return new T.Mesh(mergeGeometries(pieces),new T.MeshStandardMaterial({vertexColors:true,metalness:.31,roughness:.36}))
}

const [[x0,z0],[x1,z1]]=town.bridge
const bearing=Math.atan2(x1-x0,z0-z1)
// A car keeping right in its lane, dir 1 towards the roundabout, s stations along the route or metres along the bridge's line.
function lane(bridge:boolean,dir:number,s:number,width:number){
  const refuge=bridge?0:island(s)
  const offset=dir*Math.max(laneOffset(bridge?causeway.half:Math.min(section(s).half,kerbOffset(s,dir)),width),refuge&&refuge+width+.1)
  const angle=bridge?bearing:heading(s)
  const p=bridge?new T.Vector3(x0+s*Math.sin(angle)+offset*Math.cos(angle),0,z0-s*Math.cos(angle)+offset*Math.sin(angle)):point(s,offset)
  if(bridge)p.y=groundHeight(p.x,p.z)
  return {p,angle:angle+(dir<0?Math.PI:0)}
}
// Traffic drives one loop, so nobody vanishes at the roundabout: down the route, right onto Siltatie and over the bridge,
// back over it, three quarters round the roundabout and up the route again. Cars turn on the spot at the far ends.
const routeEnd=1266,bridgeEnd=660,routeFar=routeStart+3,bridgeFar=-202
// The two turns through the roundabout for a car of the given width, along the ring's centreline where the arms meet it.
function turns(width:number){
  const at=(bridge:boolean,dir:number,s:number)=>lane(bridge,dir,s,width).p.setY(0)
  const ring=(...bearings:number[])=>bearings.map(b=>{
    const [x,z]=polar(b,15.5)
    return new T.Vector3(x,0,z)
  })
  return [
    [at(false,1,routeEnd),at(false,1,routeEnd+6),...ring(345),at(true,-1,bridgeEnd+6),at(true,-1,bridgeEnd)],
    [at(true,1,bridgeEnd),at(true,1,bridgeEnd+6),...ring(265,235,205,175,145,115,85,55),at(false,-1,routeEnd+6),at(false,-1,routeEnd)],
  ].map(points=>new T.CatmullRomCurve3(points,false,'centripetal'))
}
const carTurns=turns(.9),busTurns=turns(1.31)
const legs:({length:number}&({turn:number}|{bridge:boolean,dir:number,from:number}))[]=[
  {bridge:false,dir:1,from:routeFar,length:routeEnd-routeFar},
  {turn:0,length:carTurns[0].getLength()},
  {bridge:true,dir:-1,from:bridgeEnd,length:bridgeEnd-bridgeFar},
  {bridge:true,dir:1,from:bridgeFar,length:bridgeEnd-bridgeFar},
  {turn:1,length:carTurns[1].getLength()},
  {bridge:false,dir:-1,from:routeEnd,length:routeEnd-routeFar},
]
const loop=legs.reduce((sum,leg)=>sum+leg.length,0)
function locate(car:Car){
  let t=car.u,i=0
  // Rounding can leave t a hair past the last leg.
  for(;i<legs.length-1&&t>=legs[i].length;i++)t-=legs[i].length
  const leg=legs[i]
  if('turn' in leg){
    const curve=(car.bus?busTurns:carTurns)[leg.turn],f=t/leg.length
    const p=curve.getPointAt(f),d=curve.getTangentAt(f)
    car.mesh.position.set(p.x,groundHeight(p.x,p.z),p.z)
    car.angle=Math.atan2(d.x,-d.z)
    car.cruise=8
  }else{
    const {p,angle}=lane(leg.bridge,leg.dir,leg.from+leg.dir*t,car.width)
    car.mesh.position.copy(p)
    car.angle=angle
    car.cruise=leg.bridge?14:10
  }
  car.mesh.rotation.y=-car.angle
}

// Test both vehicles' longitudinal and lateral axes, retaining the shortest exit.
function contact(v:driving.Vehicle,car:Car){
  const p=car.mesh.position,dx=v.pos.x-p.x,dz=v.pos.z-p.z
  if(dx*dx+dz*dz>(car.half+(v.bus?7:3))**2)return
  const {w,l}=carDims(v)
  let depth=Infinity,nx!:number,nz!:number
  for(const a of [car.angle,car.angle+Math.PI/2,v.angle,v.angle+Math.PI/2]){
    const x=Math.cos(a),z=Math.sin(a),d=x*dx+z*dz
    const overlap=car.width*Math.abs(Math.cos(a-car.angle))+car.half*Math.abs(Math.sin(a-car.angle))+
      w*Math.abs(Math.cos(a-v.angle))+l*Math.abs(Math.sin(a-v.angle))-Math.abs(d)
    if(overlap<=0)return
    if(overlap<depth){
      depth=overlap
      nx=d<0?-x:x;nz=d<0?-z:z
    }
  }
  return {nx,nz,depth}
}

export function traffic(scene:T.Scene,coaches:T.Group[]){
  const models=[0x9e252b,0xd5dee6,0x34659a,0x526159,0xc28835,0x555869].map((c,i)=>body(c,i%2))
  const beams=paint(128,256,c=>{
    const g=c.createRadialGradient(64,185,0,64,185,66)
    g.addColorStop(0,'#c7e4ff');g.addColorStop(1,'#789bff00')
    c.scale(1,2.4);c.translate(0,-120);c.fillStyle=g;c.fillRect(0,120,128,110)
  })
  const pool=new T.MeshBasicMaterial({map:beams,transparent:true,opacity:.38,depthWrite:false,blending:T.AdditiveBlending})
  const head=new T.MeshBasicMaterial({color:0xe6faff})
  const lens=new T.BoxGeometry(.4,.13,.05),beam=new T.PlaneGeometry(5,10)
  const roundLamp=new T.CircleGeometry(.117,24).rotateY(Math.PI)
  const cars:Car[]=[]
  const count=18
  for(let i=0;i<count;i++){
    const bus=i%4===2
    const half=bus?6:2.16,width=bus?1.31:.9
    const mesh=(bus?coaches[(i>>2)%2]:models[cars.length%models.length]).clone()
    const rear=new T.MeshBasicMaterial({color:0xff1225})
    for(const side of [-1,1])for(const front of [true,false]){
      const lamp=new T.Mesh(bus&&front?roundLamp:lens,front?head:rear)
      if(bus&&!front)lamp.scale.set(.6,1.6,1)
      lamp.position.set(side*(bus?.88:.64),bus?.94:.7,(front?-1:1)*(bus?6.01:2.137))
      mesh.add(lamp)
    }
    const glow=new T.Mesh(beam,pool)
    glow.rotation.x=-Math.PI/2;glow.position.set(0,.075,-half-4.54);mesh.add(glow)
    const car:Car={mesh,bus,half,width,rear,u:i*loop/count,cruise:0,speed:0,wait:0,angle:0}
    locate(car);car.speed=car.cruise;scene.add(mesh);cars.push(car)
  }
  cars.forEach((car,i)=>car.ahead=cars[(i+1)%count])
  // Only the most recent impact gets a reaction, even in a pile-up.
  const shout=new Audio('./perkele.mp3')
  const reaction=new T.Group()
  const sleeve=new T.Mesh(new T.CapsuleGeometry(.085,.29,6,12),new T.MeshStandardMaterial({color:0x28528e}))
  sleeve.rotation.z=-1.42;sleeve.position.set(.16,.02,0)
  const skin=new T.MeshStandardMaterial({color:0xffb582,emissive:0x7d3920})
  const arm=new T.Mesh(new T.CapsuleGeometry(.065,.31,6,12),skin)
  arm.rotation.z=-.42;arm.position.set(.39,.2,0)
  const hand=new T.Group()
  hand.position.set(.46,.39,0)
  function digit(x:number,y:number,z:number,r:number,h:number){
    const part=new T.Mesh(new T.CapsuleGeometry(r,h,6,10),skin)
    part.position.set(x,y,z)
    hand.add(part)
    return part
  }
  digit(0,0,0,.076,.044).scale.x=1.32
  digit(-.097,.03,.01,.03,.073).rotation.z=.5
  for(const x of [-.066,.022,.066])digit(x,.07,.042,.022,.051)
  digit(-.022,.146,0,.024,.195)
  const bubble=new T.Sprite(new T.SpriteMaterial({map:paint(512,160,c=>{
    c.fillStyle='#fffbef';c.strokeStyle='#15182b';c.lineWidth=10
    c.beginPath();c.roundRect(8,8,496,116,28);c.fill();c.stroke()
    c.beginPath();c.moveTo(196,118);c.lineTo(163,154);c.lineTo(264,118);c.fill();c.stroke()
    c.fillStyle='#15182b';c.textAlign='center';c.font='italic 800 78px Barlow'
    c.fillText('PERKELE!',256,93,460)
  }),depthWrite:false}))
  bubble.position.set(.2,1.14,0);bubble.scale.set(1.68,.525,1)
  reaction.add(sleeve,arm,hand,bubble)
  let remaining=0,on=true
  let kickX=0,kickZ=0,spin=0
  function reset(){
    remaining=0
    shout.pause()
    kickX=kickZ=spin=0
  }
  return {
    shout,
    reset,
    // Switched off, the cars are hidden and neither move nor collide.
    toggle(value:boolean){
      on=value;reset()
      for(const car of cars)car.mesh.visible=on
    },
    step(dt:number,v:driving.Vehicle,nearest:typeof driving.nearest,foot?:{x:number,z:number}){
      if(!on)return
      remaining=Math.max(0,remaining-dt)
      const p=v.pos
      if(Math.abs(kickX)+Math.abs(kickZ)>.05){
        const x=p.x+kickX*dt,z=p.z+kickZ*dt
        const angle=v.angle+spin*dt
        if(!blocked(x,z,angle,v,p.y)){
          p.x=x;p.z=z;v.angle=angle;v.road=nearest(x,z)
        }
        const damping=Math.exp(-5*dt)
        kickX*=damping;kickZ*=damping;spin*=damping
      }
      for(const car of cars){
        const {cruise,mesh}=car
        const gap=T.MathUtils.euclideanModulo(car.ahead!.u-car.u,loop)
        const above=p.y-mesh.position.y>(car.bus?3.5:1.55)
        if(car.wait>0){
          const dx=p.x-mesh.position.x,dz=p.z-mesh.position.z
          const inFront=dx*Math.sin(car.angle)-dz*Math.cos(car.angle)
          const across=Math.abs(dx*Math.cos(car.angle)+dz*Math.sin(car.angle))
          if(above||inFront<=0||inFront>car.half+(v.bus?8:4)||across>car.width+(v.bus?1.4:1.1))car.wait=Math.max(0,car.wait-dt)
        }
        // Leave braking room behind the player coach, the parked car while on foot, and a walking player.
        let clearance=gap-car.half-car.ahead!.half-1.68
        if((v.bus||foot)&&mesh.position.distanceToSquared(p)<35**2){
          const dx=p.x-mesh.position.x,dz=p.z-mesh.position.z
          const along=dx*Math.sin(car.angle)-dz*Math.cos(car.angle)
          const across=dx*Math.cos(car.angle)+dz*Math.sin(car.angle)
          if(along>0&&Math.abs(across)<car.width+(v.bus?1.45:1.15))clearance=Math.min(clearance,along-car.half-(v.bus?7.5:3.4))
        }
        if(foot){
          const dx=foot.x-mesh.position.x,dz=foot.z-mesh.position.z
          if(dx*dx+dz*dz<28**2){
            const along=dx*Math.sin(car.angle)-dz*Math.cos(car.angle)
            const across=dx*Math.cos(car.angle)+dz*Math.sin(car.angle)
            if(along>-car.half&&Math.abs(across)<car.width+.85)clearance=Math.min(clearance,along-car.half-2.5)
          }
        }
        const target=car.wait?0:Math.min(cruise,Math.max(0,clearance*.8))
        car.speed=Math.min(target,car.speed+dt*2.6)
        const previous=car.u
        car.u=T.MathUtils.euclideanModulo(car.u+car.speed*dt,loop)
        locate(car)
        if(above)continue
        const hit=contact(v,car)
        if(!hit)continue
        const {nx,nz,depth}=hit
        const impact=Math.abs(v.speed)+car.speed
        car.u=previous;locate(car)
        if(!remaining&&impact>.2){
          remaining=2.7
          const side=(p.x-mesh.position.x)*Math.cos(car.angle)+(p.z-mesh.position.z)*Math.sin(car.angle)>0?1:-1
          mesh.add(reaction)
          reaction.position.set(side*(car.bus?1.23:.76),car.bus?1.94:1.03,car.bus?-4.84:-.31)
          reaction.rotation.y=side<0?Math.PI:0
          if(!shout.muted){
            shout.currentTime=0
            shout.volume=.74*level()
            shout.play().catch(()=>{})
          }
        }
        car.speed=0;car.wait=1.6
        const x=p.x+nx*(depth+.04),z=p.z+nz*(depth+.04)
        if(!blocked(x,z,v.angle,v,p.y)){
          p.x=x;p.z=z;v.road=nearest(x,z)
        }else{
          // Pinned against scenery: let the player drive out along or away from the contact.
          const dir=v.angle-v.slip
          if(v.speed*(nx*Math.sin(dir)-nz*Math.cos(dir))>=0)continue
        }
        v.speed=v.lift=v.slip=0
        if(impact>1){
          const force=Math.min(impact*.58,v.cycling?7:3)
          kickX=nx*force;kickZ=nz*force
          const facing=nx*Math.sin(v.angle)-nz*Math.cos(v.angle)
          const side=nx*Math.cos(v.angle)+nz*Math.sin(v.angle)
          spin=v.cycling&&facing<-.5?(side<0?-1:1)*force*.92:0
        }
      }
    },
    draw(v:driving.Vehicle,camera:T.Camera,focus:T.Vector3=v.pos){
      if(!on)return
      reaction.visible=remaining>0
      if(remaining>0){
        const scale=T.MathUtils.smoothstep(Math.min(remaining,2.7-remaining),0,.22)
        reaction.scale.setScalar(Math.max(.001,scale))
        hand.lookAt(camera.position)
        hand.rotateZ(.1*Math.sin(remaining*13))
      }
      for(const car of cars){
        const {mesh,angle,rear}=car,p=mesh.position
        mesh.visible=p.distanceToSquared(focus)<240**2
        if(!mesh.visible)continue
        const axle=car.bus?3.5:1.5,x=Math.sin(angle)*axle,z=-Math.cos(angle)*axle
        mesh.rotation.set(Math.atan((groundHeight(p.x+x,p.z+z)-groundHeight(p.x-x,p.z-z))/(2*axle)),-angle,0,'YXZ')
        rear.color.set(car.speed<car.cruise*.7?0xff7350:0xf01025)
      }
    },
  }
}
