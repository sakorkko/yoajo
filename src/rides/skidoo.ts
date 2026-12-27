import * as T from 'three/webgpu'
import {float,normalWorldGeometry,positionLocal,renderGroup,smoothstep as rise,uniform} from 'three/tsl'
import {chipped,createWreck,pieces,saddle,scuff} from './crash.js'
import {damaged} from './damage.js'
import {reach,type Reach} from './driver.js'
import type {Vehicle} from './driving.js'
import {batchTree,rideMaterial,tinted} from '../render/models.js'
import {chase,type RideModel} from './rideModel.js'
import {frost,winter} from '../weather/season.js'
import {depthAt,fallen,firmAt,snowTop} from '../snow/snowpack.js'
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
  // Less stays on the bonnet and the seat.
  const holds=rise(-.3,.8,normalWorldGeometry.y).mul(rise(.66,.74,p.y).mul(.55).oneMinus())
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

/** Something that swings back to 0 by itself, `quick` radians a second and losing `loss` of it as it goes, no farther than `most`. `kick` is how much its speed changes. */
function springy(quick:number,loss:number,most:number){
  let at=0,speed=0
  return (kick:number,dt:number)=>{
    speed=clamp(speed+kick,-most*quick,most*quick)
    for(let t=Math.min(dt,.1);t>1e-6;t-=1/120){
      const step=Math.min(t,1/120)
      speed-=(quick*quick*at+2*loss*quick*speed)*step;at=clamp(at+speed*step,-most,most)
    }
    return at
  }
}

type Posture={bars:T.Object3D,/** How much they stand, lean to the right and throw their weight back. */stand:number,lean:number,heft:number,
  /** How the sled lies against the horizon, with what the model adds. */roll:number,pitch:number,
  /** How far the body gives: up, to the right in radians, and forward. */bob:number,sways:number,surge:number,
  /** How far they are out in the snow on the side they lean to, 0 to 1, and how high that lies there. */wade:number,floor:number,
  /** Which way they look, to the right, and whether one sees by their eyes. */look:number,within:boolean,dt:number}
