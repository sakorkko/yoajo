import {expect,test,vi} from 'vitest'
import * as T from 'three/webgpu'

// A plain slope stands for the land, high enough in the north for the wind to carve its snow.
const height=(x:number,z:number)=>40+(22560-z)*.07+Math.sin(x*.01)*3
const reindeer=[{geometry:new T.BoxGeometry(),material:new T.MeshBasicMaterial()}]
const {addFellNature,driftAt}=await import('./fellNature.js')
vi.spyOn(T.TextureLoader.prototype,'loadAsync').mockResolvedValue(new T.Texture<HTMLImageElement>())
const scene=new T.Scene(),nature=await addFellNature(scene,{reindeer} as unknown as Parameters<typeof addFellNature>[1],{height,snow:()=>.5,free:()=>true})
const camera=new T.PerspectiveCamera()

test('a wood on Stabben has trunks to hit, each given once, with a way through for a sled',()=>{
  const all=nature.solids(6536,20782)
  expect(all.length).toBeGreaterThan(150)
  expect(nature.solids(6536,20782)).toEqual([])
  for(const [x,z,w,d,h] of all){expect(Math.hypot(x-6536,z-20782)).toBeLessThan(175);expect(w).toBeGreaterThan(0);expect(d).toBeGreaterThan(0);expect(h).toBeGreaterThan(.5)}
  // A flood from the wood's west side over all places a sled 1.2 m wide has room in, with a hand's breadth to spare.
  const half=70,open=(i:number,j:number)=>all.every(([x,z,w,d])=>Math.hypot(x-(6536-half+i),z-(20782-half+j))>Math.max(w,d)/2+.75),seen=new Set<number>(),todo=Array.from({length:2*half},(_,j)=>j)
  let across=false
  for(let k=todo.pop();k!==undefined;k=todo.pop()){
    const i=Math.floor(k/1000),j=k%1000
    if(i<0||j<0||i>2*half||j>2*half||seen.has(k))continue
    seen.add(k)
    if(!open(i,j))continue
    across||=i===2*half
    todo.push(k-1000,k+1000,...j?[k-1]:[],k+1)
  }
  expect(across).toBe(true)
})

test('drifts rise to a lip and end within a couple of metres past it, and lie only on the open tops',()=>{
  let most=0,low=0
  for(let x=5000;x<9000;x+=7)for(let z=17500;z<22500;z+=11){const h=driftAt(x,z);if(height(x,z)<200&&h>low&&h<.7)low=h;most=Math.max(most,h)}
  expect(most).toBeGreaterThan(.5);expect(most).toBeLessThan(2)
  expect(low).toBeLessThan(.7)
  expect(driftAt(0,0)).toBe(0)
})

// How much snow is drawn on the tree at a place.
const snowOn=(x:number,z:number)=>{
  for(const {geometry:g} of nature.group.children.filter((o):o is T.Mesh<T.InstancedBufferGeometry>=>o instanceof T.Mesh&&o.castShadow&&o.geometry instanceof T.InstancedBufferGeometry))
    for(let i=0;i<g.instanceCount;i++)if(Math.hypot(g.attributes.root.getX(i)-x,g.attributes.root.getZ(i)-z)<.01)return g.attributes.size.getZ(i)
  return NaN
}
test('a tree brushed at speed drops its snow, and one passed further off keeps it',()=>{
  camera.position.set(9340,60,22426)
  nature.update(.1,camera)
  const [x,z]=nature.solids(9340,22426,30).find(s=>s[4]>5&&snowOn(s[0],s[1])>.2)!,before=snowOn(x,z)
  const pass=(off:number)=>nature.update(.1,camera,{pos:{x:x+off,y:height(x,z),z},speed:15,angle:0})
  pass(9);expect(snowOn(x,z)).toBe(before)
  pass(.7);expect(snowOn(x,z)).toBeLessThan(before/2)
})
