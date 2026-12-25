import {beforeEach,expect,test} from 'vitest'
import {mount,place,rides,vehicle as v} from '../rides/driving.js'
import {carriageway,createPeople,walkable,type Passing} from './people.js'
import {setWinter} from '../weather/season.js'
import {pointBlocked} from '../map/surfaces.js'
import {carOffset} from './walking.js'
import {rain,wind} from '../weather/weather.js'

const town=createPeople(),{people}=town
beforeEach(()=>{
  setWinter(true)
  mount(rides.coupe)
  place(-1000,-600)
})
const run=(seconds:number,focus:{x:number,z:number},each=()=>{},cars:Passing[]=[])=>{
  for(let t=0;t<seconds;t+=1/30){town.step(1/30,v,focus,undefined,cars);each()}
}
const centre={x:1165,z:-440},astray=(p:typeof people[0])=>p.astray

test('people start on walkable ground, most of them in the centre',()=>{
  expect(people.length).toBeGreaterThan(30)
  expect(people.length).toBeLessThan(55)
  for(const p of people)expect(walkable(p.x,p.z),`${p.x} ${p.z}`).toBe(true)
  const within=(x:number,z:number,r:number)=>people.filter(p=>Math.hypot(p.x-x,p.z-z)<r).length
  expect(within(centre.x,centre.z,250)).toBeGreaterThan(10)
  expect(within(765,745,130)).toBeGreaterThan(1)
})

test.for([['winter',true],['summer',false]] as const)('in %s they stay off the carriageway but to cross, and out of walls',([,cold])=>{
  setWinter(cold)
  let crossed=0
  for(const focus of [centre,{x:1235,z:-790},{x:765,z:745},{x:930,z:200},{x:-260,z:500}])run(60,focus,()=>{
    crossed+=town.crossing.length
    for(const p of town.near){
      if(!p.crossing&&carriageway(p.x,p.z))expect.fail(`${p.does} on the road at ${p.x} ${p.z}`)
      if(pointBlocked(p.x,p.z))expect.fail(`${p.does} in a wall at ${p.x} ${p.z}`)
    }
  })
  expect(crossed).toBeGreaterThan(0)
})

// Sets the car `gap` metres short of someone on a straight line, heading for them, and drives it on past.
function rush(gap:number,speed:number){
  const p=people.find(p=>p.does==='walk'&&!p.crossing&&!astray(p)&&Math.hypot(p.x-centre.x,p.z-centre.z)<140)!
  v.angle=.3;v.speed=speed
  const x=Math.sin(v.angle),z=-Math.cos(v.angle)
  v.pos.set(p.x-x*(gap+v.ride.box.nose),p.y,p.z-z*(gap+v.ride.box.nose))
  const did=new Set<string>()
  let closest=Infinity
  run(5,centre,()=>{
    v.pos.x+=x*speed/30;v.pos.z+=z*speed/30
    did.add(p.does);closest=Math.min(closest,carOffset(p.x,p.z,v).d)
  })
  return {p,did,closest}
}

test('they leap clear of a car that comes at them',()=>{
  const {did,closest}=rush(14,11)
  expect(did).toContain('leap')
  expect(did).not.toContain('fall')
  expect(closest).toBeGreaterThan(.3)
})

test('one who is still reached tumbles, gets up and walks on, and the car rolls on',()=>{
  const {p,did}=rush(.4,20)
  expect(did).toContain('fall')
  expect(v.speed).toBe(20)
  place(-1000,-600)
  run(30,centre)
  expect(astray(p)).toBe(false)
  expect(['walk','pause','look']).toContain(p.does)
})

test('nobody steps out in front of a car, and they cross once it is gone',()=>{
  let p:typeof people[0]|undefined
  run(240,centre,()=>{p??=people.find(p=>p.does==='look')})
  for(let i=0;i<9000&&p?.does!=='look';i++){run(1/30,centre);p=town.near.find(p=>p.does==='look'&&p.t<.1)}
  const {from,to}=p!,x=(from.x+to.x)/2,z=(from.z+to.z)/2
  const car={mesh:{position:{x:x-15,z}},angle:Math.PI/2,speed:10,half:2.3}
  run(5,centre,()=>expect(p!.crossing).toBe(false),[car])
  run(3,centre)
  expect(p!.crossing).toBe(true)
})

test('rain sends many of them home, a storm nearly all, and they come out again afterwards',()=>{
  setWinter(false)
  // Its own town, where nobody has walked off yet.
  const town=createPeople(),run=(seconds:number,each=()=>{})=>{for(let t=0;t<seconds;t+=1/30){town.step(1/30,v,centre,undefined,[]);each()}}
  run(1)
  const dry=town.near.length,hardy=town.near.filter(p=>p.nerve>.55)
  let doors=0
  const weather=(wet:number,hard:number)=>{rain.value=wet;wind.value=hard;const before=town.people.filter(p=>p.indoors).length;run(240,()=>{
    for(const p of town.near){
      if(!p.crossing&&carriageway(p.x,p.z))expect.fail(`${p.does} on the road at ${p.x} ${p.z}`)
      if(pointBlocked(p.x,p.z))expect.fail(`${p.does} in a wall at ${p.x} ${p.z}`)
    }
  });doors=town.people.filter(p=>p.indoors).length-before;return town.near.length}
  const wet=weather(.55,.4)
  expect(wet).toBeLessThan(dry)
  // Counted by who they are, since a walk of four minutes takes some out of sight.
  expect(hardy.length).toBeGreaterThan(0)
  expect(hardy.every(p=>!p.indoors)).toBe(true)
  expect(weather(1,.96)).toBeLessThan(dry/2)
  expect(town.near.some(p=>p.does==='chat')).toBe(false)
  weather(0,.2)
  expect(doors).toBeLessThan(0)
})
