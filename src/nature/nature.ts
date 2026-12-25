import {broadleaves} from './broadleaves.js'
import {conifers} from './conifers.js'
import {altitude} from '../map/elevation.js'
import {graphics,sight,toward} from '../render/graphics.js'
import {addHedges} from './hedges.js'
import {crowds} from '../secrets/laavut.js'
import {drop} from '../map/levels.js'
import {merged} from '../render/merge.js'
import {autumn,snow} from '../weather/season.js'
import {bounds} from '../render/stage.js'
import {edges,eye,FADE,near,sunny,taken,type Shape} from './treeLook.js'
import {inTreeData,type Tree,type TreeKind} from './trees.js'
import type {Detail,TreeMaker} from './treeShapes.js'
import * as THREE from 'three/webgpu'
import {breathe} from '../page/pace.js'
import {large,release} from '../page/phone.js'

// Plants the trees. Round the camera each is drawn from its shape, finer the nearer it is, and beyond that as a picture of it (treeLook.ts).
// All that is drawn of one material is one mesh, whatever shapes and details are in it: `drawRuns` draws the pieces of it that are wanted.

const {hypot,floor,max,min,PI}=Math,{clamp,lerp}=THREE.MathUtils
/** How far a storm holds a tree's top over, as a part of its height. */
const sway:Record<TreeKind,number>={spruce:.03,pine:.05,birch:.12,leafy:.085,willow:.11,bush:.09,round:.03,rowan:.07}
const details:Detail[]=['fine','plain','rough']
/** How many metres off the last fine, plain and rough trees stand. */
const RANGE={simple:[0,0,70],normal:[12,45,110],finest:[30,85,170]}
/** The side of the squares in which trees are looked for, in metres, the numbers of a tree (treeLook.ts names them), how far off trees cast shadows and how many can be near. */
const CELL=64,WIDE=12,SHADE=80,MOST=4000

function randomSource(seed:number){
  return ()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
}
const own=(x:number,z:number,n=0)=>{const s=Math.sin(x*12.9898+z*78.233+n*37.719)*43758.5453;return s-floor(s)}

// Which of its kind's shapes a tree takes: conifers have their last two for one that stands in the open and for a young one.
export function variant({kind,h,r}:Tree,u:number){
  const many=(kind==='spruce'||kind==='pine'?conifers:broadleaves).variants(kind)
  if(kind!=='spruce'&&kind!=='pine')return floor(u*many)
  return h<6?many-1:r/h>.27||u>.96?many-2:floor(u/.96*(many-2))
}

/** A shape, `count` corners of the index from `first` on, for `n` instances from `from` on. */
type Run={first:number,count:number,from:number,n:number}
type Backend={
  draw(object:{object:THREE.Object3D,pipeline:object,context:object},info:{update(object:THREE.Object3D,count:number,instances:number):void}):void
  get(of:object):{pipeline?:object,error?:boolean,currentPass?:{drawIndexed(count:number,instances:number,first:number,base:number,from:number):void}}
}
const runs=new WeakMap<THREE.Object3D,Run[]>()
/** Has the renderer draw each mesh that is in `runs` by those: many shapes and instances out of the same buffers, for the price of one mesh. */
function drawRuns(renderer:THREE.WebGPURenderer){
  const backend=renderer.backend as unknown as Backend,draw=backend.draw.bind(backend)
  backend.draw=(drawn,info)=>{
    draw(drawn,info)
    const list=runs.get(drawn.object),{pipeline,error}=backend.get(drawn.pipeline)
    if(!list||!pipeline||error)return
    const {currentPass}=backend.get(drawn.context)
    for(const {first,count,from,n} of list){currentPass!.drawIndexed(count,n,first,0,from);info.update(drawn.object,count,n)}
  }
}

/** Shapes one after the other in one geometry, and where each begins in its index. */
function joined(shapes:THREE.BufferGeometry[],names:string[]){
  const still=new THREE.Matrix4()
  let first=0
  const at=shapes.map(({index})=>{const run={first,count:index!.count};first+=run.count;return run})
  return {geometry:merged(shapes.map(geometry=>({geometry,matrix:still})),names),at}
}
const loadPicture=async(name:string)=>{
  const map=await new THREE.TextureLoader().loadAsync(large(name))
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4
  return map
}
/** The barks, one on top of the other in one texture. */
async function layers(names:string[]){
  const w=256,h=512,data=new Uint8Array(w*h*4*names.length),canvas=new OffscreenCanvas(w,h),c=canvas.getContext('2d',{willReadFrequently:true})!
  const images=await Promise.all(names.map(async name=>{const image=new Image();image.src='./'+name;await image.decode();return image}))
  images.forEach((image,i)=>{c.drawImage(image,0,0,w,h);data.set(c.getImageData(0,0,w,h).data,i*w*h*4)})
  const map=new THREE.DataArrayTexture(data,w,h,names.length)
  Object.assign(map,{colorSpace:THREE.SRGBColorSpace,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,magFilter:THREE.LinearFilter,minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:4,needsUpdate:true,onUpdate:()=>release(data)})
  return map
}

