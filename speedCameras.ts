import * as T from 'three/webgpu'
import {color,exp,length,uniform,uv} from 'three/tsl'
import type {Solid} from './collide.js'
import type {models as loaded} from './models.js'
import {addPoliceVan,policeVan} from './policeVan.js'
import {snow} from './season.js'
import {groundHeight} from './surfaces.js'

// Nelostie's speed cameras. Each measures speed with loops sawn into the lane that comes
// towards it, shortly before its post, and flashes at whoever drives over them too fast. The other lane is free, but not for the police's van, which measures both.
// Without a `limit` it is 80 km/h, and without a `street` it is Nelostie. The one in the police's `van` has a lens low down.
export type SpeedCamera={x:number,z:number,heading:number,road:number,limit?:number,street?:string,van?:boolean}
/** Posts, with the compass heading in degrees of the traffic they face and how far to its left the middle of the road is. */
export const speedCameras:SpeedCamera[]=[
  {x:-896,z:46,heading:43,road:7.5},
  {x:-309,z:-959,heading:198.9,road:6.3},
]
export const speedCameraSolids:Solid[]=speedCameras.map(({x,z})=>[x,z,.42,.42,3.5])
export const LIMIT=80
const LOOPS=12,LANE=4.6
/** Where a camera looks and flashes from. */
export const lens=({x,z,heading,van}:SpeedCamera)=>{
  const a=heading*Math.PI/180,out=van?.12:.5
  return new T.Vector3(x-Math.sin(a)*out,groundHeight(x,z,undefined,false)+(van?1.76:3.35),z+Math.cos(a)*out)
}

type Place={x:number,z:number}
// Metres along the watched way and to its right from the middle of the loops.
function from({x,z,heading,road}:SpeedCamera,p:Place){
  const a=heading*Math.PI/180,u=Math.sin(a),w=-Math.cos(a),dx=p.x-x,dz=p.z-z
  return [dx*u+dz*w+LOOPS,dz*u-dx*w+road] as const
}
/** The camera whose loops a vehicle ran over between two places, if it was speeding. */
export function caught(before:Place,after:Place,speed:number,cameras=[...speedCameras,policeVan]){
  const kmh=Math.round(Math.abs(speed)*3.6)
  if(Math.hypot(after.x-before.x,after.z-before.z)>15)return
  return cameras.find(camera=>{
    if(kmh<=(camera.limit??LIMIT))return
    const [s]=from(camera,before),[t,o]=from(camera,after)
    return s<0!==t<0&&o>(camera.van?-LANE:0)&&o<LANE
  })
}

/** Draws the cameras and returns what flashes them, called each frame after `lamp`, which the flash borrows, has got its everyday light. It returns the camera that has just flashed. */
export function addSpeedCameras(scene:T.Scene,models:typeof loaded){
  addPoliceVan(scene,models)
  const at:number[]=[],index:number[]=[]
  for(const camera of speedCameras){
    const {x,z,heading,road}=camera,a=heading*Math.PI/180,u=Math.sin(a),w=-Math.cos(a)
    for(const {geometry,material} of models['speed-camera']){
      const mesh=new T.Mesh(geometry,material)
      mesh.position.set(x,groundHeight(x,z,undefined,false),z);mesh.rotation.y=Math.PI-a
      mesh.castShadow=mesh.receiveShadow=true
      scene.add(mesh);mesh.updateMatrixWorld();mesh.matrixAutoUpdate=false
    }
    // A cut in the asphalt, filled with bitumen, between two points on the road.
    const cut=(s:number,o:number,t:number,q:number)=>{
      const l=Math.hypot(t-s,q-o),e=(t-s)/l*.02,f=(q-o)/l*.02,i=at.length/3
      for(const [b,c] of [[s-f,o+e],[s+f,o-e],[t-f,q+e],[t+f,q-e]]){
        const px=x+u*(b-LOOPS)-w*(c-road),pz=z+w*(b-LOOPS)+u*(c-road)
        at.push(px,groundHeight(px,pz,undefined,false)+.012,pz)
      }
      index.push(i,i+1,i+2,i+2,i+1,i+3)
    }
    for(const s of [-2,1]){cut(s-.6,.9,s-.6,2.7);cut(s+.6,.9,s+.6,2.7);cut(s-.6,.9,s+.6,.9);cut(s-.6,2.7,s+.6,2.7);cut(s,2.7,s,3.9)}
  }
  const cuts=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(at,3)).setIndex(index)
  cuts.setAttribute('normal',new T.Float32BufferAttribute(at.map((_,i)=>+(i%3===1)),3))
  const tar=new T.MeshStandardNodeMaterial({color:0x0b0c0d,roughness:.7,transparent:true,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4})
  tar.opacityNode=snow.mul(-.6).add(.85)
  scene.add(new T.Mesh(cuts,tar))

  const level=uniform(0),out=length(uv().sub(.5)),glare=new T.SpriteNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false})
  glare.colorNode=color(0xfff1e0).mul(exp(out.mul(-13)).mul(1.4).add(exp(out.mul(-60)).mul(8)).sub(.0022).max(0)).mul(level)
  const flash=new T.Sprite(glare)
  flash.scale.setScalar(16);flash.visible=false
  scene.add(flash)
  const last=new T.Vector3()
  return (dt:number,{pos,speed,airborne,height}:{pos:T.Vector3,speed:number,airborne:boolean,height:number},lamp:T.PointLight)=>{
    level.value*=Math.exp(-dt*10)
    const camera=airborne||height?undefined:caught(last,pos,speed)
    last.copy(pos)
    if(camera){
      flash.position.copy(lens(camera))
      level.value=1
    }
    flash.visible=level.value>.004
    if(flash.visible){lamp.position.copy(flash.position);lamp.distance=70;lamp.intensity=3500*level.value}
    return camera
  }
}
