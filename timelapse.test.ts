import {expect,test} from 'vitest'
import {autumn,passSeason,season,setSeason,setWinter,snow,winter} from './season.js'
import {cut,filming,roll,wind} from './timelapse.js'

test('the season turns on film without a jump, back again from where it is, and at once without one',()=>{
  setWinter(false);expect(snow.value).toBe(0)
  const play=(frames:number,way:number)=>{
    for(let i=0;i<frames;i++){
      const before=snow.value
      wind(1/60);passSeason()
      expect((snow.value-before)*way).toBeGreaterThanOrEqual(0);expect(Math.abs(snow.value-before)).toBeLessThan(.02)
    }
  }
  roll(3);setWinter(true);expect(snow.value).toBe(0)
  play(90,1);expect(snow.value).toBeCloseTo(.5,1)
  roll(3);setWinter(false);play(179,-1);expect(filming()).toBe(true)
  play(2,-1);expect(filming()).toBe(false);expect(snow.value).toBe(0)
  roll(3);setWinter(true);play(30,1);cut();passSeason();expect(snow.value).toBe(1)
})

test('autumn is a summer in other colours, and the film goes between all three seasons',()=>{
  setSeason('summer')
  for(const to of ['autumn','winter','autumn','summer','winter','summer'] as const){
    const was=season
    roll(3);setSeason(to);expect(winter).toBe(to==='winter');expect(localStorage.getItem('yoajo.season')).toBe(to)
    for(let i=0;i<90;i++){wind(1/60);passSeason()}
    expect(autumn.value).toBeCloseTo([was,to].includes('autumn')?.5:0,1);expect(snow.value).toBeCloseTo([was,to].includes('winter')?.5:0,1)
    for(let i=0;i<91;i++){wind(1/60);passSeason()}
    expect([autumn.value,snow.value]).toEqual([+(to==='autumn'),+(to==='winter')])
  }
})
