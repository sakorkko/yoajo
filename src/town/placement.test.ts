import {beforeEach,expect,test} from 'vitest'
import {drive,mount,vehicle} from '../rides/driving.js'
import {bays,streetLamps,trees} from './placement.js'
import {coast,rides} from '../rides/rides.js'
import {setWinter} from '../weather/season.js'
import {blocked,cover,groundHeight} from '../map/surfaces.js'

beforeEach(()=>{
  setWinter(false)
  mount(rides.coupe)
})

// Whether a car 7 m south of the spot has a clear run up to it, so that nothing else can be what stops it there.
const open=({x,z}:{x:number,z:number})=>[7,6,5,4,3.5].every(d=>!blocked(x,z+d,0,vehicle)&&cover(x,z+d)!=='solid')
function run({x,z}:{x:number,z:number}){
  vehicle.pos.set(x,groundHeight(x,z+7),z+7)
  vehicle.angle=0;vehicle.speed=6
  let hit=false
  for(let t=0;t<3&&!hit;t+=1/120){drive(1/120,{...coast,gas:true});hit=vehicle.speed<=0}
  expect(hit).toBe(true)
  expect(vehicle.pos.z-z).toBeGreaterThan(1.8)
  expect(vehicle.pos.z-z).toBeLessThan(5)
}

test('a street lamp, a tree and a parked car each stop a car',()=>{
  run(streetLamps.map(lamp=>lamp.foot).find(open)!)
  run(trees.filter(tree=>tree.kind==='pine').find(open)!)
  run(bays.filter(bay=>bay.car).find(open)!)
})

// An iframe has a module graph of its own, so whichever module it imports really is the first.
test.for(['map/roads','map/elevation','town/sawmill','map/sideroads','map/bridge','map/crossings','map/streets','map/surfaces','town/placement'])('%s.ts can be imported first',async name=>{
  const frame=document.body.appendChild(document.createElement('iframe'))
  const load=(frame.contentWindow as Window&typeof globalThis).eval('url=>import(url)') as (url:string)=>Promise<object>
  await expect(load(new URL(`/src/${name}.ts`,location.href).href)).resolves.toBeTruthy()
  frame.remove()
})
