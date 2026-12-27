import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {Box3,BufferGeometry,Float32BufferAttribute,FrontSide,Matrix4,Mesh,MeshStandardNodeMaterial,type BufferAttribute,type InterleavedBufferAttribute,type Material,MeshStandardMaterial,type MeshPhysicalMaterial,type Object3D} from 'three/webgpu'
import {attribute,diffuseColor,mix,step,vec3} from 'three/tsl'
import {landmarkModels} from '../town/landmarks.js'
import {done,download,loaded,preloadTextures} from '../loading.js'
import {ownRide} from '../rides/garage.js'
import type {CarName as ParkedCar,GarageName} from '../rides/rides.js'
import type {Packed} from './merge.js'
import {phone,release} from '../page/phone.js'
import {frost,lying,upturned,white} from '../weather/season.js'
import {kindsOf,lay} from './skins.js'
import {glowAt,metalAt,normalAt,roughAt,surfaced} from './walls.js'
import {night,skylight} from '../weather/daytime.js'
import {indoors} from '../weather/weather.js'
import {damp,dim} from '../weather/wetness.js'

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
// The player's rides take a copy made before the rest get surfaces and snow.
export const rideMaterial=scultaMaterial.clone()
// Seen from within, a cabin also has the daylight that its seats and roof hand on to each other.
rideMaterial.emissiveNode=attribute<'vec3'>('glow','vec3').mul(night).add(diffuseColor.rgb.mul(vec3(1.15,1,.82)).mul(skylight.g).mul(indoors).mul(.55))
rideMaterial.userData.fades=true
scultaMaterial.roughnessNode=mix(roughAt,roughAt.min(.4),damp.mul(upturned))
scultaMaterial.metalnessNode=metalAt
scultaMaterial.emissiveNode=glowAt
scultaMaterial.normalNode=normalAt
// Snow settles on all but the vehicles' windows, the only parts this smooth. The surface goes under it here and not into `colorNode`,
// which the shadows would work out too. Rain darkens roofs and other flat tops and makes them shine.
frost(scultaMaterial)
Object.assign(scultaMaterial,{frostNode:mix(surfaced(diffuseColor.rgb).mul(mix(1,dim,upturned)),white,upturned.mul(step(.1,pbrAttr.x)).mul(lying))})

/** The windows one sees through: those of the town's cars, and of the rides that have solid, dark `glass` until someone drives them. */
export const clear=new MeshStandardMaterial({name:'clear',color:0x090c0f,metalness:.3,roughness:.08,transparent:true,opacity:.42,depthWrite:false})

const keepNames=new Set(['paint','crane','onion','beacon','inox','bathwater','slabs','flames','headglow','tailglow','driver','dry_hay','wiper','carton'])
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

