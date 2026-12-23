import * as T from 'three/webgpu'
import type {Part} from './damage.js'
import {batchTree} from './models.js'

/** A part of the car that a crash can move, with its meshes in the space of the car and its pivot in the model as the `pivot`. */
export type Piece=Part&{name:string,group:T.Group,pivot:T.Vector3}
/** Takes the groups that `parts` names out of a car's model. Those without a group in it get an empty one. */
export function pieces(car:T.Group,parts:Record<string,Part>,swaps:Record<string,T.Material>){
  const all=new Map(Object.entries(parts).map(([name,part]):[string,Piece]=>{
    const group=car.getObjectByName(name) as T.Group|undefined??new T.Group(),pivot=group.position.clone()
    batchTree(group,swaps)
    for(const mesh of group.children as T.Mesh[])mesh.geometry.translate(...pivot.toArray())
    group.name=name;group.position.set(0,0,0)
    return [name,{...part,name,group,pivot}]
  }))
  for(const {on,group} of all.values())(on?all.get(on)!.group:car).add(group)
  return all
}
export const meshesOf=(root:T.Object3D)=>{const found:T.Mesh<T.BufferGeometry,T.Material>[]=[];root.traverse(o=>{if(o instanceof T.Mesh)found.push(o)});return found}
