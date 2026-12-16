import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Sculta props built by `pnpm models` from models/*.sculta. Each model becomes one merged
// geometry per material, so the scenery can instance it like its hand-built parts.
async function load(name){
  const {scene}=await new GLTFLoader().loadAsync(`./models/${name}.glb`)
  const parts=new Map()
  scene.updateMatrixWorld()
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return
    if(!parts.has(mesh.material))parts.set(mesh.material,[])
    parts.get(mesh.material).push(mesh.geometry.applyMatrix4(mesh.matrixWorld))
  })
  return [...parts].map(([material,geometries])=>({material,geometry:mergeGeometries(geometries)}))
}

export const [parkedCar,bench,litterBin]=await Promise.all(['parked-car','bench','litter-bin'].map(load))
