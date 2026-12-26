import {expect,test} from 'vitest'
import {begin,step,suits,type Errand,type Run,type Seen} from './errands.js'
import type {RideName} from '../rides/rides.js'

const base:Errand={id:'errand1',start:[0,0,0],lends:'felicia',stops:[[0,-500]],gives:'w124'}
const still:Seen={x:0,z:0,height:0,speed:0,flash:0,eggs:12,banked:0,pot:0,gap:20,touched:false,course:0,hooked:false}
const go=(own:Partial<Errand>,cold=false,pro=false)=>begin({...base,...own},cold,pro)
/** Runs `seconds` with the same things seen, until it ends. */
function pass(run:Run,seconds:number,seen:Partial<Seen>={},dt=.05){
  for(let t=0;t<seconds-1e-6;t+=dt){const end=step(run,dt,{...still,...seen});if(end)return end}
}

test('the last stop wins, at any speed but not from high up, and the clock loses, a quarter later in winter',()=>{
  expect(pass(go({seconds:10}),1,{z:-495,speed:30})).toBe('won')
  expect(pass(go({seconds:10}),9,{z:-495,height:20})).toBeUndefined()
  expect(pass(go({seconds:10}),10.2)).toBe('late')
  expect(pass(go({seconds:10},true),12.3)).toBeUndefined()
  expect(pass(go({seconds:10},true),12.7)).toBe('late')
})

test('any later stop skips the guiding ones before it, and none of them is needed',()=>{
  const run=go({stops:[[0,-100],[0,-200],[0,-300],[0,-500]]})
  pass(run,.1,{z:-190,height:90})
  expect(run.next).toBe(2)
  pass(run,.1,{z:-100})
  expect(run.next).toBe(2)
  expect(pass(run,.1,{z:-500})).toBe('won')
})

test('halts want one to stand, in order, and nothing past them counts before',()=>{
  const run=go({stops:[[0,-100],[0,-200,true],[0,-300],[0,-400,true]]})
  pass(run,2,{z:-400})
  pass(run,2,{z:-300})
  expect(run.next).toBe(0)
  pass(run,2,{z:-200,speed:3})
  expect(run.next).toBe(0)
  pass(run,.8,{z:-200});pass(run,.1,{z:-200,speed:2});pass(run,.8,{z:-200})
  expect(run.next).toBe(0)
  pass(run,.4,{z:-200})
  expect(run.next).toBe(2)
  expect(pass(run,2,{z:-400})).toBe('won')
})

test('the eggs are lost once fewer than six are left in the basket, even at the door',()=>{
  const run=go({eggs:true})
  expect(pass(run,1,{eggs:6})).toBeUndefined()
  expect(pass(run,1,{eggs:5,z:-500})).toBe('broken')
  expect(pass(go({eggs:true}),1,{eggs:6,z:-500})).toBe('won')
})

test('a picture counts from the speed asked for, which the pro way has its own of',()=>{
  const photo={easy:130,pro:120}
  expect(pass(go({photo,stops:[]}),900,{flash:125})).toBeUndefined()
  expect(pass(go({photo,stops:[]}),1,{flash:130})).toBe('won')
  expect(pass(go({photo,stops:[]},false,true),1,{flash:125})).toBe('won')
})

test('the tail is held for 90 seconds, its bar lasts 6 outside the bounds and fills up again, and a touch loses it',()=>{
  const tail=true,stops:Errand['stops']=[]
  expect(pass(go({tail,stops}),89.9)).toBeUndefined()
  expect(pass(go({tail,stops},true),90.1)).toBe('won')
  const run=go({tail,stops})
  expect([pass(run,5,{gap:45}),pass(run,5),pass(run,5,{gap:5})]).toEqual([undefined,undefined,undefined])
  expect(pass(run,5,{gap:5})).toBe('close')
  // Falling behind counts only after 25 seconds.
  const slow=go({tail,stops})
  expect(pass(slow,30.9,{gap:41})).toBeUndefined()
  expect(pass(slow,.3,{gap:41})).toBe('away')
  expect(pass(go({tail,stops}),1,{touched:true})).toBe('touched')
})

