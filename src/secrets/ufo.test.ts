import * as T from 'three/webgpu'
import {beforeAll,expect,test,vi} from 'vitest'

vi.mock('./secrets.js',async real=>({...await real<typeof import('./secrets.js')>(),find:vi.fn()}))
import {setTime} from '../weather/daytime.js'
import {mount,nearest,place,rides,vehicle} from '../rides/driving.js'
import type {Models} from './eggs.js'
import '../town/placement.js'
import {find} from './secrets.js'
import {setWinter} from '../weather/season.js'
import {blocked} from '../map/surfaces.js'
import {abduction,addUfo,spot,wakings} from './ufo.js'
import {createWalker} from '../people/walking.js'

const moves:number[][]=[]
let ufo:ReturnType<typeof addUfo>
beforeAll(()=>{setTime('night');ufo=addUfo(new T.Scene(),{ufo:[]} as unknown as Models,(x,z)=>{moves.push([x,z]);place(x,z);abduction.stop()})})
// Seconds under the light, or wherever the vehicle is.
function pass(seconds:number,racing=false){
  for(let t=0;t<seconds;t+=1/60)ufo({dt:1/60,p:vehicle.pos,v:vehicle,walker:createWalker(),camera:new T.PerspectiveCamera(),photo:false,honking:false,racing})
}

test('a car gets from Viiantie through the south gate to the light, and wakes up on a clear road far away',()=>{
  setWinter(true)
  for(const ride of [rides.coupe,rides.bus]){
    mount(ride)
    const way=[[2042,162],[2060,161],[2090,158],[2099,146],[2098,74],[2103.5,60],[2103.5,48],[2094,29],[2084,28],[spot.x,spot.z]]
    for(let i=1;i<way.length;i++){
      const [[x,z],[u,w]]=[way[i-1],way[i]],l=Math.hypot(u-x,w-z),angle=Math.atan2(u-x,z-w)
      for(let s=0;s<l;s+=.5)expect(blocked(x+(u-x)*s/l,z+(w-z)*s/l,angle,vehicle),`${ride===rides.bus?'bus':'car'} ${x+(u-x)*s/l},${z+(w-z)*s/l}`).toBe(false)
    }
    for(const [x,z] of wakings){
      place(x,z)
      expect(nearest(x,z).distance,`${x},${z}`).toBeLessThan(12)
      expect(blocked(vehicle.pos.x,vehicle.pos.z,vehicle.angle,vehicle),`${x},${z}`).toBe(false)
      expect(Math.hypot(vehicle.pos.x-spot.x,vehicle.pos.z-spot.z)).toBeGreaterThan(600)
    }
  }
})

test('the engine stays dead only as long as the light holds the car',()=>{
  mount(rides.coupe)
  const under=()=>{vehicle.pos.x=spot.x;vehicle.pos.z=spot.z}
  under();pass(1,true)
  expect(abduction.dead).toBe(false)
  vehicle.speed=20;pass(1)
  expect(abduction.dead).toBe(true)
  // Every overlay and teleport stops it.
  abduction.stop()
  expect(abduction).toMatchObject({dead:false,power:1})
  pass(1);place(0,0);pass(.1)
  expect(abduction).toMatchObject({dead:false,power:1})
  // So does the day.
  under();pass(1);setTime('day');pass(.1)
  expect(abduction).toMatchObject({dead:false,power:1})
  setTime('night');pass(3.7)
  expect(moves).toHaveLength(1);expect(find).toHaveBeenCalledWith('ufo')
  expect(abduction).toMatchObject({dead:false,power:1})
  under();pass(5)
  expect(moves).toHaveLength(1)
})