/** Every tree as `WIDE` numbers, the ones of each square together: those of the Forest Centre's data and of the strips where they stand, and beyond them invented ones where the aerial shows a wood. */
export function plan(trees:Tree[],wooded:(p:{x:number,z:number})=>boolean,shapeOf:(tree:Tree,u:number)=>number,shapes:Pick<Shape,'tall'|'wide'|'dye'>[]){
  const all=[...trees],random=randomSource(167278505),step=140
  for(let gx=bounds.x;gx<bounds.x+bounds.w;gx+=step)for(let gz=bounds.z;gz<bounds.z+bounds.h;gz+=step){
    if(inTreeData(gx,gz)&&inTreeData(gx+step,gz)&&inTreeData(gx,gz+step)&&inTreeData(gx+step,gz+step))continue
    for(let i=0;i<110;i++){
      const x=gx+random()*step,z=gz+random()*step
      if(inTreeData(x,z)||!wooded({x,z}))continue
      const u=random(),kind=u<.43?'spruce':u<.86?'birch':'pine',h=(9+random()*10)*(kind==='pine'?1.08:1),slim=.82+random()*.38
      random();random()
      if(crowds(x,z,h*.25))continue
      all.push({x,z,h,r:h*{spruce:.223,birch:.233,pine:.227}[kind]*slim,kind})
    }
  }
  const squares=new Map<number,Tree[]>()
  for(const tree of all){
    const key=floor(tree.x/CELL)*4096+floor(tree.z/CELL),list=squares.get(key)
    if(list)list.push(tree);else squares.set(key,[tree])
  }
  const data=new Float32Array(all.length*WIDE)
  let n=0
  const cells=[...squares.values()].map(list=>{
    const from=n,[{x,z}]=list
    for(const tree of list){
      const {x,z,h,r,kind}=tree,u=own(x,z),shape=shapeOf(tree,own(x,z,1)),{tall,wide,dye=0}=shapes[shape],up=h/tall,lean=own(x,z,2)**3*(kind==='birch'||kind==='willow'?.12:.05),way=own(x,z,3)*2*PI
      data.set([x,0,z,u*2*PI, clamp(2*r/wide,up*.65,up*1.65),up,shape,dye+.99*own(x,z,4), sway[kind]*lerp(.8,1.2,own(z,x))/h,lerp(.76,1.1,own(x,z,5)),Math.cos(way)*lean,Math.sin(way)*lean],n++*WIDE)
    }
    return {x:(floor(x/CELL)+.5)*CELL,z:(floor(z/CELL)+.5)*CELL,from,n:list.length,ready:false,ball:new THREE.Sphere()}
  })
  return {data,cells}
}

