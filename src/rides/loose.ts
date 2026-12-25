import PhysX from 'physx-js-webidl'
import wasm from 'physx-js-webidl/physx-js-webidl.wasm?url'
import {Box3,Matrix4,Quaternion,Vector3,type Object3D} from 'three/webgpu'
import type {Hinge} from './damage.js'
import type {Ride} from './rides.js'
import {firmAt} from '../snow/snowpack.js'
import {solidsNear} from '../map/surfaces.js'

// The parts that a crash has let go of, in the physics engine: PhysX, which is large, so crash.ts loads this once the game runs.
// Nothing else goes through it. A part's body has the car's own frame, so one still in its place is posed as the car is. It
// hangs on a car that only follows the one that is driven, or lies about on a patch of ground made under it.

// Bits for what meets what.
const CAR=1,PART=2,LAND=4
// The land comes in tiles as large as the cells of collide.ts, with a height to every 75 cm.
const TILE=6,STEPS=8,FINE=.001
const STEP=1/120

type Held={group:Object3D,on?:Object3D}
type Px=Awaited<ReturnType<typeof PhysX>>
export type Loose=ReturnType<typeof createLoose>
/** Starts the engine and returns what makes the parts' world of one car. */
export async function loadLoose(){
  const px=await (PhysX as unknown as (options:{locateFile(name:string):string})=>ReturnType<typeof PhysX>)({locateFile:()=>wasm})
  const foundation=px.CreateFoundation(px.PHYSICS_VERSION,new px.PxDefaultAllocator(),new px.PxDefaultErrorCallback()),scale=new px.PxTolerancesScale()
  const physics=px.CreatePhysics(px.PHYSICS_VERSION,foundation,scale)
  px.InitExtensions(physics)
  return ()=>createLoose(px,physics,scale)
}
function createLoose(px:Px,physics:InstanceType<Px['PxPhysics']>,scale:InstanceType<Px['PxTolerancesScale']>){
  type Body=InstanceType<Px['PxRigidDynamic']>
  // One of each is enough to hand numbers over with.
  const v3=new px.PxVec3(0,0,0),w3=new px.PxVec3(0,0,0),q4=new px.PxQuat(0,0,0,1),pose=new px.PxTransform(v3,q4),other=new px.PxTransform(v3,q4)
  const vec=(v:{x:number,y:number,z:number},to=v3)=>{to.x=v.x;to.y=v.y;to.z=v.z;return to}
  const posed=(p:{x:number,y:number,z:number},q:Quaternion,to=pose)=>{to.p.x=p.x;to.p.y=p.y;to.p.z=p.z;to.q.x=q.x;to.q.y=q.y;to.q.z=q.z;to.q.w=q.w;return to}
  const desc=new px.PxSceneDesc(scale)
  desc.gravity=vec({x:0,y:-9.81,z:0});desc.cpuDispatcher=px.DefaultCpuDispatcherCreate(0);desc.filterShader=px.DefaultFilterShader()
  const scene=physics.createScene(desc),ground=physics.createMaterial(.7,.55,.25),slick=physics.createMaterial(0,0,.25)
  const solid=new px.PxShapeFlags(px.PxShapeFlagEnum.eSIMULATION_SHAPE),none=new Quaternion()
  // Parts slide off the car and off what stands about, so that none of them stays hanging there.
  function shape(actor:InstanceType<Px['PxRigidActor']>,geometry:InstanceType<Px['PxGeometry']>,is:number,meets:number,material=ground,at={x:0,y:0,z:0},turn=none){
    const made=physics.createShape(geometry,material,true,solid)
    made.setSimulationFilterData(new px.PxFilterData(is,meets,0,0));made.setLocalPose(posed(at,turn,other))
    actor.attachShape(made);made.release();px.destroy(geometry)
    return made
  }
  // The package types this as static but has it on the prototype.
  const statics=px.PxRigidBodyExt.prototype as unknown as Px['PxRigidBodyExt']
  // The heights of the tile being made: a 16-bit height and two materials each.
  const n=STEPS+1,memory=px._malloc(n*n*4)
  const block=(size:Vector3)=>new px.PxBoxGeometry(Math.max(.012,size.x/2),Math.max(.012,size.y/2),Math.max(.012,size.z/2))

  const car=physics.createRigidDynamic(pose)
  car.setRigidBodyFlag(px.PxRigidBodyFlagEnum.eKINEMATIC,true)
  const hull=shape(car,block(new Vector3(1.6,.5,3.9)),CAR,PART,slick,{x:0,y:.6,z:0})
  shape(car,block(new Vector3(1.2,.4,2)),CAR,PART,slick,{x:0,y:1.15,z:.4})
  scene.addActor(car)

  // The engine counts in single precision, so it works near a point of its own.
  const origin=new Vector3(),was=new Vector3(),wasTurned=new Quaternion(),now=new Vector3(),turned=new Quaternion(),size=new Vector3(),at=new Vector3(),turn=new Quaternion(),normal=new Vector3(),speed=new Vector3(),frame=new Matrix4()
  const parts=new Map<Object3D,Held&{body:Body,joint?:InstanceType<Px['PxRevoluteJoint']>,middle:Vector3,thin:Vector3,area:number}>()
  const tiles=new Map<string,InstanceType<Px['PxRigidStatic']>[]>()
  const middle=new Vector3(),scaled=new Vector3()
  const read=(o:Object3D,p:Vector3,q:Quaternion)=>{o.updateWorldMatrix(true,false);o.matrixWorld.decompose(p,q,scaled);p.sub(origin)}

  /** Makes the land round a point, given in the engine's space, if it is not there yet. */
  function lay(x:number,y:number,z:number){
    const i=Math.floor((x+origin.x)/TILE),j=Math.floor((z+origin.z)/TILE),key=i+','+j
    if(tiles.has(key))return
    const west=i*TILE,north=j*TILE,base=y+origin.y,actors:InstanceType<Px['PxRigidStatic']>[]=[]
    for(let r=0;r<n;r++)for(let c=0;c<n;c++){
      const k=(memory>>1)+2*(r*n+c)
      px.HEAPU16[k]=Math.max(-32e3,Math.min(32e3,(firmAt(west+r*TILE/STEPS,north+c*TILE/STEPS,base)-base)/FINE));px.HEAPU16[k+1]=0
    }
    const sheet=new px.PxHeightFieldDesc()
    sheet.nbRows=sheet.nbColumns=n;sheet.format=px.PxHeightFieldFormatEnum.eS16_TM;sheet.samples.stride=4;sheet.samples.data=memory
    const land=px.CreateHeightField(sheet),field=new px.PxHeightFieldGeometry(land,new px.PxMeshGeometryFlags(0),FINE,TILE/STEPS,TILE/STEPS)
    const put=(geometry:InstanceType<Px['PxGeometry']>,p:Vector3,q:Quaternion,material=slick)=>{
      const actor=physics.createRigidStatic(posed(p.sub(origin),q))
      shape(actor,geometry,LAND,PART,material);scene.addActor(actor);actors.push(actor)
    }
    put(field,new Vector3(west,base,north),none,ground)
    land.release();px.destroy(sheet)
    for(const s of solidsNear(west+TILE/2,north+TILE/2))put(block(size.set(s.width,s.height,s.depth)),new Vector3(s.x,s.foot+s.height/2,s.z),new Quaternion().setFromAxisAngle(normal.set(0,1,0),-s.angle))
    tiles.set(key,actors)
  }
  function make(group:Object3D,mass:number,is:number,meets:number){
    if(!parts.size){if(!tiles.size)group.getWorldPosition(origin).round();read(car0!,was,wasTurned);car.setGlobalPose(posed(was,wasTurned))}
    const box=new Box3()
    group.traverse(o=>{if('geometry' in o&&o.visible){const {geometry}=o as Object3D&{geometry:{computeBoundingBox():void,boundingBox:Box3|null}};geometry.computeBoundingBox();if(geometry.boundingBox)box.union(geometry.boundingBox)}})
    box.getSize(size);box.getCenter(middle)
    read(group,at,turn)
    const body=physics.createRigidDynamic(posed(at,turn)),least=Math.min(size.x,size.y,size.z)
    shape(body,block(size),is,meets,ground,middle)
    statics.setMassAndUpdateInertia(body,mass)
    body.setAngularDamping(.35);body.setMaxDepenetrationVelocity(2.5);body.setMaxAngularVelocity(22);body.setSolverIterationCounts(8,2)
    scene.addActor(body)
    const held={group,body,middle:middle.clone(),thin:new Vector3(+(size.x===least),+(size.y===least),+(size.z===least)),area:size.x*size.y*size.z/least}
    parts.set(group,held)
    return held
  }
  let car0:Object3D|undefined
  const axes={x:new Quaternion(),y:new Quaternion().setFromUnitVectors(new Vector3(1,0,0),new Vector3(0,1,0)),z:new Quaternion().setFromUnitVectors(new Vector3(1,0,0),new Vector3(0,0,1))}
  return {
    /** Gives the car that parts slide off its size, from a ride's `box`. */
    fit({w,nose,tail}:Ride['box']){
      const geometry=block(size.set(2*w-.34,.5,nose+tail-.54))
      hull.setGeometry(geometry);hull.setLocalPose(posed({x:0,y:.6,z:(tail-nose)/2},none,other));px.destroy(geometry)
    },
    /** Lets a part of `root`, the car that moves at `way`, swing on its hinge at `pivot`. It meets nothing, or a mirror torn off it would push it shut. */
    hang(root:Object3D,group:Object3D,mass:number,pivot:Vector3,{axis,from,to}:Hinge,way:Vector3){
      car0=root
      const held:ReturnType<typeof make>&{joint?:InstanceType<Px['PxRevoluteJoint']>}=make(group,mass,0,0)
      const joint=px.RevoluteJointCreate(physics,car,posed(pivot,axes[axis]),held.body,posed(pivot,axes[axis],other)),limit=new px.PxJointAngularLimitPair(from,to)
      limit.restitution=.35
      joint.setLimit(limit);joint.setRevoluteJointFlag(px.PxRevoluteJointFlagEnum.eLIMIT_ENABLED,true)
      held.joint=joint
      // It springs open, and a door, on its bent hinge, stays there.
      if(axis==='y')held.body.setAngularDamping(2)
      speed.set(0,0,0)[axis]=Math.abs(from)>to?-3.5:3.5
      held.body.setLinearVelocity(vec(normal.crossVectors(speed,at.copy(held.middle).sub(pivot)).applyQuaternion(turn).add(way)));held.body.setAngularVelocity(vec(speed.applyQuaternion(turn)))
    },
    /** Lets go of a part, which flies off at `way` m/s, spinning by `spin`. */
    free(root:Object3D,group:Object3D,mass:number,way:Vector3,spin:Vector3){
      car0=root
      const old=parts.get(group)
      old?.joint?.release()
      if(old){scene.removeActor(old.body);old.body.release();parts.delete(group)}
      const {body}=make(group,mass,PART,CAR|PART|LAND)
      body.setLinearVelocity(vec(way));body.setAngularVelocity(vec(spin))
      let top=root
      while(top.parent)top=top.parent
      top.attach(group)
    },
    /** Moves all of it on by `dt` with the car, and returns the parts that the wind has got under. */
    step(dt:number){
      const torn:Object3D[]=[]
      if(!parts.size||!car0||!dt)return torn
      read(car0,now,turned)
      const all=[...parts.values()]
      // All at rest and the car away from it.
      if(all.every(({joint,body})=>!joint&&body.isSleeping()&&vec3(body.getGlobalPose().p,at).distanceToSquared(now)>400)){
        car.setGlobalPose(posed(was.copy(now),wasTurned.copy(turned)))
        return torn
      }
      for(const {joint,body,middle} of all)if(!joint&&!body.isSleeping()){
        const {p,q}=body.getGlobalPose()
        at.copy(middle).applyQuaternion(turn.set(q.x,q.y,q.z,q.w)).add(speed.set(p.x,p.y,p.z))
        for(const i of [-1.2,1.2])for(const j of [-1.2,1.2])lay(at.x+i,at.y,at.z+j)
        // Whatever slipped through is put back on top.
        const floor=firmAt(at.x+origin.x,at.z+origin.z,at.y+origin.y+1)-origin.y
        if(at.y<floor-.12){speed.y+=floor-at.y+.05;body.setGlobalPose(posed(speed,turn));body.setLinearVelocity(vec({x:0,y:0,z:0}))}
      }
      const steps=Math.max(1,Math.ceil(dt/STEP-.01)),each=dt/steps
      for(let i=1;i<=steps;i++){
        car.setKinematicTarget(posed(at.lerpVectors(was,now,i/steps),turn.slerpQuaternions(wasTurned,turned,i/steps)))
        for(const {body,joint,thin,area,group} of all)if(joint){
          // The wind of driving takes hold of what stands across it.
          const {q}=body.getGlobalPose(),{x,y,z}=body.getLinearVelocity()
          normal.copy(thin).applyQuaternion(turn.set(q.x,q.y,q.z,q.w))
          const against=normal.dot(speed.set(x,y,z)),force=-.75*area*against*Math.abs(against)
          body.addForce(vec(normal.multiplyScalar(force),w3))
          if(Math.abs(force)>620&&!torn.includes(group))torn.push(group)
        }
        scene.simulate(each);scene.fetchResults(true)
      }
      was.copy(now);wasTurned.copy(turned)
      frame.copy(car0.matrixWorld).invert()
      for(const {body,group,joint} of all){
        const {p,q}=body.getGlobalPose()
        group.position.set(p.x,p.y,p.z).add(origin);group.quaternion.set(q.x,q.y,q.z,q.w);group.scale.setScalar(1)
        if(joint){group.updateMatrix();group.matrix.premultiply(frame).decompose(group.position,group.quaternion,group.scale)}
      }
      return torn
    },
    /** Takes everything away, land and all. The parts themselves are the caller's to put back. */
    clear(){
      for(const {joint,body} of parts.values()){joint?.release();scene.removeActor(body);body.release()}
      for(const actors of tiles.values())for(const actor of actors){scene.removeActor(actor);actor.release()}
      parts.clear();tiles.clear()
    },
  }
}
const vec3=({x,y,z}:{x:number,y:number,z:number},to:Vector3)=>to.set(x,y,z)
