import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {Float32BufferAttribute,type BufferGeometry,type Material,type Mesh} from 'three/webgpu'
import {download} from './loading.js'

const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
function glb(name:string){
  const url=`./models/${name}.glb`
  return loader.loadAsync(url,download(url))
}

// Sculta props built by `pnpm models` from models/*.sculta. Each model becomes one merged
// geometry per material, so the scenery can instance it like its hand-built parts.
async function load(name:string){
  const {scene}=await glb(name)
  const parts=new Map<Material,BufferGeometry[]>()
  scene.updateMatrixWorld()
  scene.traverse(object=>{
    const mesh=object as Mesh<BufferGeometry,Material>
    if(!mesh.isMesh)return
    if(!parts.has(mesh.material))parts.set(mesh.material,[])
    // Sculta can reuse one geometry for differently placed and scaled parts; dequantise before world transforms.
    const g=mesh.geometry.clone()
    for(const key of ['position','normal'] as const){
      const a=g.getAttribute(key)
      if(!a||!a.normalized)continue
      const f=new Float32Array(a.count*3)
      for(let i=0;i<a.count;i++){f[i*3]=a.getX(i);f[i*3+1]=a.getY(i);f[i*3+2]=a.getZ(i)}
      g.setAttribute(key,new Float32BufferAttribute(f,3))
    }
    parts.get(mesh.material)!.push(g.applyMatrix4(mesh.matrixWorld))
  })
  return [...parts].map(([material,geometries])=>({material,geometry:geometries.length===1?geometries[0]:mergeGeometries(geometries)}))
}

// The player cars keep their node trees so car.ts can find and turn the wheel groups. They are the
// largest files, so their downloads start first rather than after every prop has loaded.
const playerCars=Promise.all(['r32','w124'].map(async name=>(await glb(name)).scene))
export const [parkedCar,bench,litterBin,kmarket,sale,bank,pharmacy,townhall,liikekeskus,tervolansahko,pikkupeikko,healthcentre,toimintakeskus,ornament,metsatalo,seurantalo,kirppis,jokikullero,school,rivitalot,rivitaloEtela,rivitaloKeski,rivitaloPiha,lukio,paloasema,rivitalotLukiontie,rivitaloHakalantie,rivitaloHakalantieLansi,punamokki,valkotalo,rivitaloAhontieKeltainen,rivitaloAhontieTiili,paivakodintie6,paivakodintie4a,paivakodintie4b,paivakodintieEast,rivitaloAhontieValkoinen,rivitaloKolhikontie,vanhaKauppa,lampolaitos,venesatama,seo,kurkiareena,paivakotiShed,kmarketLot]=await Promise.all(['parked-car','bench','litter-bin','kmarket','sale','bank','pharmacy','townhall','liikekeskus','tervolansahko','pikkupeikko','healthcentre','toimintakeskus','ornament','metsatalo','seurantalo','kirppis','jokikullero','school','rivitalot','rivitalo-etela','rivitalo-keski','rivitalo-piha','lukio','paloasema','rivitalot-lukiontie','rivitalo-hakalantie','rivitalo-hakalantie-lansi','punamokki','valkotalo','rivitalo-ahontie-keltainen','rivitalo-ahontie-tiili','paivakodintie6','paivakodintie4a','paivakodintie4b','paivakodintie-east','rivitalo-ahontie-valkoinen','rivitalo-kolhikontie','vanha-kauppa','lampolaitos','venesatama','seo','kurkiareena','paivakoti-shed','kmarket-lot'].map(load))
const [r32,w124]=await playerCars
export const cars={r32,w124}
