import {expect,test} from 'vitest'
import {barn,inBarn} from './disco.js'
import {nearest} from '../rides/driving.js'
import '../town/placement.js'
import {duckAt} from './river.js'
import {setThick,setWinter} from '../weather/season.js'
import {cover,groundHeight,onRiver} from '../map/surfaces.js'
import {createWalker,footBlocked,stepWalk} from '../people/walking.js'

// Walks straight from one point of the barn towards another and returns how near to it one gets.
function walk(from:[number,number],to:[number,number]){
  const walker=createWalker(),[a,b]=inBarn(...from),[c,d]=inBarn(...to)
  walker.active=true;walker.pos.set(a,groundHeight(a,b),b);walker.yaw=Math.atan2(c-a,b-d)
  let near=Infinity
  for(let t=0;t<13;t+=1/120){
    stepWalk(walker,1/120,{forward:1,right:0,sprint:false,jump:false})
    near=Math.min(near,Math.hypot(walker.pos.x-c,walker.pos.z-d))
  }
  return near
}

// The tests share their storage, and another one may have asked for the deep snow, which is slow to wade through.
setThick(false)
test('one walks into the reindeer’s barn through its doorway, but not through its walls',()=>{
  for(const cold of [true,false]){
    setWinter(cold)
    expect(walk([0,10],[0,0])).toBeLessThan(.3)
    expect(walk([9,0],[0,0])).toBeGreaterThan(3)
    expect(walk([0,-10],[0,0])).toBeGreaterThan(3)
  }
  expect(nearest(barn.x,barn.z).distance).toBeLessThan(120)
})

test('the duck floats clear of the shore, and whoever stands there has found it',()=>{
  setWinter(false)
  const round=(r:number)=>Array.from({length:48},(_,i)=>[duckAt.x+r*Math.cos(i*Math.PI/24),duckAt.z+r*Math.sin(i*Math.PI/24)] as const)
  expect(round(4).every(([x,z])=>onRiver(x,z))).toBe(true)
  expect(round(duckAt.near-1).some(([x,z])=>cover(x,z)!=='solid'&&!footBlocked(x,z,groundHeight(x,z))&&nearest(x,z).distance<16)).toBe(true)
})
