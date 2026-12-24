import * as T from 'three/webgpu'

/** A shape at its place. `color` tints the shape's own, or white if it has none. */
export type Part={geometry:T.BufferGeometry,matrix:T.Matrix4,color?:number}

/** Makes one shape of many that stand still, so that they are one draw and not one for each kind. `names` are the attributes to keep, which every shape has, but for `color`. */
export function merged(parts:Part[],names:readonly string[]=['position','normal','color']){
  let corners=0,ends=0
  for(const {geometry:{index,attributes:{position}}} of parts){corners+=position.count;ends+=(index??position).count}
  const out=new T.BufferGeometry(),order=new Uint32Array(ends),place=new T.Vector3(),turned=new T.Matrix3(),tint=new T.Color()
  const made=names.map(name=>{
    const size=name==='color'?3:parts[0].geometry.attributes[name].itemSize,array=new Float32Array(corners*size)
    out.setAttribute(name,new T.BufferAttribute(array,size))
    return {name,size,array}
  })
  let corner=0,end=0
  for(const {geometry:{index,attributes},matrix,color=0xffffff} of parts){
    const {count}=attributes.position
    turned.getNormalMatrix(matrix);tint.setHex(color)
    for(const {name,size,array} of made){
      const own=attributes[name]
      for(let i=0,to=corner*size;i<count;i++,to+=size){
        if(name==='position')place.fromBufferAttribute(own,i).applyMatrix4(matrix).toArray(array,to)
        else if(name==='normal')place.fromBufferAttribute(own,i).applyNormalMatrix(turned).toArray(array,to)
        else if(name==='color')for(const [k,c] of [tint.r,tint.g,tint.b].entries())array[to+k]=c*(own?own.getComponent(i,k):1)
        else for(let k=0;k<size;k++)array[to+k]=own.getComponent(i,k)
      }
    }
    const n=index?.count??count
    for(let i=0;i<n;i++)order[end+i]=corner+(index?index.getX(i):i)
    corner+=count;end+=n
  }
  return out.setIndex(new T.BufferAttribute(order,1))
}
