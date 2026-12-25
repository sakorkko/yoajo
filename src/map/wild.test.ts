import {expect,test} from 'vitest'
import {altitude} from './elevation.js'
import '../town/placement.js'
import {roads} from './roads.js'
import {setWinter} from '../weather/season.js'
import {fallen} from '../snow/snowpack.js'
import {cover,disc,inside} from './surfaces.js'

// The last in town.json, from this one on: the small roads and paths that the game lacked until OpenStreetMap was gone through for all of the open land.
const added=roads.slice(roads.findIndex(r=>r.coords[0][0]===-1260.5&&r.coords[0][1]===1150.9))
function* along(coords:[number,number][],step:number){
  let left=0
  for(let i=1;i<coords.length;i++){
    const [x,z]=coords[i-1],[u,w]=coords[i],d=Math.hypot(u-x,w-z)
    for(;left<d;left+=step)yield [x+(u-x)*left/d,z+(w-z)*left/d] as const
    left-=d
  }
}
const at=(...p:number[])=>p.map(Math.round).join()

test('each of them runs over road ground, clear of all that is solid, and never too steeply',()=>{
  setWinter(false)
  const wrong:string[]=[]
  for(const {kind,name,coords,profile:{half,rank}} of added){
    const r=rank<2?.35:Math.min(half,1.15)
    let before:readonly [number,number]|undefined
    for(const [x,z] of along(coords,2)){
      if(!inside(x,z,2)){before=undefined;continue}
      // A bend is rounded off, so a narrow path may pass its corner by a little.
      if(![[0,0],[.6,0],[-.6,0],[0,.6],[0,-.6]].some(([a,b])=>cover(x+a,z+b)==='road'))wrong.push(`${kind} ${name} is ${cover(x,z)} at ${at(x,z)}`)
      if(disc(x,z,r))wrong.push(`${kind} ${name} is blocked at ${at(x,z)}`)
      if(before&&Math.abs(altitude(x,z)-altitude(...before))>.4)wrong.push(`${kind} ${name} is steep at ${at(x,z)}`)
      before=[x,z]
    }
  }
  expect(added.length).toBeGreaterThan(100)
  expect(wrong).toEqual([])
})

test('in winter the roads are ploughed, and trodden ways lie under less snow than the land beside them',()=>{
  setWinter(true)
  const wrong:string[]=[]
  let thin=0,deep=0
  for(const {name,coords,profile:{snow}} of added)for(const [x,z] of along(coords,60))if(inside(x,z,5)&&Math.hypot(x-coords[0][0],z-coords[0][1])>5){
    const lies=fallen(x,z)
    if(snow===undefined){if(lies>.02)wrong.push(`${name} ${at(x,z)} ${lies.toFixed(2)}`)}
    else{thin+=lies;deep+=Math.max(fallen(x+5,z),fallen(x-5,z),fallen(x,z+5),fallen(x,z-5))}
  }
  setWinter(false)
  expect(wrong).toEqual([])
  expect(thin).toBeLessThan(deep*.6)
})
