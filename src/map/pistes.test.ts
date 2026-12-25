import {expect,test} from 'vitest'
import {coast,drive,mount,place,rides,vehicle as v} from '../rides/driving.js'
import {along,onPiste,pistes} from './pistes.js'
import {trees} from '../town/placement.js'
import {setWinter} from '../weather/season.js'
import {fallen} from '../snow/snowpack.js'
import {cover,disc,groundHeight,iceAt,inside,ploughed} from './surfaces.js'

test('no trail runs into anything solid or up a wall, and its snow is thinner than beside it',()=>{
  setWinter(true)
  const wrong:string[]=[]
  let thin=0,deep=0
  for(const [n,{line,half,sled}] of pistes.entries()){
    let before:number|undefined
    for(const {x,z,u,w} of along(line,2)){
      if(!inside(x,z,2)){before=undefined;continue}
      const at=`${sled?'sled':'ski'} ${n} at ${Math.round(x)},${Math.round(z)}`,y=sled&&iceAt(x,z)||groundHeight(x,z),hit=disc(x,z,.6,y)
      if(cover(x,z,y)==='solid'||hit)wrong.push(`${at} blocked`)
      if(before!==undefined&&Math.abs(y-before)>1.3)wrong.push(`${at} steep ${(y-before).toFixed(1)}`)
      before=y
      if(ploughed(x,z)>3&&cover(x,z)==='snow'){thin+=fallen(x,z);deep+=(fallen(x-w*(half+2),z+u*(half+2))+fallen(x+w*(half+2),z-u*(half+2)))/2}
    }
  }
  expect(wrong.join('\n')).toBe('')
  expect(thin).toBeLessThan(deep*.35)
  expect(trees.filter(t=>onPiste(t.x,t.z))).toEqual([])
})

test('a sled goes faster on a trail than in the loose snow beside it',()=>{
  setWinter(true)
  const {line}=pistes[0],[from,to]=line.slice(1).map((b,i)=>[line[i],b]).sort((a,b)=>Math.hypot(b[1][0]-b[0][0],b[1][1]-b[0][1])-Math.hypot(a[1][0]-a[0][0],a[1][1]-a[0][1]))[0]
  const l=Math.hypot(to[0]-from[0],to[1]-from[1]),u=(to[0]-from[0])/l,w=(to[1]-from[1])/l
  const [on,beside]=[0,9].map(o=>{
    mount(rides.skidoo);place(from[0],from[1])
    const x=from[0]+u*15-w*o,z=from[1]+w*15+u*o
    v.pos.set(x,groundHeight(x,z)+fallen(x,z),z);v.angle=Math.atan2(u,-w);v.speed=0
    // Any longer and it would leave the straight for the trees.
    for(let t=0;t<4;t+=1/120){drive(1/120,{...coast,gas:true});expect(v.crash).toBeUndefined()}
    return v.speed
  })
  expect(on).toBeGreaterThan(beside*1.08)
})
