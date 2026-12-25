import {expect,test} from 'vitest'
import {outlines} from './land.js'
import {inside,world} from '../map/surfaces.js'

test('the map’s red leaves open just the land one can go to',()=>{
  const c=document.createElement('canvas').getContext('2d')!,wrong:number[][]=[]
  for(let x=world.x;x<world.x+world.w;x+=61)for(let z=world.z;z<world.z+world.h;z+=61){
    const open=outlines.some(ring=>c.isPointInPath(ring,x,z))
    // Within two metres of an edge either will do.
    if(open!==inside(x,z)&&[[-2,0],[2,0],[0,-2],[0,2]].every(([a,b])=>inside(x+a,z+b)!==open))wrong.push([x,z])
  }
  expect(wrong).toEqual([])
})
