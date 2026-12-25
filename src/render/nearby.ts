import * as T from 'three/webgpu'
import {phone,release} from '../page/phone.js'

/** A piece of the land within `r` of a point, to build when the camera comes near. `build` pauses at each `yield`, every millisecond or so, and returns the piece's meshes, which go in `parent`. */
export type Plot={x:number,z:number,r:number,parent:T.Object3D,build:()=>Generator<void,T.Mesh[]>}
const plots:Plot[]=[],samples:Plot[]=[]
/** Leaves pieces of one kind to be built later, but for the first, which is built at once so that its shaders are ready: it should have all the materials that any of them has. */
export function later([sample,...rest]:Plot[]){if(sample){samples.push(sample);plots.push(...rest)}}

// What only the GPU needs, for as long as the page has it too. All of it together is most of what a phone can spare.
const twice=new Set<T.BufferAttribute>()
/** Says that no script reads a mesh's shape any more, so that its memory is given back once the GPU has it. */
export const drop=({geometry:g}:T.Mesh)=>{for(const a of [g.index,...Object.values(g.attributes)])if(a instanceof T.BufferAttribute)twice.add(a)}

// Has the mesh draw nothing itself but its children. It would still cost a draw with nothing in it.
function handOver(mesh:T.Mesh,children:T.Mesh[]){
  for(const child of children){
    child.castShadow=mesh.castShadow;child.receiveShadow=mesh.receiveShadow;child.renderOrder=mesh.renderOrder
    child.matrixAutoUpdate=false
  }
  mesh.add(...children);mesh.layers.disableAll()
}
const cellOf=(x:number,z:number)=>Math.floor(x/300)*1024+Math.floor(z/300)
// Replaces what a mesh draws with children of at most a 300 m square each, on the same vertices, so the camera can cull them.
function split(mesh:T.Mesh){
  const {geometry}=mesh,{array}=geometry.index!,at=geometry.attributes.position,corner=new T.Vector3()
  const cells=new Map<number,{idx:number[],box:T.Box3}>()
  for(let i=0;i<array.length;i+=3){
    const key=cellOf(at.getX(array[i]),at.getZ(array[i]))
    let cell=cells.get(key)
    if(!cell)cells.set(key,cell={idx:[],box:new T.Box3()})
    for(let k=i;k<i+3;k++){cell.idx.push(array[k]);cell.box.expandByPoint(corner.fromBufferAttribute(at,array[k]))}
  }
  handOver(mesh,[...cells.values()].map(({idx,box})=>{
    const part=new T.BufferGeometry()
    part.attributes=geometry.attributes
    part.setIndex(idx)
    part.boundingBox=box;part.boundingSphere=box.getBoundingSphere(new T.Sphere())
    return new T.Mesh(part,mesh.material)
  }))
}
// The same for instances, which stay where they are for good.
function deal(mesh:T.InstancedMesh){
  const cells=new Map<number,number[]>(),{array}=mesh.instanceMatrix,colors=mesh.instanceColor?.array
  for(let i=0;i<mesh.count;i++){
    const key=cellOf(array[16*i+12],array[16*i+14]),cell=cells.get(key)
    if(cell)cell.push(i);else cells.set(key,[i])
  }
  handOver(mesh,[...cells.values()].map(list=>{
    const part=new T.InstancedMesh(mesh.geometry,mesh.material,list.length)
    list.forEach((i,n)=>part.instanceMatrix.array.set(array.subarray(16*i,16*i+16),16*n))
    if(colors)part.instanceColor=new T.InstancedBufferAttribute(new Float32Array(list.flatMap(i=>[...colors.subarray(3*i,3*i+3)])),3)
    return part
  }))
}
/** Has the scene keep the places of what is seen only. three.js works out those of hidden rides, traffic and people as well, every frame. */
function skipHidden(scene:T.Scene){
  const place=(o:T.Object3D,moved:boolean)=>{
    if(o.matrixAutoUpdate)o.updateMatrix()
    if(o.matrixWorldNeedsUpdate||moved){
      if(o.parent)o.matrixWorld.multiplyMatrices(o.parent.matrixWorld,o.matrix);else o.matrixWorld.copy(o.matrix)
      o.matrixWorldNeedsUpdate=false;moved=true
    }
    for(const child of o.children)if(child.visible)place(child,moved);else if(moved)child.matrixWorldNeedsUpdate=true
  }
  scene.updateMatrixWorld=(force=false)=>place(scene,force)
}

