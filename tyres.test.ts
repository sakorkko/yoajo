import {expect,test} from 'vitest'
import {hitsOf,rollMix,type Ground,type Rolling} from './tyres.js'

const at=(on:Ground,speed:number,more:Partial<Rolling>={})=>rollMix({on,tall:false,speed,worn:false,wet:0,skid:0,...more})
const heard=({level}:ReturnType<typeof rollMix>)=>Object.entries(level).filter(([,v])=>v>.01).map(([name])=>name)

test('every ground has a sound of its own, louder with speed and silent at rest',()=>{
  expect(heard(at('asphalt',20))).toEqual(['asphalt'])
  expect(heard(at('gravel',2))).toEqual(['gravel-slow'])
  expect(heard(at('gravel',20))).toEqual(['gravel'])
  expect(heard(at('grass',20))).toEqual(['turf'])
  expect(heard(at('grass',20,{tall:true}))).toEqual(['grass'])
  for(const on of ['packed','snow','ice'] as const)expect(heard(at(on,20))).toEqual([on])
  for(const on of ['asphalt','gravel','grass','packed','snow','ice'] as const){
    expect(heard(at(on,0))).toEqual([])
    const [slow,fast]=[8,30].map(v=>Math.hypot(...Object.values(at(on,v).level)))
    expect(fast).toBeGreaterThan(slow)
  }
})

test('the wet road takes the place of the dry one, and a slide quietens the rolling',()=>{
  expect(heard(at('asphalt',20,{wet:1}))).toEqual([])
  expect(at('gravel',20,{skid:1}).level.gravel).toBeLessThan(.5*at('gravel',20).level.gravel)
})

test('stones fly on gravel only, more of them under throttle',()=>{
  const often=(gas:boolean)=>hitsOf({on:'gravel',tall:false,speed:20,worn:false,wet:0,skid:0},gas)!.often
  expect(often(true)).toBeGreaterThan(often(false))
  expect(hitsOf({on:'asphalt',tall:false,speed:20,worn:false,wet:0,skid:0},true)).toBeUndefined()
})
