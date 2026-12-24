import {Scene} from 'three/webgpu'
import {beforeEach,expect,test} from 'vitest'
import {coast,mount,rides,vehicle as v} from './driving.js'
import './placement.js'
import {setWinter} from './season.js'
import {depthAt,fallen,press,smoothOver,snowTop,thaw,wading} from './snowpack.js'
import {cover,groundHeight,onRiver} from './surfaces.js'
import {SKI,TRACK,trails} from './trails.js'
import {createWalker} from './walking.js'

beforeEach(()=>{setWinter(true);smoothOver()})
// Open land some way from any road.
const at={x:300,z:-900}

test('snow lies deep on open land, not on roads, ice or in summer',()=>{
  let snowy=0
  for(let x=1000;x<1300;x+=7)for(let z=-600;z<-300;z+=7){
    const deep=fallen(x,z)
    if(cover(x,z)==='road'||onRiver(x,z))expect(deep).toBeLessThan(.3)
    if(deep>.35)snowy++
  }
  expect(snowy).toBeGreaterThan(100)
  for(let i=0;i<60;i+=3){expect(fallen(at.x+i,at.z)).toBeGreaterThan(.3);expect(fallen(at.x+i,at.z)).toBeLessThan(.95)}
  setWinter(false)
  expect(fallen(at.x,at.z)).toBe(0)
})

test('a track stays pressed, beside another, and is never raised',()=>{
  const {x,z}=at,before=fallen(x+5,z)
  press(x,z,x+10,z,.4,.2);press(x,z+.8,x+10,z+.8,.17,.1)
  expect(depthAt(x+5,z)).toBeCloseTo(.2,1)
  expect(depthAt(x+5,z+.8)).toBeCloseTo(.1,1)
  expect(depthAt(x+5,z+.45)).toBeCloseTo(fallen(x+5,z+.45),2)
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
  const ground=groundHeight(at.x,at.z,undefined,false),feet=wading(at.x,at.z)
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
      const p=v.pos,over=p.y-groundHeight(p.x,p.z,p.y,false)
      if(!v.airborne){expect(over).toBeGreaterThan(-.01);expect(over).toBeLessThan(fallen(p.x,p.z)+.12)}
      if(v.pos.x<x+30)runs[i]={speed:v.speed,sink:v.sink}
      tracks.update(v,[[-.5,-1,.17,SKI],[.5,-1,.17,SKI],[0,.6,.5,TRACK]],walker,false)
    }
  }
  expect(runs[9].sink).toBeLessThan(runs[0].sink/2)
  expect(runs[9].speed).toBeGreaterThan(runs[0].speed*1.05)
})
