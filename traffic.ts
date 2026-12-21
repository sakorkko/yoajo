import * as T from 'three/webgpu'
import {float,mix,sin,smoothstep,time,vec3} from 'three/tsl'
import {causeway,laneOffset} from './roads.js'
import {point,heading,island,kerbOffset,polar,routeStart,section,paint} from './stage.js'
import {blocked,groundHeight} from './surfaces.js'
import {models} from './models.js'
import {winter} from './season.js'
import town from './town.js'
import {level} from './volume.js'
import type * as driving from './driving.js'

export type VehicleKind='car'|'bus'|'plough'
export function trafficRoster(cold=winter):VehicleKind[]{
  return Array.from({length:12},(_,i)=>i===2?'bus':i===8&&cold?'plough':'car')
}

interface Car{mesh:T.Object3D,bus:boolean,plough:boolean,half:number,width:number,rear:T.MeshBasicMaterial,u:number,cruise:number,speed:number,wait:number,angle:number,ahead?:Car}
type Lamp=[x:number,y:number,z:number,w:number,h:number,yaw:number]
const fleet:{parts:typeof models['parked-car'],half:number,width:number,head:Lamp,tail:Lamp}[]=[
  {parts:models['parked-car'],half:2.04,width:.87,head:[.56,.61,-2.012,.33,.11,-.2],tail:[.56,.76,2.014,.33,.12,.2]},
  {parts:models['car-estate'],half:2.31,width:.89,head:[.58,.63,-2.282,.35,.11,-.2],tail:[.59,.78,2.282,.35,.13,.2]},
  {parts:models['car-saloon'],half:2.28,width:.89,head:[.58,.62,-2.252,.35,.11,-.2],tail:[.57,.76,2.256,.38,.12,.2]},
  {parts:models['car-suv'],half:2.23,width:.94,head:[.63,.82,-2.204,.35,.14,-.2],tail:[.64,.94,2.204,.35,.16,.2]},
  {parts:models['car-van'],half:2.41,width:.96,head:[.68,.78,-2.383,.32,.16,-.24],tail:[.80,.98,2.40,.15,.43,.08]},
  {parts:models['car-pickup'],half:2.53,width:.94,head:[.65,.86,-2.498,.32,.15,-.23],tail:[.81,.90,2.516,.15,.33,.08]},
]
const ploughSpec:{parts:typeof models.snowplough,half:number,width:number,head:Lamp,tail:Lamp}={
  parts:models.snowplough,half:3.55,width:1.25,head:[.82,.90,-2.665,.32,.16,0],tail:[.88,.88,2.995,.28,.14,0],
}
const paints=[0x8e2b2b,0xd3d7db,0x263c57,0x384b40,0xc1c6cb,0x22262c,0xe6e8ea,0x495562,0x5a3032,0x858d95,0xd8dce0]
const vanPaints=[0xe8eaec,0xc8cdd2]

function beaconMaterial(){
  const m=new T.MeshBasicNodeMaterial()
  const slow=smoothstep(float(.2),float(.55),sin(time.mul(6.2)))
  const doubleFlash=smoothstep(float(.55),float(.85),sin(time.mul(12.4).add(.9)))
  const flash=slow.max(doubleFlash)
  m.colorNode=mix(vec3(.28,.09,.01),vec3(1.65,.70,.05),flash)
  return m
}

function assemble(spec:(typeof fleet)[number],color:number,beacon?:T.Material){
  const group=new T.Group()
  for(const {geometry,material} of spec.parts){
    const mat=material.name==='beacon'&&beacon?beacon:material.name==='paint'?Object.assign(material.clone(),{color:new T.Color(color)}):material
    group.add(new T.Mesh(geometry,mat))
  }
  return group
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
    const curve=(car.bus||car.plough?busTurns:carTurns)[leg.turn],f=t/leg.length
    const p=curve.getPointAt(f),d=curve.getTangentAt(f)
    car.mesh.position.set(p.x,groundHeight(p.x,p.z),p.z)
    car.angle=Math.atan2(d.x,-d.z)
    car.cruise=car.plough?6.5:8
  }else{
    const {p,angle}=lane(leg.bridge,leg.dir,leg.from+leg.dir*t,car.width)
    car.mesh.position.copy(p)
    car.angle=angle
    car.cruise=car.plough?(leg.bridge?11:8):(leg.bridge?14:10)
  }
  car.mesh.rotation.y=-car.angle
}

