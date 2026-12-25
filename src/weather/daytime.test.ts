import {expect,test,vi} from 'vitest'

test('a saved kaamos opens as the evening: the sun\'s sky, with the lamps lit',async()=>{
  vi.stubGlobal('localStorage',{getItem:()=>'kaamos',setItem(){},removeItem(){}})
  const {roll,wind}=await import('./timelapse.js')
  const {daylight,night,passTime,setTime,share,time}=await import('./daytime.js')
  expect(time).toBe('evening')
  expect(daylight.value).toBe(1);expect(night.value).toBeGreaterThan(.5)
  // Changing one's mind halfway never leaves it darker or brighter than the times it passes between.
  for(const to of ['night','day','evening','night'] as const){
    roll(3);setTime(to)
    for(let i=0;i<5;i++){wind(.25);passTime();expect(share.night+share.evening+share.day).toBeCloseTo(1)}
  }
  wind(3);passTime()
  expect(daylight.value).toBe(0);expect(night.value).toBe(1)
})

test('left to themselves day, evening and night follow each other, and picking one stops that',async()=>{
  const day=await import('./daytime.js'),seen=[day.time]
  const pass=(seconds:number)=>{for(let t=0;t<seconds;t+=.5){const before=day.clock;day.passTime(.5);expect((day.clock-before+3)%3).toBeLessThan(.02);if(seen.at(-1)!==day.time)seen.push(day.time)}}
  day.cycle();pass(900)
  expect(seen).toEqual(['night','day','evening','night'])
  day.setTime('day');pass(900)
  expect([day.time,day.clock,day.cycling]).toEqual(['day',1,false])
})
