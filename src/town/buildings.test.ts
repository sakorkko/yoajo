import {expect,test} from 'vitest'
import {outworks,plan,walks} from './buildings.js'
import type {Solid} from '../map/collide.js'
import {roads} from '../map/roads.js'
import {cover,groundHeight,inside} from '../map/surfaces.js'
import town from '../map/town.js'
import {createWalker,stepWalk} from '../people/walking.js'

const works=town.buildings.flatMap(building=>[...outworks(building)].map(solid=>({id:building[3],solid})))
function gap(x:number,z:number,[a,b]:number[],[c,d]:number[]){
  const dx=c-a,dz=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)))
  return Math.hypot(x-a-t*dx,z-b-t*dz)
}
/** How far a point is outside a solid. */
function off([x,z,w,d,,angle=0]:Solid,u:number,v:number){
  const s=Math.sin(angle),c=Math.cos(angle),dx=u-x,dz=v-z
  return Math.hypot(Math.max(0,Math.abs(dx*c+dz*s)-w/2),Math.max(0,Math.abs(dz*c-dx*s)-d/2))
}

// This comes first, while the map is as it was before anything stands on it.
test('no porch or step reaches a road, a path or another building',()=>{
  const lines=roads.flatMap(({coords,profile:{half}})=>coords.slice(1).map((b,i)=>({a:coords[i],b,half})))
  const bad=works.filter(({solid:[x,z,w,d,,angle=0]})=>[[0,0],[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].some(([i,j])=>{
    const a=i*w,b=j*d,u=x+a*Math.cos(angle)-b*Math.sin(angle),v=z+a*Math.sin(angle)+b*Math.cos(angle)
    return cover(u,v)==='road'&&lines.some(({a,b,half})=>gap(u,v,a,b)<half)
  }))
  expect([...new Set(bad.map(({id})=>id))]).toEqual([])
})

test('no porch stands in the way from a door, or by a parked vehicle',async()=>{
  const {vehicles}=await import('./placement.js'),blocked=new Set<number>()
  for(const building of town.buildings)for(const [x,z,,u,w] of walks(building)){
    const l=Math.hypot(u-x,w-z),near=works.filter(({id,solid:[a,b]})=>id!==building[3]&&Math.hypot(a-x,b-z)<l+4)
    for(let d=0;d<=Math.min(l,5);d+=.5)for(const {id,solid} of near)if(off(solid,x+(u-x)*d/l,z+(w-z)*d/l)<.3)blocked.add(id)
  }
    expect([...blocked]).toEqual([])
  // It gets out forwards or backwards.
  const shut=vehicles.filter(({pos:{x,z},angle})=>{
    const near=works.filter(({solid})=>off(solid,x,z)<8)
    return ![-1,1].some(way=>[0,1,2,3,4,5,6].every(d=>near.every(({solid})=>off(solid,x+Math.sin(angle)*way*d,z-Math.cos(angle)*way*d)>1.05)))
  })
  expect(shut.map(({pos:{x,z}})=>[x,z])).toEqual([])
})

test('nothing stands before a door',async()=>{
  const {yardProps}=await import('./placement.js'),ways=town.buildings.flatMap(building=>[...walks(building)])
  const shut=yardProps.map(({matrix:{elements:e}})=>[e[12],e[14]]).filter(([x,z])=>ways.some(([a,b,r,u,w])=>gap(x,z,[a,b],[u,w])<r))
  expect(yardProps.length).toBeGreaterThan(300)
  expect(shut).toEqual([])
})

test('one walks up the steps to a door',()=>{
  const building=town.buildings.find(b=>{const [door]=walks(b);return door&&inside(door[0],door[1])&&plan(b).look[7]?.porch==='posts'&&works.some(({id})=>id===b[3])})!
  const [[x,z,,u,v]]=walks(building),w=createWalker(),out=Math.hypot(u-x,v-z)
  w.active=true
  w.pos.set(u+(u-x)/out,0,v+(v-z)/out);w.pos.y=groundHeight(w.pos.x,w.pos.z)
  w.yaw=Math.atan2(x-u,v-z)
  const from=w.pos.y
  for(let t=0;t<3;t+=1/60)stepWalk(w,1/60,{forward:1,right:0,sprint:false,jump:false})
  expect(w.pos.y-from).toBeGreaterThan(.25)
  expect(Math.hypot(w.pos.x-x,w.pos.z-z)).toBeLessThan(.6)
})
