import {expect,test} from 'vitest'
import {broadleaves as trees} from './broadleaves.js'
import type {Detail} from './treeShapes.js'

const most={fine:[3600,950],plain:[900,300],rough:[250,90]}
test('every broad-leaved tree stands on the ground, is as tall as it says and keeps to its triangles',()=>{
  for(const kind of trees.kinds)for(let v=0;v<trees.variants(kind);v++)for(const detail of ['fine','plain','rough'] as Detail[]){
    const {wood,sprays,bare}=trees.shape(kind,v,detail),name=`${kind} ${v} ${detail}`,{tall}=trees.size[kind]!
    for(const g of [wood,sprays,bare!]){
      for(const [key,a] of Object.entries(g.attributes))expect(a.array.every(Number.isFinite),`${name} ${key}`).toBe(true)
      g.computeBoundingBox()
    }
    expect(wood.boundingBox!.min.y,name).toBeCloseTo(-.1,1)
    expect(sprays.boundingBox!.min.y,name).toBeGreaterThanOrEqual(0)
    const top=sprays.boundingBox!.max.y/tall
    expect(top,name).toBeGreaterThan(.85);expect(top,name).toBeLessThan(kind==='bush'?1.5:1.2)
    expect((wood.index!.count+sprays.index!.count)/3,name).toBeLessThanOrEqual(most[detail][+(kind==='bush')])
    // The bark faces outwards.
    const p=wood.attributes.position,n=wood.attributes.normal,[a,b,c]=[0,1,2].map(k=>wood.index!.getX(k)),at=(i:number)=>[p.getX(i),p.getY(i),p.getZ(i)],[A,B,C]=[a,b,c].map(at)
    const e=B.map((x,k)=>x-A[k]),f=C.map((x,k)=>x-A[k])
    expect((e[1]*f[2]-e[2]*f[1])*n.getX(a)+(e[2]*f[0]-e[0]*f[2])*n.getY(a)+(e[0]*f[1]-e[1]*f[0])*n.getZ(a),name).toBeGreaterThan(0)
  }
})
