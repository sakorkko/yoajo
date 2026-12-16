import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {BufferGeometry,Material,Mesh} from 'three/webgpu'

// Sculta props built by `pnpm models` from models/*.sculta. Each model becomes one merged
// geometry per material, so the scenery can instance it like its hand-built parts.
async function load(name:string){
  const {scene}=await new GLTFLoader().loadAsync(`./models/${name}.glb`)
  const parts=new Map<Material,BufferGeometry[]>()
  scene.updateMatrixWorld()
  scene.traverse(object=>{
    const mesh=object as Mesh<BufferGeometry,Material>
    if(!mesh.isMesh)return
    if(!parts.has(mesh.material))parts.set(mesh.material,[])
    parts.get(mesh.material)!.push(mesh.geometry.applyMatrix4(mesh.matrixWorld))
  })
  return [...parts].map(([material,geometries])=>({material,geometry:mergeGeometries(geometries)}))
}

export const [parkedCar,bench,litterBin]=await Promise.all(['parked-car','bench','litter-bin'].map(load))
// The player car keeps its node tree so car.ts can find and turn the wheel groups.
export const {scene:r32}=await new GLTFLoader().loadAsync('./models/r32.glb')
