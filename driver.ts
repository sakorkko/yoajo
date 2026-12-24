import * as T from 'three/webgpu'
import {batchTree,rideMaterial} from './models.js'
import {Dye,figure,Kit,Limb} from './peopleModel.js'
import {only} from './season.js'

// Whoever drives the player's car: one of the townspeople's figures, seated once on the CPU with both hands on the
// steering wheel. Only the arms are posed again, when the wheel has turned. In a speed camera's picture, and nowhere
// else, the hand towards the middle of the car holds a phone to the ear, clear of the windscreen's pillar.

type Point=readonly [x:number,y:number,z:number]
/** The hips and the middle of the steering wheel, in the ride's glb space. */
export type Seat={hips:Point,wheel:Point}

const SIZE=.9,LEAN=.24,RIM=.185
// The steering column's direction towards the driver, and up along the face of the wheel.
const column=new T.Vector3(0,Math.cos(1.15),Math.sin(1.15)),upright=new T.Vector3(0,column.z,-column.y)
const vec=(p:Point)=>new T.Vector3(...p)
const looks={
  winter:{[Dye.coat]:0x35506e,[Dye.trousers]:0x232a36,[Dye.hat]:0xb3262e},
  summer:{[Dye.coat]:0x6f8a96,[Dye.trousers]:0x2d3f5c,[Dye.hat]:0xffffff},
}
const both={[Dye.skin]:0xe3b596,[Dye.hair]:0x5d4028,[Dye.reflector]:0x808080}

// The parts of a figure that are worn, in the attributes of `rideMaterial`.
function dressed(season:'winter'|'summer'){
  const g=figure(season==='winter'?Kit.summer:Kit.winter),{tone,rig,joint}=g.attributes,n=tone.count
  const worn=new Set([Kit.always,Kit[season],Kit.longs,Kit.beard].map(kit=>2**kit))
  const dyes:Record<number,number|undefined>={...looks[season],...both},colors=new Float32Array(n*3),glow=new Float32Array(n*3),pbr=new Float32Array(n*2),color=new T.Color(),dye=new T.Color()
  for(let i=0;i<n;i++){
    color.setRGB(tone.getX(i),tone.getY(i),tone.getZ(i)).multiply(dye.set(dyes[tone.getW(i)]??0xffffff))
    color.toArray(colors,i*3);color.multiplyScalar(.03).toArray(glow,i*3);pbr[i*2]=.86
  }
  /** The worn parts on these limbs, to be posed. */
  return (...limbs:Limb[])=>{
    const index=[...g.index!.array].filter((_,i,all)=>{const v=all[i-i%3];return worn.has(rig.getY(v))&&limbs.includes(rig.getX(v))})
    const out=new T.BufferGeometry(),used=[...new Set(index)],to=new Map(used.map((v,i)=>[v,i]))
    const pick=(from:ArrayLike<number>,size:number)=>new T.BufferAttribute(Float32Array.from({length:used.length*size},(_,i)=>from[used[Math.floor(i/size)]*size+i%size]),size)
    out.setIndex(index.map(v=>to.get(v)!))
    out.setAttribute('position',pick(g.attributes.position.array,3)).setAttribute('normal',pick(g.attributes.normal.array,3))
    out.setAttribute('color',pick(colors,3)).setAttribute('pbr',pick(pbr,2)).setAttribute('glow',pick(glow,3))
    return {geometry:out,limbs:used.map(v=>rig.getX(v) as Limb),joints:used.map(v=>[joint.getX(v),joint.getY(v),joint.getZ(v)] as const),at:out.attributes.position.clone(),facing:out.attributes.normal.clone()}
  }
}

