import {Scene} from 'three/webgpu'
import {beforeEach,expect,test} from 'vitest'
import {coast,mount,rides,vehicle as v} from '../rides/driving.js'
import {walks} from '../town/buildings.js'
import {vehicles} from '../town/placement.js'
import {setThick,setWinter} from '../weather/season.js'
import {depthAt,fallen,press,smoothOver,snowTop,survey,thaw,wading} from './snowpack.js'
import town from '../map/town.js'
import {at as beside,outlines} from '../map/sideroads.js'
import {point} from '../render/stage.js'
import {cover,groundHeight,ploughed} from '../map/surfaces.js'
import {SKI,TRACK,trails} from './trails.js'
import {createWalker} from '../people/walking.js'

// Another test file may have left more snow in the storage they share.
beforeEach(()=>{setWinter(true);setThick(false);smoothOver()})
// Open land some way from any road.
const at={x:300,z:-900}

test('snow lies deep on open land, not on roads, ice or in summer',()=>{
  let snowy=0
  for(let x=1000;x<1300;x+=7)for(let z=-600;z<-300;z+=7){
    const deep=fallen(x,z)
    if(ploughed(x,z)<-.4)expect(deep).toBe(0)
    if(deep>.35)snowy++
  }
  expect(snowy).toBeGreaterThan(100)
  for(let i=0;i<60;i+=3){expect(fallen(at.x+i,at.z)).toBeGreaterThan(.3);expect(fallen(at.x+i,at.z)).toBeLessThan(.95)}
  setWinter(false)
  expect(fallen(at.x,at.z)).toBe(0)
})

test('snow lies up to the edge of the paving, which is straight beside a slanting road, and on the refuge islands',()=>{
  const {rows,line:{profile:{ragged}}}=outlines.find(({line:{profile},rows})=>profile.half===3.5&&rows.some(r=>Math.hypot(r.x-1918,r.z+356)<9))!
  let open=0
  for(const row of rows.slice(2,-2))for(const side of [-1,1]){
    // Not where another road joins it.
    if(ploughed(...beside(row,side*(row.w+2)))<1.5)continue
    open++
    expect(Math.abs(ploughed(...beside(row,side*(row.w-ragged))))).toBeLessThan(.2)
    expect(fallen(...beside(row,side*(row.w+.5)))).toBeGreaterThan(.03)
  }
  expect(open).toBeGreaterThan(50)
  const island=point(341.5,0),crossing=point(345,0)
  expect(fallen(island.x,island.z)).toBeGreaterThan(.1)
  expect(fallen(crossing.x,crossing.z)).toBe(0)
})

test('a car stands clear of the snow at the end of every road, however much of it lies',()=>{
  const ends=outlines.flatMap(({rows,line:{profile}})=>profile.rank>1&&!profile.snow?[rows.slice(0,2).reverse(),rows.slice(-2)]:[]),buried:string[]=[]
  for(const thick of [false,true]){
    setThick(thick)
    for(const [before,{x,z}] of ends){
      const d=Math.hypot(x-before.x,z-before.z),ux=(x-before.x)/d,uz=(z-before.z)/d
      let most=0
      if(cover(x,z)!=='solid')for(let a=-2.3;a<2.4;a+=.46)for(let o=-.9;o<1;o+=.3)most=Math.max(most,fallen(x+a*ux-o*uz,z+a*uz+o*ux))
      if(most)buried.push([thick?'triple':'usual',Math.round(x),Math.round(z),most.toFixed(2)].join(' '))
    }
  }
  setThick(false)
  expect(ends.length).toBeGreaterThan(800)
  expect(buried).toEqual([])
})

test('parked vehicles and doors are clear of snow, near and from afar',()=>{
  const post=new Float32Array(2),far=(x:number,z:number)=>{survey(x,z,1.6,post,0);return post[1]}
  const doors=town.buildings.slice(0,300).flatMap(building=>[...walks(building)].slice(0,1))
  expect(doors.length).toBeGreaterThan(100)
  for(const [x,z] of [...vehicles.map(({pos})=>[pos.x,pos.z]),...doors]){
    expect(fallen(x,z)).toBeLessThan(.3)
    expect(far(x,z)).toBeLessThan(.3)
  }
})

