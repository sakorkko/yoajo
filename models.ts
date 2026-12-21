import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {BufferGeometry,Float32BufferAttribute,FrontSide,Matrix4,Mesh,MeshStandardNodeMaterial,type Material,type MeshPhysicalMaterial,type MeshStandardMaterial,type Object3D} from 'three/webgpu'
import {attribute} from 'three/tsl'
import {done,download,preloadTextures} from './loading.js'
import {frost} from './season.js'

preloadTextures()
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
function glb(name:string){
  const url=`./models/${name}.glb`
  return loader.loadAsync(url,download(url)).finally(()=>done(url))
}

// One shared material for opaque solid-colour Sculta parts, with colour, roughness/metalness
// and emissive baked per vertex so every building shares a single WebGPU render pipeline.
export const scultaMaterial=new MeshStandardNodeMaterial({vertexColors:true})
const pbrAttr=attribute<'vec2'>('pbr','vec2')
scultaMaterial.roughnessNode=pbrAttr.x
scultaMaterial.metalnessNode=pbrAttr.y
scultaMaterial.emissiveNode=attribute<'vec3'>('glow','vec3')
// Snow settles on everything but the player's rides, which take a copy made before it does.
const rideMaterial=scultaMaterial.clone()
frost(scultaMaterial)

const keepNames=new Set(['paint','crane','onion'])
const noKeep=new Set<string>()
function canBake(m:Material,keep:Set<string>):m is MeshStandardMaterial{
  const s=m as MeshStandardMaterial
  return s.isMeshStandardMaterial&&!(s as MeshPhysicalMaterial).isMeshPhysicalMaterial&&!keep.has(s.name)&&!s.transparent&&s.opacity===1&&s.side===FrontSide&&!s.map&&!s.normalMap&&!s.emissiveMap&&!s.roughnessMap&&!s.metalnessMap
}

function unpack(src:BufferGeometry,matrix:Matrix4,pbr?:MeshStandardMaterial){
  const g=new BufferGeometry()
  for(const key of ['position','normal'] as const){
    const a=src.getAttribute(key)
    if(!a)continue
    if(!a.normalized&&a.array instanceof Float32Array)g.setAttribute(key,new Float32BufferAttribute(a.array.slice(),3))
    else{
      const f=new Float32Array(a.count*3)
      for(let i=0;i<a.count;i++){f[i*3]=a.getX(i);f[i*3+1]=a.getY(i);f[i*3+2]=a.getZ(i)}
      g.setAttribute(key,new Float32BufferAttribute(f,3))
    }
  }
  if(src.index)g.setIndex(src.index.clone())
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
  if(!g.attributes.normal)g.computeVertexNormals()
  if(pbr){
    const n=g.attributes.position.count
    const col=new Float32Array(n*3),rm=new Float32Array(n*2),em=new Float32Array(n*3)
    const {r,g:gg,b}=pbr.color,{roughness,metalness,emissiveIntensity:ei}=pbr
    const er=pbr.emissive.r*ei,eg=pbr.emissive.g*ei,eb=pbr.emissive.b*ei
    for(let i=0;i<n;i++){
      col[i*3]=r;col[i*3+1]=gg;col[i*3+2]=b
      rm[i*2]=roughness;rm[i*2+1]=metalness
      em[i*3]=er;em[i*3+1]=eg;em[i*3+2]=eb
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

// Sculta props built by `pnpm models` from models/*.sculta. Opaque solid-colour parts bake into the
// shared vertex-attribute material; special named or transparent materials keep their own entry.
async function load(name:string){
  const {scene}=await glb(name)
  const parts=new Map<Material,BufferGeometry[]>()
  scene.updateMatrixWorld()
  scene.traverse(object=>{
    const mesh=object as Mesh<BufferGeometry,Material>
    if(!mesh.isMesh)return
    const bake=canBake(mesh.material,keepNames)
    const target=bake?scultaMaterial:mesh.material
    let list=parts.get(target)
    if(!list)parts.set(target,list=[])
    list.push(unpack(mesh.geometry,mesh.matrixWorld,bake?mesh.material as MeshStandardMaterial:undefined))
  })
  return [...parts].map(([material,geometries])=>({material,geometry:mergeList(geometries)}))
}

// The player cars keep their node trees so car.ts can find and turn the wheel groups. They are the
// largest files, so their downloads start first rather than after every prop has loaded.
const playerCars=Promise.all(['r32','w124','skidoo','lynx'].map(async name=>(await glb(name)).scene))
export const [parkedCar,carEstate,carSaloon,carSuv,carVan,carPickup,bench,litterBin,kmarket,sale,bank,pharmacy,townhall,liikekeskus,tervolansahko,pikkupeikko,healthcentre,toimintakeskus,ornament,metsatalo,seurantalo,kirppis,jokikullero,school,rivitalot,rivitaloEtela,rivitaloKeski,rivitaloPiha,lukio,paloasema,rivitalotLukiontie,rivitaloHakalantie,rivitaloHakalantieLansi,punamokki,valkotalo,rivitaloAhontieKeltainen,rivitaloAhontieTiili,paivakodintie6,paivakodintie4a,paivakodintie4b,paivakodintieEast,rivitaloAhontieValkoinen,rivitaloKolhikontie,vanhaKauppa,lampolaitos,venesatama,seo,kurkiareena,paivakotiShed,kmarketLot,radiomasto,venesatamaBoats,parkedSnowmobile,trailer,kickSled,snowShovel,firewoodRack,wheelieBin,snowPile,busShelter,navettaPaloasemantie,paivakodintieAnnex]=await Promise.all(['parked-car','car-estate','car-saloon','car-suv','car-van','car-pickup','bench','litter-bin','kmarket','sale','bank','pharmacy','townhall','liikekeskus','tervolansahko','pikkupeikko','healthcentre','toimintakeskus','ornament','metsatalo','seurantalo','kirppis','jokikullero','school','rivitalot','rivitalo-etela','rivitalo-keski','rivitalo-piha','lukio','paloasema','rivitalot-lukiontie','rivitalo-hakalantie','rivitalo-hakalantie-lansi','punamokki','valkotalo','rivitalo-ahontie-keltainen','rivitalo-ahontie-tiili','paivakodintie6','paivakodintie4a','paivakodintie4b','paivakodintie-east','rivitalo-ahontie-valkoinen','rivitalo-kolhikontie','vanha-kauppa','lampolaitos','venesatama','seo','kurkiareena','paivakoti-shed','kmarket-lot','radiomasto','venesatama-boats','parked-snowmobile','trailer','kick-sled','snow-shovel','firewood-rack','wheelie-bin','snow-pile','bus-shelter','navetta-paloasemantie','paivakodintie-annex'].map(load))
const [r32,w124,skidoo,lynx]=await playerCars
lynx.add(skidoo.getObjectByName('rider')!.clone())
export const cars={r32,w124,skidoo,lynx}
