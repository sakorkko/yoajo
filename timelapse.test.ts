import {expect,test} from 'vitest'
import {passSeason,setWinter,snow} from './season.js'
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
