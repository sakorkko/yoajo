import * as T from 'three/webgpu'
import {float,normalWorldGeometry,positionLocal,renderGroup,smoothstep as rise,uniform} from 'three/tsl'
import {chipped,createWreck,pieces,saddle,scuff} from './crash.js'
import {damaged} from './damage.js'
import {reach} from './driver.js'
import type {Vehicle} from './driving.js'
import {batchTree,rideMaterial,tinted} from '../render/models.js'
import {chase,type RideModel} from './rideModel.js'
import {frost,winter} from '../weather/season.js'
import {depthAt,fallen,firmAt} from '../snow/snowpack.js'
import {groundHeight} from '../map/surfaces.js'
import {SKI,TRACK,type Contact} from '../snow/trails.js'
import {noiseAt} from '../weather/weather.js'
import {dugIn} from './sledding.js'
import {LOWER,SHIN,THIGH,UPPER,createThrown} from './thrown.js'
import {wrapAngle} from '../missions/ghost.js'

const {clamp,damp,lerp,smoothstep}=T.MathUtils

// Snow that sticks to the sled and the rider's legs, 0 to 1.
const caked=uniform(0).setGroup(renderGroup)
// `cake` has it, and so has the bodywork that a crash can scuff.
const cake=rideMaterial.clone(),scuffed=scuff(rideMaterial.clone())
{
  const p=positionLocal,patch=noiseAt(p.xz.mul(16).add(p.y.mul(9))).mul(.65).add(noiseAt(p.xz.mul(47).add(p.y.mul(31))).mul(.35))
  // Little stays on the bonnet and the seat.
  const holds=rise(-.3,.8,normalWorldGeometry.y).mul(rise(.66,.74,p.y).mul(.72).oneMinus())
  for(const material of [cake,scuffed])frost(material,rise(patch.sub(.1),patch.add(.22),caked.mul(holds).mul(1.05)).mul(float(.92)))
}

// The belt runs around these [z, y] corners at one radius: rail bend, idler, top carrier, driver and rail tip. The three on the
// skid frame move with it. Every corner gives an arc and the straight run that follows it.
// Returns what lays the belt around the corners, moved on by `travelled`.
function rollBelt(group:T.Group,paddle:T.Object3D,skid:T.Object3D,idler:T.Vector3,half:number){
  const lug=paddle.children[0] as T.Mesh,lugs=new T.InstancedMesh(lug.geometry,cake,44)
  lugs.castShadow=true
  const {y:dy,z:dz}=skid.position,run=idler.z+dz,axle=idler.y+dy,radius=axle-paddle.position.y
  const corners=[[.28,axle],[run,axle],[.82,.375],[-.13,.38],[.08,.235]].map(([z,y],i)=>({z,y,home:new T.Vector3(0,y-dy,z-dz),moves:i<2||i>3}))
  // The band itself: four edges at each of the stations along it.
  const N=96,edges=[[-half,.104],[half,.104],[-half,.097],[half,.097]],band=new T.BufferGeometry(),index:number[]=[]
  for(let i=0;i<N;i++){
    const a=i*4,b=(i+1)%N*4
    for(const [p,q] of [[0,1],[3,2],[2,0],[1,3]])index.push(a+p,b+p,a+q,a+q,b+p,b+q)
  }
  const places=new T.BufferAttribute(new Float32Array(N*12),3),normals=new T.BufferAttribute(new Float32Array(N*12),3)
  const fill=(size:number,values:number[])=>new T.BufferAttribute(Float32Array.from({length:N*4*size},(_,i)=>values[i%size]),size)
  band.setIndex(index).setAttribute('position',places).setAttribute('normal',normals).setAttribute('color',fill(3,[.022,.023,.028])).setAttribute('pbr',fill(2,[.72,0])).setAttribute('glow',fill(3,[0,0,0]))
  const belt=new T.Mesh(band,cake)
  belt.castShadow=belt.receiveShadow=true;belt.frustumCulled=lugs.frustumCulled=false
  group.remove(paddle);group.add(lugs,belt)

  const matrix=new T.Matrix4(),at=new T.Vector3()
  let phase=0
  return (travelled:number)=>{
    for(const c of corners)if(c.moves){at.copy(c.home).applyEuler(skid.rotation).add(skid.position);c.z=at.z;c.y=at.y}
    const runs=corners.map(({z,y},i)=>{const c=corners[(i+1)%5];return {z,y,a:Math.atan2(c.y-y,c.z-z),l:Math.hypot(c.z-z,c.y-y)}})
    let length=0
    const parts=runs.flatMap(({z,y,a,l},i)=>{
      const from=runs[(i+4)%5].a,turn=T.MathUtils.euclideanModulo(a-from,2*Math.PI),at=length,straight=at+turn*radius
      length=straight+l
      return [{at,z,y,a:from,bend:1/radius,go:0},{at:straight,z,y,a,bend:0,go:1}]
    })
    const along=(s:number)=>{
      const {at,z,y,a:from,bend,go}=parts.findLast(b=>b.at<=s)!,a=from+(s-at)*bend,d=(s-at)*go
      return {a,sin:Math.sin(a),cos:Math.cos(a),y:y+d*Math.sin(a),z:z+d*Math.cos(a)}
    }
    phase=T.MathUtils.euclideanModulo(phase+travelled,length)
    for(let i=0;i<lugs.count;i++){
      const {a,sin,cos,y,z}=along((phase+i*length/lugs.count)%length)
      lugs.setMatrixAt(i,matrix.makeRotationX(-a).setPosition(0,y-radius*cos,z+radius*sin))
    }
    lugs.instanceMatrix.needsUpdate=true
    for(let i=0;i<N;i++){
      const {sin,cos,y,z}=along(i*length/N)
      edges.forEach(([x,r],k)=>{const way=k<2?1:-1;places.setXYZ(i*4+k,x,y-r*cos,z+r*sin);normals.setXYZ(i*4+k,0,-cos*way,sin*way)})
    }
    places.needsUpdate=normals.needsUpdate=true
  }
}

