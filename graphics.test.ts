import {beforeEach,expect,test} from 'vitest'
import {forgive,recall} from './guard.js'
import {automatic,choose,chooseAutomatic,chooseFocus,choosePreset,chooseStyle,chooseTarget,graphics,look,names,preset,presets,restore,scale,settings,target,watched} from './graphics.js'

beforeEach(()=>{for(const key of ['yoajo.graphics','yoajo.graphics.taken','yoajo.target','yoajo.loading','yoajo.perf'])localStorage.removeItem(key);restore()})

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
  choosePreset('low');Object.assign(graphics,{shadows:'on'});restore()
  expect(preset()).toBe('low')
  choose('plants','full')
  const mix={...graphics}
  Object.assign(graphics,{plants:'off',shadows:'on'});restore()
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

/** So many seconds of driving with frames that take the processor and the graphics card so many ms. */
function drive(seconds:number,work:number,gpu:number){
  for(let t=0;t<seconds*1000;){const gap=Math.max(16.7,work,gpu);t+=gap;watched({gap,work,gpu,driving:true})}
}
test('left to itself the game draws a smaller picture first and keeps the plants, and starts from there on the next visit',()=>{
  expect([automatic,scale(),target]).toEqual([true,1,60])
  drive(2.5,6,24)
  const size=scale(),found={...graphics}
  expect(size).toBeLessThan(1)
  expect(graphics.fsr).not.toBe('off')
  expect(graphics.plants).toBe('full')
  restore()
  expect([automatic,scale(),{...graphics}]).toEqual([true,size,found])
})

test('a processor that is late gives up other things than the size of the picture, and a machine that never manages all of it',()=>{
  drive(4,24,6)
  expect(scale()).toBe(1)
  expect(preset()).toBeUndefined()
  drive(60,60,90)
  expect(graphics.plants).toBe('off')
  expect([graphics.fsr,Number.isInteger(1/scale())]).toEqual(['potato',true])
})

test('what the player chooses ends it and stands, with the picture as large as FSR’s name for it says',()=>{
  drive(2.5,6,24)
  choose('glow','off')
  expect(automatic).toBe(false)
  const own={...graphics}
  drive(20,60,60);restore()
  expect(graphics).toEqual(own)
  expect(own.fsr).not.toBe('off')
  chooseAutomatic();chooseTarget(120);restore()
  expect([automatic,target,graphics.glow]).toEqual([true,120,'on'])
})

test('after a loading that died the game starts light and never raises that by itself',()=>{
  localStorage.setItem('yoajo.loading','{"deaths":1}');recall();restore()
  drive(120,4,4)
  expect(preset()).toBe('low')
  localStorage.setItem('yoajo.loading','{"deaths":2}');recall();restore()
  expect(preset()).toBe('potato')
  forgive();recall()
})

test('a picture style is the player’s own choice, which no preset touches',()=>{
  expect(look.style).toBe('natural')
  chooseStyle('noir');choosePreset('low');chooseAutomatic();chooseStyle('gone')
  expect(look.style).toBe('noir')
  expect(localStorage.getItem('yoajo.style')).toBe('noir')
})

test('depth of field is off until the player turns it on, and leaves the preset and the style alone',()=>{
  expect(look.focus).toBe(false)
  choosePreset('medium');chooseStyle('film');chooseFocus(true)
  expect([look.focus,look.style,preset()]).toEqual([true,'film','medium'])
  choosePreset('low');chooseStyle('own')
  expect(look.focus).toBe(true)
  expect(localStorage.getItem('yoajo.focus')).toBe('true')
})
