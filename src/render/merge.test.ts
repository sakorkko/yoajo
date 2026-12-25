import * as T from 'three/webgpu'
import {expect,test} from 'vitest'
import {merged} from './merge.js'

test('a merged shape lies where three.js would put it, normals, colour and all',()=>{
  const tube=new T.CylinderGeometry(.3,.5,1,9),box=new T.BoxGeometry(),dummy=new T.Object3D(),tint=new T.Color(0x804020)
  dummy.position.set(900,3,-700);dummy.rotation.set(.3,1,.2);dummy.scale.set(2,.5,7);dummy.updateMatrix()
  const placed=tube.clone().applyMatrix4(dummy.matrix),both=merged([{geometry:box,matrix:new T.Matrix4()},{geometry:tube,matrix:dummy.matrix,color:0x804020}]),from=box.attributes.position.count
  for(const name of ['position','normal'])for(let i=0;i<tube.attributes.position.count;i++)for(let k=0;k<3;k++)
    expect(both.attributes[name].getComponent(from+i,k)).toBeCloseTo(placed.attributes[name].getComponent(i,k),3)
  expect(both.attributes.color.getX(from)).toBeCloseTo(tint.r,5)
  expect(both.index!.getX(box.index!.count+4)).toBe(from+tube.index!.getX(4))
})
