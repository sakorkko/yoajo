import {expect,test} from 'vitest'
import {createPace} from './pace.js'

/** Goes through steps that take `real` ms on a machine for which `usual` was guessed, and returns the share shown every 100 ms. */
function run(usual:Record<string,number>,real:Record<string,number>,told:string[]=[],slowness=1){
  const pace=createPace(usual,slowness),shown:number[]=[]
  let at=0
  for(const [name,ms] of Object.entries(real)){
    if(at)pace.enter(name,at)
    for(let t=0;t<ms;t+=100){if(told.includes(name))pace.reached(t/ms);shown.push(pace.share(at+t))}
    at+=ms
  }
  return shown
}
const usual={load:4000,plant:2000,build:3000,warm:6000}
/** How far the shown share is from the share of the time, at its worst. */
const worst=(shown:number[])=>Math.max(...shown.map((share,i)=>Math.abs(share-i/shown.length)))

test('the bar goes evenly when the steps take what they usually do',()=>{
  expect(worst(run(usual,usual))).toBeLessThan(.06)
})

test('on a slower machine and network it finds the right speed and never goes back, stands still or gets to the end by itself',()=>{
  const shown=run(usual,{load:9000,plant:7000,build:10500,warm:21000},['load','warm'],3)
  expect(worst(shown)).toBeLessThan(.25)
  for(let i=1;i<shown.length;i++)expect(shown[i]).toBeGreaterThan(shown[i-1])
  expect(shown.at(-1)).toBeGreaterThan(.85)
  expect(shown.at(-1)).toBeLessThan(1)
})

test('a step that hangs slows it down more and more',()=>{
  const shown=run(usual,{load:4000,plant:60000})
  expect(shown.at(-1)).toBeLessThan(1)
  expect(shown.at(-1)!-shown.at(-100)!).toBeLessThan(.12)
})
