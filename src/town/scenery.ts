import {altitude} from '../map/elevation.js'
import * as T from 'three/webgpu'
import {farmCars} from './farm.js'
import {drop} from '../map/levels.js'
import type {models as loaded} from '../render/models.js'
import type * as driving from '../rides/driving.js'
import {instance,type Spot} from '../rides/parked.js'
import type {CarName} from '../rides/rides.js'
import {frost} from '../weather/season.js'

const fleet=['parked-car','car-estate','car-saloon','car-suv','car-van','car-pickup'] as const satisfies CarName[]
// These stand in one yard only (seitasaari.ts).
const yardCars=['car-model3','car-jimny','car-bora'] as const satisfies CarName[]
const paints=[0xe6e8ea,0xc1c6cb,0x858d95,0x22262c,0x263c57,0x8e2b2b,0x384b40,0x495562,0xd3d7db,0x5a3032]
const vanPaints=[0xe8eaec,0xd0d4d8,0x8c939a,0x2b3644,0x23272d]
/** A parking bay, painted unless `unmarked`, and the car standing in it, if any. */
export type Bay={x:number,z:number,angle:number,section:number,unmarked?:boolean,car?:Spot&{name:CarName}}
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
      const name=fleet[Math.floor(random()*fleet.length)]
      const scale=.97+random()*.06,palette=name==='car-van'?vanPaints:paints
      bay.car={name,x,z,angle,scale,paint:palette[Math.floor(random()*palette.length)],drawn:[]}
    }
  }
  return bays
}

export function scenery(scene:T.Scene,models:typeof loaded,bays:Bay[]){
  const box=new T.BoxGeometry()
  const batches=new Map<number,Map<T.BufferGeometry,[T.Matrix4,number,Spot?][]>>(), dummy=new T.Object3D(), up=new T.Vector3(0,1,0)
  const tint=new T.Color()
  const structure=new T.MeshStandardMaterial({roughness:.72})
  let origin:T.Vector3,angle:number,section:number,scale=1
  function record(geometry:T.BufferGeometry,color:number,car?:Spot){
    dummy.position.multiplyScalar(scale).applyAxisAngle(up,-angle).add(origin)
    dummy.scale.multiplyScalar(scale);dummy.updateMatrix()
    if(!batches.has(section))batches.set(section,new Map())
    const batch=batches.get(section)!
    if(!batch.has(geometry))batch.set(geometry,[])
    batch.get(geometry)!.push([dummy.matrix.clone(),color,car])
  }
  function part(geometry:T.BufferGeometry,x:number,y:number,z:number,w:number,h:number,d:number,color:number,car?:Spot){
    dummy.position.set(x,y,z);dummy.rotation.set(0,-angle,0)
    dummy.scale.set(w,h,d);record(geometry,color,car)
  }
  // The paint is one for all, and unlike that of whatever moves it takes snow. The Tesla is driven daily and has none.
  const coat=models['car-saloon'].find(({material})=>material.name==='paint')!.material.clone()
  frost(coat)
  const modelMaterial=new Map([...fleet,...yardCars].flatMap(name=>models[name].map(p=>[p.geometry,p.material.name==='paint'&&name!=='car-model3'?coat:p.material])))
  // Parked, the lamps are off and nobody sits inside: only traffic draws the lit lenses and the driver.
  function park(car:Spot&{name:CarName}){
    ({angle,scale}=car)
    for(const {geometry,material} of models[car.name])if(!/glow$|^driver$/.test(material.name))part(geometry,0,0,0,1,1,1,material.name==='paint'?car.paint:0xffffff,car)
  }
  for(const bay of bays){
    origin=new T.Vector3(bay.x,altitude(bay.x,bay.z)-.695,bay.z)
    ;({angle,section}=bay);scale=1
    if(!bay.unmarked)part(box,-1.39,.012,0,.074,.016,4.92,0xbdbcb6)
    if(bay.car)park(bay.car)
  }
  for(const [i,car] of farmCars.entries()){
    origin=new T.Vector3(car.x,altitude(car.x,car.z)-drop.paving,car.z)
    section=-1-i
    park(car)
  }
  for(const batch of batches.values())for(const [geometry,instances] of batch){
    const mesh=new T.InstancedMesh(geometry,modelMaterial.get(geometry)??structure,instances.length)
    instances.forEach(([matrix,color,car],i)=>{
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint.setHex(color))
      car?.drawn.push(instance(mesh,i,matrix))
    })
    // A parked car's painted body throws its whole shadow; the detail inside and under it would only cost.
    const material=modelMaterial.get(geometry)
    mesh.castShadow=!material||material.name==='paint';mesh.receiveShadow=true;scene.add(mesh)
  }
}
