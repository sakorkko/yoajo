import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {BufferGeometry,Float32BufferAttribute,FrontSide,Matrix4,Mesh,MeshStandardNodeMaterial,type BufferAttribute,type InterleavedBufferAttribute,type Material,MeshStandardMaterial,type MeshPhysicalMaterial,type Object3D} from 'three/webgpu'
import {attribute,mix,step,vec3} from 'three/tsl'
import {landmarkModels} from './landmarks.js'
import {done,download,preloadTextures} from './loading.js'
import type {CarName as ParkedCar} from './rides.js'
import {frost,upturned} from './season.js'
import {damp,dim} from './wetness.js'

preloadTextures()
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
function glb(name:string){
  const url=`./models/${name}.glb`
  // One file lost on the way would leave the loading screen up for good, so a failed one is asked for twice more.
  const get=(tries:number):Promise<GLTF>=>loader.loadAsync(url,download(url)).catch(async error=>{
    if(!tries)throw error
    await new Promise(resolve=>setTimeout(resolve,1000))
    return get(tries-1)
  })
  return get(2).finally(()=>done(url))
}

// One shared material for opaque solid-colour Sculta parts, with colour, roughness/metalness
// and emissive baked per vertex so every building shares a single WebGPU render pipeline.
export const scultaMaterial=new MeshStandardNodeMaterial({vertexColors:true})
const pbrAttr=attribute<'vec2'>('pbr','vec2')
scultaMaterial.roughnessNode=pbrAttr.x
scultaMaterial.metalnessNode=pbrAttr.y
scultaMaterial.emissiveNode=attribute<'vec3'>('glow','vec3')
// Snow settles on everything but the player's rides, which take a copy made before it does.
export const rideMaterial=scultaMaterial.clone()
// Nor on the vehicles' windows, the only parts this smooth.
frost(scultaMaterial,upturned.mul(step(.1,pbrAttr.x)))
// Rain darkens roofs and other flat tops and makes them shine.
scultaMaterial.colorNode=vec3(mix(1,dim,upturned))
scultaMaterial.roughnessNode=mix(pbrAttr.x,pbrAttr.x.min(.4),damp.mul(upturned))

/** The windows one sees through: those of the town's cars, and of the rides that have solid, dark `glass` until someone drives them. */
export const clear=new MeshStandardMaterial({name:'clear',color:0x090c0f,metalness:.3,roughness:.08,transparent:true,opacity:.42,depthWrite:false})

const keepNames=new Set(['paint','crane','onion','beacon','inox','bathwater','slabs','flames','headglow','tailglow','driver','dry_hay','wiper'])
const noKeep=new Set<string>()
function canBake(m:Material,keep:Set<string>):m is MeshStandardMaterial{
  const s=m as MeshStandardMaterial
  return s.isMeshStandardMaterial&&!(s as MeshPhysicalMaterial).isMeshPhysicalMaterial&&!keep.has(s.name)&&!s.transparent&&s.opacity===1&&s.side===FrontSide&&!s.map&&!s.normalMap&&!s.emissiveMap&&!s.roughnessMap&&!s.metalnessMap
}

function isIdentity(m:Matrix4){
  const e=m.elements
  return e[0]===1&&e[1]===0&&e[2]===0&&e[3]===0&&e[4]===0&&e[5]===1&&e[6]===0&&e[7]===0&&e[8]===0&&e[9]===0&&e[10]===1&&e[11]===0&&e[12]===0&&e[13]===0&&e[14]===0&&e[15]===1
}

