import * as T from 'three/webgpu'
import {batchTree} from './models.js'
import {chase,type RideModel} from './rideModel.js'
import {SKI,TRACK,type Contact} from './trails.js'

const {smoothstep}=T.MathUtils

export function createSled(group:T.Group,brakes:T.Material,trackWidth:number):RideModel{
  const [left,right,bars,idler,paddle,rider]=['ski_L','ski_R','bars','wheel_idler','paddle','rider'].map(name=>group.getObjectByName(name)!)
  const moving=new Set([left,right,bars,idler,paddle,rider])
  batchTree(group,{taillight:brakes,headlight:new T.MeshBasicMaterial({color:0xe9faff,toneMapped:false})},moving)
  for(const part of moving)batchTree(part,{})
  const lamp=new T.SpotLight(0xd3eeff,260,62,.51,.82,1.32)
  lamp.position.set(0,.8,-1);lamp.target.position.set(0,-.55,-18)
  const tail=new T.PointLight(0xff0729,2,3,1.7)
  tail.position.set(0,.7,1.58)
  group.add(lamp,lamp.target,tail)

  // Each half of the belt is one straight run and a half turn around an axle.
  const lug=paddle.children[0] as T.Mesh
  const lugs=new T.InstancedMesh(lug.geometry,lug.material,44)
  group.remove(paddle);group.add(lugs)
  const run=idler.position.z,radius=.108,half=run+Math.PI*radius
  const matrix=new T.Matrix4()
  const contacts=[...[left,right].map(({position:{x,z}}):Contact=>[x,z,.07,SKI]),[0,run-.2,trackWidth,TRACK] satisfies Contact]
  let phase=0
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
      idler.rotation.x-=travelled/radius
      phase=(phase+travelled+half*2)%(half*2)
      for(let i=0;i<lugs.count;i++){
        const s=(phase+i*2*half/lugs.count)%(half*2)
        const d=s%half,arc=Math.max(0,d-run)/radius
        const a=s<half?arc:Math.PI+arc
        matrix.makeRotationX(-a)
        const z=s<half?Math.min(d,run):Math.max(0,run-d)
        matrix.setPosition(0,.173-.144*Math.cos(a),z+.144*Math.sin(a))
        lugs.setMatrixAt(i,matrix)
      }
      lugs.instanceMatrix.needsUpdate=true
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
