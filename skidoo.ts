import * as T from 'three/webgpu'
import {batchTree,tinted} from './models.js'
import {chase,type RideModel} from './rideModel.js'
import {SKI,TRACK,type Contact} from './trails.js'

const {smoothstep}=T.MathUtils

// The belt runs around these [z, y] corners at one radius: rail bend, idler, top carrier, driver and rail tip.
// Every corner gives an arc and the straight run that follows it. Returns what moves it on.
function rollBelt(group:T.Group,paddle:T.Object3D,idler:T.Vector3){
  const lug=paddle.children[0] as T.Mesh
  const lugs=new T.InstancedMesh(lug.geometry,lug.material,44)
  group.remove(paddle);group.add(lugs)
  const {z:run,y:axle}=idler,radius=axle-paddle.position.y
  const corners=[[.28,axle],[run,axle],[.82,.375],[-.13,.38],[.08,.235]]
  const runs=corners.map(([z,y],i)=>{const [u,w]=corners[(i+1)%5];return {z,y,a:Math.atan2(w-y,u-z),l:Math.hypot(u-z,w-y)}})
  let length=0
  const belt=runs.flatMap(({z,y,a,l},i)=>{
    const from=runs[(i+4)%5].a,turn=T.MathUtils.euclideanModulo(a-from,2*Math.PI),at=length,straight=at+turn*radius
    length=straight+l
    return [{at,z,y,a:from,bend:1/radius,go:0},{at:straight,z,y,a,bend:0,go:1}]
  })
  const matrix=new T.Matrix4()
  let phase=0
  return (travelled:number)=>{
    phase=(phase+travelled+length)%length
    for(let i=0;i<lugs.count;i++){
      const s=(phase+i*length/lugs.count)%length
      const {at,z,y,a:from,bend,go}=belt.findLast(b=>b.at<=s)!
      const a=from+(s-at)*bend,d=(s-at)*go,sin=Math.sin(a),cos=Math.cos(a)
      matrix.makeRotationX(-a).setPosition(0,y+d*sin-radius*cos,z+d*cos+radius*sin)
      lugs.setMatrixAt(i,matrix)
    }
    lugs.instanceMatrix.needsUpdate=true
  }
}

/** A snowmobile as a ride. One from the town's yards has its `paint`, and a belt that stands still under its tunnel. */
export function createSled(group:T.Group,brakes:T.Material,trackWidth:number,paint?:number):RideModel{
  const [left,right,bars,idler,rider]=['ski_L','ski_R','bars','wheel_idler','rider'].map(name=>group.getObjectByName(name)!),paddle=group.getObjectByName('paddle')
  const moving=new Set([left,right,bars,idler,rider,...paddle?[paddle]:[]]),headlight=new T.MeshBasicMaterial({color:0xe9faff,toneMapped:false})
  batchTree(group,{taillight:brakes,headlight,...paint!==undefined&&{paint:tinted(group,paint),tail:brakes,lens:headlight}},moving)
  for(const part of moving)batchTree(part,{})
  const lamp=new T.SpotLight(0xd3eeff,260,62,.51,.82,1.32)
  lamp.position.set(0,.8,-1);lamp.target.position.set(0,-.55,-18)
  const tail=new T.PointLight(0xff0729,2,3,1.7)
  tail.position.set(0,.7,1.58)
  group.add(lamp,lamp.target,tail)

  const roll=paddle&&rollBelt(group,paddle,idler.position)
  const contacts=[...[left,right].map(({position:{x,z}}):Contact=>[x,z,.07,SKI]),[0,idler.position.z-.2,trackWidth,TRACK] satisfies Contact]
  return {
    group,
    contacts:()=>contacts,
    animate(v,{travelled,braking,rider:shown}){
      rider.visible=shown
      rider.rotation.y=-v.steer*.13
      left.rotation.y=right.rotation.y=-v.steer*.42
      bars.rotation.y=-v.steer*.18
      tail.intensity=braking?7:1.4
      const lean=-v.steer*smoothstep(Math.abs(v.speed),1,12)*.22
      group.rotation.set(v.lift*.38,0,lean)
      group.position.y=idler.position.z*Math.sin(group.rotation.x)+Math.abs(lean)*.25
      idler.rotation.x-=travelled/.13
      roll?.(travelled)
    },
    camera(camera,v,view){
      const {orbit,mode,tuning}=view
      const first=!tuning&&mode===2
      const a=v.angle+orbit-(first?0:v.slip*.82)
      const garage=Math.max(3.1,(innerWidth<551?4.1:6.35)/camera.aspect)
      const back=first?.47:tuning?garage:(mode?7:4.75)+Math.max(0,1-camera.aspect)*3
      const height=first?1.54+v.lift*.4:tuning?.62+.16*garage:mode?3.4:2.17
      const look=tuning?0:5
      const aim=tuning?.62:first?.73+v.lift*1.6:.85
      chase(camera,v,view,a,back,height,look,aim)
    }
  }
}
