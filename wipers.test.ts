import {expect,test} from 'vitest'
import {Beat} from './wipers.js'

// Runs the wipers for `seconds` in rain of strength `need` and tells how many strokes begin and how far across they end.
function run(beat:Beat,seconds:number,need:number){
  let strokes=0
  for(let i=0;i<seconds*60;i++){
    const {age}=beat
    beat.tick(1/60,need)
    if(beat.age<age)strokes++
  }
  return strokes
}

test('they rest between strokes in drizzle and go fastest in a storm',()=>{
  const [drizzle,rain,storm]=[.1,.55,1].map(need=>run(new Beat(),60,need))
  expect(drizzle).toBeGreaterThan(8);expect(drizzle).toBeLessThan(15)
  expect(rain).toBeGreaterThan(30);expect(rain).toBeLessThan(40)
  expect(storm).toBeGreaterThan(65)
})
test('they finish the stroke when the rain stops, and then stay at rest',()=>{
  const beat=new Beat()
  run(beat,.5,1)
  expect(beat.across).toBeGreaterThan(.3)
  expect(run(beat,30,0)).toBe(0)
  expect(beat.across).toBe(0)
  expect(beat.tick(1/60,0)).toBe(false)
})
