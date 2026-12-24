import {expect,it} from 'vitest'
import * as T from 'three/webgpu'
import {kinds,kindsOf,lay} from './skins.js'

const named=(...names:string[])=>[...kindsOf(names,name=>name==='roof',name=>name.endsWith('_bright')).values()]
it('reads what a surface is from the start of its name',()=>{
  expect(named('boards_yellow','lit','boardsy','roof','glass_bright')).toEqual(['boards','lit','plain','seam','lit'])
})
it('draws no relief over what the model has as shapes',()=>{
  expect(named('boards','battens','brick')).toEqual(['timber','plain','brick'])
})
it('lays a wall in metres and a pane in parts of its size',()=>{
  const wall=(w:number,h:number,kind:'boards'|'lit')=>{
    const g=new T.PlaneGeometry(w,h).rotateY(1).translate(5,h/2,-3),n=g.attributes.position.count
    g.setAttribute('pbr',new T.Float32BufferAttribute(new Float32Array(n*4),4)).setAttribute('glow',new T.Float32BufferAttribute(new Float32Array(n*4),4))
    lay(g,kind,31)
    const {pbr,glow}=g.attributes,at=(k:'getZ'|'getW')=>Array.from({length:n},(_,i)=>pbr[k](i)),span=(l:number[])=>Math.max(...l)-Math.min(...l)
    return {w:span(at('getZ')),h:span(at('getW')),kind:kinds[glow.getW(0)&31],top:(glow.getW(0)>>17)*.08}
  }
  const boards=wall(8,9,'boards'),pane=wall(1.2,1.4,'lit')
  expect(boards.w).toBeCloseTo(8);expect(boards.h).toBeCloseTo(9);expect(boards.kind).toBe('boards');expect(boards.top).toBeCloseTo(9,1)
  expect(pane.w).toBeCloseTo(1);expect(pane.h).toBeCloseTo(1);expect(pane.kind).toBe('lit')
  expect(wall(.2,3,'boards').kind).toBe('timber')
})