test('drift points add up, and the open pot counts with them',()=>{
  const run=go({points:1000})
  pass(run,.05,{banked:600})
  expect(pass(run,1,{pot:390})).toBeUndefined()
  expect(run.points).toBe(600)
  expect(pass(run,1,{pot:400})).toBe('won')
  expect(pass(go({points:1000},true),90.1,{pot:900})).toBe('short')
  // The way there is over once one slides or has come near.
  const way=go({points:1000,stops:[[100,0]]})
  pass(way,.1,{x:50,z:0});expect(way.next).toBe(0)
  pass(way,.1,{x:70,z:0});expect(way.next).toBe(1)
})

test('each errand turns down the rides it cannot be driven in',()=>{
  const rides:RideName[]=['coupe','felicia','car-van','trike','bus','heli','skidoo','potkuri','tractor']
  const fit=(own:Partial<Errand>)=>rides.filter(name=>suits({...base,...own},name))
  expect(fit({})).toEqual(['coupe','felicia','car-van','heli','skidoo'])
  expect(fit({ride:'bus'})).toEqual(['bus'])
  expect(fit({photo:{easy:1,pro:1}})).toEqual(['coupe','felicia'])
  for(const own of [{tail:true},{points:1}] as const)expect(fit(own)).toEqual(['coupe','felicia','car-van'])
})

test('the school bus waits for the children and for its time, and one that is late or brakes hard loses',()=>{
  const bus={soft:'bus',leaves:[20,60],stops:[[0,-100,true],[0,-300,true],[0,-500,true]]} satisfies Partial<Errand>,run=go(bus)
  pass(run,19,{z:-100})
  expect(run.next).toBe(0)
  pass(run,1.1,{z:-100})
  expect(run.next).toBe(1)
  // Whoever comes late still has to let them in, but may do so within the grace.
  pass(run,45,{z:-300,speed:9});expect(pass(run,3,{z:-300})).toBeUndefined()
  expect(run.next).toBe(1)
  pass(run,1.1,{z:-300})
  expect(run.next).toBe(2)
  expect(pass(run,1.2,{z:-500})).toBe('won')
  expect(pass(go(bus),36)).toBe('late')
  const rough=go({soft:'bus',stops:[[0,-900]]})
  let end
  for(let i=0;i<20&&!end;i++)for(let speed=20;speed>0&&!end;speed-=.5)end=step(rough,.05,{...still,speed})
  expect(end).toBe('rough')
})

test('coffee spills in a hard bend and does not come back, and calm driving spills none',()=>{
  const bend=(rate:number)=>{
    const run=go({soft:'coffee',stops:[[0,-900]]})
    let end
    for(let i=0;i<200&&!end;i++)end=step(run,.05,{...still,speed:15,course:i*.05*rate})
    return {end,bar:run.bar,run}
  }
  expect(bend(.3).bar).toBe(1)
  const hard=bend(.4)
  expect(hard.bar).toBeLessThan(1)
  pass(hard.run,20,hard.run.last)
  expect(hard.run.bar).toBeCloseTo(hard.bar,1)
  expect(bend(3).end).toBe('spilt')
})

test('what has to be pulled must hang on at the goal, and the police must be near there',()=>{
  expect(pass(go({pulls:'hay'}),1,{z:-500})).toBeUndefined()
  expect(pass(go({pulls:'hay'}),1,{z:-500,hooked:true})).toBe('won')
  expect(pass(go({chase:2}),1,{z:-500,gap:90})).toBeUndefined()
  expect(pass(go({chase:2}),1,{z:-500})).toBe('won')
  expect(pass(go({chase:2}),1,{police:'caught'})).toBe('caught')
  expect(pass(go({chase:2}),1,{police:'away'})).toBe('away')
})

test('an errand that is always in winter has one clock, and the later ones turn down what cannot do them',()=>{
  expect([go({seconds:10,season:'winter'},true).limit,go({seconds:10},true).limit]).toEqual([10,12.5])
  const ok=(own:Partial<Errand>)=>(['felicia','coupe','bus','tractor','skidoo','heli'] as RideName[]).filter(name=>suits({...base,...own},name))
  expect(ok({chase:2})).toEqual(['felicia','coupe']);expect(ok({soft:'coffee'})).toEqual(['felicia','coupe']);expect(ok({ride:'bus',soft:'bus'})).toEqual(['bus'])
})
