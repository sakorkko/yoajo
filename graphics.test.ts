import {beforeEach,expect,test} from 'vitest'
import {choose,choosePreset,graphics,names,preset,presets,restore,settings} from './graphics.js'

beforeEach(()=>{localStorage.removeItem('yoajo.graphics');localStorage.removeItem('yoajo.perf');restore()})

test('a new player gets the full look, and every preset is told apart from the others',()=>{
  expect(preset()).toBe('high')
  for(const to of presets){
    choosePreset(to)
    expect(preset()).toBe(to)
    for(const name of names)expect(Object.keys(settings[name].choices),name).toContain(graphics[name])
  }
})

test('changing one setting makes a mix of one’s own, and changing it back the preset again',()=>{
  choosePreset('medium')
  choose('shadows','off')
  expect(preset()).toBeUndefined()
  expect(graphics.plants).toBe('near')
  choose('shadows',settings.shadows.medium)
  expect(preset()).toBe('medium')
})

test('both a preset and a mix are there on the next visit',()=>{
  choosePreset('low');Object.assign(graphics,{shadows:'sharp'});restore()
  expect(preset()).toBe('low')
  choose('plants','full')
  const mix={...graphics}
  Object.assign(graphics,{plants:'off',shadows:'sharp'});restore()
  expect(graphics).toEqual(mix)
})

test('a mix saved before a setting existed, or with a choice that is gone, takes the full look for it',()=>{
  localStorage.setItem('yoajo.graphics','{"shadows":"off","plants":"gone"}');restore()
  expect(graphics.shadows).toBe('off')
  expect(graphics.plants).toBe(settings.plants.high)
  expect(graphics.weather).toBe(settings.weather.high)
})

test('the old switch for light graphics becomes the low preset, once',()=>{
  localStorage.setItem('yoajo.perf','true');restore()
  expect(preset()).toBe('low')
  choosePreset('high');restore()
  expect(preset()).toBe('high')
  localStorage.setItem('yoajo.perf','false');restore()
  expect(preset()).toBe('high')
})
