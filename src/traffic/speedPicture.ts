import * as T from 'three/webgpu'
import {float,hash,length,mix,screenCoordinate,texture,uniform,uv,vec3,vec4} from 'three/tsl'
import {daylight,time} from '../weather/daytime.js'
import type {Vehicle} from '../rides/driving.js'
import {t} from '../page/i18n.js'
import {LIMIT,type SpeedCamera,lens} from './speedCameras.js'

const W=768,H=480,STRIP=76

/**
 * The picture a speed camera takes, drawn small right after the frame of the flash. `drawn` is `beside` of picture.ts,
 * so every material keeps its pipeline. Make it once everything is compiled.
 */
export function createSpeedPicture(renderer:T.WebGPURenderer,drawn:(camera:T.PerspectiveCamera,width:number,height:number)=>T.Texture,sun:T.DirectionalLight){
  const paper=new T.RenderTarget(W,H,{depthBuffer:false,generateMipmaps:false})
  const camera=new T.PerspectiveCamera(10,W/H,.6,430),look=new T.Vector3(),seed=uniform(0)
  // All but black and white, brightest in the middle where the flash points, and grainy.
  const develop=new T.MeshBasicNodeMaterial({depthTest:false,depthWrite:false})
  const film=texture(new T.Texture()),seen=film.rgb,grey=seen.dot(vec3(.3,.59,.11)),grain=hash(screenCoordinate.x.add(screenCoordinate.y.mul(W)).add(seed)).sub(.5)
  const lit=mix(vec3(grey),seen,.07).mul(mix(1.15,.8,daylight)).mul(float(1.25).sub(length(uv().sub(.5)).mul(.9)))
  develop.fragmentNode=vec4(lit.mul(-1).exp().oneMinus().sub(.012).max(0).pow(1/2).add(grain.mul(.11)).clamp(0,1),1)
  const quad=new T.QuadMesh(develop)
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d',{willReadFrequently:true})!
  canvas.width=W;canvas.height=H+STRIP

  function expose(post:SpeedCamera,flash:T.PointLight,{pos,angle,ride:{box}}:Pick<Vehicle,'pos'|'angle'|'ride'>){
    camera.position.copy(lens(post))
    // Less than the flash one sees, which would burn the driver's face out.
    flash.position.copy(camera.position);flash.distance=70;flash.intensity=1300
    // At the windscreen, in a frame that just holds the front, or at the rear window of one that drives away.
    const u=Math.sin(angle),w=-Math.cos(angle),end=u*(camera.position.x-pos.x)+w*(camera.position.z-pos.z)>0?box.nose*.45:-box.tail*.45
    look.set(pos.x+u*end,pos.y+box.tall*.56,pos.z+w*end)
    camera.lookAt(look)
    const wide=Math.max(box.w*2.85,box.tall*1.95)
    camera.fov=2*Math.atan(wide*H/W/2/camera.position.distanceTo(look))*180/Math.PI
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    seed.value=Math.random()*1e5
    // The shadows are those of the frame before.
    const {autoUpdate}=sun.shadow
    sun.shadow.autoUpdate=false
    film.value=drawn(camera,W,H)
    renderer.setRenderTarget(paper);quad.render(renderer)
    renderer.setRenderTarget(null)
    sun.shadow.autoUpdate=autoUpdate
    return renderer.readRenderTargetPixelsAsync(paper,0,0,W,H)
  }
  function write(speed:number,at:Date,{limit=LIMIT,street}:SpeedCamera){
    const line=(text:string,x:number,y:number,size:number)=>{c.font=`700 ${size}px ui-monospace,Menlo,Consolas,monospace`;c.fillText(text,x,y)}
    c.fillStyle='#0b0c0d';c.fillRect(0,H,W,STRIP)
    c.fillStyle='#e9ebe6';c.textAlign='left'
    line(speed+' km/h',16,H+53,46)
    line(t('limit',limit),272,H+32,22);line(street??t('highway'),272,H+60,22)
    c.textAlign='right'
    line([at.getDate(),at.getMonth()+1,at.getFullYear()].join('.'),W-16,H+32,22);line(t(time),W-16,H+60,22)
  }
  return {
    // A first one that nobody sees, so that the first flash finds everything ready.
    warm:(post:SpeedCamera,flash:T.PointLight,v:Vehicle)=>void expose(post,flash,v).catch(()=>{}),
    async take(post:SpeedCamera,flash:T.PointLight,v:Vehicle,phone?:(held:boolean)=>void){
      const at=new Date(),speed=Math.round(Math.abs(v.speed)*3.6)
      phone?.(true)
      const shot=expose(post,flash,v)
      phone?.(false)
      const pixels=await shot
      c.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer),W,H),0,0)
      write(speed,at,post)
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.85))
      if(!blob)throw Error('No picture')
      return {at:+at,blob}
    },
  }
}
