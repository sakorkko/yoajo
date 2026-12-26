import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {batchTree,clear,driverPart,rideMaterial} from '../render/models.js'
import {only} from '../weather/season.js'

// Whoever drives the player's car, put together from the parts that models/driver.mjs sculpts, with both hands round the
// rim of the steering wheel. Only the arms are posed, on the CPU, when the wheel has turned. In a speed camera's picture,
// and nowhere else, the hand towards the middle of the car holds a phone to the ear, clear of the windscreen's pillar,
// and the face shows who has been caught.

export type Point=readonly [x:number,y:number,z:number]
/** The hips, the middle of the steering wheel and, where one can drive from within, the eyes, in the ride's glb space. */
export type Seat={hips:Point,wheel:Point,eye?:Point}

const RIM=.185
export const HEAD=.93
// How far the seat leans the trunk back, and how far out the shoulders are.
const LEAN=.24
export const SHOULDER=.183
// The arm's bones and where its wrist is, as in models/driver.mjs, and in the hand from the wrist: the middle of the rim it grips, and the ear's end of the phone.
const UPPER=.25,LOWER=.225,WRIST=-UPPER-LOWER,GRIP=new T.Vector3(-.03,-.093,0),EARPIECE=new T.Vector3(-.027,-.1235,-.0596),PALM=new T.Vector3(-.03,-.09,0)
// The steering column's direction towards the driver, and up along the face of the wheel.
const column=new T.Vector3(0,Math.cos(1.15),Math.sin(1.15)),upright=new T.Vector3(0,column.z,-column.y)
const vec=(p:Point)=>new T.Vector3(...p)

/** An arm in the season's sleeve, hanging from its shoulder. */
export function sleevedArm(name:'grip'|'hold'|'rest',cold:boolean,left:boolean){
  const arm=driverPart(name,left),{position}=arm.attributes
  // The coat hides all but the hand.
  if(cold)arm.setIndex([...arm.index!.array].filter((_,i,all)=>position.getY(all[i-i%3])<WRIST+.05))
  return mergeGeometries([arm,driverPart(cold?'coatSleeve':'shirtSleeve',left)])
}

/** Lets a figure be drawn only up to its neck, the first `count` of its indices, for a camera that is where its eyes are. Its shadow stays whole. */
function headless(mesh:T.Mesh,count:number){
  const {geometry}=mesh
  let off=false
  const draw=(part:boolean)=>geometry.setDrawRange(0,part?count:Infinity)
  mesh.onBeforeShadow=()=>draw(false);mesh.onAfterShadow=()=>draw(off)
  return (on:boolean)=>draw(off=on)
}

const down=new T.Vector3(0,-1,0)
const bent=()=>({from:new T.Vector3(),middle:new T.Vector3(),top:new T.Quaternion(),bottom:new T.Quaternion(),stretch:1}),along=new T.Vector3(),out=new T.Vector3()
export type Reach=ReturnType<typeof bent>
// Bends a limb of two bones, `upper` and `lower` long, from `from` to `to` with the joint between them towards `pole`.
// One too short for it stretches. What bends a limb in every frame hands in the last answer as `into`.
export function reach(from:T.Vector3,to:T.Vector3,pole:T.Vector3,upper:number,lower:number,into=bent()){
  const {middle,top,bottom}=into,far=along.subVectors(to,from).length(),stretch=into.stretch=Math.max(1,far/(upper+lower)),u=upper*stretch,l=lower*stretch
  into.from.copy(from);along.divideScalar(far)
  const a=(u*u-l*l+far*far)/2/far
  out.copy(pole).addScaledVector(along,-pole.dot(along)).normalize()
  middle.copy(from).addScaledVector(along,a).addScaledVector(out,Math.sqrt(Math.max(0,u*u-a*a)))
  top.setFromUnitVectors(down,along.subVectors(middle,from).normalize())
  bottom.setFromUnitVectors(along,out.subVectors(to,middle).normalize()).multiply(top)
  return into
}

