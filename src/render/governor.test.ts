import {expect,test} from 'vitest'
import {createGovernor,type Frame,type Rung} from './governor.js'

const all:Rung[]=[{name:'size',cpu:0,gpu:.15},{name:'far',cpu:.12,gpu:0},{name:'smaller',cpu:0,gpu:.2},{name:'shade',cpu:.2,gpu:.1},{name:'smallest',cpu:0,gpu:.25},{name:'grass',cpu:.1,gpu:.15}]
/** A made-up machine: ms on its processor and its graphics card for a frame with all there is, and how often its screen shows one. */
type Machine={cpu:number,gpu:number,hz?:number,held?:number}
/** Drives for so many seconds, with a hitch now and then, and says what was given up, when that changed and the frames of the last ten seconds. */
function drive(machine:(t:number)=>Machine,seconds:number,{target=60,taken=new Set<string>(),driving=true,ladder=all}={}){
  const step=createGovernor(ladder,taken,()=>target),changes:number[]=[],frames:Frame[]=[]
  for(let t=0,n=1;t<seconds*1000;n++){
    const {cpu,gpu,hz=60,held=hz}=machine(t/1000),shake=1+.05*Math.sin(n*7.3),left=(side:'cpu'|'gpu')=>ladder.reduce((ms,r)=>taken.has(r.name)?ms*(1-r[side]):ms,1)*shake
    const work=cpu*left('cpu'),card=gpu*left('gpu'),every=1000/Math.min(hz,held),gap=n%97?Math.max(1,Math.ceil(Math.max(work,card)/every-1e-9))*every:180
    t+=gap
    if(step({gap,work,gpu:card,driving}))changes.push(t/1000)
    if(t>seconds*1000-10_000&&gap<180)frames.push({gap,work,gpu:card,driving})
  }
  return {taken:[...taken],changes,rate:1000*frames.length/frames.reduce((sum,f)=>sum+f.gap,0)}
}

test('a fast machine gives up nothing',()=>{
  expect(drive(()=>({cpu:6,gpu:9}),120)).toMatchObject({taken:[],changes:[]})
  expect(drive(()=>({cpu:4,gpu:6,hz:144}),120,{target:120}).taken).toEqual([])
})

test('what is late decides what goes, the least missed first, and soon',()=>{
  const card=drive(()=>({cpu:5,gpu:21}),20),processor=drive(()=>({cpu:20,gpu:5}),20)
  expect(card.taken).toEqual(['size','smaller'])
  expect(processor.taken).toEqual(['far','shade'])
  for(const {changes,rate} of [card,processor]){expect(changes[0]).toBeLessThan(3.5);expect(rate).toBeGreaterThan(58)}
})

test('a machine that is far too slow has given up all it can within seconds, and more of one side if the other has nothing left',()=>{
  const {taken,changes}=drive(()=>({cpu:40,gpu:90}),30)
  expect(taken.length).toBe(all.length)
  expect(changes.at(-1)).toBeLessThan(12)
})

test('the very last thing goes only where the lowest target is missed too, and not for a processor that is late',()=>{
  const last=[...all,{name:'squares',cpu:0,gpu:.24,over:18}],given=(machine:Machine,target=60)=>drive(()=>machine,40,{target,ladder:last}).taken
  expect(given({cpu:6,gpu:60})).toContain('squares')
  expect(given({cpu:60,gpu:6})).not.toContain('squares')
  expect(given({cpu:6,gpu:30,hz:120},120)).not.toContain('squares')
})

test('a processor that never manages leaves the picture of a card with time to spare alone',()=>{
  expect(drive(()=>({cpu:60,gpu:6}),60).taken).toEqual(['far','shade','grass'])
})

test('all comes back once there is room, one by one',()=>{
  const {taken,changes}=drive(t=>t<20?{cpu:6,gpu:30}:{cpu:6,gpu:9},80)
  expect(taken).toEqual([])
  expect(changes.filter(t=>t>20).length).toBeGreaterThan(2)
})

test('it does not go back and forth between two steps, whatever the machine',()=>{
  for(let gpu=14;gpu<40;gpu+=.7)for(const cpu of [6,15]){
    const {changes,rate}=drive(()=>({cpu,gpu}),600)
    expect(changes.filter(t=>t>300).length,`${cpu} and ${gpu} ms`).toBeLessThan(7)
    expect(rate,`${cpu} and ${gpu} ms`).toBeGreaterThan(57)
  }
})

test('neither hitches, a dive, a menu nor a hidden tab counts',()=>{
  expect(drive(()=>({cpu:50,gpu:70}),60,{driving:false}).changes).toEqual([])
  const step=createGovernor(all,new Set(),()=>60)
  for(let n=0;n<600;n++)expect(step({gap:n%40?16.7:n%80?400:5000,work:8,gpu:8,driving:true})).toBe(false)
})

test('a browser that saves power, or a screen slower than the target, is no slow machine',()=>{
  expect(drive(()=>({cpu:6,gpu:9,held:30}),60).changes).toEqual([])
  expect(drive(()=>({cpu:6,gpu:7}),60,{target:120}).changes).toEqual([])
  // Once the browser lets go, the frames count again.
  expect(drive(t=>({cpu:6,gpu:24,held:t<20?20:60}),60).rate).toBeGreaterThan(56)
})

test('at 120 a machine gives up more than at 60',()=>{
  const machine=()=>({cpu:7,gpu:11,hz:120}),fast=drive(machine,60,{target:120}),slow=drive(machine,60)
  expect(slow.taken).toEqual([])
  expect(fast.taken.length).toBeGreaterThan(0)
  expect(fast.rate).toBeGreaterThan(114)
})

test('it starts from what it is given',()=>{
  expect(drive(()=>({cpu:6,gpu:22}),2.5,{taken:new Set(['size','smaller'])}).changes).toEqual([])
})
