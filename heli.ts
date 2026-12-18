import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {Vehicle} from './driving.js'
import {bounds} from './stage.js'
import {groundHeight,region} from './surfaces.js'

const {clamp,damp,smoothstep}=T.MathUtils

export function createHeli(){
  const group=new T.Group()
  function mesh(material:T.Material,...parts:T.BufferGeometry[]){
    const part=new T.Mesh(mergeGeometries(parts),material)
    part.castShadow=part.receiveShadow=true
    group.add(part)
    return part
  }
  const oval=(x:number,y:number,z:number)=>new T.SphereGeometry(1,24,16).scale(x,y,z)
  const box=(x:number,y:number,z:number)=>new T.BoxGeometry(x,y,z)
  const tube=(r:number,h:number)=>new T.CylinderGeometry(r,r,h,12)
  const lit=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false})
  const orange=new T.MeshStandardMaterial({color:0xff5414,emissive:0x852008,roughness:.36})
  const white=new T.MeshStandardMaterial({color:0xf5f2df,emissive:0x484441})
  const metal=new T.MeshStandardMaterial({color:0x526074,metalness:.45,roughness:.38})
  const sides=[-1,1]
  mesh(orange,
    oval(.98,.95,1.81).translate(0,1.38,.05),
    oval(.68,.4,1.13).translate(0,2.1,.38),
    new T.CylinderGeometry(.11,.42,4.4,16).rotateX(1.48).translate(0,1.74,3.35),
    box(.13,1.68,.54).rotateX(.39).translate(0,2.16,5.64),
    box(2.42,.09,.46).translate(0,1.88,4.36))
  mesh(white,
    oval(1,.49,1.91).translate(0,1.12,-.12),
    oval(.07,.91,1.46).translate(0,1.51,-.72),
    ...[4.82,5.08].map(z=>tube(.19-(z-4.82)*.075,.13).rotateX(1.48).translate(0,1.74+(z-3.35)*.09,z)))
  mesh(new T.MeshStandardMaterial({color:0x11233d,roughness:.12,metalness:.42,emissive:0x061328}),
    oval(1.01,.88,1.44).translate(0,1.51,-.72),
    ...sides.map(s=>oval(.17,.33,.41).rotateZ(s*.32).translate(s*.8,1.65,.54)))
  mesh(metal,tube(.08,.48).translate(0,2.64,0),tube(.24,.13).translate(0,2.86,0),
    tube(.075,.26).rotateZ(Math.PI/2).translate(.08,2.06,5.6),
    ...sides.flatMap(s=>[
      tube(.155,.73).rotateX(Math.PI/2).translate(s*.33,2.1,1.22),
      tube(.062,3.04).rotateX(Math.PI/2).translate(s*.89,.063,-.08),
      tube(.062,.48).rotateX(-1.08).translate(s*.89,.17,-1.79),
      ...[-.91,.73].map(z=>tube(.05,.81).rotateZ(s*.43).translate(s*.74,.42,z))
    ]))
  mesh(lit(0xff183c),oval(.09,.08,.14).translate(-1.2,1.88,4.36),oval(.09,.09,.1).translate(0,2.96,5.96))
  mesh(lit(0x24ff98),oval(.09,.08,.14).translate(1.2,1.88,4.36))
  mesh(lit(0xe4f7ff),oval(.18,.13,.14).translate(0,.92,-1.9))
  const lamp=new T.SpotLight(0xe4f7ff,170,65,.55,.88,1.25)
  lamp.position.set(0,.91,-2);lamp.target.position.set(0,-8,-11)
  group.add(lamp,lamp.target)
  const rotor=mesh(metal,box(9.4,.046,.2))
  rotor.position.y=2.86
  const tips=mesh(white,...sides.map(s=>box(.33,.05,.21).translate(s*4.55,0,0)))
  rotor.add(tips)
  const tail=mesh(white,box(.045,1.58,.12),box(.045,.12,1.58))
  tail.position.set(.19,2.06,5.6)

  let vertical=0,height=0
  return {
    group,
    get height(){return height},
    reset(){vertical=height=0},
    fly(v:Vehicle,dt:number,forward:number,turn:number,climb:number){
      const p=v.pos
      v.steer=damp(v.steer,turn,6,dt)
      v.angle+=v.steer*dt*1.35
      v.speed=damp(v.speed,forward*(forward>0?42:19)*Math.min(1,height),forward?1.1:2.6,dt)
      const x=clamp(p.x+Math.sin(v.angle)*v.speed*dt,region.x,Math.min(region.x+region.w,bounds.x+bounds.w)-3)
      const z=clamp(p.z-Math.cos(v.angle)*v.speed*dt,region.z,region.z+region.h-3)
      v.km+=Math.hypot(x-p.x,z-p.z)*.001
      // Ease into the landing and stay above the river even where the DEM dips below the water.
      const floor=Math.max(27.04,groundHeight(x,z))
      vertical=damp(vertical,climb*(climb>0?12:Math.min(12,1+height*1.5)),6,dt)
      p.set(x,clamp(p.y+vertical*dt,floor,145),z)
      height=p.y-floor
      if(!height){vertical=v.speed=0}
      if(p.y===145)vertical=0
    },
    animate(v:Vehicle,dt:number){
      const tilt=smoothstep(height,0,1)
      group.rotation.set(-v.speed*.005*tilt,0,-v.steer*.24*tilt)
      rotor.rotation.y+=dt*19
      tail.rotation.x+=dt*34
    },
    camera(camera:T.PerspectiveCamera,v:Vehicle,orbit:number,view:number,tuning:boolean){
      const p=v.pos,a=v.angle+orbit,s=Math.sin(a),c=Math.cos(a)
      if(!tuning&&view===2){
        const eye=camera.position.set(p.x+Math.sin(v.angle)*2.45,p.y+1.6,p.z-Math.cos(v.angle)*2.45)
        camera.lookAt(eye.x+s*10,eye.y-1.6,eye.z-c*10)
        return
      }
      const back=(tuning?14.5:view?18:13)+Math.max(0,1-camera.aspect)*14
      const up=tuning?4.7:view?15:6.5+smoothstep(height,10,75)*5
      const side=tuning?0:1.55
      const x=p.x-(tuning?Math.sin(v.angle):0),z=p.z+(tuning?Math.cos(v.angle):0)
      camera.position.set(x-s*back+c*side,p.y+up,z+c*back+s*side)
      const look=tuning?0:6
      camera.lookAt(x+s*look,p.y+(tuning?1.5:1),z-c*look)
    }
  }
}
