import {expect,test} from 'vitest'
import {drive,vehicle} from '../rides/driving.js'
import {houses} from './houses.js'
import {landmarkModels,landmarks,modelAt} from './landmarks.js'
import './placement.js'
import {coast} from '../rides/rides.js'
import {setWinter} from '../weather/season.js'
import {turfNet} from './sports.js'
import {cover,groundHeight} from '../map/surfaces.js'
import town from '../map/town.js'

test('every landmark has a model, and its footprints are on the map and its own',()=>{
  const sources=Object.keys(import.meta.glob('../../models/*.sculta')),onMap=new Set(town.buildings.map(([,name])=>name))
  expect(landmarkModels.filter(model=>!sources.includes(`../../models/${model}.sculta`))).toEqual([])
  const names=Object.values(landmarks).flatMap(({at,covers=[],roofs=[]})=>[...at,...covers,...roofs])
  expect(names.filter(name=>!onMap.has(name))).toEqual([])
  expect(names.filter((name,i)=>names.indexOf(name)!==i)).toEqual([])
})

test('building ids are unique, and every look belongs to a building without a model',()=>{
  const names=new Map(town.buildings.map(([,name,,id])=>[id,name]))
  expect(names.size).toBe(town.buildings.length)
  expect(Object.keys(houses).filter(id=>{
    const name=names.get(+id)
    return name===undefined||modelAt.has(name)
  })).toEqual([])
})

function ram(x:number,z:number,angle:number){
  vehicle.pos.set(x,groundHeight(x,z),z)
  vehicle.angle=angle;vehicle.speed=0
  for(let t=0;t<4;t+=1/120)drive(1/120,{...coast,gas:true})
  expect(vehicle.speed).toBe(0)
  return vehicle.pos
}

test("the fence and the playhouse in Pikku-Peikon Pesä's yard stop a car",()=>{
  setWinter(false)
  // West into the fence at x 1214.5, then south inside the yard into the playhouse at z -566.7.
  expect(ram(1223,-572.5,-Math.PI/2).x).toBeGreaterThan(1215)
  const inside=ram(1211.1,-574.7,Math.PI)
  expect(inside.z).toBeGreaterThan(-573)
  expect(inside.z).toBeLessThan(-567.5)
})

// Drives in a straight line between two spots in a model's own frame and returns where along it the car ends up.
function through(name:string,[a,b]:number[],[c,d]:number[]){
  const [[x,z],[u,v]]=town.buildings.find(([,n])=>n===name)![2],yaw=Math.atan2(x-u,z-v),sin=Math.sin(yaw),cos=Math.cos(yaw)
  const [from,to]=[[a,b],[c,d]].map(([a,b])=>({x:x+a*cos-b*sin,z:z-a*sin-b*cos})),length=Math.hypot(to.x-from.x,to.z-from.z)
  vehicle.pos.set(from.x,groundHeight(from.x,from.z),from.z)
  vehicle.angle=Math.atan2(to.x-from.x,from.z-to.z);vehicle.speed=5
  const at=()=>Math.hypot(vehicle.pos.x-from.x,vehicle.pos.z-from.z)
  for(let t=0;t<20&&at()<length;t+=1/120)drive(1/120,{...coast,gas:vehicle.speed<6})
  return at()/length
}

test("a car gets into Lapinniemi school's courtyard under the walkway's roof, and only the posts and walls stop it",()=>{
  setWinter(false)
  expect(through('Lapinniemen koulu',[-1.8,-4],[-1.8,60])).toBeGreaterThanOrEqual(1)
  expect(through('Lapinniemen koulu',[20,35],[20,24])).toBeLessThan(1)
  expect(through('Lapinniemen koulu',[-3.2,2],[-3.2,30])).toBeLessThan(.4)
})

test("Kuksa's pump roof is open to drive under",()=>{
  setWinter(false)
  expect(through('Neste Tervakuksa',[-11.6,-10],[-11.6,22])).toBeGreaterThanOrEqual(1)
})

test("the net round Lapinniemi school's pitch stops a car on every side, even in a jump, and is open at the path",()=>{
  setWinter(false)
  const stops=([a,b]:number[],[c,d]:number[])=>{const x=(a+c)/2,z=(b+d)/2;return cover(x,z,groundHeight(x,z)+4)==='solid'}
  expect(turfNet.slice(1).map((p,i)=>stops(turfNet[i],p))).toEqual([true,true,true,true])
  expect(stops(turfNet[0],turfNet.at(-1)!)).toBe(false)
})
