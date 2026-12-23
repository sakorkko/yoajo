import {expect,test,vi} from 'vitest'

test('a saved kaamos opens as the evening: the sun\'s sky, with the lamps lit',async()=>{
  vi.stubGlobal('localStorage',{getItem:()=>'kaamos',setItem(){}})
  const {daylight,night,passTime,setTime,share,time}=await import('./daytime.js')
  expect(time).toBe('evening')
  expect(daylight.value).toBe(1);expect(night.value).toBeGreaterThan(.5)
  // Changing one's mind halfway never leaves it darker or brighter than the times it passes between.
  for(const to of ['night','day','evening','night'] as const){
    setTime(to)
    for(let i=0;i<5;i++){passTime(.1);expect(share.night+share.evening+share.day).toBeCloseTo(1)}
  }
  passTime(2)
  expect(daylight.value).toBe(0);expect(night.value).toBe(1)
})