// The left and the right one of a part. A model holds only the right one of most, and the left is its mirror image.
function pair(group:T.Object3D,name:string){
  const right=group.getObjectByName(name+'_R')
  if(!right)return
  let left=group.getObjectByName(name+'_L')
  if(!left){
    const twin=right.clone()
    left=new T.Group();left.name=name+'_L';left.position.copy(right.position).setX(-right.position.x)
    twin.position.set(0,0,0);twin.scale.x=-1
    left.add(twin);right.parent!.add(left)
  }
  return [left,right].map((part,i)=>({part,side:i*2-1,home:part.position.clone()}))
}

type Posture={bars:T.Object3D,stand:number,lean:number,roll:number,heave:number,heft:number,/** How much it rides on an edge in deep snow, 0 to 1. */edge:number}
// Poses the rider's limbs, which hang from their joints, so that the hands stay on the grips and the boots on the boards.
// `grip` is how far out the grips are, and `board` where an ankle is over its running board.
function createRider(rider:T.Object3D,grip:number,board:T.Vector3){
  const [torso,head]=['torso','head'].map(name=>rider.getObjectByName(name)!)
  const [arms,forearms,thighs,shins,feet]=['upper_arm','forearm','thigh','shin','foot'].map(name=>pair(rider,name)!)
  for(const {part} of [arms,forearms,thighs,shins,feet].flat())batchTree(part,{})
  for(const part of [torso,head])batchTree(part,{})
  const hips=new T.Vector3(),joint=new T.Vector3(),goal=new T.Vector3(),pole=new T.Vector3()
  const bend=([top,bottom]:T.Object3D[],upper:number,lower:number)=>{
    const {middle,top:a,bottom:b,stretch}=reach(joint,goal,pole,upper,lower)
    top.position.copy(joint);top.quaternion.copy(a);top.scale.y=stretch
    bottom.position.copy(middle);bottom.quaternion.copy(b);bottom.scale.y=stretch
  }
  const pose=(v:Vehicle,{bars,stand,lean,roll,heave,heft,edge}:Posture)=>{
    const off=Math.abs(lean),hang=smoothstep(off,.45,.85),to=Math.sign(lean)
    hips.set(lean*lerp(.1,.33,stand),lerp(.905,1.16,stand)-off*.1+heave*.7,lerp(.26,.3,stand)-v.lift*.14+heft*.3)
    torso.position.copy(hips)
    torso.rotation.set(-lerp(.3,.68,stand)-v.lift*.15-heft*(heft>0?.12:-.28),-v.steer*.12-lean*.12,lerp(roll*.6-lean*.4,roll*.9-lean*.1,edge),'YXZ')
    head.position.set(0,.5,0).applyEuler(torso.rotation).add(hips)
    // The rider looks where the sled goes, with the head level.
    head.rotation.set(-.06-v.lift*.3,-v.steer*.5-lean*.3,roll*.75-lean*.05,'YXZ')
    for(const i of [0,1]){
      const side=i*2-1
      joint.set(.185*side,.4,0).applyEuler(torso.rotation).add(hips)
      goal.set(grip*side,0,.05).applyEuler(bars.rotation).add(bars.position)
      pole.set(side*.9,-.45,.35)
      bend([arms[i].part,forearms[i].part],UPPER,LOWER)
      // In a hard carve the boot of the far side leaves its board and that knee comes over the seat.
      // On an edge the near one goes down into the snow beside the sled, and the body stays upright over it.
      const over=side===-to?hang*(1-.7*edge):0,wades=side===to?smoothstep(edge*off,.35,.9):0,foot=feet[i].part
      joint.set(.095*side,-.02,0).add(hips)
      goal.set(board.x*side,board.y+stand*.012,board.z+stand*.1).lerp(pole.set(to*.06,.93,.6),over)
      goal.x+=.27*wades*side;goal.y+=.12*Math.sin(Math.PI*over)-.3*wades
      foot.position.copy(goal)
      foot.rotation.set(-.12-1.1*over,-side*.12*(1-over),0)
      pole.set(side*.45*(1-over),.2-.7*over,-1)
      bend([thighs[i].part,shins[i].part],THIGH,SHIN)
    }
  }
  const parts=(two:typeof arms)=>two.map(({part})=>part)
  return {pose,limbs:{torso,head,arms:parts(arms),forearms:parts(forearms),thighs:parts(thighs),shins:parts(shins),feet:parts(feet)}}
}