test('a track stays pressed, beside another, and is never raised',()=>{
  const {x,z}=at,before=fallen(x+5,z)
  press(x,z,x+10,z,.4,.2);press(x,z+1,x+10,z+1,.17,.1)
  expect(depthAt(x+5,z)).toBeCloseTo(.2,1)
  expect(depthAt(x+5,z+1)).toBeCloseTo(.1,1)
  expect(depthAt(x+5,z+.55)).toBeCloseTo(fallen(x+5,z+.55),2)
  press(x,z,x+10,z,.4,.4)
  expect(depthAt(x+5,z)).toBeCloseTo(.2,1)
  expect(fallen(x+5,z)).toBe(before)
})

test('tracks over many kilometres are kept, and asking is quick',()=>{
  for(let i=0;i<6000;i+=.5)press(at.x+i%200,at.z+Math.floor(i/200)*2,at.x+i%200+.5,at.z+Math.floor(i/200)*2,.4,.15)
  expect(depthAt(at.x+3,at.z)).toBeCloseTo(.15,1)
  const start=performance.now()
  for(let i=0;i<1e5;i++)depthAt(at.x+i%200,at.z)
  expect(performance.now()-start).toBeLessThan(200)
})

test('someone on foot sinks in without reaching the ground',()=>{
  const ground=groundHeight(at.x,at.z),feet=wading(at.x,at.z)
  expect(feet).toBeGreaterThan(ground+.1)
  expect(feet).toBeLessThan(ground+fallen(at.x,at.z)-.1)
  thaw()
  expect(wading(at.x,at.z)).toBeCloseTo(feet,5)
})

test('a sled runs in the snow, and shallower and faster on a trail it has packed',()=>{
  const tracks=trails(new Scene),walker=createWalker(),{x,z}=at,runs:{speed:number,sink:number}[]=[]
  mount(rides.skidoo)
  for(let i=0;i<10;i++){
    v.pos.set(x,snowTop(x,z),z);v.angle=Math.PI/2;v.speed=v.slip=0;v.airborne=false
    // Past the place it is measured at, so that the trail goes on ahead of it there.
    while(v.pos.x<x+45){
      v.ride.step(v,1/120,{...coast,gas:true});v.angle=Math.PI/2
      const p=v.pos,over=p.y-groundHeight(p.x,p.z,p.y)
      if(!v.airborne){expect(over).toBeGreaterThan(-.01);expect(over).toBeLessThan(fallen(p.x,p.z)+.12)}
      if(v.pos.x<x+30)runs[i]={speed:v.speed,sink:v.sink}
      tracks.update(v,[[-.5,-1,.17,SKI],[.5,-1,.17,SKI],[0,.6,.5,TRACK]],walker,false)
    }
  }
  expect(runs[9].sink).toBeLessThan(runs[0].sink/2)
  expect(runs[9].speed).toBeGreaterThan(runs[0].speed*1.05)
})

test('three times the snow still has a metre under a sled on its tenth pass',()=>{
  setThick(true)
  const tracks=trails(new Scene),walker=createWalker(),{x,z}=at
  mount(rides.skidoo)
  let least=9
  for(let i=0;i<10;i++){
    v.pos.set(x,snowTop(x,z),z);v.angle=Math.PI/2;v.speed=v.slip=0;v.airborne=false
    while(v.pos.x<x+25){
      v.ride.step(v,1/120,{...coast,gas:v.speed<5});v.angle=Math.PI/2
      least=Math.min(least,v.pos.y-groundHeight(v.pos.x,v.pos.z)-fallen(v.pos.x,v.pos.z))
      tracks.update(v,[[-.5,-1,.17,SKI],[.5,-1,.17,SKI],[0,.6,.5,TRACK]],walker,false)
    }
  }
  setThick(false)
  expect(least).toBeGreaterThan(-.75)
})

test('a strip pressed in uneven steps is as even as one pressed at once',()=>{
  const {x,z}=at,dx=6,dz=1.9,to=(t:number)=>[x+dx*t,z+dz*t] as const,left=(t:number)=>.35-.2*t
  const across=()=>Array.from({length:400},(_,n)=>{const [u,v]=to(.1+.8*Math.floor(n/8)/50),o=(n%8-4)*.06;return depthAt(u-o*.3,v+o)})
  press(...to(0),...to(1),.21,left(1),undefined,0,left(0))
  const once=across();smoothOver()
  const steps=[0,.03,.05,.3,.33,.7,.72,1]
  for(let n=1;n<steps.length;n++)press(...to(steps[n-1]),...to(steps[n]),.21,left(steps[n]),undefined,0,left(steps[n-1]))
  across().forEach((deep,n)=>expect(Math.abs(deep-once[n])).toBeLessThan(.03))
})
