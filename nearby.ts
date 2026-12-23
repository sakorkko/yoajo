import * as T from 'three/webgpu'

// Replaces what a mesh draws with children of at most a 300 m square each, on the same vertices, so the camera can cull them.
function split(mesh:T.Mesh){
  const {geometry}=mesh,{array}=geometry.index!,at=geometry.attributes.position,corner=new T.Vector3()
  const cells=new Map<number,{idx:number[],box:T.Box3}>()
  for(let i=0;i<array.length;i+=3){
    const key=Math.floor(at.getX(array[i])/300)*1024+Math.floor(at.getZ(array[i])/300)
    let cell=cells.get(key)
    if(!cell)cells.set(key,cell={idx:[],box:new T.Box3()})
    for(let k=i;k<i+3;k++){cell.idx.push(array[k]);cell.box.expandByPoint(corner.fromBufferAttribute(at,array[k]))}
  }
  for(const {idx,box} of cells.values()){
    const part=new T.BufferGeometry()
    part.attributes=geometry.attributes
    part.setIndex(idx)
    part.boundingBox=box;part.boundingSphere=box.getBoundingSphere(new T.Sphere())
    const child=new T.Mesh(part,mesh.material)
    child.castShadow=mesh.castShadow;child.receiveShadow=mesh.receiveShadow;child.renderOrder=mesh.renderOrder
    child.matrixAutoUpdate=false
    mesh.add(child)
  }
  geometry.setDrawRange(0,0)
}

// Takes the still meshes that are in the scene now and returns a function that, given the camera's position, keeps only
// those within `reach` metres attached. The renderer walks every object each frame, so land out of sight would cost
// as much as land in view. Attaching leaves `visible` alone, which the seasons use.
export function nearby(scene:T.Scene,reach:number){
  const slack=25,still:{mesh:T.Mesh,parent:T.Object3D,x:number,z:number,r:number}[]=[],large:T.Mesh[]=[]
  const sphereOf=(m:T.Mesh)=>{
    const owner=m instanceof T.InstancedMesh?m:m.geometry
    if(!owner.boundingSphere)owner.computeBoundingSphere()
    return owner.boundingSphere!.clone().applyMatrix4(m.matrixWorld)
  }
  scene.traverse(o=>{if(o instanceof T.Mesh&&!(o instanceof T.InstancedMesh)&&o.geometry.index&&o.frustumCulled&&!o.children.length&&!Array.isArray(o.material)&&sphereOf(o).radius>600)large.push(o)})
  large.forEach(split)
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{
    if(!(o instanceof T.Mesh)||!o.frustumCulled||o.children.length)return
    const {center,radius}=sphereOf(o)
    still.push({mesh:o,parent:o.parent!,x:center.x,z:center.z,r:radius})
  })
  // A mesh goes to the GPU the first time it is drawn. The frame it is attached in draws it even out of view, or a turn
  // of the camera would send a whole wood at once.
  let x=Infinity,z=0,fresh:T.Mesh[]=[]
  return (eye:T.Vector3)=>{
    for(const mesh of fresh)mesh.frustumCulled=true
    fresh=[]
    if(Math.hypot(eye.x-x,eye.z-z)<slack)return
    x=eye.x;z=eye.z
    for(const {mesh,parent,...at} of still){
      const near=Math.hypot(at.x-x,at.z-z)-at.r<reach+slack
      if(near===!!mesh.parent)continue
      if(near){parent.add(mesh);mesh.frustumCulled=false;fresh.push(mesh)}
      else parent.remove(mesh)
    }
  }
}