function copyVec3(a:BufferAttribute|InterleavedBufferAttribute){
  const n=a.count,f=new Float32Array(n*3)
  const inter='isInterleavedBufferAttribute' in a&&a.isInterleavedBufferAttribute
  const arr=inter?a.data.array:a.array
  const stride=inter?a.data.stride:a.itemSize
  const off=inter?a.offset:0
  if(!a.normalized){
    if(arr instanceof Float32Array&&stride===3&&off===0){f.set(arr.subarray(0,n*3));return f}
    for(let i=0,s=off,d=0;i<n;i++,s+=stride,d+=3){f[d]=arr[s];f[d+1]=arr[s+1];f[d+2]=arr[s+2]}
  }else if(arr instanceof Int16Array){
    for(let i=0,s=off,d=0;i<n;i++,s+=stride,d+=3){
      f[d]=Math.max(arr[s]/32767,-1);f[d+1]=Math.max(arr[s+1]/32767,-1);f[d+2]=Math.max(arr[s+2]/32767,-1)
    }
  }else if(arr instanceof Uint16Array){
    for(let i=0,s=off,d=0;i<n;i++,s+=stride,d+=3){
      f[d]=arr[s]/65535;f[d+1]=arr[s+1]/65535;f[d+2]=arr[s+2]/65535
    }
  }else if(arr instanceof Int8Array){
    for(let i=0,s=off,d=0;i<n;i++,s+=stride,d+=3){
      f[d]=Math.max(arr[s]/127,-1);f[d+1]=Math.max(arr[s+1]/127,-1);f[d+2]=Math.max(arr[s+2]/127,-1)
    }
  }else if(arr instanceof Uint8Array){
    for(let i=0,s=off,d=0;i<n;i++,s+=stride,d+=3){
      f[d]=arr[s]/255;f[d+1]=arr[s+1]/255;f[d+2]=arr[s+2]/255
    }
  }else{
    for(let i=0,d=0;i<n;i++,d+=3){f[d]=a.getX(i);f[d+1]=a.getY(i);f[d+2]=a.getZ(i)}
  }
  return f
}

function unpack(src:BufferGeometry,matrix:Matrix4,pbr?:MeshStandardMaterial){
  const g=new BufferGeometry()
  for(const key of ['position','normal'] as const){
    const a=src.getAttribute(key)
    if(a)g.setAttribute(key,new Float32BufferAttribute(copyVec3(a),3))
  }
  if(src.index)g.setIndex(src.index.clone())
  if(!isIdentity(matrix)){
    g.applyMatrix4(matrix)
    if(matrix.determinant()<0){
      const idx=g.index
      if(idx)for(let i=0;i<idx.count;i+=3){const b=idx.getX(i+1);idx.setX(i+1,idx.getX(i+2));idx.setX(i+2,b)}
      else{
        const pos=g.attributes.position,n=g.attributes.normal
        for(let i=0;i<pos.count;i+=3){
          for(const a of [pos,n])if(a){
            const bx=a.getX(i+1),by=a.getY(i+1),bz=a.getZ(i+1)
            a.setXYZ(i+1,a.getX(i+2),a.getY(i+2),a.getZ(i+2));a.setXYZ(i+2,bx,by,bz)
          }
        }
      }
    }
  }
  if(!g.attributes.normal)g.computeVertexNormals()
  if(pbr){
    const n=g.attributes.position.count
    const col=new Float32Array(n*3),rm=new Float32Array(n*2),em=new Float32Array(n*3)
    const {r,g:gg,b}=pbr.color,{roughness,metalness,emissiveIntensity:ei}=pbr
    const er=pbr.emissive.r*ei,eg=pbr.emissive.g*ei,eb=pbr.emissive.b*ei
    for(let i=0,j=0,k=0;i<n;i++,j+=3,k+=2){
      col[j]=r;col[j+1]=gg;col[j+2]=b
      rm[k]=roughness;rm[k+1]=metalness
      em[j]=er;em[j+1]=eg;em[j+2]=eb
    }
    g.setAttribute('color',new Float32BufferAttribute(col,3))
    g.setAttribute('pbr',new Float32BufferAttribute(rm,2))
    g.setAttribute('glow',new Float32BufferAttribute(em,3))
  }
  return g
}

function mergeList(geometries:BufferGeometry[]){
  if(geometries.length===1)return geometries[0]
  const mixed=geometries.some(g=>!g.index)&&geometries.some(g=>g.index)
  return mergeGeometries(mixed?geometries.map(g=>g.index?g.toNonIndexed():g):geometries)
}

// Collapse a vehicle node tree into one merged mesh per material, keeping skipped children (wheels) intact.
export function batchTree(root:Object3D,swaps:Record<string,Material>,skip:Set<Object3D>=new Set()){
  root.updateMatrixWorld(true)
  const inv=root.matrixWorld.clone().invert(),rel=new Matrix4()
  const parts=new Map<Material,BufferGeometry[]>()
  const walk=(node:Object3D)=>{
    for(const child of node.children){
      if(skip.has(child))continue
      const mesh=child as Mesh<BufferGeometry,Material>
      if(mesh.isMesh){
        rel.multiplyMatrices(inv,mesh.matrixWorld)
        const swapped=swaps[mesh.material.name]
        const bake=!swapped&&canBake(mesh.material,noKeep)
        const target=swapped??(bake?rideMaterial:mesh.material)
        let list=parts.get(target)
        if(!list)parts.set(target,list=[])
        list.push(unpack(mesh.geometry,rel,bake?mesh.material as MeshStandardMaterial:undefined))
      }
      walk(child)
    }
  }
  walk(root)
  for(const child of [...root.children])if(!skip.has(child))root.remove(child)
  for(const [material,geometries] of parts){
    const mesh=new Mesh(mergeList(geometries),material)
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
  }
}

