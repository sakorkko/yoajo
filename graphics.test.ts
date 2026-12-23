import {beforeEach,expect,test} from 'vitest'
import {automatic,choose,chooseAutomatic,chooseFocus,choosePreset,chooseStyle,createJudge,graphics,judging,look,names,preset,presets,restore,settings} from './graphics.js'

beforeEach(()=>{for(const key of ['yoajo.graphics','yoajo.graphics.auto','yoajo.perf'])localStorage.removeItem(key);restore()})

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

// Frames as they come on a machine that takes `ms` for one, by preset, with a hitch now and then.
function drive(ms:Record<string,number>,seconds:number,driving=true,work=(gap:number)=>gap){
  const judge=createJudge(),seen=[preset()]
  for(let t=0,n=0;t<seconds*1000&&judging;n++){
    const gap=n%50===49?180:ms[preset()!]
    t+=gap;judge(gap,work(gap),driving)
    if(preset()!==seen.at(-1))seen.push(preset())
  }
  return seen
}
test('the game finds the preset that a machine manages, and keeps it on the next visit',()=>{
  expect(automatic&&judging).toBe(true)
  expect(drive({high:16.7,medium:16.7,low:16.7},20)).toEqual(['high'])
  for(const [ms,way] of [[{high:28,medium:17,low:17},['high','medium']],[{high:28,medium:24,low:17},['high','medium','low']],[{high:90,medium:50,low:30},['high','low']]] as const){
    chooseAutomatic()
    expect(drive(ms,60)).toEqual(way)
    expect(judging).toBe(false)
    restore()
    expect([preset(),automatic,judging]).toEqual([way.at(-1),true,false])
  }
})

test('neither the dive, a menu nor a browser that holds the frame rate at 30 counts against a machine',()=>{
  expect(drive({high:70},20,false)).toEqual(['high'])
  expect(judging).toBe(true)
  expect(drive({high:33.3},20,true,()=>8)).toEqual(['high'])
  expect(judging).toBe(false)
})

test('what the player chooses ends the judging and stands',()=>{
  choosePreset('high')
  expect([automatic,judging]).toEqual([false,false])
  restore()
  expect([preset(),automatic,judging]).toEqual(['high',false,false])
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
