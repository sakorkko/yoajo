import {beforeEach,expect,test} from 'vitest'
import {body,grounds,ride,specs} from './pro.js'

const v={speed:0,slip:0,angle:0,steer:0}
beforeEach(()=>{
  Object.assign(v,{speed:0,slip:0,angle:0,steer:0})
  Object.assign(body,{yaw:0,wheel:0,ax:0,ay:0,hands:0,foot:0,sway:0,crank:0,open:false,kick:0})
})
function run(seconds:number,on:keyof typeof grounds,{gas=false,brake=false,hand=false,clutch=false,input=0},car='coupe'){
  let widest=0
  for(let t=0;t<seconds;t+=1/120){
    ride(v,specs[car]!,grounds[on],{gas,brake,hand,clutch,input},1/120)
    widest=Math.max(widest,Math.abs(v.slip))
  }
  return widest
}
const roll=(speed:number)=>{v.speed=body.wheel=speed}

test('throttle and steering hold a drift in winter, and letting go straightens it',()=>{
  roll(15)
  expect(run(6,'winter',{gas:true,input:1})).toBeLessThan(1)
  expect(v.slip).toBeGreaterThan(.45)
  expect(v.speed).toBeGreaterThan(10)
  run(2.5,'winter',{})
  expect(Math.abs(v.slip)).toBeLessThan(.06)
})
test('steering the other way flicks the car into the opposite drift',()=>{
  roll(15)
  run(4,'ice',{gas:true,input:1})
  run(4,'ice',{gas:true,input:-1})
  expect(v.slip).toBeLessThan(-.35)
  expect(v.speed).toBeGreaterThan(8)
})
test('the handbrake throws the tail out',()=>{
  roll(17)
  expect(run(.8,'summer',{hand:true,input:1})).toBeGreaterThan(.35)
})
test('a gentle correction does not start a slide',()=>{
  roll(22)
  expect(run(.25,'winter',{gas:true,input:1})).toBeLessThan(.1)
  expect(run(3,'winter',{gas:true})).toBeLessThan(.17)
  expect(Math.abs(v.slip)).toBeLessThan(.03)
})
test('the slicker the ground, the longer the stop and the slower the start',()=>{
  const stop=(['summer','winter','ice'] as const).map(on=>{
    roll(20);v.slip=0
    let d=0
    while(v.speed>.5){ride(v,specs.coupe!,grounds[on],{gas:false,brake:true,hand:false,input:0},1/120);d+=v.speed/120}
    return d
  })
  expect(stop[1]).toBeGreaterThan(stop[0]!*1.3)
  expect(stop[2]).toBeGreaterThan(stop[1]!*1.3)
})
test('every pro vehicle pulls away on every ground and backs up from a standstill',()=>{
  for(const car of Object.keys(specs))for(const on of Object.keys(grounds) as (keyof typeof grounds)[]){
    v.speed=v.slip=0
    run(4,on,{gas:true},car)
    expect(v.speed,car+' on '+on).toBeGreaterThan(2)
    v.speed=v.slip=0
    run(3,on,{brake:true},car)
    expect(v.speed,car+' backing on '+on).toBeLessThan(-1)
  }
})
test('throttle and steering from a standstill pull away into a drift that gains speed, on any ground',()=>{
  for(const car of ['coupe','w124','felicia'])for(const on of ['winter','snow','ice'] as const){
    v.speed=v.slip=0
    run(4,on,{gas:true,input:1},car)
    const early=v.speed
    expect(early,car+' on '+on).toBeGreaterThan(5)
    run(6,on,{gas:true,input:1},car)
    expect(v.speed,car+' on '+on).toBeGreaterThan(early+1)
    expect(v.slip,car+' on '+on).toBeGreaterThan(.4)
  }
})
test('in a drift the throttle alone holds the angle and the opposite key trims it',()=>{
  roll(14)
  run(2,'winter',{gas:true,input:1})
  const full=v.slip
  run(1,'winter',{gas:true})
  expect(v.slip).toBeGreaterThan(full-.12)
  run(.3,'winter',{gas:true,input:-1})
  run(.7,'winter',{gas:true})
  expect(v.slip).toBeLessThan(full-.25)
  expect(v.slip).toBeGreaterThan(.2)
})
test('letting go of everything closes a drift evenly, without a whip or an overshoot',()=>{
  roll(14)
  run(2,'winter',{gas:true,input:1})
  let last=v.slip,fastest=0
  for(let i=0;i<120;i++){
    run(1/60,'winter',{})
    fastest=Math.max(fastest,(last-v.slip)*60);last=v.slip
  }
  expect(fastest).toBeLessThan(1)
  expect(v.slip).toBeGreaterThan(-.02)
  expect(v.slip).toBeLessThan(.06)
})
test('steering the other way as the car swings back carries it through the middle into the next drift',()=>{
  roll(14)
  run(2,'winter',{gas:true,input:1})
  run(.8,'winter',{})
  expect(v.slip).toBeGreaterThan(.1)
  let was=v.slip,fastest=0,at=1
  for(let i=0;i<150;i++){
    run(1/120,'winter',{gas:true,input:-1})
    if((was-v.slip)*120>fastest){fastest=(was-v.slip)*120;at=v.slip}
    was=v.slip
  }
  expect(fastest).toBeGreaterThan(1.3)
  expect(at,'swings fastest after the middle').toBeLessThan(.05)
  expect(v.slip).toBeLessThan(-.6)
})
test('the R32 tops out near 250 km/h',()=>{
  roll(60)
  run(90,'summer',{gas:true})
  expect(v.speed*3.6).toBeGreaterThan(243)
  expect(v.speed*3.6).toBeLessThan(257)
})
test('the brake against the throttle tightens a drift and keeps its angle',()=>{
  const [free,braked]=[false,true].map(brake=>{
    v.angle=v.slip=0;roll(16)
    run(2,'winter',{gas:true,input:1})
    run(.6,'winter',{gas:true,brake,input:1})
    const from=v.angle-v.slip
    run(.5,'winter',{gas:true,brake,input:1})
    return {radius:v.speed*.5/(v.angle-v.slip-from),slip:v.slip}
  })
  expect(braked!.radius).toBeLessThan(free!.radius*.9)
  expect(braked!.slip).toBeGreaterThan(free!.slip-.05)
})
test('the clutch frees the wheels, and let back in with revs it breaks the tail loose',()=>{
  roll(8)
  run(1,'summer',{gas:true,clutch:true})
  expect(v.speed).toBeLessThan(8)
  const [plain,kicked]=[8,22].map(crank=>{
    v.slip=0;roll(8);Object.assign(body,{yaw:0,kick:0,open:false})
    run(.4,'summer',{gas:true,clutch:true,input:1})
    body.crank=crank
    return run(1,'summer',{gas:true,input:1})
  })
  expect(kicked!).toBeGreaterThan(plain!+.15)
})