const down=new T.Vector3(0,-1,0)
// Bends a limb of two bones, `upper` and `lower` long, from `from` to `to` with the joint between them towards `pole`.
// One too short for it stretches.
export function reach(from:T.Vector3,to:T.Vector3,pole:T.Vector3,upper:number,lower:number){
  const along=to.clone().sub(from),far=along.length(),stretch=Math.max(1,far/(upper+lower)),u=upper*stretch,l=lower*stretch
  along.divideScalar(far)
  const a=(u*u-l*l+far*far)/2/far,out=pole.clone().addScaledVector(along,-pole.dot(along)).normalize()
  const middle=from.clone().addScaledVector(along,a).addScaledVector(out,Math.sqrt(Math.max(0,u*u-a*a)))
  const first=middle.clone().sub(from).normalize(),second=to.clone().sub(middle).normalize(),top=new T.Quaternion().setFromUnitVectors(down,first)
  return {from,middle,top,bottom:new T.Quaternion().setFromUnitVectors(first,second).multiply(top),stretch}
}
type Reach=ReturnType<typeof reach>

/**
 * Seats a driver in a ride and takes the ride's own steering wheel along, so call it before the tree is batched and keep
 * `group` out of the batch. A ride without a wheel of its own gets one. `update` turns the wheel and shows the driver,
 * and `phone` puts the phone in the driver's hand or takes it away.
 */
