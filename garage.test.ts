import {beforeEach,expect,test} from 'vitest'
import {giveBack,lock,ownRide,settle} from './garage.js'
import type {GarageName} from './rides.js'
import {find,forget} from './secrets.js'

const names:GarageName[]=['felicia','w124','trike','bus','coupe','heli','skidoo','lynx','potkuri','tractor','worksled']
const open=()=>names.filter(name=>!lock(name))
beforeEach(()=>{
  forget('errand1','errand3','errand7','lynx','worksled','duck','gnome3','tractor')
  localStorage.clear()
})

test('a new player has the Felicia alone, also when a reload finds it saved, and then what they win',()=>{
  settle()
  expect(open()).toEqual(['felicia'])
  localStorage.setItem('yoajo.ride','felicia');settle()
  expect(open()).toEqual(['felicia'])
  find('errand3')
  expect(open()).toEqual(['felicia','bus'])
  find('lynx');settle()
  expect(open()).toEqual(['felicia','bus','lynx'])
  find('worksled')
  expect(open()).toEqual(['felicia','bus','lynx','worksled'])
})

test('whoever has played before has all rides but those behind a secret',()=>{
  localStorage.setItem('yoajo.ride','heli');settle()
  expect(open()).toEqual([...names.slice(0,8),'worksled'])
  expect(ownRide()).toBe('heli')
  find('tractor')
  expect(open()).toEqual([...names.slice(0,8),'tractor','worksled'])
})

test('a saved ride that is locked or unknown gives way to the Felicia',()=>{
  settle()
  expect(ownRide()).toBe('felicia')
  for(const saved of ['coupe','toString','car-suv']){localStorage.setItem('yoajo.ride',saved);expect(ownRide(),saved).toBe('felicia')}
  find('errand1');localStorage.setItem('yoajo.ride','w124')
  expect(ownRide()).toBe('w124')
})

test('starting over takes back the errands, the sleds found and the rides, and leaves the rest',()=>{
  localStorage.setItem('yoajo.ride','lynx');localStorage.setItem('yoajo.paint.felicia','Citrus');settle()
  for(const secret of ['errand1','errand7','lynx','worksled','duck','gnome3','tractor'] as const)find(secret)
  giveBack();settle()
  expect(open()).toEqual(['felicia','tractor'])
  expect(ownRide()).toBe('felicia')
  expect(localStorage.getItem('yoajo.secrets')).toBe('duck,gnome3,tractor')
  expect(localStorage.getItem('yoajo.paint.felicia')).toBe('Citrus')
})
