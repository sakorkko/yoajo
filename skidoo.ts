import * as T from 'three/webgpu'
import {batchTree,cars} from './models.js'
import {advance,type Vehicle} from './driving.js'
import {cover} from './surfaces.js'
import {winter} from './season.js'

const {damp,clamp,smoothstep}=T.MathUtils

export function createSkidoo(brakes:T.Material){
  const group=cars.skidoo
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
  let phase=0,rpm=.15,soft=false
  return {
    group,
    get rpm(){return rpm},
    get soft(){return soft},
    ride(v:Vehicle,dt:number,gas:boolean,brake:boolean,hand:boolean,input:number,lift:boolean){
      if(v.airborne)return advance(v,dt,v.angle)
      const speed=Math.abs(v.speed),angle=v.angle
      const ground=cover(v.pos.x,v.pos.z,v.pos.y),ice=ground==='ice'
      soft=ground==='snow'||ground==='grass'
      const thrust=soft?14:ice?11:winter?12:9
      const stop=ice?9:18
      const push=hand?0:brake?(v.speed>0?-stop:-6):gas?thrust:0
      const resistance=soft?.0074:ice?.006:winter?.011:.034
      const drag=(hand?stop:ice?1:1.75)+speed*speed*resistance
      v.speed=Math.max(-7,v.speed+push*dt)
      v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),drag*dt)

      // The clutch bites around 3800 rpm, then the CVT holds the power band.
      const power=!hand&&(brake?v.speed<0:gas)
      const target=power?.46+.47*smoothstep(speed,0,4)+.04*Math.exp(-((speed-5)**2)/9):.15+.52*smoothstep(speed,3,36)
      rpm=damp(rpm,target,power?14:6,dt)
      v.steer=damp(v.steer,input,15,dt)
      v.lift=damp(v.lift,lift&&gas&&!brake&&!hand?smoothstep(v.speed,1,7):0,6,dt)
      const yaw=v.steer*Math.sign(v.speed)*Math.min(speed*.39,2.38,30/Math.max(1,speed))*(1-.65*v.lift)
      v.angle+=yaw*dt
      v.slip=damp(clamp(v.slip+yaw*dt,-.83,.83),0,ice?1.55:hand?2:soft?10:6,dt)
      return advance(v,dt,angle)
    },
    animate(v:Vehicle,travelled:number,braking:boolean,mounted:boolean){
      rider.visible=mounted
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
    camera(camera:T.PerspectiveCamera,v:Vehicle,orbit:number,view:number,tuning:boolean,pitch:number){
      const first=!tuning&&view===2
      const a=v.angle+orbit-(first?0:v.slip*.82)
      const garage=Math.max(3.1,(innerWidth<551?4.1:5.25)/camera.aspect)
      const back=first?.47:tuning?garage:(view?7:4.75)+Math.max(0,1-camera.aspect)*3
      const height=first?1.54+v.lift*.4:tuning?.62+.16*garage:view?3.4:2.17
      const look=tuning?0:5
      const aim=tuning?.62:first?.73+v.lift*1.6:.85
      const p=v.pos
      camera.position.set(p.x-Math.sin(a)*back,p.y+height-pitch*back*.5,p.z+Math.cos(a)*back)
      camera.lookAt(p.x+Math.sin(a)*look,p.y+aim+pitch*look*.5,p.z-Math.cos(a)*look)
    }
  }
}