// Test both vehicles' longitudinal and lateral axes, retaining the shortest exit.
function contact(v:driving.Vehicle,car:Car){
  // The box's centre lies behind the origin when the tail is longer than the nose.
  const p=car.mesh.position,{w,nose,tail}=v.ride.box,l=(nose+tail)/2,back=(tail-nose)/2
  const dx=v.pos.x-Math.sin(v.angle)*back-p.x,dz=v.pos.z+Math.cos(v.angle)*back-p.z
  if(dx*dx+dz*dz>(car.half+car.width+w+l)**2)return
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
  const beams=paint(128,256,c=>{
    const g=c.createRadialGradient(64,185,0,64,185,66)
    g.addColorStop(0,'#c7e4ff');g.addColorStop(1,'#789bff00')
    c.scale(1,2.4);c.translate(0,-120);c.fillStyle=g;c.fillRect(0,120,128,110)
  })
  const pool=new T.MeshBasicMaterial({map:beams,transparent:true,opacity:.38,depthWrite:false,blending:T.AdditiveBlending})
  const head=new T.MeshBasicMaterial({color:0xe6faff})
  const lens=new T.BoxGeometry(1,1,.045),beam=new T.PlaneGeometry(5,10)
  const roundLamp=new T.CircleGeometry(.117,24).rotateY(Math.PI)
  const cars:Car[]=[]
  const count=12
  const beaconMat=beaconMaterial()
  let ploughSlot:{car:Car,ploughBody:T.Group,carBody:T.Group,ploughRear:T.MeshBasicMaterial,carRear:T.MeshBasicMaterial,carSpec:(typeof fleet)[number]}|undefined
  function addLamps(target:T.Object3D,spec:(typeof fleet)[number]|undefined,bus:boolean,rear:T.MeshBasicMaterial,half:number){
    for(const side of [-1,1])for(const front of [true,false]){
      const lamp=new T.Mesh(bus&&front?roundLamp:lens,front?head:rear)
      if(spec){
        const [x,y,z,w,h,yaw]=front?spec.head:spec.tail
        lamp.scale.set(w,h,1)
        lamp.position.set(side*x,y,z)
        lamp.rotation.y=side*yaw
      }else{
        if(!front)lamp.scale.set(.24,.208,1.1)
        lamp.position.set(side*.88,.94,(front?-1:1)*6.01)
      }
      target.add(lamp)
    }
    const glow=new T.Mesh(beam,pool)
    glow.rotation.x=-Math.PI/2;glow.position.set(0,.075,-half-4.54);target.add(glow)
  }
  let carIndex=0
  for(let i=0;i<count;i++){
    const bus=i===2,isPloughSlot=i===8
    const spec=bus?undefined:fleet[carIndex%fleet.length]
    const color=spec?.parts===models['car-van']?vanPaints[Math.floor(carIndex/fleet.length)%vanPaints.length]:paints[carIndex%paints.length]
    if(!bus)carIndex++
    const rear=new T.MeshBasicMaterial({color:0xff1225})
    let mesh:T.Object3D,half=spec?.half??6,width=spec?.width??1.31,activeRear=rear,plough=false
    if(isPloughSlot&&spec){
      mesh=new T.Group()
      const carBody=assemble(spec,color)
      addLamps(carBody,spec,false,rear,spec.half)
      const ploughRear=new T.MeshBasicMaterial({color:0xff1225})
      const ploughBody=assemble(ploughSpec,0xdce0e4,beaconMat)
      addLamps(ploughBody,ploughSpec,false,ploughRear,ploughSpec.half)
      plough=winter
      ploughBody.visible=plough
      carBody.visible=!plough
      mesh.add(carBody,ploughBody)
      if(plough){half=ploughSpec.half;width=ploughSpec.width;activeRear=ploughRear}
      const car:Car={mesh,bus:false,plough,half,width,rear:activeRear,u:i*loop/count,cruise:0,speed:0,wait:0,angle:0}
      ploughSlot={car,ploughBody,carBody,ploughRear,carRear:rear,carSpec:spec}
      locate(car);car.speed=car.cruise;scene.add(mesh);cars.push(car)
      continue
    }
    mesh=spec?assemble(spec,color):coaches[0].clone()
    addLamps(mesh,spec,bus,rear,half)
    const car:Car={mesh,bus,plough:false,half,width,rear,u:i*loop/count,cruise:0,speed:0,wait:0,angle:0}
    locate(car);car.speed=car.cruise;scene.add(mesh);cars.push(car)
  }
  function syncSeason(){
    if(!ploughSlot||ploughSlot.car.plough===winter)return
    const {car,ploughBody,carBody,ploughRear,carRear,carSpec}=ploughSlot
    car.plough=winter
    car.half=winter?ploughSpec.half:carSpec.half
    car.width=winter?ploughSpec.width:carSpec.width
    car.rear=winter?ploughRear:carRear
    ploughBody.visible=winter
    carBody.visible=!winter
    locate(car)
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
    roster():VehicleKind[]{syncSeason();return cars.map(c=>c.bus?'bus':c.plough?'plough':'car')},
    plough(){syncSeason();const c=ploughSlot?.car;return c?{x:c.mesh.position.x,y:c.mesh.position.y,z:c.mesh.position.z,angle:c.angle,half:c.half,width:c.width,active:on&&c.plough}:undefined},
    // Switched off, the cars are hidden and neither move nor collide.
    toggle(value:boolean){
      on=value;reset()
      for(const car of cars)car.mesh.visible=on
    },
    step(dt:number,v:driving.Vehicle,nearest:typeof driving.nearest,foot?:{x:number,z:number}){
      if(!on)return
      syncSeason()
      remaining=Math.max(0,remaining-dt)
      const p=v.pos,{room,knock,wide}=v.ride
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
          if(above||inFront<=0||inFront>car.half+room.hold||across>car.width+room.side)car.wait=Math.max(0,car.wait-dt)
        }
        // Leave braking room behind a wide player ride, the parked car while on foot, and a walking player.
        let clearance=gap-car.half-car.ahead!.half-1.68
        if((wide||foot)&&mesh.position.distanceToSquared(p)<35**2){
          const dx=p.x-mesh.position.x,dz=p.z-mesh.position.z
          const along=dx*Math.sin(car.angle)-dz*Math.cos(car.angle)
          const across=dx*Math.cos(car.angle)+dz*Math.sin(car.angle)
          if(along>0&&Math.abs(across)<car.width+room.side+.05)clearance=Math.min(clearance,along-car.half-room.gap)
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
          const force=Math.min(impact*.58,knock.max)
          kickX=nx*force;kickZ=nz*force
          const facing=nx*Math.sin(v.angle)-nz*Math.cos(v.angle)
          const side=nx*Math.cos(v.angle)+nz*Math.sin(v.angle)
          spin=facing<-.5?(side<0?-1:1)*force*knock.spin:0
        }
      }
    },
    draw(v:driving.Vehicle,camera:T.Camera,focus:T.Vector3=v.pos){
      if(!on)return
      syncSeason()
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