// A copy in another colour of the white `paint` that a vehicle parked in the town has.
export function tinted(root:Object3D,color:number){
  let paint!:MeshStandardMaterial
  root.traverse(o=>{const m=(o as Mesh<BufferGeometry,MeshStandardMaterial>).material;if(m?.name==='paint')paint=m})
  paint=paint.clone()
  paint.color.set(color)
  return paint
}

// Sculta props built by `pnpm models` from models/*.sculta. Opaque solid-colour parts bake into the
// shared vertex-attribute material; special named or transparent materials keep their own entry.
export async function load(name:string){
  const {scene}=await glb(name)
  const parts=new Map<Material,BufferGeometry[]>()
  scene.updateMatrixWorld()
  scene.traverse(object=>{
    const mesh=object as Mesh<BufferGeometry,Material>
    if(!mesh.isMesh)return
    const bake=canBake(mesh.material,keepNames)
    const target=bake?scultaMaterial:mesh.material.name==='glass'&&mesh.material.transparent?clear:mesh.material
    let list=parts.get(target)
    if(!list)parts.set(target,list=[])
    list.push(unpack(mesh.geometry,mesh.matrixWorld,bake?mesh.material as MeshStandardMaterial:undefined))
  })
  return [...parts].map(([material,geometries])=>({material,geometry:mergeList(geometries)}))
}

// Player vehicles keep their node trees so car.ts/skidoo.ts can pivot and steer their parts.
// Only the starting vehicle is fetched at startup; the rest load lazily on first switch.
export type CarName='r32'|'w124'|'felicia'|'skidoo'|'lynx'|'tractor'|'parked-snowmobile'|ParkedCar
const carCache=new Map<CarName,Promise<Object3D>>()
let riderTemplate:Object3D|undefined
export function loadCar(name:CarName):Promise<Object3D>{
  let p=carCache.get(name)
  if(!p){
    p=(async()=>{
      const scene=(await glb(name)).scene
      if(name==='skidoo')riderTemplate=scene.getObjectByName('rider')!.clone()
      if(name==='lynx'||name==='parked-snowmobile'){
        await loadCar('skidoo')
        scene.add(riderTemplate!.clone())
      }
      return scene
    })()
    carCache.set(name,p)
    // A failed download may be retried.
    p.catch(()=>carCache.delete(name))
  }
  return p
}
const savedRide=localStorage.getItem('yoajo.ride')||'coupe'
const startCar:CarName|undefined=savedRide==='coupe'?'r32':savedRide==='w124'?'w124':savedRide==='felicia'?'felicia':savedRide==='skidoo'?'skidoo':savedRide==='lynx'?'lynx':savedRide==='tractor'?'tractor':undefined
if(startCar)void loadCar(startCar)
const props=[
  'parked-car',
  'car-estate',
  'car-saloon',
  'car-suv',
  'car-van',
  'car-pickup',
  'snowplough',
  'timber-lorry',
  'timber-trailer',
  'bench',
  'litter-bin',
  'ornament',
  'kmarket-lot',
  'radiomasto',
  'venesatama',
  'venesatama-boats',
  'parked-snowmobile',
  'trailer',
  'kick-sled',
  'snow-shovel',
  'firewood-rack',
  'wheelie-bin',
  'reindeer',
  'palju',
  'tractor',
  'bale-stack',
  'bale',
  'silage-clamp',
  'slurry-tanker',
  'farm-trailer',
  'woodpile',
  'maitolaituri',
  'picnic-table',
  'rowing-boat',
  'culvert',
  'bus-shelter-red',
  'joulupukki',
  'lahja',
  'pilkki',
  'hauki',
  'ufo',
  'kemijoen-hirvio',
  'tonttu',
  'speed-camera',
  'police-van',
] as const
const names=[...props,...landmarkModels]
/** Every model but the player's rides, by the name of its models/*.sculta. */
export const models=Object.fromEntries(await Promise.all(names.map(async name=>[name,await load(name)]))) as Record<typeof names[number],Awaited<ReturnType<typeof load>>>
if(startCar)await loadCar(startCar)