/** Plants `trees` and a rim of woods round them. Call `update` before each drawing. */
export async function addNature(renderer:THREE.WebGPURenderer,scene:THREE.Scene,trees:Tree[],wooded:(p:{x:number,z:number})=>boolean,sunward:THREE.Vector3){
  const makers:TreeMaker[]=[conifers,broadleaves],barks=[...new Set(makers.flatMap(m=>['spruce','pine','birch','leafy'].flatMap(k=>m.pictures.bark[k as TreeKind]??[])))]
  const [needles,leaves,bark]=await Promise.all([loadPicture(conifers.pictures.sprays),loadPicture(broadleaves.pictures.sprays),layers(barks)]),pictures={needles,leaves,bark}
  // Every shape in its three details, conifers first. `made[shape][detail]`.
  const first={} as Record<TreeKind,number>,shapes:Shape[]=[],bareShapes:Shape[]=[],made:ReturnType<TreeMaker['shape']>[][]=[]
  for(const maker of makers)for(const kind of maker.kinds){
    first[kind]=shapes.length
    for(let v=0;v<maker.variants(kind);v++){
      const all=details.map(detail=>{
        const shape=maker.shape(kind,v,detail),{tone}=shape.wood.attributes,layer=barks.indexOf(maker.pictures.bark[kind]!)
        shape.wood.setAttribute('tone',new THREE.Float32BufferAttribute(Array.from({length:tone.count*2},(_,i)=>i%2?layer:tone.getX(i>>1)),2))
        return shape
      }),[{wood,sprays,bare}]=all,size=maker.size[kind]!
      made.push(all);shapes.push({wood,sprays,needles:maker===conifers,dye:maker.dye?.(kind,v),...size})
      if(bare)bareShapes.push({wood,sprays:bare,needles:false,...size})
      await breathe()
    }
  }
  const firs=conifers.kinds.reduce((n,kind)=>n+conifers.variants(kind),0)
  const {data,cells}=plan(trees,wooded,(tree,u)=>first[tree.kind]+variant(tree,u),shapes)

  await breathe()
  drawRuns(renderer)
  sunny.value=sunward
  const group=new THREE.Group()
  group.name='Tervola woodland';group.matrixAutoUpdate=false
  scene.add(group)
  // The numbers of the trees that are drawn: all of them for the pictures, and for what is near those that are in view, which are gathered anew each frame.
  const numbers=(array:Float32Array)=>new THREE.InstancedInterleavedBuffer(array,WIDE)
  const mesh=(shape:THREE.BufferGeometry,of:THREE.InstancedInterleavedBuffer,material:THREE.Material)=>{
    const geometry=new THREE.InstancedBufferGeometry()
    geometry.attributes={...shape.attributes};geometry.index=shape.index
    ;['root','size','more'].forEach((name,i)=>geometry.setAttribute(name,new THREE.InterleavedBufferAttribute(of,4,i*4)))
    // It draws nothing but its runs.
    geometry.instanceCount=1;geometry.setDrawRange(0,0)
    const made=new THREE.Mesh(geometry,material),list:Run[]=[]
    made.frustumCulled=false;made.matrixAutoUpdate=false
    runs.set(made,list);group.add(made)
    return {mesh:made,list}
  }
  await breathe()
  const look=near(pictures),names=['position','normal','uv','give'],flat=made.flat()
  const parts=[
    {...joined(flat.map(s=>s.wood),[...names,'tone']),...look.wood,skip:0},
    {...joined(flat.slice(0,firs*3).map(s=>s.sprays),[...names,'light']),...look.fir,skip:0},
    {...joined(flat.slice(firs*3).map(s=>s.sprays),[...names,'light']),...look.leafy,skip:firs*3},
    {...joined(flat.slice(firs*3).map(s=>s.bare!),[...names,'light']),...look.twigs,skip:firs*3},
  ]
  await breathe()
  /** The meshes of what is near, and what fills them with trees. */
  function stock(shadow:boolean){
    const array=new Float32Array(MOST*WIDE),buffer=numbers(array),drawn=parts.map(part=>({...mesh(part.geometry,buffer,shadow?part.shade:part.m),part}))
    for(const {mesh} of drawn)if(shadow){mesh.castShadow=true;mesh.layers.set(1)}else mesh.receiveShadow=true
    // Which tree each is and its shape and detail, before they are sorted by those.
    const tree=new Uint32Array(MOST),slot=new Uint16Array(MOST),starts=new Uint32Array(flat.length+1)
    let n=0
    return {
      add(t:number,detail:number){if(n<MOST){tree[n]=t;slot[n]=data[t*WIDE+6]*3+detail;n++}},
      flush(){
        starts.fill(0)
        for(let i=0;i<n;i++)starts[slot[i]+1]++
        for(let s=0;s<flat.length;s++)starts[s+1]+=starts[s]
        for(const {list,part:{at,skip}} of drawn){
          list.length=0
          at.forEach((run,i)=>{const from=starts[i+skip],many=starts[i+skip+1]-from;if(many)list.push({...run,from,n:many})})
        }
        for(let i=n-1;i>=0;i--){
          const to=--starts[slot[i]+1]*WIDE,from=tree[i]*WIDE
          for(let k=0;k<WIDE;k++)array[to+k]=data[from+k]
          array[to+6]=slot[i]%3
        }
        buffer.clearUpdateRanges();buffer.addUpdateRange(0,n*WIDE)
        if(n)buffer.needsUpdate=true
        const cold=Math.max(snow.value,autumn.value)
        drawn.forEach(({mesh,list},i)=>mesh.visible=list.length>0&&(i<2||(i===2?snow.value<1:cold>0)))
        n=0
      },
    }
  }
  const close=stock(false),shade=stock(true),far=numbers(data)
  const pictured=mesh(new THREE.PlaneGeometry(1,1),far,await taken(renderer,[...shapes,...bareShapes],pictures,shapes.length-firs))
  pictured.mesh.renderOrder=1

  const frustum=new THREE.Frustum(),seen=new THREE.Matrix4(),ball=new THREE.Sphere(),at=new THREE.Vector3(),shadeAt=new THREE.Vector3(Infinity,0,0)
  let x=Infinity,z=0,reach=0,here:typeof cells=[],queue:typeof cells=[]
  const away=(c:typeof cells[number])=>hypot(c.x-x,c.z-z)-CELL*.71
  // Finds out how high its ground lies, for which there is no time while loading.
  function settle(cell:typeof cells[number]){
    let low=Infinity,high=-Infinity
    for(let i=cell.from;i<cell.from+cell.n;i++){
      const k=i*WIDE,y=data[k+1]=altitude(data[k],data[k+2])-drop.land-.06,{tall}=shapes[data[k+6]]
      low=min(low,y);high=max(high,y+tall*data[k+5])
    }
    cell.ball.set(new THREE.Vector3(cell.x,(low+high)/2,cell.z),hypot(CELL*.71+4,(high-low)/2))
    cell.ready=true
    far.addUpdateRange(cell.from*WIDE,cell.n*WIDE);far.needsUpdate=true
  }
  let range=RANGE[graphics.trees]
  // Chooses what `camera` sees of the trees around, and in which detail.
  function see(camera:THREE.PerspectiveCamera,shadows=graphics.shadows==='on'){
    range=range.map((d,i)=>toward(d,RANGE[graphics.trees][i],.5))
    const [fine,plain,rough]=range
    edges.value.set(max(fine,.01),max(plain,.02),rough)
    camera.updateMatrixWorld()
    eye.value.copy(at.setFromMatrixPosition(camera.matrixWorld))
    frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem,camera.reversedDepth)
    const moved=shadows&&shadeAt.distanceTo(at)>4
    if(moved)shadeAt.copy(at)
    pictured.list.length=0
    for(const c of here){
      if(!c.ready)continue
      const d=at.distanceTo(c.ball.center),{radius}=c.ball,visible=frustum.intersectsSphere(c.ball)
      if(visible&&d+radius>rough*FADE)pictured.list.push({first:0,count:6,from:c.from,n:c.n})
      if(d-radius>max(rough,moved?SHADE:0))continue
      for(let i=c.from;i<c.from+c.n;i++){
        const k=i*WIDE,x=data[k],y=data[k+1],z=data[k+2],d=hypot(x-at.x,y-at.y,z-at.z),up=data[k+5]*shapes[data[k+6]].tall
        if(moved&&d<SHADE&&up>2.6)shade.add(i,d<fine?1:2)
        if(!visible||d>rough)continue
        ball.center.set(x,y+up/2,z);ball.radius=up*.62+1
        if(!frustum.intersectsSphere(ball))continue
        // Between two details it is drawn in both.
        if(d<fine)close.add(i,0)
        if(d>fine*FADE&&d<plain)close.add(i,1)
        if(d>plain*FADE)close.add(i,2)
      }
    }
    pictured.mesh.visible=pictured.list.length>0
    close.flush()
    if(moved)shade.flush()
  }
  addHedges(group,sunward)
  return {
    /** Has the trees ready that `camera` sees round `middle`, and says whether all are. With a `pace` it takes many frames over a new place, as nearby.ts does. */
    update(middle:THREE.Vector3,camera:THREE.PerspectiveCamera,pace=Infinity){
      if(hypot(middle.x-x,middle.z-z)>25||reach!==1.7*sight()){
        x=middle.x;z=middle.z;reach=1.7*sight()
        here=cells.filter(c=>away(c)<reach+25).sort((a,b)=>away(a)-away(b))
        queue=cells.filter(c=>!c.ready&&away(c)<reach+350).sort((a,b)=>away(a)-away(b))
        shadeAt.x=Infinity
      }
      const t=performance.now()
      let n=0
      while(n<queue.length&&(performance.now()-t<(pace<Infinity?6*pace:1)||pace===Infinity&&away(queue[n])<sight()))settle(queue[n++])
      if(n)queue.splice(0,n)
      see(camera)
      return !queue.length||away(queue[0])>reach
    },
    /** The same trees for another camera, with the shadows as they are. */
    see:(camera:THREE.PerspectiveCamera)=>see(camera,false),
  }
}