export function createDriver(ride:T.Group,{hips,wheel}:Seat){
  const group=new T.Group(),driver=new T.Group(),rim=new T.Group(),hub=vec(wheel)
  rim.position.copy(hub);group.add(rim,driver);ride.add(group)
  ride.updateMatrixWorld(true)
  const own=ride.children.filter(o=>/^steering(?!Column)/.test(o.name))
  for(const part of own)rim.attach(part)
  if(!own.length){
    const ring=new T.Mesh(new T.TorusGeometry(RIM,.014,8,28),black),spoke=new T.Mesh(new T.BoxGeometry(RIM*2,.035,.02),black)
    for(const part of [ring,spoke]){part.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),column);rim.add(part)}
  }
  batchTree(rim,{})

  const lean=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),LEAN),seat=vec(hips),neck=new T.Vector3(0,1.5,0)
  // The head stays level and leans on the phone.
  const inner=hips[0]>0?-1:1,nod=new T.Quaternion().setFromEuler(new T.Euler(-LEAN*.8,0,-.1*inner))
  const onBody=(p:T.Vector3)=>{p.y-=.9;return p.multiplyScalar(SIZE).applyQuaternion(lean).add(seat)}
  const onHead=(p:T.Vector3)=>onBody(p.sub(neck).applyQuaternion(nod).add(neck))
  const arm=(side:number,to:T.Vector3,pole:T.Vector3)=>reach(onBody(new T.Vector3(side*.215,1.4,0)),to,pole,.27*SIZE,.305*SIZE)
  const leg=(side:number)=>reach(onBody(new T.Vector3(side*.092,.9,0)),seat.clone().add(new T.Vector3(side*.12,-.3,-.68)),new T.Vector3(0,1,-.3),.42*SIZE,.43*SIZE)
  const calling=arm(inner,onHead(new T.Vector3(.158*inner,1.56,-.03)),new T.Vector3(.25*inner,-1,-.5)),legs=[leg(-1),leg(1)]
  const steering=(side:number,turn:number)=>{
    const a=(side<0?2.75:.39)-turn
    return arm(side,hub.clone().addScaledVector(new T.Vector3(1,0,0),RIM*Math.cos(a)).addScaledVector(upright,RIM*Math.sin(a)).addScaledVector(column,.03),new T.Vector3(side*.35,-1,.1))
  }

  type Part=ReturnType<ReturnType<typeof dressed>>
  const p=new T.Vector3(),q=new T.Vector3(),n=new T.Vector3(),m=new T.Vector3()
  function pose({geometry,limbs,joints,at,facing}:Part,left:Reach,right:Reach){
    const {position,normal}=geometry.attributes
    limbs.forEach((limb,i)=>{
      p.fromBufferAttribute(at,i);n.fromBufferAttribute(facing,i)
      const bones=limb===Limb.armL?left:limb===Limb.armR?right:limb===Limb.legL?legs[0]:limb===Limb.legR?legs[1]:undefined
      if(bones){
        // Both bones move the skin round an elbow or a knee.
        const [x,top,bend]=joints[i],{from,middle,stretch}=bones,low=T.MathUtils.smoothstep(bend+.05-p.y,0,.1)
        q.copy(p);m.copy(n)
        p.x-=x;p.y=(p.y-top)*stretch;p.multiplyScalar(SIZE).applyQuaternion(bones.top).add(from)
        q.x-=x;q.y=(q.y-bend)*stretch;q.multiplyScalar(SIZE).applyQuaternion(bones.bottom).add(middle)
        p.lerp(q,low);n.applyQuaternion(bones.top).lerp(m.applyQuaternion(bones.bottom),low).normalize()
      }else if(limb===Limb.head){onHead(p);n.applyQuaternion(nod).applyQuaternion(lean)}
      else{onBody(p);n.applyQuaternion(lean)}
      position.setXYZ(i,p.x,p.y,p.z);normal.setXYZ(i,n.x,n.y,n.z)
    })
    position.needsUpdate=normal.needsUpdate=true
  }
  const mesh=(geometry:T.BufferGeometry,into:T.Group)=>{
    const made=new T.Mesh(geometry,rideMaterial)
    made.castShadow=made.receiveShadow=true;into.add(made)
    return made
  }
  let turned=0
  // What is seen in the picture, and what is seen at all other times instead.
  const call:T.Object3D[]=[],drive:T.Object3D[]=[]
  const arms=(['winter','summer'] as const).map(season=>{
    const part=dressed(season),body=part(Limb.body,Limb.legL,Limb.legR,Limb.head),left=part(Limb.armL),right=part(Limb.armR),raised=part(inner>0?Limb.armR:Limb.armL),clothes=new T.Group()
    for(const p of [body,left,right])pose(p,steering(-1,0),steering(1,0))
    pose(raised,calling,calling)
    mesh(body.geometry,clothes);call.push(mesh(raised.geometry,clothes))
    const hands=[left,right].map(({geometry})=>mesh(geometry,clothes))
    // The bounds of these are those of their first pose.
    for(const hand of hands)hand.frustumCulled=false
    drive.push(hands[inner>0?1:0])
    driver.add(clothes);only(clothes,season==='winter')
    return [left,right]
  }).flat()
  const phone=new T.Mesh(new T.BoxGeometry(.018,.17,.08),new T.MeshStandardMaterial({color:0x9298a0,roughness:.5}))
  phone.position.copy(onHead(new T.Vector3(.132*inner,1.63,-.05)));phone.scale.setScalar(SIZE)
  phone.quaternion.setFromEuler(new T.Euler(.35,.75*inner,.12*inner)).premultiply(nod).premultiply(lean)
  driver.add(phone);call.push(phone)
  const hold=(on:boolean)=>{
    for(const o of call)o.visible=on
    for(const o of drive)o.visible=!on
  }
  hold(false)
  driver.visible=false
  return {
    group,phone:hold,
    update(steer:number,seated:boolean){
      driver.visible=seated
      const turn=steer*.9
      if(!seated||Math.abs(turn-turned)<.012)return
      turned=turn
      rim.quaternion.setFromAxisAngle(column,-turn)
      for(const part of arms)pose(part,steering(-1,turn),steering(1,turn))
    },
  }
}

/** What a car of the town has for its solid, dark `glass` once someone drives it: panes to see the driver through. */
export const clear=new T.MeshStandardMaterial({name:'clear',color:0x090c0f,metalness:.3,roughness:.08,transparent:true,opacity:.42,depthWrite:false})
const black=new T.MeshStandardMaterial({color:0x08090a,roughness:.95})
const dark=new T.MeshStandardMaterial({color:0x08090a,roughness:.95,side:T.BackSide})
/** Lines the cabin behind the `clear` panes of a batched ride in the dark, down to a floor over the bodywork at the foot of the panes, so that nothing but the driver is seen in it. */
export function line(ride:T.Group){
  const panes=ride.children.find(o=>(o as T.Mesh).material===clear) as T.Mesh
  panes.castShadow=false
  panes.geometry.computeBoundingBox()
  const {min,max}=panes.geometry.boundingBox!,floor=new T.Mesh(new T.BoxGeometry(max.x*1.72,.1,max.z-min.z-.75).translate(0,min.y+.1,(min.z+max.z)/2+.1),black)
  ride.add(new T.Mesh(panes.geometry,dark),floor)
}
