import * as T from 'three/webgpu'
import {texture,uniform} from 'three/tsl'
import type {Vehicle} from '../rides/driving.js'
import {graphics,toward} from './graphics.js'
import {sparse} from './mirror.js'
import {phone} from '../page/phone.js'
import {astern,type RideModel} from '../rides/rideModel.js'

// The mirror inside the windscreen, which shows what is behind the car to whoever sits in it. The models have it plain grey, and that is
// what is left where the live one is off: on phones, and with the reflections, which the low presets and a late automatic do without.

/** Where the glass of a mirror is in its car, and how wide and high. */
export type Glass=readonly [x:number,y:number,z:number,w:number,h:number]
// How far it shows, in metres, and how many degrees from top to bottom, which is more than a flat one would.
const W=336,H=70,FAR=130,LENS=13
const picture=texture(new T.Texture()),live=uniform(0)
const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false})
material.colorNode=picture.rgb.mul(.85)
material.opacityNode=live

/** The live picture, to lie on the grey glass while somebody looks out of the cabin. */
export function mirrorGlass([x,y,z,w,h]:Glass){
  const plane=new T.PlaneGeometry(w,h),{uv}=plane.attributes
  // Turned left to right, upright although a drawn picture has its top first, and without the sides if the glass is less wide.
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+(.5-uv.getX(i))*w/h*H/W,1-uv.getY(i))
  const mesh=new T.Mesh(plane,material)
  mesh.position.set(x,y,z)
  return mesh
}

/** Call what it returns after each frame's picture, with the ride whose cabin the camera is in. `drawn` is `beside` of picture.ts. The next frame shows what it draws. */
export function createRearMirror(drawn:(eye:T.PerspectiveCamera,width:number,height:number)=>T.Texture,sun:T.DirectionalLight){
  const eye=new T.PerspectiveCamera(LENS,W/H,.1,FAR)
  let turn=2
  sparse.set(eye,FAR)
  return (ride?:{model:RideModel,v:Vehicle})=>{
    if(!ride){live.value=0;turn=2;return}
    const on=!phone&&graphics.mirrors!=='off'
    live.value=toward(live.value,+on,.1)
    // Every third frame is enough for so small a picture.
    if(!on||++turn%3)return
    astern(eye,ride.model,ride.v)
    // The shadows are those of the frame before.
    const {autoUpdate,needsUpdate}=sun.shadow
    sun.shadow.autoUpdate=sun.shadow.needsUpdate=false
    picture.value=drawn(eye,W,H)
    Object.assign(sun.shadow,{autoUpdate,needsUpdate})
  }
}
