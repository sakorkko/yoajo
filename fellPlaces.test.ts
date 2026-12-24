import {expect,test} from 'vitest'
import {fellPlay,fellSolids,fellTracks} from './fellPlaces.js'

// A slope, on which no two corners of a house are level.
const slope=(x:number,z:number)=>60+(x-7500)*.05-(z-21500)*.08
const solids=fellSolids(slope)
const covers=([x,z,w,d,,angle=0]:typeof solids[number],px:number,pz:number,room=0)=>{
  const c=Math.cos(angle),s=Math.sin(angle),dx=px-x,dz=pz-z
  return Math.abs(dx*c+dz*s)<w/2+room&&Math.abs(dz*c-dx*s)<d/2+room
}

test('nothing solid stands in the way on a groomed trail',()=>{
  for(const [width,line] of fellTracks)for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1],dx=line[i][0]-x,dz=line[i][1]-z,length=Math.hypot(dx,dz)
    for(let s=0;s<length;s+=2){
      const px=x+dx*s/length,pz=z+dz*s/length,hit=solids.find(o=>Math.hypot(o[0]-px,o[1]-pz)<40&&covers(o,px,pz,Math.min(.6,width/4)))
      expect(hit,`at ${px.toFixed(0)}, ${pz.toFixed(0)}`).toBeUndefined()
    }
  }
})

test('the hotel can be landed on: its roof rises from the eaves to the ridge',()=>{
  // Across the old house, from its front to its back.
  const tops=[-5.5,-3.5,-1,1,3.5,5.5].map(o=>{
    const a=-43*Math.PI/180,x=7460.8-o*Math.sin(a),z=21501.4+o*Math.cos(a)
    return Math.max(...solids.filter(s=>covers(s,x,z)).map(([sx,sz,w,d,height,angle=0])=>height+Math.max(...[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>slope(sx+(i*w*Math.cos(angle)-j*d*Math.sin(angle))/2,sz+(i*w*Math.sin(angle)+j*d*Math.cos(angle))/2)))))
  })
  expect(Math.max(...tops)).toBeCloseTo(53.4+6.3+2.6*5/6,1)
  expect(tops[2]).toBeGreaterThan(tops[0]+1);expect(tops[3]).toBeGreaterThan(tops[5]+1)
})

test('the snow to play on is clear of what one would hit',()=>{
  for(const {x,z,long} of fellPlay)expect(solids.filter(s=>Math.hypot(s[0]-x,s[1]-z)<long+6)).toEqual([])
})
