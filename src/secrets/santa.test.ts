import {beforeAll,expect,test} from 'vitest'
import {mount,place,rides,vehicle as v} from '../rides/driving.js'
import '../town/placement.js'
import {setWinter} from '../weather/season.js'
import {cover} from '../map/surfaces.js'
import {createWalker} from '../people/walking.js'

let santa:typeof import('./santa.js')
beforeAll(async()=>{
  // secrets.ts writes to these.
  document.body.innerHTML='<p id="secrets"></p>'
  santa=await import('./santa.js')
})

test('the helicopter that keeps up with Joulupukki gets a present on a road, and whoever reaches it opens it',()=>{
  setWinter(true);mount(rides.heli);place(1190,-355)
  const s=santa.createSanta(),walker=createWalker(),step=()=>s.step({dt:.1,p:v.pos,v,walker,racing:false})
  s.wait=0;v.height=60
  step()
  // Left alone, he flies past and away.
  for(let t=0;s.flight&&t<120;t+=.1)step()
  expect(s.flight).toBeUndefined()
  expect(s.gift).toBeUndefined()
  s.wait=0;step()
  for(let t=0;t<5.5;t+=.1){v.pos.set(s.flight!.x+30,s.flight!.y,s.flight!.z);step()}
  const at=santa.drop.at!
  expect(cover(at.x,at.z)).toBe('road')
  for(let t=0;t<30;t+=.1)expect(step()).toBe(false)
  mount(rides.coupe);place(at.x,at.z)
  expect(step()).toBe(true)
  expect(santa.drop.at).toBeUndefined()
})
