import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {HEAD,SHOULDER,sleevedArm} from '../rides/driver.js'
import {driverPart,rideMaterial} from '../render/models.js'
import {only} from '../weather/season.js'
import {wading} from '../snow/snowpack.js'
import type {Walker} from './walking.js'

// An arm slightly bent, as it hangs by itself.
function relaxed(arm:T.BufferGeometry){
  const {position,normal}=arm.attributes,p=new T.Vector3(),x=new T.Vector3(1,0,0)
  for(let i=0;i<position.count;i++){
    const bend=.42*T.MathUtils.smoothstep(-position.getY(i),.18,.32)
    p.fromBufferAttribute(position,i).setY(p.y+.25).applyAxisAngle(x,bend);position.setXYZ(i,p.x,p.y-.25,p.z)
    p.fromBufferAttribute(normal,i).applyAxisAngle(x,bend);normal.setXYZ(i,p.x,p.y,p.z)
  }
  return arm
}

/** The player on foot: whoever drives (driver.ts), standing upright, with the feet at y = 0 and facing -z. */
export function createPerson(){
  const group=new T.Group(),body=new T.Group()
  group.visible=false
  group.add(body)
  const limb=(parent:T.Object3D,x:number,y:number,dressed:(cold:boolean)=>T.BufferGeometry)=>{
    const joint=new T.Group()
    joint.position.set(x,y,0);parent.add(joint)
    for(const cold of [true,false]){
      const mesh=new T.Mesh(dressed(cold),rideMaterial)
      mesh.castShadow=mesh.receiveShadow=true
      joint.add(mesh);only(mesh,cold)
    }
    return joint
  }
  limb(body,0,.9,cold=>mergeGeometries([driverPart(cold?'coat':'shirt'),...(cold?['calm','beanie'] as const:['calm','hair'] as const).map(name=>driverPart(name).scale(HEAD,HEAD,HEAD).translate(0,.65,-.025))]))
  const [leftArm,rightArm]=[-1,1].map(side=>limb(body,side*SHOULDER,1.35,cold=>relaxed(sleevedArm('rest',cold,side<0))))
  const [leftLeg,rightLeg]=[-1,1].map(side=>limb(group,side*.095,.84,cold=>driverPart(cold?'trousersLeg':'jeansLeg',side<0)))

  // Ground contact shadow stays on the surface below during jumps.
  const shadow=new T.Mesh(
    new T.CircleGeometry(.32,16),
    new T.MeshBasicMaterial({color:0x050710,transparent:true,opacity:.55,depthWrite:false})
  )
  shadow.rotation.x=-Math.PI/2
  group.add(shadow)

  return {
    group,
    update(w:Walker,dt:number){
      group.visible=w.active&&w.view===0
      if(!group.visible)return
      group.position.copy(w.pos)
      group.rotation.y=-w.facing
      const gh=wading(w.pos.x,w.pos.z,w.pos.y)
      const air=Math.max(0,w.pos.y-gh)
      shadow.position.y=gh-w.pos.y+.03
      shadow.scale.setScalar(Math.max(.55,1-air*.35))
      ;(shadow.material as T.MeshBasicMaterial).opacity=Math.max(.18,.55-air*.25)

      if(!w.grounded){
        leftLeg.rotation.x=T.MathUtils.damp(leftLeg.rotation.x,.52,14,dt)
        rightLeg.rotation.x=T.MathUtils.damp(rightLeg.rotation.x,-.4,14,dt)
        leftArm.rotation.x=T.MathUtils.damp(leftArm.rotation.x,-.6,14,dt)
        rightArm.rotation.x=T.MathUtils.damp(rightArm.rotation.x,.48,14,dt)
        leftArm.rotation.z=T.MathUtils.damp(leftArm.rotation.z,-.3,14,dt)
        rightArm.rotation.z=T.MathUtils.damp(rightArm.rotation.z,.3,14,dt)
        body.position.y=T.MathUtils.damp(body.position.y,.03,14,dt)
        body.rotation.x=T.MathUtils.damp(body.rotation.x,-.1,14,dt)
      }else if(w.speed>.15){
        const amp=w.sprint?.84:.44
        const swing=Math.sin(w.phase)*amp
        leftLeg.rotation.x=swing
        rightLeg.rotation.x=-swing
        leftArm.rotation.x=-swing*.9
        rightArm.rotation.x=swing*.9
        leftArm.rotation.z=T.MathUtils.damp(leftArm.rotation.z,-.1,12,dt)
        rightArm.rotation.z=T.MathUtils.damp(rightArm.rotation.z,.1,12,dt)
        body.position.y=Math.abs(Math.cos(w.phase))*(w.sprint?.065:.028)
        body.rotation.x=T.MathUtils.damp(body.rotation.x,w.sprint?-.16:-.04,10,dt)
      }else{
        leftLeg.rotation.x=T.MathUtils.damp(leftLeg.rotation.x,0,12,dt)
        rightLeg.rotation.x=T.MathUtils.damp(rightLeg.rotation.x,0,12,dt)
        leftArm.rotation.x=T.MathUtils.damp(leftArm.rotation.x,0,12,dt)
        rightArm.rotation.x=T.MathUtils.damp(rightArm.rotation.x,0,12,dt)
        leftArm.rotation.z=T.MathUtils.damp(leftArm.rotation.z,-.1,12,dt)
        rightArm.rotation.z=T.MathUtils.damp(rightArm.rotation.z,.1,12,dt)
        body.position.y=Math.sin(performance.now()*.0025)*.008
        body.rotation.x=T.MathUtils.damp(body.rotation.x,0,12,dt)
      }
    }
  }
}
