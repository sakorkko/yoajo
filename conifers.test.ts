import {expect,test} from 'vitest'
import {conifers} from './conifers.js'

test('every conifer stands on its foot, is as tall as it says, keeps to its triangles and has its bark outside',()=>{
  const most={fine:3500,plain:1200,rough:260}
  for(const kind of conifers.kinds)for(let v=0;v<conifers.variants(kind);v++)for(const detail of ['fine','plain','rough'] as const){
    const {wood,sprays}=conifers.shape(kind,v,detail),name=`${kind} ${v} ${detail}`,tall=conifers.size[kind]!.tall
    for(const g of [wood,sprays]){g.computeBoundingBox();for(const a of Object.values(g.attributes))expect(a.array.every(Number.isFinite),name).toBe(true)}
    expect((wood.index!.count+sprays.index!.count)/3,name).toBeLessThan(most[detail])
    expect(Math.abs(wood.boundingBox!.min.y),name).toBeLessThan(.05)
    expect(Math.abs(sprays.boundingBox!.max.y/tall-1),name).toBeLessThan(.03)
    const at=wood.attributes.position.array,n=wood.attributes.normal.array,i=wood.index!.array
    for(let t=0;t<i.length;t+=3){
      const [a,b,c]=[i[t]*3,i[t+1]*3,i[t+2]*3],u=[0,1,2].map(k=>at[b+k]-at[a+k]),w=[0,1,2].map(k=>at[c+k]-at[a+k])
      expect((u[1]*w[2]-u[2]*w[1])*n[a]+(u[2]*w[0]-u[0]*w[2])*n[a+1]+(u[0]*w[1]-u[1]*w[0])*n[a+2],name).toBeGreaterThan(0)
    }
  }
})
