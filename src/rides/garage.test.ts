import {beforeEach,expect,test,vi} from 'vitest'
import * as garage from './garage.js'
import type {GarageName} from './rides.js'
import * as saves from '../page/saves.js'
import * as secrets from '../secrets/secrets.js'

const names:GarageName[]=['felicia','w124','trike','bus','coupe','heli','skidoo','lynx','potkuri','tractor','worksled']
const put=(all:Record<string,string>)=>{for(const [name,value] of Object.entries(all))localStorage.setItem('yoajo.'+name,value)}
const stored=()=>Object.fromEntries(Object.entries(localStorage).map(([name,value])=>[name.replace('yoajo.',''),value as string]))
/** Reads the storage as a page loaded anew does. */
function visit(){
  saves.settle();secrets.recall()
  return {...garage,...secrets,...saves,playing:saves.mode,open:()=>names.filter(name=>!garage.lock(name))}
}
beforeEach(()=>localStorage.clear())

test('a new player is asked, nothing is kept until they pick, and the mode is remembered',()=>{
  const first=visit(),then=vi.fn()
  first.whenPicked(then);first.keep('ride','felicia')
  expect([first.playing,first.open(),stored()]).toEqual([undefined,['felicia'],{}])
  expect(then).not.toHaveBeenCalled()
  first.pick('free')
  expect(then).toHaveBeenCalledOnce()
  expect(first.open()).toEqual(names)
  expect(visit().playing).toBe('free')
})

test('the story opens each ride and paint with what is found, and free play has all of them open',()=>{
  put({mode:'story'})
  const story=visit()
  expect(story.open()).toEqual(['felicia'])
  expect(story.shut('duck')).toBe('duck')
  for(const secret of ['errand3','lynx','worksled','tractor','duck'] as const)story.find(secret)
  expect(story.open()).toEqual(['felicia','bus','lynx','tractor','worksled'])
  expect(story.shut('duck')).toBeUndefined()
  put({mode:'free'})
  const free=visit()
  expect(free.open()).toEqual(names)
  expect([free.shut('duck'),free.has('duck')]).toEqual([undefined,false])
})

test('each mode keeps its own finds, ride, place, livery and paints',()=>{
  put({mode:'free'})
  const free=visit()
  free.find('duck');free.keep('ride','heli');free.keep('place','a');free.keep('paint.heli','Gold')
  put({mode:'story'})
  const story=visit()
  expect([story.has('duck'),story.ownRide(),story.kept('place'),story.kept('paint.heli')]).toEqual([false,'felicia',null,null])
  story.find('errand1');story.keep('ride','w124');story.keep('place','b');story.keep('green','true')
  put({mode:'free'})
  const back=visit()
  expect([back.has('duck'),back.has('errand1'),back.ownRide(),back.kept('place'),back.kept('green')]).toEqual([true,false,'heli','a',null])
  put({mode:'story'})
  expect(visit().ownRide()).toBe('w124')
})

test('whoever had played before the errands goes on in free play, and their errands move to the story',()=>{
  put({rides:'all',ride:'heli',place:'a',secrets:'duck,errand1,lynx,errand2','paint.heli':'Iris',plate:'ABC-123'})
  const free=visit()
  expect([free.playing,free.ownRide(),free.open()]).toEqual(['free','heli',names])
  expect(stored()).toEqual({mode:'free',ride:'heli',place:'a',secrets:'duck,lynx','story.secrets':'errand1,errand2','paint.heli':'Iris',plate:'ABC-123'})
  const before=stored()
  visit()
  expect(stored()).toEqual(before)
})

test('so does whoever has not been back since',()=>{
  put({ride:'coupe'})
  expect(visit().playing).toBe('free')
  expect(stored()).toEqual({mode:'free',ride:'coupe'})
})

test('whoever has been winning their rides goes on in the story with all they have',()=>{
  put({rides:'won',ride:'w124',place:'a',secrets:'errand1,duck',green:'true',paint:'Iris','paint.w124':'Citrus',plate:'ABC-123','best.loop.w124':'70'})
  const story=visit()
  expect([story.playing,story.ownRide(),story.has('duck')]).toEqual(['story','w124',true])
  expect(stored()).toEqual({mode:'story','story.ride':'w124','story.place':'a','story.secrets':'errand1,duck','story.green':'true','story.paint':'Iris','story.paint.w124':'Citrus',plate:'ABC-123','best.loop.w124':'70'})
})

test('a saved ride that is locked or unknown gives way to the Felicia',()=>{
  put({mode:'story'})
  const {find,keep,ownRide}=visit()
  for(const saved of ['coupe','toString','car-suv']){keep('ride',saved);expect(ownRide(),saved).toBe('felicia')}
  find('errand1');keep('ride','w124')
  expect(ownRide()).toBe('w124')
})

test('starting over empties the story and nothing else',()=>{
  put({mode:'story',ride:'heli',secrets:'duck','paint.heli':'Gold','best.loop.w124':'70','story.ride':'w124','story.secrets':'errand1,gnome3','story.place':'a','story.paint.w124':'Citrus'})
  const old=visit()
  // The page saves its place as it goes.
  old.emptyStory();old.keep('place','b')
  expect(stored()).toEqual({mode:'story',ride:'heli',secrets:'duck','paint.heli':'Gold','best.loop.w124':'70'})
  const {open,ownRide}=visit()
  expect([open(),ownRide()]).toEqual([['felicia'],'felicia'])
})
