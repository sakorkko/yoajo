import * as T from 'three/webgpu'
import {createDriver,line} from './driver.js'
import {tractorAt} from '../town/farm.js'
import {batchTree,clear,scultaMaterial,type models} from '../render/models.js'
import {chase,followWheels,tyres,type RideModel} from './rideModel.js'
import {groundHeight} from '../map/surfaces.js'
import {fitWipers,glassOf,screens} from './wipers.js'

const {damp,smoothstep}=T.MathUtils

/** The tractor in the farmyard on Kaasilantie. */
export function parkTractor(scene:T.Scene,{tractor}:Pick<typeof models,'tractor'>){
  const group=new T.Group(),{x,z,angle}=tractorAt
  for(const {geometry} of tractor){
    const mesh=new T.Mesh(geometry,scultaMaterial)
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
  group.position.set(x,groundHeight(x,z),z);group.rotation.y=-angle
  scene.add(group)
  tractorAt.drawn.push(shown=>{group.visible=shown})
}

// Points of the loader seen from the side, metres ahead of the tractor's origin and up. Where the arms turn on their
// frames and the bucket on the arms, then both ends of the rams that lift the arms and tip the bucket.
type Point=readonly [ahead:number,up:number]
const shoulder:Point=[.4,1.95],wrist:Point=[2.76,.28],lift:readonly Point[]=[[.52,1.36],[1.6,1.94]],tip:readonly Point[]=[[1.98,2.02],[2.86,.66]]
const about=([a,b]:Point,[p,q]:Point,angle:number):Point=>{
  const s=Math.sin(angle),c=Math.cos(angle)
  return [p+(a-p)*c-(b-q)*s,q+(a-p)*s+(b-q)*c]
}

/** The tractor as a ride. It carries its bucket off the ground and lifts it high while Shift is held. */
export function createTractor(group:T.Group,brakes:T.Material):RideModel{
  const part=(name:string)=>group.getObjectByName(name)!
  const wheels=['wheel_fl','wheel_fr','wheel_rl','wheel_rr'].map(part),[arms,bucket,liftRam,liftRod,tipRam,tipRod]=['arms','bucket','lift_ram','lift_rod','tilt_ram','tilt_rod'].map(part)
  const {group:seated,phone,update}=createDriver(group,{hips:[0,1.68,.5],wheel:[0,1.98,.05]})
  const moving=new Set([...wheels,arms,bucket,liftRam,liftRod,tipRam,tipRod])
  part('wipers').removeFromParent()
  batchTree(group,{tail:brakes,lens:new T.MeshBasicMaterial({color:0xffefd2,toneMapped:false}),glass:clear},new Set([...moving,seated]))
  line(group)
  for(const o of moving)batchTree(o,{})
  for(const [parent,child] of [[liftRam,liftRod],[tipRam,tipRod],[arms,bucket],[arms,tipRam]])parent.attach(child)
  for(const wheel of wheels)wheel.rotation.order='YXZ'
  for(const s of [-1,1]){
    const lamp=new T.SpotLight(0xffefd2,230,60,.52,.8,1.32)
    // The work lamps on the roof, moved ahead of the loader so that it does not dazzle whoever looks out of the cab.
    lamp.position.set(s*.55,2.5,-3);lamp.target.position.set(s*1.6,-.4,-16)
    group.add(lamp,lamp.target)
  }
  // Turns a ram from one end towards where the other is now, and slides its rod out to there.
  const reach=(ram:T.Object3D,rod:T.Object3D,[from,rest]:readonly Point[],to:Point)=>{
    const a=rest[0]-from[0],b=rest[1]-from[1],l=Math.hypot(a,b),u=to[0]-from[0],w=to[1]-from[1],out=Math.hypot(u,w)/l-1
    ram.rotation.x=Math.atan2(w,u)-Math.atan2(b,a)
    rod.position.set(0,b*out,-a*out)
  }
  const contacts=tyres(wheels,.46),wipe=fitWipers(group,screens.tractor,glassOf(group.children as T.Mesh[],clear.name))
  let raised=0
  return {
    group,phone,contacts,
    animate(v,{travelled,mounted,input,dt}){
      update(v.steer,mounted)
      wipe(dt,mounted)
      wheels.forEach((wheel,i)=>wheel.rotation.x-=travelled/(i>1?.85:.65))
      wheels[0].rotation.y=wheels[1].rotation.y=-v.steer*.52
      raised=damp(raised,mounted?input.shift?.95:.2:0,2.2,dt)
      // The bucket stays level but for a little curl, so that it keeps its load.
      const curl=.3*smoothstep(raised,0,.2)-raised
      arms.rotation.x=raised;bucket.rotation.x=curl
      reach(liftRam,liftRod,lift,about(lift[1],shoulder,raised))
      reach(tipRam,tipRod,tip,about(tip[1],wrist,curl))
    },
    camera(camera,v,view){
      const {tuning,mode}=view,first=!tuning&&mode===2
      const back=first?-.72:(tuning?9.5:mode?13:9)+Math.max(0,1-camera.aspect)*6
      chase(camera,v,view,followWheels(v,view),back,first?2.42:tuning?2.5:mode?6:4.1,tuning?0:first?14:5.5,first?.9:1.5)
    },
  }
}