/**
 * Seats a driver in a ride and takes the ride's own steering wheel along, so call it before the tree is batched and keep
 * `group` out of the batch. A ride without a wheel of its own gets one. `update` turns the wheel and shows the driver,
 * and `phone` puts the phone in the driver's hand or takes it away. `passenger` seats somebody in the other front seat.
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

  const seat=vec(hips),inner=hips[0]>0?-1:1
  // The head leans on the phone.
  const head=new T.Matrix4().compose(seat.clone().add(new T.Vector3(0,.637,.12)),new T.Quaternion().setFromEuler(new T.Euler(.04,0,-.1*inner)),new T.Vector3().setScalar(HEAD))
  type Grasp={to:T.Vector3,hand:T.Quaternion,bones:Reach}
  const basis=new T.Matrix4()
  // A hand whose fingers point along `fingers` and its thumb along `thumb`, with `inside`, a place in the hand, at `at`.
  const grasp=(side:number,at:T.Vector3,inside:T.Vector3,fingers:T.Vector3,thumb:T.Vector3,pole:T.Vector3,from=seat):Grasp=>{
    const y=fingers.clone().negate(),z=thumb.clone().negate(),hand=new T.Quaternion().setFromRotationMatrix(basis.makeBasis(y.clone().cross(z),y,z))
    const to=inside.clone().setX(inside.x*side).applyQuaternion(hand).negate().add(at)
    return {to,hand,bones:reach(from.clone().add(new T.Vector3(side*SHOULDER,.437,.107)),to,pole,UPPER,LOWER)}
  }
  const steering=(side:number,turn:number)=>{
    const a=(side<0?2.75:.39)-turn,x=Math.cos(a),y=Math.sin(a),along=(u:number,v:number)=>new T.Vector3(u,0,0).addScaledVector(upright,v)
    const at=hub.clone().add(along(x*RIM,y*RIM)),thumb=along(-y*side,x*side),pole=new T.Vector3(side*.45,-1,.1)
    // The fist turns round the rim until it is halfway in line with the forearm.
    const ahead=column.clone().negate(),{bones,to}=grasp(side,at,GRIP,ahead,thumb,pole),arm=to.sub(bones.middle)
    return grasp(side,at,GRIP,arm.addScaledVector(thumb,-arm.dot(thumb)).normalize().add(ahead).normalize(),thumb,pole)
  }
  const calling=()=>{
    // The cameras stand on the right of the road: they see the phone's back in most cars, and its screen beside the face of whoever sits on the right.
    const out=inner>0?.45:-.5,front=new T.Vector3(-Math.sin(out)*inner,0,-Math.cos(out)),up=new T.Vector3(0,1,0),turned=new T.Quaternion().setFromRotationMatrix(head)
    const fingers=front.clone().multiplyScalar(.5).addScaledVector(up,.87).applyQuaternion(turned),thumb=front.multiplyScalar(-.87).addScaledVector(up,.5).applyQuaternion(turned)
    return grasp(inner,new T.Vector3(.09*inner,-.002,-.004).applyMatrix4(head),EARPIECE,fingers.normalize(),thumb.normalize(),new T.Vector3(.5*inner,-.8,-1))
  }

  const p=new T.Vector3(),q=new T.Vector3(),n=new T.Vector3(),m=new T.Vector3(),twists=Array.from({length:9},()=>new T.Quaternion())
  /** An arm in its sleeve, in `into` from vertex `start` on. */
  function pose(into:T.BufferGeometry,rest:T.BufferGeometry,start:number,{to,hand,bones:{from,middle,top,bottom,stretch}}:Grasp){
    const {position,normal}=into.attributes,{position:at,normal:facing}=rest.attributes
    // The forearm turns with the hand, the more the nearer the wrist.
    const twisted=new T.Quaternion().setFromUnitVectors(q.copy(down).applyQuaternion(hand),p.copy(to).sub(middle).normalize()).multiply(hand)
    twists.forEach((t,i)=>t.slerpQuaternions(bottom,twisted,i/8))
    for(let i=0;i<at.count;i++){
      p.fromBufferAttribute(at,i);n.fromBufferAttribute(facing,i)
      const y=p.y,low=T.MathUtils.smoothstep(-y,UPPER-.045,UPPER+.045),far=T.MathUtils.smoothstep(-y,-WRIST-.022,-WRIST+.012)
      const lower=twists[Math.round(8*T.MathUtils.smoothstep(-y,UPPER,-WRIST-.03))]
      q.copy(p);m.copy(n)
      if(low<1){
        p.y*=stretch;p.applyQuaternion(top).add(from);n.applyQuaternion(top)
      }
      if(low>0){
        const [x,z]=[q.x,q.z]
        q.y=(y+UPPER)*stretch;q.applyQuaternion(lower).add(middle);p.lerp(q,low)
        q.copy(m).applyQuaternion(lower);n.lerp(q,low)
        if(far>0){p.lerp(q.set(x,y-WRIST,z).applyQuaternion(hand).add(to),far);n.lerp(m.applyQuaternion(hand),far)}
      }
      n.normalize()
      position.setXYZ(start+i,p.x,p.y,p.z);normal.setXYZ(start+i,n.x,n.y,n.z)
    }
  }
  const mesh=(geometry:T.BufferGeometry,into:T.Group)=>{
    const made=new T.Mesh(geometry,rideMaterial)
    made.castShadow=made.receiveShadow=true;into.add(made)
    return made
  }
  const seasons=(['winter','summer'] as const).map(season=>{
    const cold=season==='winter',clothes=new T.Group(),hat=cold?['beanie'] as const:['hair'] as const
    mesh(mergeGeometries((cold?['coat','trousers'] as const:['shirt','jeans'] as const).map((name,i)=>driverPart(name).rotateX(i?0:LEAN).translate(...hips))),clothes)
    // The arms come first, as only they are sent to the GPU again.
    const sleeved=(name:'grip'|'hold',left:boolean)=>sleevedArm(name,cold,left)
    const whole=(face:'calm'|'caught',arms:T.BufferGeometry[])=>{
      const geometry=mergeGeometries([...arms,...[face,...hat].map(name=>driverPart(name).applyMatrix4(head))]),shown=mesh(geometry,clothes)
      // Its bounds are those of the first pose.
      shown.frustumCulled=false
      return {shown,headless:headless(shown,arms.reduce((sum,{index})=>sum+index!.count,0)),move(grasps:Grasp[]){
        let start=0
        arms.forEach((arm,i)=>{pose(geometry,arm,start,grasps[i]);start+=arm.attributes.position.count})
        for(const a of [geometry.attributes.position,geometry.attributes.normal] as T.BufferAttribute[]){a.clearUpdateRanges();a.addUpdateRange(0,start*3);a.needsUpdate=true}
      }}
    }
    const drive=whole('calm',[sleeved('grip',true),sleeved('grip',false)]),call=whole('caught',[sleeved(inner<0?'hold':'grip',true),sleeved(inner<0?'grip':'hold',false)])
    driver.add(clothes);only(clothes,cold)
    return {clothes,drive,call,turned:0}
  })
  let turned=0
  const both=()=>[steering(-1,turned),steering(1,turned)]
  const hold=(on:boolean)=>{
    const grasps=both()
    grasps[inner<0?0:1]=calling()
    for(const {drive,call} of seasons){
      call.shown.visible=on;drive.shown.visible=!on
      if(on)call.move(grasps)
    }
  }
  for(const {drive,call} of seasons){drive.move(both());call.move(both())}
  let guest:T.Group|undefined
  const guests:ReturnType<typeof headless>[]=[]
  /** Somebody beside the driver, with the hands on their knees and in clothes of another colour. */
  function seatGuest(){
    const all=new T.Group(),there=seat.clone().setX(-seat.x),face=head.clone().setPosition(there.x,seat.y+.637,seat.z+.12)
    for(const cold of [true,false]){
      const arms=[-1,1].map(side=>{
        const arm=sleevedArm('rest',cold,side<0),posed=arm.clone()
        pose(posed,arm,0,grasp(side,there.clone().add(new T.Vector3(side*.11,.115,-.3)),PALM,new T.Vector3(-side*.15,-.12,-1).normalize(),new T.Vector3(-side,0,.15).normalize(),new T.Vector3(side*.6,-1,.3),there))
        return posed
      })
      const above=mergeGeometries([driverPart(cold?'coat':'shirt').rotateX(LEAN).translate(there.x,there.y,there.z),...arms]),{color}=above.attributes
      // What is blue on the driver is brown here, and skin stays skin.
      for(let i=0;i<color.count;i++)if(color.getZ(i)>color.getX(i))color.setXYZ(i,color.getZ(i),color.getY(i),color.getX(i))
      const legs=driverPart(cold?'trousers':'jeans').translate(there.x,there.y,there.z),shown=mesh(mergeGeometries([above,legs,...(cold?['calm','beanie'] as const:['calm','hair'] as const).map(name=>driverPart(name).applyMatrix4(face))]),all)
      only(shown,cold);guests.push(headless(shown,above.index!.count+legs.index!.count))
    }
    group.add(all)
    return all
  }
  hold(false)
  driver.visible=false
  return {
    group,phone:hold,
    /** Takes the head off the driver, or off the passenger if the player is one. */
    headless(on:boolean,beside=false){
      for(const {drive} of seasons)drive.headless(on&&!beside)
      for(const cut of guests)cut(on&&beside)
    },
    passenger(on:boolean){if(on)guest??=seatGuest();if(guest)guest.visible=on},
    update(steer:number,seated:boolean){
      driver.visible=seated
      const turn=steer*.9,worn=seasons.find(({clothes})=>clothes.visible)
      if(!seated||!worn||Math.abs(turn-worn.turned)<.012)return
      worn.turned=turned=turn
      rim.quaternion.setFromAxisAngle(column,-turn)
      worn.drive.move(both())
    },
  }
}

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
