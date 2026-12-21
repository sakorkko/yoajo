import {expect,test} from 'vitest'
import {drive,vehicle} from './driving.js'
import {houses} from './houses.js'
import {landmarkModels,landmarks,modelAt} from './landmarks.js'
import './placement.js'
import {coast} from './rides.js'
import {setWinter} from './season.js'
import {groundHeight} from './surfaces.js'
import town from './town.js'

test('every landmark has a model, and its footprints are on the map and its own',()=>{
  const sources=Object.keys(import.meta.glob('./models/*.sculta')),onMap=new Set(town.buildings.map(([,name])=>name))
  expect(landmarkModels.filter(model=>!sources.includes(`./models/${model}.sculta`))).toEqual([])
  const names=Object.values(landmarks).flatMap(({at,covers=[]})=>[...at,...covers])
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
