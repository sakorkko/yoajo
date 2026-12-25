import * as T from 'three/webgpu'
import {later} from './nearby.js'

/** A shape at its place. `color` tints the shape's own, or white if it has none. */
export type Part={geometry:T.BufferGeometry,matrix:T.Matrix4,color?:number}

/** What of a building's model shares one material, with a `box` round it. It takes five times the room once it is unpacked, so on a phone that waits until somebody comes near. `now` does it at once and for good. */
export type Packed={material:T.Material,box:T.Box3,now():T.BufferGeometry,unpack():Generator<void,T.BufferGeometry[]>}
type Later=Part|{packed:Packed,matrix:T.Matrix4}

/** Makes one shape of many that stand still, so that they are one draw and not one for each kind. `names` are the attributes to keep, which every shape has, but for `color`. */
export function merged(parts:Part[],names?:readonly string[]){
  const work=merging(parts,names)
  let step=work.next()
  while(!step.done)step=work.next()
  return step.value
}
/** The attributes of a model whose surfaces are shaded by them. */
export const SURFACED=['position','normal','color','pbr','glow']
/** Makes one mesh for each place of the map, only once the camera comes near. */
export function mergedLater(parent:T.Object3D,places:Iterable<{material:T.Material,parts:Later[]}>,dress:(mesh:T.Mesh)=>void,names?:readonly string[]){
  const kinds=new Map<T.Material,Later[][]>()
  for(const {material,parts} of places){
    const kind=kinds.get(material)
    if(kind)kind.push(parts);else kinds.set(material,[parts])
  }
  for(const [material,kind] of kinds)later(kind.map(parts=>{
    const box=new T.Box3(),own=new T.Box3()
    for(const part of parts){
      if('geometry' in part&&!part.geometry.boundingBox)part.geometry.computeBoundingBox()
      box.union(own.copy('packed' in part?part.packed.box:part.geometry.boundingBox!).applyMatrix4(part.matrix))
    }
    const {center:{x,z},radius:r}=box.getBoundingSphere(new T.Sphere())
    return {x,z,r,parent,*build(){
      const all:Part[]=[]
      for(const part of parts)if('packed' in part)for(const geometry of yield* part.packed.unpack())all.push({geometry,matrix:part.matrix})
      else all.push(part)
      const mesh=new T.Mesh(yield* merging(all,names),material)
      dress(mesh)
      return [mesh]
    }}
  }))
}
function* merging(parts:Part[],names:readonly string[]=['position','normal','color']){
  let corners=0,ends=0
  for(const {geometry:{index,attributes:{position}}} of parts){corners+=position.count;ends+=(index??position).count}
  const out=new T.BufferGeometry(),order=new Uint32Array(ends),turned=new T.Matrix3(),tint=new T.Color()
  const made=names.map(name=>{
    const size=name==='color'?3:parts[0].geometry.attributes[name].itemSize,array=new Float32Array(corners*size)
    out.setAttribute(name,new T.BufferAttribute(array,size))
    return {name,size,array}
  })
  let corner=0,end=0
  for(const {geometry:{index,attributes},matrix,color=0xffffff} of parts){
    const {count}=attributes.position,m=matrix.elements
    tint.setHex(color)
    const shade=[tint.r,tint.g,tint.b],n=turned.getNormalMatrix(matrix).elements
    // Written out by hand, since loading waits for this.
    for(const {name,size,array} of made){
      const own=attributes[name]
      let to=corner*size
      if(name==='position'||name==='normal'){
        const [a,b,c,d,e,f,g,h,k]=name==='normal'?n:[m[0],m[1],m[2],m[4],m[5],m[6],m[8],m[9],m[10]]
        for(let i=0;i<count;i++,to+=3){
          const x=own.getX(i),y=own.getY(i),z=own.getZ(i),u=a*x+d*y+g*z,v=b*x+e*y+h*z,w=c*x+f*y+k*z
          if(name==='position'){array[to]=u+m[12];array[to+1]=v+m[13];array[to+2]=w+m[14]}
          else{const l=1/(Math.sqrt(u*u+v*v+w*w)||1);array[to]=u*l;array[to+1]=v*l;array[to+2]=w*l}
        }
      }else for(let i=0;i<count;i++)for(let k=0;k<size;k++)array[to++]=name==='color'?shade[k]*(own?own.getComponent(i,k):1):own.getComponent(i,k)
    }
    const last=index?.count??count
    for(let i=0;i<last;i++)order[end+i]=corner+(index?index.getX(i):i)
    corner+=count;end+=last
    yield
  }
  return out.setIndex(new T.BufferAttribute(order,1))
}
