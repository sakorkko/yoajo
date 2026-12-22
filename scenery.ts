import {altitude} from './elevation.js'
import * as T from 'three/webgpu'
import {paint,point,heading} from './stage.js'
import type {Solid} from './collide.js'
import type {models as loaded} from './models.js'
import type * as driving from './driving.js'

// The parked cars' models, with their widths and lengths.
const fleet=[['parked-car',1.74,4.16],['car-estate',1.86,4.82],['car-saloon',1.76,4.64],['car-suv',1.84,4.58],['car-van',1.9,4.9],['car-pickup',1.86,5.4]] as const
const paints=[0xe6e8ea,0xc1c6cb,0x858d95,0x22262c,0x263c57,0x8e2b2b,0x384b40,0x495562,0xd3d7db,0x5a3032]
const vanPaints=[0xe8eaec,0xd0d4d8,0x8c939a,0x2b3644,0x23272d]
type Car={model:typeof fleet[number][0],angle:number,scale:number,paint:number,solid:Solid}
/** A painted parking bay and the car standing in it, if any. */
export type Bay={x:number,z:number,angle:number,section:number,car?:Car}
/** Park cars in rows at the markets, pharmacy, municipal hall and parish centre, off the roads that `nearest` knows. */
export function parkCars(nearest:typeof driving.nearest){
  const bays:Bay[]=[]
  let seed=1895
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(const [x0,z0,bearing,count,distance] of [
    [1220,-812,-.12,12,140],[1226,-836,-.12,10,140],
    [1185,-618,-.15,8,340],[1175,-558,-.08,11,410],
    [1166.5,-442.8,-.133,9,498],[1167.2,-448.6,-.133,9,498],
    [1136,-467,-1.57,9,500],[1129,-394,-1.57,5,565],
    [1101,-320,.05,9,650],[1143,-190,-.49,10,764],[908,-27,.46,9,1180],
  ]){
    for(let i=0;i<count;i++){
      const x=x0+i*2.88*Math.cos(bearing),z=z0-i*2.88*Math.sin(bearing)
      const bay:Bay={x,z,angle:-bearing,section:Math.floor(distance/240)}
      bays.push(bay)
      if(random()<.36||nearest(x,z).distance<5.4)continue
      const angle=bay.angle+(random()>.5?Math.PI:0)
      const [model,width,length]=fleet[Math.floor(random()*fleet.length)]
      const scale=.97+random()*.06,palette=model==='car-van'?vanPaints:paints
      bay.car={model,angle,scale,paint:palette[Math.floor(random()*palette.length)],solid:[x,z,width*scale,length*scale,angle,true]}
    }
  }
  return bays
}

export function scenery(scene:T.Scene,models:typeof loaded,bays:Bay[]){
  const box=new T.BoxGeometry()
  const batches=new Map<number,Map<T.BufferGeometry,[T.Matrix4,number][]>>(), dummy=new T.Object3D(), up=new T.Vector3(0,1,0)
  const tint=new T.Color()
  const structure=new T.MeshStandardMaterial({roughness:.72})
  const steel=0x7d8a93
  let origin:T.Vector3,angle:number,section:number,scale=1
  function at(s:number,o:number){
    origin=point(s,o);angle=heading(s);section=Math.floor(s/240);scale=1
  }
  function record(geometry:T.BufferGeometry,color:number){
    dummy.position.multiplyScalar(scale).applyAxisAngle(up,-angle).add(origin)
    dummy.scale.multiplyScalar(scale);dummy.updateMatrix()
    if(!batches.has(section))batches.set(section,new Map())
    const batch=batches.get(section)!
    if(!batch.has(geometry))batch.set(geometry,[])
    batch.get(geometry)!.push([dummy.matrix.clone(),color])
  }
  function part(geometry:T.BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number,color:number,roll=0,tilt=0){
    dummy.position.set(x,y,z);dummy.rotation.set(tilt,-angle,roll,'YXZ')
    dummy.scale.set(w,h,d);record(geometry,color)
  }
  const block=(...args:Parameters<typeof part> extends [unknown,...infer A]?A:never)=>part(box,...args)
  function sign(x:number,y:number,z:number,w:number,h:number,map:T.Texture,rot=0){
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,side:T.DoubleSide}))
    m.position.set(x,y,z).applyAxisAngle(up,-angle).add(origin)
    m.rotation.y=rot-angle;scene.add(m)
  }
  const modelMaterial=new Map(fleet.flatMap(([name])=>models[name].map(p=>[p.geometry,p.material])))
  for(const bay of bays){
    origin=new T.Vector3(bay.x,altitude(bay.x,bay.z)-.695,bay.z)
    ;({angle,section}=bay);scale=1
    block(-1.39,.012,0,.074,.016,4.92,0xbdbcb6)
    if(!bay.car)continue
    ;({angle,scale}=bay.car)
    // Parked, the lamps are off: only traffic draws the lit lenses.
    for(const {geometry,material} of models[bay.car.model])if(!material.name.endsWith('glow'))part(geometry,0,0,0,1,1,1,material.name==='paint'?bay.car.paint:0xffffff)
  }
  // The pharmacy pylon stands behind Keskustie's east footway.
  at(315,-11)
  block(0,2.1,0,.24,4.2,.26,steel)
  block(0,4.3,0,3.8,1.18,.24,0x29394d)
  sign(0,4.3,.13,3.8,1.18,paint(768,240,(c,w,h)=>{
    c.fillStyle='#168354';c.fillRect(0,0,w,h)
    c.fillStyle='white';c.font='800 150px Barlow';c.textAlign='center'
    c.fillText('APTEEKKI',w/2,170,w-50)
  }))
  for(const batch of batches.values())for(const [geometry,instances] of batch){
    const mesh=new T.InstancedMesh(geometry,modelMaterial.get(geometry)??structure,instances.length)
    instances.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint.setHex(color))
    })
    // A parked car's painted body throws its whole shadow; the detail inside and under it would only cost.
    const material=modelMaterial.get(geometry)
    mesh.castShadow=!material||material.name==='paint';mesh.receiveShadow=true;scene.add(mesh)
  }
}