// How far the arms and the legs reach.
const ARM=UPPER+LOWER-.01,LEG=THIGH+SHIN-.02
// Poses the rider's limbs, which hang from their joints, so that the hands stay on the grips and the boots on the boards.
// The body goes by the horizon and not by the sled, which rolls and rears under it.
// `grip` is how far out the grips are, and `board` where an ankle is over its running board.
function createRider(rider:T.Object3D,grip:number,board:T.Vector3){
  const [torso,head]=['torso','head'].map(name=>rider.getObjectByName(name)!)
  const [arms,forearms,thighs,shins,feet]=['upper_arm','forearm','thigh','shin','foot'].map(name=>pair(rider,name)!)
  for(const {part} of [arms,forearms,thighs,shins,feet].flat())batchTree(part,{})
  for(const part of [torso,head])batchTree(part,{})
  const hips=new T.Vector3(),joint=new T.Vector3(),goal=new T.Vector3(),pole=new T.Vector3(),up=new T.Vector3(),grips=[new T.Vector3(),new T.Vector3()],eyes=new T.Vector3()
  const level=new T.Quaternion(),turn=new T.Quaternion(),euler=new T.Euler()
  let limb:Reach|undefined,crossed=0,crosses=false,side=1
  const bend=(top:T.Object3D,bottom:T.Object3D,upper:number,lower:number)=>{
    limb=reach(joint,goal,pole,upper,lower,limb)
    top.position.copy(joint);top.quaternion.copy(limb.top);top.scale.y=limb.stretch
    bottom.position.copy(limb.middle);bottom.quaternion.copy(limb.bottom);bottom.scale.y=limb.stretch
  }
  const shoulder=(right:number)=>joint.set(.185*right,.4,0).applyQuaternion(torso.quaternion).add(hips)
  const pose=(v:Vehicle,{bars,stand,lean,heft,roll,pitch,bob,sways,surge,wade,floor,look,within,dt}:Posture)=>{
    // Upside down they go round with the sled.
    const upright=smoothstep(Math.cos(roll)*Math.cos(pitch),-.4,.25),off=Math.abs(lean),fore=Math.max(0,-heft)
    level.setFromEuler(euler.set(-pitch*upright*lerp(.35,.55,stand),0,-roll*upright*lerp(.55,within?.6:.92,stand),'ZXY'))
    up.set(0,1,0).applyQuaternion(level)
    if(off>.05)side=Math.sign(lean)
    // Beside the seat on the side they lean to, or over it with both feet on the boards.
    hips.set(
      lerp(lean*.1,lerp(up.x*.3,lean*(within?.2:.38),smoothstep(off,.05,.6)),stand)+sways*.25,
      lerp(.905,1.17-.1*off-.1*Math.abs(up.x)-.14*wade-.1*fore,stand)+bob-(within?.1*stand:0),
      Math.max(within?.3:.06,lerp(.26,.32,stand)+up.z*.32*stand-v.lift*.14+heft*.27+surge*.3))
    torso.quaternion.copy(level).multiply(turn.setFromEuler(euler.set(
      -lerp(.3,.56,stand)-v.lift*.15-(heft>0?.12:.3)*Math.abs(heft)-surge+(within?.3*stand+.1:0),-look*.25-lean*.12,-lean*lerp(.4,.14,stand)-sways,'YXZ')))
    // Both hands stay on the grips, so the arms pull the body after them.
    const far=within?ARM*1.2:ARM
    grips.forEach((at,i)=>at.set(grip*(i*2-1),0,.05).applyEuler(bars.rotation).add(bars.position))
    for(let n=0;n<4;n++){
      goal.subVectors(grips[n%2],shoulder(n%2*2-1))
      const long=goal.length()
      if(long>far)hips.addScaledVector(goal,(1-far/long)*.85)
    }
    torso.position.copy(hips)
    head.position.set(0,.5,0).applyQuaternion(torso.quaternion).add(hips)
    // The rider looks where the sled goes, with the head as good as level.
    head.quaternion.copy(level).multiply(turn.setFromEuler(euler.set(-.06-v.lift*.3-surge*.3,-look,-lean*.05-sways*.4,'YXZ')))
    eyes.set(0,.67,.04).applyQuaternion(torso.quaternion).add(hips)
    // Far out the outer foot comes over the seat to the inner board, and it does not stop on the way.
    crosses=wade>(crosses?.25:.5)
    crossed=clamp(crossed+(crosses?dt:-dt)*3.2,0,1)
    const over=smoothstep(crossed,0,1),mid=Math.sin(Math.PI*over)
    for(const i of [0,1]){
      const right=i*2-1,foot=feet[i].part,inner=right===side,out=inner?wade:0
      goal.copy(grips[i]);shoulder(right)
      pole.set(right*.9,-.45,.35).applyQuaternion(level)
      bend(arms[i].part,forearms[i].part,UPPER,LOWER)
      joint.set(.095*right,-.02,0).applyQuaternion(level).add(hips)
      // One foot a little before the other, the more the farther forward they are.
      goal.set(board.x*right,board.y+stand*.012,board.z+stand*(.1-right*.05*clamp(lean*2,-1,1))-(right>0?.16:-.04)*fore*stand)
      if(!inner&&over){
        goal.x=lerp(goal.x,board.x*side,over);goal.y+=.62*mid;goal.z+=.22*mid
      }
      // The inner leg goes out into the snow, stretched back, as deep as the thigh at the most.
      if(out){
        pole.copy(up).multiplyScalar(-.74).add(joint);pole.x+=side*.16;pole.z+=.24
        pole.y=Math.max(pole.y,floor-.5);pole.x=side*Math.max(.52,Math.abs(pole.x))
        goal.lerp(pole,out)
      }
      // A heel comes up before a leg gets longer than it is.
      const long=goal.distanceTo(joint)
      if(long>LEG)goal.lerp(joint,1-LEG/long)
      foot.position.copy(goal)
      foot.quaternion.copy(level).slerp(turn.identity(),1-.7*out).multiply(turn.setFromEuler(euler.set(-.12-.5*out-.7*(inner?0:mid),-right*.12,0,'XYZ')))
      pole.set(right*(.45-.3*out)*(inner?1:1-mid),.2,-1)
      bend(thighs[i].part,shins[i].part,THIGH,SHIN)
    }
  }
  const parts=(two:typeof arms)=>two.map(({part})=>part)
  return {pose,eyes,limbs:{torso,head,arms:parts(arms),forearms:parts(forearms),thighs:parts(thighs),shins:parts(shins),feet:parts(feet)}}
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
  const {pose,eyes,limbs}=createRider(rider,paint===undefined?.285:.34,paint===undefined?new T.Vector3(.297,.465,.02):new T.Vector3(.32,.34,-.02))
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

  // By the rider's own eyes one sees neither head nor trunk, but the sun still does.
  const trunk:T.Mesh[]=[]
  for(const part of [limbs.torso,limbs.head])part.traverse(o=>{if(o instanceof T.Mesh)trunk.push(o)})

  const point=new T.Vector3()
  // How far the snow's top at (x, z) of the sled lies above where the sled at rest has its underside.
  function gap(v:Vehicle,x:number,z:number,middle:number,snow:typeof depthAt){
    if(v.airborne||v.down)return DOWN
    point.set(x,0,z).applyMatrix4(group.matrixWorld)
    return groundHeight(point.x,point.z,v.pos.y)+snow(point.x,point.z,v.pos.y)-middle-(point.y-group.parent!.position.y)
  }
  // `heave` is how far the body has sunk on its springs, `sinking` how fast it does, and `rough` how much the ground has shaken it lately.
  let heave=0,sinking=0,rough=0,vy=0,dip=0,stand=0,lean=0,heft=0,tilt=0,deep=0,swing=0,dug=0,wade=0,floor=0,ends=[0,0]
  const offsets=[0,0]
  // How the rider's body gives as the sled rises, rolls and speeds up under it, and how fast the sled comes round, rad/s.
  const bobs=springy(9,.5,.13),rocks=springy(6.5,.38,.3),surges=springy(6,.55,.22),last={y:0,rise:0,roll:0,speed:0,angle:0}
  let bob=0,sways=0,surge=0,turns=0
  function give(v:Vehicle,dt:number){
    if(!dt)return
    const quiet=v.down||dt>.2||Math.abs(v.pos.y-last.y)>2,rise=quiet?0:damp(last.rise,clamp((v.pos.y-last.y)/dt,-14,14),22,dt)
    const rolled=quiet?0:clamp(wrapAngle(v.roll-tilt-last.roll),-.3,.3),faster=quiet?0:clamp(v.speed-last.speed,-1.5,1.5)
    bob=bobs(quiet?0:(last.rise-rise)*.4,dt);sways=rocks(rolled*1.6,dt);surge=surges(-faster*.55,dt)
    turns=damp(turns,quiet?0:clamp(wrapAngle(v.angle-last.angle)/dt,-2,2),6,dt)
    last.y=v.pos.y;last.rise=rise;last.roll=v.roll-tilt;last.speed=v.speed;last.angle=v.angle
  }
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
  // Behind the sled: how far the camera's heading is behind the sled's, how the land rises before it, and how much it films a ride in deep snow, 0 to 1. And how far round the eyes look, up and to the side.
  let lags=0,headed=0,rises=0,wild=0,nod=0,rolls=0
  const sits=new T.Vector3(0,1.5,.4),turned=new T.Euler(0,0,0,'YXZ'),plumb=new T.Vector3(0,1,0)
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
    animate(v,{dt,travelled,braking,rider:shown,within=false}){
      if(v.crash)wreck?.hit(v)
      const speed=Math.abs(v.speed),quick=smoothstep(speed,1,12),loose=winter?depthAt(v.pos.x,v.pos.z,v.pos.y):0
      spring(v,dt)
      deep=damp(deep,v.airborne||v.down?0:smoothstep(loose,.08,.45),6,dt)
      lean=damp(lean,v.lean,9,dt);heft=damp(heft,v.heft,9,dt)
      dug=damp(dug,v.airborne||v.down?0:dugIn(v),9,dt)
      // Where the sled itself is rolled over by the lean already, the model adds nothing.
      tilt=damp(tilt,lean*(.2+.3*deep)*(1-smoothstep(Math.abs(dug),.06,.3)),10,dt)
      give(v,dt)
      // How the sled lies on the ground is on the group's parent. Here it only rears up over the idler and rolls onto one ski as the rider leans.
      const reared=v.lift*.38
      group.rotation.set(reared,0,-tilt)
      group.position.y=back*Math.sin(reared)+Math.abs(tilt)*.25*(1-.6*deep)-heave

      group.updateWorldMatrix(true,false)
      const {x,z,y}=v.pos,ground=groundHeight(x,z,y),top=ground+fallen(x,z,y)
      // Both skis run on fresh snow while the track lies in what it has pressed down, so only the difference between them counts.
      const under=skis.map(({home})=>[-.45,.45].map(dz=>gap(v,home.x,home.z+dz,top,depthAt)))
      const level=v.airborne||v.down?0:skis.reduce((sum,{home},i)=>sum+(under[i][0]+under[i][1])/4-gap(v,home.x,home.z,top,fallen)/2,0)
      const ski=-v.steer*.42
      skis.forEach(({part,side,home},i)=>{
        const o=offsets[i]=damp(offsets[i],clamp((under[i][0]+under[i][1])/2-level,DOWN,UP),28,dt),yaw=ski,leg=legs?.[i]
        part.position.set(home.x-(leg?leg.home.z-home.z:0)*Math.sin(yaw),home.y+o,home.z)
        part.rotation.set(damp(part.rotation.x,v.airborne?-.1:clamp((under[i][0]-under[i][1])/.9,-.3,.3)+.05*deep,14,dt),yaw,part.rotation.z,'YXZ')
        if(leg){leg.part.position.y=leg.home.y+o;leg.part.rotation.y=yaw}
        if(arms)arms[i].part.rotation.z=side*Math.asin(o/.28)
        if(shocks)shocks[i].part.scale.y=1-o/.36
      })
      if(skid&&skidHome){
        ends=[.05,back].map((z,i)=>damp(ends[i],clamp(gap(v,0,z,top,fallen),DOWN,UP),24,dt))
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

      rider.visible=shown||within&&!v.down&&!thrown.off
      for(const part of trunk)part.layers.set(within?1:0)
      const lies=v.roll-tilt,steep=smoothstep(Math.abs(Math.sin(v.roll)),.2,.4)
      stand=damp(stand,+(v.airborne||rough>.3||deep>.5&&speed>2.5||Math.abs(lean)>.45||deep*Math.max(steep,Math.abs(dug))>.3||Math.abs(heft)>.3||(v.loose||v.body)&&v.sink>.5||v.lift>.3),4.5,dt)
      // Leaning far out over the low side, or over the one that is buried, they put a leg out in the snow.
      const to=Math.sign(lean),low=Math.max(-to*Math.sin(lies),to*dug)
      wade=damp(wade,v.airborne?0:deep*smoothstep(Math.abs(lean),.35,.75)*smoothstep(low,.2,.5),7,dt)
      if(shown||within||v.down||thrown.off){
        if(wade>.01){
          group.updateWorldMatrix(false,false)
          group.localToWorld(point.set(to*.85,.3,.5));point.y=snowTop(point.x,point.z,y)
          floor=damp(floor,clamp(group.worldToLocal(point).y,-.6,1),12,dt)
        }
        pose(v,{bars,stand,lean,heft,roll:lies,pitch:v.pitch+reared,bob:bob+heave*.9,sways,surge,wade,floor,look:clamp(turns*.45+lean*.2,-.7,.7),within,dt})
        thrown.update(v,dt)
      }

      caked.value=winter?clamp(caked.value+dt*(deep*(quick*.24+Math.min(12,v.spin)*.02)-.012-Math.abs(sinking)*.35-(1-deep)*quick*.07),0,1):0
      if(powder){
        powder.visible=caked.value>.12
        powder.position.y=powderHome-.055*(1-caked.value)
      }
      v.broken=!!wreck?.update(v,dt)
    },
    camera(camera,v,view){
      const {orbit,mode,tuning,dt}=view,first=!tuning&&mode===2,speed=Math.abs(v.speed)
      // It looks where a sliding sled goes, and comes round behind it as that stops.
      swing=damp(swing,v.slip*.82*smoothstep(speed,0,6),9,dt)
      // In deep snow it follows like a drone: lower and nearer, slower to come round than the sled, and on a slope from a little downhill.
      const {way,rise}=uphill(v),slow=tuning||v.airborne?0:deep*smoothstep(speed,.5,4)
      wild=damp(wild,slow,2.5,dt)
      lags=clamp(damp(lags+wrapAngle(v.angle-headed)*wild,0,lerp(9,1.5,wild),dt),-1.25,1.25);headed=v.angle
      const across=wrapAngle(way-v.angle),below=.5*Math.sin(across)*smoothstep(rise,.15,.5)*wild
      const a=v.angle+orbit-(first?0:swing+lags-below)
      const garage=Math.max(3.1,(innerWidth<551?4.1:6.35)/camera.aspect)
      const back=tuning?garage:(mode===1?7:4.75-.35*wild)+Math.max(0,1-camera.aspect)*3
      const height=tuning?.62+.16*garage:mode===1?3.4-.4*wild:2.17-.45*wild
      const look=tuning?0:5-2.2*wild
      const aim=tuning?.62:.85
      if(tuning)watch=0
      else if(v.down&&!watching){
        // From across the hill, a little below, on the side that is nearer.
        watching=true;looks=a-orbit;side=way+(wrapAngle(looks-way)<0?-1.05:1.05)
      }else if(!v.down)watching=false
      watch=damp(watch,+watching,watching?3.2:2.2,dt)
      if(watching){looks+=wrapAngle(side-looks)*(1-Math.exp(-2.4*dt));aside=wrapAngle(looks+orbit-a)}
      else aside=watch<.004?0:damp(aside,0,2.6,dt)
      if(watch<.004)spot.copy(v.pos)
      else for(const k of ['x','y','z'] as const)spot[k]=damp(spot[k],v.pos[k],8,dt)
      if(!first){
        // On the ground it goes by the slope, whatever the nose does.
        const land=v.airborne||tuning||wild<.05?view.pitch:lerp(view.pitch,Math.atan(rise*Math.cos(way-a)),wild)
        rises=tuning?land:damp(rises,land,wild>.05?4:30,dt)
        if(watch<.004){view.pitch=rises;chase(camera,v,view,a,back,height,look,aim)}
        else{
          const w=watch
          chase(camera,{...v,pos:point.copy(v.pos).lerp(spot,w).clone()},{...view,pitch:lerp(rises,.75*rise*Math.cos(a+aside-way),w)},a+aside,lerp(back,(mode?8.6:6.6)+Math.max(0,1-camera.aspect)*3,w),lerp(height,1.9,w),lerp(look,0,w),lerp(aim,.55,w))
        }
        if(!tuning)camera.rotateOnWorldAxis(plumb,-clamp(turns*.13,-.16,.16)*wild*(1-watch))
      }else{
        // By the rider's eyes, which stay nearer to the horizon than the sled: a good third of its roll and half of its rise.
        const {x,y,z}=v.pos,arc=clamp(view.pitch,-.7,.7)
        point.copy(eyes);group.localToWorld(point).sub(v.pos)
        for(const k of ['x','y','z'] as const)sits[k]=damp(sits[k],point[k],14,dt)
        nod=damp(nod,v.airborne?arc*.6:.5*Math.sin(v.pitch)+v.lift*.1,7,dt)
        rolls=damp(rolls,.42*Math.sin(v.roll-tilt)*(v.airborne?.5:1),9,dt)
        camera.position.copy(v.pos).add(sits)
        camera.position.y=Math.max(camera.position.y,snowTop(camera.position.x,camera.position.z,y)+.3)
        camera.rotation.copy(turned.set(nod-.33,-a-clamp(turns*.2+lean*.06,-.3,.3)-.6*rolls,rolls))
        // Thrown off, one sees by the rider's own eyes where the sled goes, but level and without the head's jerks.
        if(watch<.004){eye.copy(camera.position);gaze.copy(camera.quaternion)}
        else{
          own.copy(camera.quaternion)
          const to=thrown.off?point.copy(thrown.head):point.copy(camera.position)
          if(v.down){
            const dx=to.x-x,dz=to.z-z,far=Math.hypot(dx,dz)||1,out=Math.max(0,1.5-far)
            to.x+=dx/far*out;to.z+=dz/far*out
          }
          to.y=Math.max(to.y,snowTop(to.x,to.z,y)+.3)
          for(const k of ['x','y','z'] as const)eye[k]=damp(eye[k],to[k],v.down?9:14,dt)
          camera.position.copy(eye)
          if(v.down){camera.lookAt(x,y+.5,z);own.copy(camera.quaternion)}
          gaze.slerp(own,1-Math.exp(-(v.down?3.5:7)*dt));camera.quaternion.copy(gaze)
        }
      }
      wreck?.jolt(camera)
    }
  }
}