// How far a ski or the skid frame goes up and down from where it rests, in metres.
const UP=.1,DOWN=-.09
// How wide the track of each is.
const tracks={skidoo:.42,lynx:.381,'parked-snowmobile':.5}
export type SledName=keyof typeof tracks
/** A snowmobile as a ride. One from the town's yards has its `paint`, and a belt that stands still under its tunnel. Without `breaks` it is whole, with few parts to draw. */
export function createSled(name:SledName,group:T.Group,brakes:T.Material,paint?:number,breaks=true):RideModel{
  const trackWidth=tracks[name]
  const [bars,idler,rider]=['bars','wheel_idler','rider'].map(name=>group.getObjectByName(name)!)
  const [paddle,skid,springs,front,rear,powder]=['paddle','skid','springs','swing_front','swing_rear','powder'].map(name=>group.getObjectByName(name))
  const skis=pair(group,'ski')!,legs=pair(group,'leg'),arms=pair(group,'arms'),shocks=pair(group,'shock')
  const {pose,limbs}=createRider(rider,paint===undefined?.285:.34,paint===undefined?new T.Vector3(.297,.465,.02):new T.Vector3(.32,.34,-.02))
  const moving=new Set([bars,idler,rider,...[paddle,skid,springs,front,rear,powder].filter(part=>!!part),...[skis,legs,arms,shocks].flatMap(two=>two?.map(({part})=>part)??[])])
  const headlight=new T.MeshBasicMaterial({color:0xe9faff,toneMapped:false})
  const plain=paint===undefined?undefined:tinted(group,paint),coat=breaks&&plain?chipped(plain):plain
  const swaps={taillight:brakes,headlight,...coat&&{paint:coat,tail:brakes,lens:headlight}}
  const parts=pieces(group,breaks?damaged[name]:{},swaps),taken=[...parts.values()],hubs=new Set(taken.map(({home})=>home))
  batchTree(group,swaps,new Set([...moving,...taken.map(part=>part.group)]))
  for(const part of moving)if(part!==rider&&!hubs.has(part))batchTree(part,{},moving)
  const clean=new Set(['torso','head'].map(name=>rider.getObjectByName(name)))
  const snowy=(root:T.Object3D,material:T.Material)=>root.traverse(o=>{if(o instanceof T.Mesh&&o.material===rideMaterial&&!clean.has(o.parent!))o.material=material})
  for(const part of moving)snowy(part,cake)
  snowy(group,breaks?scuffed:cake)
  // Before the belt, which a crash leaves alone as it does all that moves.
  const wreck=breaks?createWreck(group,parts,skis.map(({part})=>part),[...moving],coat??{color:new T.Color(name==='lynx'?0xdb0305:0xff5408)},saddle):undefined
  const lamp=new T.SpotLight(0xd3eeff,260,62,.51,.82,1.32)
  lamp.position.set(0,.8,-1);lamp.target.position.set(0,-.55,-18)
  const tail=new T.PointLight(0xff0729,2,3,1.7)
  tail.position.set(0,.7,1.58)
  group.add(lamp,lamp.target,tail)

  const back=idler.position.z+(skid?.position.z??0),skidHome=skid?.position.clone(),powderHome=powder?.position.y??0
  const roll=paddle&&skid&&rollBelt(group,paddle,skid,idler.position,Math.min(.202,trackWidth/2))
  const thrown=createThrown(group,limbs)
  const contacts=[...skis.map(({home:{x,z}}):Contact=>[x,z,.07,SKI]),[0,back-.2,trackWidth,TRACK] satisfies Contact]

  const point=new T.Vector3()
  // How far the snow's top at (x, z) of the sled lies above where the sled at rest has its underside.
  function gap(v:Vehicle,x:number,z:number,middle:number,snow:typeof depthAt){
    if(v.airborne||v.down)return DOWN
    point.set(x,0,z).applyMatrix4(group.matrixWorld)
    return groundHeight(point.x,point.z,v.pos.y)+snow(point.x,point.z,v.pos.y)-middle-(point.y-group.parent!.position.y)
  }
  // `heave` is how far the body has sunk on its springs, `sinking` how fast it does, and `rough` how much the ground has shaken it lately.
  let heave=0,sinking=0,rough=0,vy=0,dip=0,stand=0,lean=0,heft=0,tilt=0,deep=0,swing=0,dug=0,edge=0,sway=0,seat=0,ends=[0,0]
  const offsets=[0,0]
  function spring(v:Vehicle,dt:number){
    // A landing, which `v.dip` tells of, or a bump under way.
    const jolt=Math.max(0,v.dip-dip)*14+(v.airborne?0:clamp(v.vy-vy,-1.2,1.2)*.16)
    vy=v.airborne?0:v.vy;dip=v.dip
    sinking+=jolt
    for(let t=dt;t>0;t-=1/120){
      const step=Math.min(t,1/120)
      sinking-=(190*(heave-(v.airborne?-.06:0))+17*sinking)*step
      heave=clamp(heave+sinking*step,DOWN,UP)
    }
    rough=Math.max(0,rough-dt*.45,Math.min(1,Math.abs(sinking)*2))
  }
  // How much the camera watches a fall from the side, 0 to 1, from which way, and how far that is from where it stands in riding.
  let watch=0,watching=false,looks=0,side=0,aside=0
  const spot=new T.Vector3(),eye=new T.Vector3(),gaze=new T.Quaternion(),own=new T.Quaternion()
  /** The way uphill where the sled is, and how steep that is. */
  function uphill({pos:{x,y,z},angle}:Vehicle){
    const dx=firmAt(x+1.5,z,y)-firmAt(x-1.5,z,y),dz=firmAt(x,z+1.5,y)-firmAt(x,z-1.5,y),rise=Math.hypot(dx,dz)/3
    return {way:rise>.05?Math.atan2(dx,-dz):angle,rise}
  }
  return {
    group,
    contacts:()=>contacts,
    repair:wreck?.repair,broken:wreck?.broken,blows:wreck?.blows,take:wreck?.take,lit:wreck?.lit,
    animate(v,{dt,travelled,braking,rider:shown}){
      if(v.crash)wreck?.hit(v)
      const speed=Math.abs(v.speed),quick=smoothstep(speed,1,12),loose=winter?depthAt(v.pos.x,v.pos.z,v.pos.y):0
      spring(v,dt)
      deep=damp(deep,v.airborne||v.down?0:smoothstep(loose,.08,.45),6,dt)
      lean=damp(lean,v.lean,9,dt);heft=damp(heft,v.heft,9,dt)
      // On an edge or a bench in deep snow it lies rolled over as `v.roll` says: the rider hangs into the hill and the skis steer against the turn, and it rocks a little as they balance it.
      dug=damp(dug,v.airborne||v.down?0:dugIn(v),9,dt);edge=deep*smoothstep(Math.abs(dug),.08,.4);sway+=dt*(2.4+.12*speed)
      tilt=damp(tilt,lean*(.2+.3*deep)*(1-edge)+.05*edge*quick*Math.sin(sway),10,dt)
      // How the sled lies on the ground is on the group's parent. Here it only rears up over the idler and rolls onto one ski as the rider leans.
      const reared=v.lift*.38
      group.rotation.set(reared,0,-tilt)
      group.position.y=back*Math.sin(reared)+Math.abs(tilt)*.25*(1-.6*deep)-heave

      group.updateWorldMatrix(true,false)
      const {x,z,y}=v.pos,ground=groundHeight(x,z,y),lies=ground+fallen(x,z,y)
      // Both skis run on fresh snow while the track lies in what it has pressed down, so only the difference between them counts.
      const under=skis.map(({home})=>[-.45,.45].map(dz=>gap(v,home.x,home.z+dz,lies,depthAt)))
      const level=v.airborne||v.down?0:skis.reduce((sum,{home},i)=>sum+(under[i][0]+under[i][1])/4-gap(v,home.x,home.z,lies,fallen)/2,0)
      const ski=-v.steer*.42*(1-edge)+clamp(.35*dug,-.2,.2)*edge
      skis.forEach(({part,side,home},i)=>{
        const o=offsets[i]=damp(offsets[i],clamp((under[i][0]+under[i][1])/2-level,DOWN,UP),28,dt),yaw=ski,leg=legs?.[i]
        part.position.set(home.x-(leg?leg.home.z-home.z:0)*Math.sin(yaw),home.y+o,home.z)
        part.rotation.set(damp(part.rotation.x,v.airborne?-.1:clamp((under[i][0]-under[i][1])/.9,-.3,.3)+.05*deep,14,dt),yaw,part.rotation.z,'YXZ')
        if(leg){leg.part.position.y=leg.home.y+o;leg.part.rotation.y=yaw}
        if(arms)arms[i].part.rotation.z=side*Math.asin(o/.28)
        if(shocks)shocks[i].part.scale.y=1-o/.36
      })
      if(skid&&skidHome){
        ends=[.05,back].map((z,i)=>damp(ends[i],clamp(gap(v,0,z,lies,fallen),DOWN,UP),24,dt))
        const slope=(ends[0]-ends[1])/(back-.05),at=(z:number)=>ends[0]-slope*(z-.05)
        skid.position.y=skidHome.y+at(skidHome.z);skid.rotation.x=Math.atan(slope)
        if(front)front.rotation.x=-at(.45)/.36
        if(rear)rear.scale.y=1-at(1)/.19
        if(springs)springs.scale.y=1-at(.4)/.22
      }
      bars.rotation.y=ski*.75
      const turned=travelled+v.spin*dt*(v.speed<0?-1:1)
      idler.rotation.x-=turned/.1
      roll?.(turned)
      tail.intensity=wreck&&!wreck.lit('r')?0:braking?7:1.4

      rider.visible=shown
      stand=damp(stand,+(v.airborne||rough>.3||deep>.5&&speed>2.5||Math.abs(lean)>.45||edge>.4||Math.abs(heft)>.3||v.loose&&v.sink>.5||v.lift>.3),4.5,dt)
      if(shown||v.down||thrown.off){pose(v,{bars,stand,lean:clamp(lean+.9*dug*edge,-1,1),roll:tilt-v.roll*edge,heave,heft,edge});thrown.update(v,dt)}

      caked.value=winter?clamp(caked.value+dt*(deep*(quick*.16+Math.min(12,v.spin)*.02)-.012-Math.abs(sinking)*.35-(1-deep)*quick*.07),0,1):0
      if(powder){
        powder.visible=caked.value>.12
        powder.position.y=powderHome-.055*(1-caked.value)
      }
      v.broken=!!wreck?.update(v,dt)
    },
    camera(camera,v,view){
      const {orbit,mode,tuning}=view
      const first=!tuning&&mode===2
      // It looks where a sliding sled goes, and comes round behind it as that stops.
      swing=damp(swing,v.slip*.82*smoothstep(Math.abs(v.speed),0,6),9,view.dt)
      const a=v.angle+orbit-(first?0:swing)
      const garage=Math.max(3.1,(innerWidth<551?4.1:6.35)/camera.aspect)
      const back=first?.47:tuning?garage:(mode?7:4.75)+Math.max(0,1-camera.aspect)*3
      const height=first?1.54+v.lift*.4-heave*.4:tuning?.62+.16*garage:mode?3.4:2.17
      const look=tuning?0:5
      const aim=tuning?.62:first?.73+v.lift*1.6:.85
      if(tuning)watch=0
      else if(v.down&&!watching){
        // From across the hill, a little below, on the side that is nearer.
        const {way}=uphill(v)
        watching=true;looks=a-orbit;side=way+(wrapAngle(looks-way)<0?-1.05:1.05)
      }else if(!v.down)watching=false
      watch=damp(watch,+watching,watching?3.2:2.2,view.dt)
      if(watching){looks+=wrapAngle(side-looks)*(1-Math.exp(-2.4*view.dt));aside=wrapAngle(looks+orbit-a)}
      else aside=watch<.004?0:damp(aside,0,2.6,view.dt)
      if(watch<.004){spot.copy(v.pos);chase(camera,v,view,a,back,height,look,aim)}
      else{
        for(const k of ['x','y','z'] as const)spot[k]=damp(spot[k],v.pos[k],8,view.dt)
        if(first)chase(camera,v,view,a,back,height,look,aim)
        else{
          const {way,rise}=uphill(v),w=watch
          chase(camera,{...v,pos:point.copy(v.pos).lerp(spot,w).clone()},{...view,pitch:lerp(view.pitch,.75*rise*Math.cos(a+aside-way),w)},a+aside,lerp(back,(mode?8.6:6.6)+Math.max(0,1-camera.aspect)*3,w),lerp(height,1.9,w),lerp(look,0,w),lerp(aim,.55,w))
        }
      }
      if(first){
        camera.rotateZ(-tilt*.4+.8*v.roll*edge)
        // The eyes go where the rider does as the sled rears up or rolls, but the head stays more level.
        const over=seat=v.down?0:damp(seat,Math.max(smoothstep(Math.max(Math.abs(v.nose),Math.abs(v.tip)),0,.3),v.airborne?0:Math.max(edge,smoothstep(v.pitch,.35,.65),smoothstep(Math.abs(v.roll),.15,.4))),10,view.dt)
        if(over>.001){
          const {x,y,z}=group.parent!.localToWorld(point.set(.2*dug*edge,height,.5))
          camera.position.lerp(point.set(x,Math.max(y,groundHeight(x,z,v.pos.y)+depthAt(x,z,v.pos.y)+.4),z),over)
          camera.rotateX(.5*Math.sin(v.nose));camera.rotateZ(.5*Math.sin(v.tip))
        }
        // Thrown off, one sees by the rider's own eyes where the sled goes, but level and without the head's jerks.
        if(watch<.004){eye.copy(camera.position);gaze.copy(camera.quaternion)}
        else{
          own.copy(camera.quaternion)
          const to=thrown.off?point.copy(thrown.head):point.copy(camera.position),{x,y,z}=v.pos
          if(v.down){
            const dx=to.x-x,dz=to.z-z,far=Math.hypot(dx,dz)||1,out=Math.max(0,1.5-far)
            to.x+=dx/far*out;to.z+=dz/far*out
          }
          to.y=Math.max(to.y,groundHeight(to.x,to.z,y)+depthAt(to.x,to.z,y)+.3)
          for(const k of ['x','y','z'] as const)eye[k]=damp(eye[k],to[k],v.down?9:14,view.dt)
          camera.position.copy(eye)
          if(v.down){camera.lookAt(x,y+.5,z);own.copy(camera.quaternion)}
          gaze.slerp(own,1-Math.exp(-(v.down?3.5:7)*view.dt));camera.quaternion.copy(gaze)
        }
      }
      wreck?.jolt(camera)
    }
  }
}
