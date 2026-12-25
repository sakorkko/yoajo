import {expect,test} from 'vitest'
import {graves,trees} from './placement.js'
import {graveSolids} from './graves.js'
import {disc} from '../map/surfaces.js'
import town from '../map/town.js'

const toLine=(x:number,z:number,line:number[][])=>Math.min(...line.slice(1).map(([c,d],i)=>{
  const [a,b]=line[i],dx=c-a,dz=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)))
  return Math.hypot(x-a-t*dx,z-b-t*dz)
}))
const inside=(x:number,z:number,ring:number[][])=>ring.reduce((odd,[a,b],i)=>{
  const [c,d]=ring.at(i-1)!
  return b>z!==d>z&&x<a+(z-b)*(c-a)/(d-b)?!odd:odd
},false)

test('the gravestones leave the roads, paths, buildings and trees clear, and stop a car',()=>{
  const near=(line:number[][])=>line.some(([x,z])=>x>640&&x<960&&z>0&&z<330)
  const roads=town.roads.filter(r=>near(r[2])),houses=[...town.buildings.map(b=>b[2]),...town.churches].filter(near)
  const trunks=trees.filter(t=>t.kind!=='bush'&&near([[t.x,t.z]]))
  expect(graves.length).toBeGreaterThan(1000)
  for(const {x,z} of graves){
    for(const [,,line] of roads)expect(toLine(x,z,line)).toBeGreaterThan(2)
    for(const ring of houses){expect(inside(x,z,ring)).toBe(false);expect(toLine(x,z,[...ring,ring[0]])).toBeGreaterThan(1)}
    for(const t of trunks)expect(Math.hypot(t.x-x,t.z-z)).toBeGreaterThan(.6)
  }
  for(const [x,z] of graveSolids(graves))expect(disc(x,z,.9)).toBeTruthy()
})