// Takes the still meshes that are in the scene now, and what `later` was given, and returns a function that, given the
// camera's position, keeps only those within `reach` metres attached, however far that is now. The renderer walks every object each frame, so land
// out of sight would cost as much as land in view. `uploaded` says whether the GPU has an attribute. That function says whether all of it is there yet. With a `pace` it takes
// many frames over it, with 1 so many that a picture above it glides on, but no more time when frames are slow, and lays the ground first. Attaching leaves `visible` alone, which the seasons use.
export function nearby(scene:T.Scene,distance:()=>number,uploaded:(attribute:T.BufferAttribute)=>boolean){
  let reach=distance()
  let still:{mesh:T.Mesh,parent:T.Object3D,x:number,z:number,r:number}[]=[]
  // What is built ahead waits on this side, 75 MB of it at 350 m.
  const slack=25,ahead=phone?120:350,large:T.Mesh[]=[],wide:T.InstancedMesh[]=[]
  const sphereOf=(m:T.Mesh)=>{
    const owner=m instanceof T.InstancedMesh?m:m.geometry
    if(!owner.boundingSphere)owner.computeBoundingSphere()
    return owner.boundingSphere!.clone().applyMatrix4(m.matrixWorld)
  }
  scene.traverse(o=>{
    if(!(o instanceof T.Mesh)||!o.frustumCulled||o.children.length||Array.isArray(o.material))return
    if(o instanceof T.InstancedMesh){if(sphereOf(o).radius>600&&!Object.values(o.geometry.attributes).some(a=>a instanceof T.InstancedBufferAttribute))wide.push(o)}
    else if(o.geometry.index&&sphereOf(o).radius>600)large.push(o)
  })
  large.forEach(split);wide.forEach(deal)
  // The squares have it all now.
  for(const {geometry} of large)release(geometry.index!.array)
  for(const {instanceMatrix,instanceColor} of wide)for(const a of [instanceMatrix,instanceColor])if(a)release(a.array)
  scene.updateMatrixWorld(true)
  const keep=(mesh:T.Mesh,parent:T.Object3D)=>{
    const {center,radius}=sphereOf(mesh)
    still.push({mesh,parent,x:center.x,z:center.z,r:radius})
  }
  scene.traverse(o=>{if(o instanceof T.Mesh&&o.frustumCulled&&!o.children.length)keep(o,o.parent!)})
  for(const mesh of large)for(const part of mesh.children)drop(part as T.Mesh)
  const made=new Map<Plot,T.Mesh[]>()
  const finish=(plot:Plot,meshes:T.Mesh[])=>{made.set(plot,meshes);for(const mesh of meshes){
    mesh.matrixAutoUpdate=false;keep(mesh,plot.parent)
    if(!(mesh instanceof T.InstancedMesh))drop(mesh)
  }}
  for(const plot of samples){
    const work=plot.build()
    let step=work.next()
    while(!step.done)step=work.next()
    finish(plot,step.value)
    plot.parent.add(...step.value)
    // Its shaders are what it is there for.
    made.delete(plot)
  }
  // What holds nothing but such meshes goes with the last of them and comes back with the first: `n` says how many it has now. Hundreds of buildings
  // far off would else be walked for every picture.
  const frames=new Map<T.Object3D,{parent:T.Object3D,n:number}>(),known=new Set<T.Object3D>(still.map(s=>s.mesh))
  function frame(o:T.Object3D):boolean{
    // The far level of a LOD is empty.
    const inside=o instanceof T.LOD?o.children.filter(c=>c.children.length||c instanceof T.Mesh):o.children,bare=inside.map(frame).every(Boolean)
    if(known.has(o))return true
    if(!bare||!inside.length||o.matrixAutoUpdate||o instanceof T.Mesh||o instanceof T.Light||o instanceof T.Sprite)return false
    frames.set(o,{parent:o.parent!,n:inside.length})
    return true
  }
  for(const o of scene.children)frame(o)
  const attach=(o:T.Object3D,parent:T.Object3D)=>{
    const f=frames.get(parent)
    if(f&&!f.n++)attach(parent,f.parent)
    parent.add(o)
  }
  const detach=(o:T.Object3D,parent:T.Object3D)=>{
    const f=frames.get(parent)
    parent.remove(o)
    if(f&&!--f.n)detach(parent,f.parent)
  }
  skipHidden(scene)
  // What is still to be built, what of it is near, the nearest first, and those that were begun.
  let queue:Plot[]=[]
  const unbuilt=new Set(plots),works=new Map<Plot,ReturnType<Plot['build']>>()
  // A mesh goes to the GPU the first time it is drawn. The frame it is attached in draws it even out of view, or a turn
  // of the camera would send a whole wood at once. The nearest go first.
  let x=Infinity,z=0,fresh:T.Mesh[]=[],waiting:{mesh:T.Mesh,parent:T.Object3D}[]=[]
  // The squares and the town's tiles share their vertices, which go to the GPU but once.
  const sent=new WeakSet<ArrayBufferView>()
  const weight=({geometry:g}:T.Mesh)=>{
    let sum=0
    for(const a of [g.index,...Object.values(g.attributes)])if(a&&!sent.has(a.array)){sent.add(a.array);sum+=a.array.byteLength}
    return sum
  }
  // On a phone what lies far behind goes again, to be built anew if somebody comes back, or a long drive would take all of its memory.
  function letGo(far:(plot:Plot)=>boolean){
    const gone=new Set<T.Mesh>()
    for(const [plot,meshes] of made)if(far(plot)){
      made.delete(plot);unbuilt.add(plot)
      for(const mesh of meshes){
        gone.add(mesh)
        if(mesh.parent)detach(mesh,plot.parent)
        for(const a of [mesh.geometry.index,...Object.values(mesh.geometry.attributes)])twice.delete(a as T.BufferAttribute)
        mesh.geometry.dispose()
      }
    }
    if(gone.size)still=still.filter(s=>!gone.has(s.mesh))
  }
  let last=0
  return (eye:T.Vector3,pace=Infinity)=>{
    const now=performance.now()
    pace*=T.MathUtils.clamp((now-last)*.06,1,2);last=now
    const most=1.5e6*pace
    // They go to the GPU when a mesh is first drawn.
    if(fresh.length)for(const a of twice)if(uploaded(a)){const {array}=a;a.array=array.slice(0,0);release(array);twice.delete(a)}
    for(const mesh of fresh)mesh.frustumCulled=true
    fresh=[]
    const away=(s:{x:number,z:number,r:number})=>Math.hypot(s.x-x,s.z-z)-s.r,moved=Math.hypot(eye.x-x,eye.z-z)>=slack||reach!==distance()
    if(moved){
      x=eye.x;z=eye.z;reach=distance()
      if(phone)letGo(p=>away(p)>reach+slack+ahead+100)
      queue=[...unbuilt].filter(p=>away(p)<reach+slack+ahead).sort((a,b)=>away(a)-away(b))
    }
    // The land ahead is built for 2 ms a frame, and a whole new place for 12 ms times `pace` behind the pictures of the fall,
    // which glide on by themselves. Otherwise all that is in reach is built now.
    let built=false
    for(const t=performance.now();queue.length&&(performance.now()-t<(pace<Infinity?12*pace:2)||pace===Infinity&&away(queue[0])<reach+slack);){
      const plot=queue[0],work=works.get(plot)??plot.build(),step=work.next()
      works.set(plot,work)
      if(!step.done)continue
      finish(plot,step.value)
      queue.shift();unbuilt.delete(plot);works.delete(plot);built=true
    }
    if(moved||built){
      const near=still.filter(s=>away(s)<reach+slack),wanted=new Set(near)
      for(const s of still)if(s.mesh.parent&&!wanted.has(s))detach(s.mesh,s.parent)
      // The ground is what casts no shadow.
      waiting=near.filter(s=>!s.mesh.parent).sort((a,b)=>+a.mesh.castShadow-+b.mesh.castShadow||away(a)-away(b))
    }
    let n=0
    for(let load=0;n<waiting.length&&load<most;n++){
      const {mesh,parent}=waiting[n]
      load+=weight(mesh)
      attach(mesh,parent);mesh.frustumCulled=false;fresh.push(mesh)
    }
    waiting.splice(0,n)
    return !queue.length&&!waiting.length
  }
}
