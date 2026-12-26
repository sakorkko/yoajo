import {expect,test,vi} from 'vitest'
import {camperAt,campers} from './campers.js'
import {FIRE,camps,inCampAt,middleOf} from './laavut.js'
import {pick} from '../page/saves.js'
import {setWinter} from '../weather/season.js'
import {CAMPERS,campersFound,find,whenFound} from './secrets.js'
import '../town/placement.js'
import {footing,groundHeight,inside} from '../map/surfaces.js'
import {footBlocked} from '../people/walking.js'

test('every lean-to stands on dry open land with its fire on the same ground, and one can walk up to its gnome',()=>{
  expect(campers).toHaveLength(CAMPERS)
  for(const winter of [true,false]){
    setWinter(winter)
    camps.forEach((camp,i)=>{
      // Nobody sits at the last, Tikanmonttu's.
      const [fx,fz]=inCampAt(camp,0,FIRE),[x,z]=camperAt[i]??middleOf(camp)
      expect(inside(camp.x,camp.z)&&inside(x,z)).toBe(true)
      expect([footing(x,z),footing(camp.x,camp.z),footing(fx,fz)]).not.toContain('ice')
      expect(Math.abs(groundHeight(fx,fz)-groundHeight(camp.x,camp.z)),`fire ${i}`).toBeLessThan(.6)
      const around=Array.from({length:16},(_,k)=>[x+2*Math.cos(k*Math.PI/8),z+2*Math.sin(k*Math.PI/8)])
      expect(around.some(([u,w])=>!footBlocked(u,w,groundHeight(u,w))),`gnome ${i}`).toBe(true)
    })
  }
})

test('the ember paint waits for the last of the gnomes at the lean-tos',()=>{
  pick('story')
  const unlock=vi.fn()
  whenFound('campers',unlock)
  for(let i=0;i<CAMPERS;i++){
    expect(campersFound()).toBe(i)
    find(`camper${i}`);find(`camper${i}`)
  }
  expect(campersFound()).toBe(CAMPERS)
  expect(unlock).not.toHaveBeenCalled()
  find('campers')
  expect(unlock).toHaveBeenCalledOnce()
  expect(localStorage.getItem('yoajo.story.secrets')).toContain('campers')
})
