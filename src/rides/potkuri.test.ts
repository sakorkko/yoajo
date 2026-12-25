import {beforeAll,expect,test} from 'vitest'
import {coast,drive,mount,rides,vehicle} from './driving.js'
import '../town/placement.js'
import {setWinter} from '../weather/season.js'
import {cover,groundHeight} from '../map/surfaces.js'
import town from '../map/town.js'
import {createWalker,stepWalk} from '../people/walking.js'

const [[x,z],[u,w]]=town.buildings.find(([,name])=>name==='Kaasilantie, lato')![2],yaw=Math.atan2(x-u,z-w),sin=Math.sin(yaw),cos=Math.cos(yaw)
/** A point of the barn's model on the map. */
const at=(a:number,b:number)=>[x+a*cos-b*sin,z-a*sin-b*cos] as const

// Walks straight from one point of the barn towards another and returns how far from it one ends up.
function walk(from:readonly [number,number],to:readonly [number,number]){
  const walker=createWalker(),[a,b]=at(...from),[c,d]=at(...to)
  walker.active=true;walker.pos.set(a,groundHeight(a,b),b);walker.yaw=Math.atan2(c-a,b-d)
  let nearest=Infinity
  for(let t=0;t<13;t+=1/120){
    stepWalk(walker,1/120,{forward:1,right:0,sprint:false,jump:false})
    nearest=Math.min(nearest,Math.hypot(walker.pos.x-c,walker.pos.z-d))
  }
  return nearest
}

test('one walks into the barn through its door to the kick-sled, but not through its walls',()=>{
  const sled=[3.6,2.5] as const
  for(const cold of [true,false]){
    setWinter(cold)
    expect(walk([-3,3.1],sled)).toBeLessThan(.2)
    expect(walk([3.6,-3],sled)).toBeGreaterThan(2)
    expect(walk([9,2.5],sled)).toBeGreaterThan(2)
    expect(walk([-3,1.4],[3.6,1.4])).toBeGreaterThan(3)
  }
})

// The mean km/h over the last five of 25 seconds of kicking, on ground without an end.
function pace(px:number,pz:number,ground:string,shift=false){
  mount(rides.potkuri)
  vehicle.pos.set(px,groundHeight(px,pz),pz)
  expect(cover(px,pz,vehicle.pos.y)).toBe(ground)
  let sum=0
  for(let i=0;i<3000;i++){
    vehicle.pos.set(px,groundHeight(px,pz),pz)
    drive(1/120,{...coast,gas:true,shift})
    if(i>=2400)sum+=vehicle.speed*3.6/600
  }
  return sum
}
const street=[247,80.2] as const,pasture=at(-10,3),river=[765,-328] as const
beforeAll(()=>{vehicle.angle=0})

test('the kick-sled flies on ice, runs on a snowy road, and drags in deep snow and on bare asphalt',()=>{
  setWinter(true)
  const road=pace(...street,'road')
  expect(road).toBeGreaterThan(14);expect(road).toBeLessThan(18)
  expect(pace(...street,'road',true)).toBeGreaterThan(road+2)
  const ice=pace(river[0],river[1],'ice')
  expect(ice).toBeGreaterThan(23);expect(ice).toBeLessThan(29)
  expect(pace(...pasture,'snow')).toBeLessThan(8)
  setWinter(false)
  const asphalt=pace(...street,'road')
  expect(asphalt).toBeGreaterThan(5);expect(asphalt).toBeLessThan(9)
})