// With a `size` of 4, `pbr` and `glow` have room for what `lay` adds.
function unpack(src:BufferGeometry,matrix:Matrix4,pbr?:MeshStandardMaterial,size:3|4=3){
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
    const col=new Float32Array(n*3),wide=size===4?4:2,rm=new Float32Array(n*wide),em=new Float32Array(n*size)
    const {r,g:gg,b}=pbr.color,{roughness,metalness,emissiveIntensity:ei}=pbr
    const er=pbr.emissive.r*ei,eg=pbr.emissive.g*ei,eb=pbr.emissive.b*ei
    for(let i=0,j=0,k=0,l=0;i<n;i++,j+=3,k+=wide,l+=size){
      col[j]=r;col[j+1]=gg;col[j+2]=b
      rm[k]=roughness;rm[k+1]=metalness
      em[l]=er;em[l+1]=eg;em[l+2]=eb
    }
    g.setAttribute('color',new Float32BufferAttribute(col,3))
    g.setAttribute('pbr',new Float32BufferAttribute(rm,wide))
    g.setAttribute('glow',new Float32BufferAttribute(em,size))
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
// With `surfaced` its materials' names say what they are made of (skins.ts).
export async function load(name:string,surfaced=false){
  const parts=new Map<Material,BufferGeometry[]>()
  for(const {material,unpack} of await pieces(name,surfaced)){
    const list=parts.get(material)
    if(list)list.push(unpack());else parts.set(material,[unpack()])
  }
  return [...parts].map(([material,geometries])=>{
    const geometry=mergeList(geometries)
    if(geometries.length>1)for(const {index,attributes} of geometries)for(const a of [index,...Object.values(attributes)])if(a)release(a.array)
    return {material,geometry}
  })
}
/** The same for a building, whose surfaced part stays packed on a phone. */
async function loadBuilding(name:string){
  const parts:{material:Material,geometry:BufferGeometry}[]=[],rest:(()=>BufferGeometry)[]=[],box=new Box3()
  for(const {material,unpack,bounds} of await pieces(name,true)){
    if(material!==scultaMaterial){parts.push({material,geometry:unpack()});continue}
    rest.push(unpack);box.union(bounds)
  }
  let whole:BufferGeometry|undefined
  const solid:Packed={material:scultaMaterial,box,now:()=>whole??=mergeList(rest.map(unpack=>unpack())),*unpack(){
    if(whole)return [whole]
    const geometries:BufferGeometry[]=[]
    for(const unpack of rest){geometries.push(unpack());yield}
    return geometries
  }}
  if(!phone)solid.now()
  return {parts,solid}
}
// The meshes of a model, each to be unpacked when it is needed.
async function pieces(name:string,surfaced:boolean){
  const {scene}=await glb(name),seed=[...name].reduce((sum,c)=>sum*31+c.charCodeAt(0)&0xffff,7)&31
  const out:{material:Material,bounds:Box3,unpack:()=>BufferGeometry}[]=[]
  scene.updateMatrixWorld()
  const baked=new Map<string,MeshStandardMaterial>()
  scene.traverse(object=>{
    const {isMesh,material}=object as Mesh<BufferGeometry,Material>
    if(surfaced&&isMesh&&canBake(material,keepNames))baked.set(material.name,material)
  })
  const kinds=kindsOf([...baked.keys()],name=>baked.get(name)!.metalness>0,name=>{const {emissive:{r},emissiveIntensity}=baked.get(name)!;return r*emissiveIntensity>.12})
  scene.traverse(object=>{
    const mesh=object as Mesh<BufferGeometry,Material>
    if(!mesh.isMesh)return
    const bake=canBake(mesh.material,keepNames)
    const material=bake?scultaMaterial:mesh.material.name==='glass'&&mesh.material.transparent?clear:mesh.material
    out.push({material,bounds:new Box3().setFromObject(mesh),unpack(){
      const geometry=unpack(mesh.geometry,mesh.matrixWorld,bake?mesh.material as MeshStandardMaterial:undefined,4)
      const kind=kinds.get(mesh.material.name)??'plain'
      if(bake&&kind!=='plain')lay(geometry,kind,seed)
      return geometry
    }})
  })
  return out
}

// Player vehicles keep their node trees so car.ts/skidoo.ts can pivot and steer their parts.
// Only the starting vehicle is fetched at startup; the rest load lazily on first switch.
export type CarName='r32'|'w124'|'felicia'|'skidoo'|'lynx'|'tractor'|'parked-snowmobile'|'police-car'|'cabin'|'bus-cab'|ParkedCar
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
// Whoever drives, in parts (models/driver.mjs) that driver.ts seats and personModel.ts walks. The fourth number of a colour is its roughness, 0 where it shines by itself.
const driver=glb('driver')
// Those that walk the roads (models/animals.mjs), each in one piece, which animalModel.ts moves.
const animals=glb('animals')
const startCar=({coupe:'r32',w124:'w124',felicia:'felicia',skidoo:'skidoo',lynx:'lynx',tractor:'tractor',worksled:'parked-snowmobile'} as Partial<Record<GarageName,CarName>>)[ownRide()]
if(startCar)void loadCar(startCar)
void loadCar('bus-cab')
// These stay as they are: vehicles, and what is towed.
const vehicles=[
  'parked-car',
  'car-estate',
  'car-saloon',
  'car-suv',
  'car-van',
  'car-pickup',
  'car-model3',
  'car-jimny',
  'car-bora',
  'snowplough',
  'timber-lorry',
  'timber-trailer',
  'parked-snowmobile',
  'trailer',
  'trailer-flat',
  'trailer-boat',
  'trailer-wheel',
  'trailer-leg',
  'firewood-load',
  'kick-sled',
  'tractor',
  'slurry-tanker',
  'farm-trailer',
  'farm-wheel',
  'police-van',
  'rowing-boat',
  'venesatama-boats',
] as const
const props=[
  'bench',
  'litter-bin',
  'ornament',
  'kmarket-lot',
  'radiomasto',
  'venesatama',
  'snow-shovel',
  'firewood-rack',
  'wheelie-bin',
  'reindeer',
  'palju',
  'bale-stack',
  'bale',
  'silage-clamp',
  'woodpile',
  'maitolaituri',
  'picnic-table',
  'culvert',
  'bus-shelter-red',
  'joulupukki',
  'lahja',
  'pilkki',
  'hauki',
  'ufo',
  'kemijoen-hirvio',
  'tonttu',
  'laavu-hirsi',
  'laavu-lauta',
  'laavu-lumi',
  'laavu-monttu',
  'tulipaikka-monttu',
  'monttu-laituri',
  'monttu-koppi',
  'monttu-vessa',
  'monttu-vaja',
  'monttu-penkki',
  'tulipaikka',
  'tonttu-onki',
  'tonttu-halko',
  'tonttu-punttis',
  'tonttu-makkara',
  'tonttu-uni',
  'tonttu-takamus',
  'ankka',
  'pipo',
  'disco-lato',
  'speed-camera',
  'mayrakoira',
] as const
const names=[...vehicles,...props],plain=new Set<string>(vehicles)
const all=async<Name extends string,Model>(names:readonly Name[],get:(name:Name)=>Promise<Model>)=>Object.fromEntries(await Promise.all(names.map(async name=>[name,await get(name)]))) as Record<Name,Model>
const [own,buildings]=await Promise.all([all(names,name=>load(name,!plain.has(name))),all(landmarkModels,loadBuilding)])
/** Every model but the player's rides, by the name of its models/*.sculta. */
export const models={...own,...buildings}
if(startCar)await loadCar(startCar)
export type DriverPart='calm'|'caught'|'hair'|'beanie'|'grip'|'hold'|'shirtSleeve'|'coatSleeve'|'shirt'|'coat'|'jeans'|'trousers'|'rest'|'jeansLeg'|'trousersLeg'|'head'|'crop'|'chin'|'tee'|'parka'|'palm'
const {scene:seated}=await driver
seated.updateMatrixWorld()
/** A part of the driver for `rideMaterial`, mirrored for the left if need be. */
export function driverPart(name:DriverPart,left=false){
  const {geometry,matrixWorld}=seated.getObjectByName(name) as Mesh<BufferGeometry>,g=unpack(geometry,left?new Matrix4().makeScale(-1,1,1).multiply(matrixWorld):matrixWorld)
  const from=geometry.attributes.color,n=from.count,color=new Float32Array(n*3),pbr=new Float32Array(n*2),glow=new Float32Array(n*3)
  for(let i=0;i<n;i++){
    const rough=from.getW(i),lit=rough<.05
    for(const [k,v] of [from.getX(i),from.getY(i),from.getZ(i)].entries()){color[i*3+k]=lit?.01:v;glow[i*3+k]=v*(lit?1:.03)}
    pbr[i*2]=lit?.12:rough
  }
  return g.setAttribute('color',new Float32BufferAttribute(color,3)).setAttribute('pbr',new Float32BufferAttribute(pbr,2)).setAttribute('glow',new Float32BufferAttribute(glow,3))
}
const {scene:beasts}=await animals
beasts.updateMatrixWorld()
/** An animal of the roads. The fourth number of its colours says what is what on it. */
export function animalPart(name:'reindeer'|'moose'){
  const {geometry,matrixWorld}=beasts.getObjectByName(name) as Mesh<BufferGeometry>,{color}=geometry.attributes
  return unpack(geometry,matrixWorld).setAttribute('color',new Float32BufferAttribute(Float32Array.from({length:color.count*4},(_,i)=>color.getComponent(i>>2,i&3)),4))
}
await loaded('surveying')
