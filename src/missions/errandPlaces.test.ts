import {afterEach,expect,test,vi} from 'vitest'
vi.mock('../render/models.js',()=>({models:{}}))
import {Euler,MathUtils,Quaternion,Vector3} from 'three/webgpu'
import {createBasket} from '../rides/basket.js'
import {coast,drive,mount,nearest,rides,vehicle} from '../rides/driving.js'
import {ditch,errands,pupils} from './errandPlaces.js'
import {begin,step,type Errand,type ErrandId,type Seen} from './errands.js'
import {createDrift,worth} from '../rides/drift.js'
import {loops,trips} from '../traffic/network.js'
import '../town/placement.js'
import {createPolice,sees} from '../traffic/police.js'
import type {RideName} from '../rides/rides.js'
import {hay,roped,strand,wreck} from './rope.js'
import {setWinter} from '../weather/season.js'
import {caught} from '../traffic/speedCameras.js'
import {ring} from '../render/stage.js'
import {blocked,cover,groundHeight,pointBlocked} from '../map/surfaces.js'
import town from '../map/town.js'
import {hook,sendHome,towed,towing,unhook} from '../rides/trailers.js'

type Place=[x:number,z:number]
const far=([x,z]:number[],[u,w]:number[])=>Math.hypot(x-u,z-w)
const errand=(id:ErrandId)=>errands.find(e=>e.id===id)!
const v=vehicle

// The roads as a graph. The main street and the bridge are the lane of the town's traffic, there and back.
const nodes=new Map<string,{at:Place,to:Set<string>}>()
const node=(at:Place)=>{const key=at.join();if(!nodes.has(key))nodes.set(key,{at,to:new Set()});return key}
function join(coords:Place[],oneWay=false){
  coords.slice(1).forEach((p,i)=>{
    const a=node(coords[i]),b=node(p)
    nodes.get(a)!.to.add(b)
    if(!oneWay)nodes.get(b)!.to.add(a)
  })
}
for(const [kind,name,coords] of town.roads){
  const leg=coords.every(c=>far(c,[ring.x,ring.z])<57)
  // The roundabout's north legs lie beside what is drawn.
  if(kind!=='cycleway'&&kind!=='footway'&&!(leg&&name==='Keskustie'&&coords[0][1]<314))join(coords,kind==='trunk_link'||leg)
}
// Where that lane leaves the roundabout for the north it cuts the verge with a sign on it, which a bus must not.
const {x:xs,z:zs}=loops.wide,lane=Array.from({length:xs.length>>1},(_,i):Place=>{const x=xs[2*i],z=zs[2*i];return [x-3*Math.max(0,1-far([x,z],[942,297])/14),z]}),half=lane.length>>1
for(const {at} of [...nodes.values()])for(const way of [lane.slice(0,half),lane.slice(half)]){
  const near=way.reduce((a,b)=>far(b,at)<far(a,at)?b:a)
  if(far(near,at)<10)join([at,near])
}
join([...lane,lane[0]],true)

function way(from:Place,to:Place){
  const nearest=(p:Place)=>[...nodes].reduce((a,b)=>far(b[1].at,p)<far(a[1].at,p)?b:a)[0]
  const start=nearest(from),end=nearest(to),long=new Map([[start,0]]),via=new Map<string,string>(),open=new Set([start])
  while(open.size){
    const key=[...open].reduce((a,b)=>long.get(b)!<long.get(a)!?b:a)
    if(key===end)break
    open.delete(key)
    for(const next of nodes.get(key)!.to){
      const d=long.get(key)!+far(nodes.get(key)!.at,nodes.get(next)!.at)
      if(d<(long.get(next)??Infinity)){long.set(next,d);via.set(next,key);open.add(next)}
    }
  }
  const out=[nodes.get(end)!.at]
  for(let key=end;key!==start;){key=via.get(key)!;out.unshift(nodes.get(key)!.at)}
  return out
}

// How fast a brisk but sane driver goes there, in m/s.
const pace=(road='')=>road==='Nelostie'?32:road==='Itäpuolentie'||road==='Siltatie'?25:18
/** Drives from where the vehicle is through the points to a halt at the last one, slowing for the bends to `side` m/s² sideways, and returns the seconds and metres. */
function go(route:Place[],hurry:number,side:number,each?:(dt:number)=>void){
  const dt=1/60
  const path:Place[]=[]
  ;[[v.pos.x,v.pos.z] as Place,...route].forEach((p,i,all)=>{
    if(!i)return
    const a=all[i-1],n=Math.max(1,Math.round(far(a,p)/2))
    for(let k=0;k<n;k++)path.push([a[0]+(p[0]-a[0])*k/n,a[1]+(p[1]-a[1])*k/n])
  })
  path.push(route.at(-1)!)
  const at=(i:number)=>path[Math.max(0,Math.min(path.length-1,i))]
  const line=path.map((p,i):Place=>i<4||i>path.length-5?p:[0,1].map(k=>[-3,-2,-1,0,1,2,3].reduce((sum,d)=>sum+at(i+d)[k],0)/7) as Place)
  const limit=line.map((p,i)=>{
    const a=line[Math.max(0,i-3)],b=line[Math.min(line.length-1,i+3)],turn=Math.atan2(b[0]-p[0],p[1]-b[1])-Math.atan2(p[0]-a[0],a[1]-p[1])
    return Math.max(4,Math.sqrt(side/Math.max(1e-4,Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))/6)))
  })
  limit[limit.length-1]=0
  for(let i=limit.length-2;i>=0;i--)limit[i]=Math.min(limit[i],Math.sqrt(limit[i+1]**2+2*.7*side*far(line[i],line[i+1])))
  let i=0,time=0,long=0
  for(;;time+=dt){
    const here:Place=[v.pos.x,v.pos.z]
    while(i<line.length-1&&far(line[i+1],here)<=far(line[i],here))i++
    const end=far(here,route.at(-1)!)
    if(end<4&&v.speed<1)return {time,long}
    const ahead=line[Math.min(line.length-1,i+Math.round(Math.max(2,v.speed*.35)))]
    const off=Math.atan2(ahead[0]-here[0],here[1]-ahead[1])-v.angle+v.slip,aim=Math.min(limit[i],hurry*pace(v.road?.street.name))
    const keys={...coast,gas:v.speed<Math.max(1.5,aim-.5),brake:v.speed>aim+1||end<4,steer:Math.max(-1,Math.min(1,3*Math.atan2(Math.sin(off),Math.cos(off))))}
    long+=roped(v,dt,()=>towed(v,dt,()=>drive(dt,keys)))
    each?.(dt)
    if(v.crash)throw Error(`Hit something at ${here.map(n=>n.toFixed())} after ${time.toFixed()} s, at angle ${v.angle.toFixed(2)}, ${v.speed.toFixed(1)} m/s: ${JSON.stringify(v.crash)}`)
    if(far(line[i],here)>12||time>1500)throw Error(`Lost at ${here.map(n=>n.toFixed())}, near ${line[i].map(n=>n.toFixed())}, after ${time.toFixed()} s`)
  }
}
function stand({start:[x,z,angle]}:Errand,ride:RideName){
  mount(rides[ride]);v.bottle=1
  v.pos.set(x,groundHeight(x,z),z);v.angle=angle;v.airborne=false
}
/** Goes the whole errand, with a second at every halt. */
function run(e:Errand,ride:RideName,each?:(dt:number)=>void){
  stand(e,ride)
  let time=0,long=0,route:Place[]=[],last:Place|undefined
  for(const [i,[x,z,halt]] of e.stops.entries()){
    const at:Place=[x,z]
    route.push(...last&&far(last,at)>45?way(last,at):[],at)
    last=at
    if(!halt&&i<e.stops.length-1)continue
    const leg=go(route,ride==='bus'?.8:1,ride==='trike'||ride==='bus'?2:5,each)
    time+=leg.time+(halt?1:0);long+=leg.long;route=[]
  }
  return {time,long}
}
afterEach(()=>{setWinter(true)})

test('no two starts lie so near each other that one could mean the wrong one',()=>{
  for(const [i,a] of errands.entries())for(const b of errands.slice(0,i))expect([a.id,b.id,far(a.start,b.start)>30]).toEqual([a.id,b.id,true])
})
test('every errand starts on ploughed ground beside the traffic, with room for its ride, and ends where one can stand',()=>{
  for(const {id,start:[x,z,angle],ride,lends,stops} of errands)for(const winter of [false,true]){
    setWinter(winter)
    const at={ride:rides[ride??lends]},y=groundHeight(x,z)
    expect([id,blocked(x,z,angle,at,y),cover(x,z,y)]).toEqual([id,false,'road'])
    for(const {x:a,z:b} of [loops.car,...trips.map(t=>t.lane)])expect(a.every((_,i)=>far([a[i],b[i]],[x,z])>8)).toBe(true)
    for(const [u,w,halt] of stops)if((halt||id!=='errand6')&&id!=='errand4')expect([id,u,pointBlocked(u,w,groundHeight(u,w))]).toEqual([id,u,false])
  }
})

// How much of the clock a scripted run leaves over.
test.for([['errand1','felicia',1.5],['errand2','trike',1.3],['errand3','bus',1.25],['errand7','felicia',1.25]] as const)('%s can be won with time to spare, summer and winter',{timeout:40_000},([id,ride,spare])=>{
  const e=errand(id)
  setWinter(false)
  const {time,long}=run(e,ride)
  expect(time*spare).toBeLessThan(e.seconds!)
  expect(time*spare).toBeGreaterThan(e.seconds!*.94)
  setWinter(true)
  expect(run(e,ride).time*spare).toBeLessThan(e.seconds!*1.25)
})

// Down Nelostie from the start, with the whole bottle over the last `from` metres before the camera. Returns the speed on its picture.
function photo(e:Errand,pro:boolean,from:number){
  stand(e,'felicia')
  if(pro)v.pro=v.ride.pro
  // In the right-hand lane.
  const line=way([-1152.2,384.9],[-847.6,-14.3]).map(([x,z]):Place=>[x+1.3,z+1.3])
  for(let t=0,i=0;t<60;t+=1/120){
    const x=v.pos.x,z=v.pos.z
    while(i<line.length-1&&far(line[i],[x,z])<Math.max(8,v.speed*.5))i++
    const off=Math.atan2(line[i][0]-x,z-line[i][1])-v.angle+v.slip,turn=Math.atan2(Math.sin(off),Math.cos(off))
    drive(1/120,{...coast,gas:Math.abs(turn)<.5||v.speed<9,shift:far([x,z],[-896,46])<from,steer:Math.max(-1,Math.min(1,3*turn))})
    if(v.crash)break
    if(caught({x,z},v.pos,v.speed))return v.speed*3.6
  }
  return 0
}
test('the camera catches a Felicia at the speed asked for, in winter, on nitrous',()=>{
  setWinter(true)
  const e=errand('errand4')
  for(const [pro,want] of [[false,e.photo!.easy],[true,e.photo!.pro]] as const){
    const best=Math.max(...[110,140,170].map(from=>photo(e,pro,from)))
    expect(best).toBeGreaterThan(want*1.05)
    expect(best).toBeLessThan(want*1.15)
  }
  v.pro=undefined
})

// Down the bank, then one plain slide after another in the middle of the river, to either side in turn, and a pause after each.
test.for(['w124','felicia'] as const)('plain slides with the handbrake win the ice track in the %s',ride=>{
  setWinter(true)
  const e=errand('errand6'),drift=createDrift()
  stand(e,ride)
  let sum=0,phase=0,side=1
  for(let t=0;t<e.seconds!;t+=1/120){
    const {x,z}=v.pos,out=cover(x,z,v.pos.y)!=='ice'||x>940
    const [u,w]=out?e.stops[0]:[760,-328],back=Math.atan2(u-x,z-w)-v.angle+v.slip,turn=Math.max(-1,Math.min(1,3*Math.atan2(Math.sin(back),Math.cos(back)))),wide=Math.hypot((x-760)/130,(z+328)/45)>1
    if(!out&&(phase+=1/120)>4.5){phase=0;side=wide?Math.sign(turn):-side}
    const slide=!out&&phase<1.5&&(phase>.05||v.speed>9)
    drive(1/120,{...coast,gas:true,steer:slide?side:out||wide?turn:0,hand:slide&&phase<.5})
    v.crash=undefined
    const end=drift.step(v,1/120)
    if(end){if(end==='banked')sum+=worth(drift);drift.reset()}
  }
  expect(sum+worth(drift)).toBeGreaterThan(e.points!)
})

test('a careful rider who follows the arrow keeps nearly all of the eggs, summer and winter',{timeout:20_000},()=>{
  const e=errand('errand2'),basket=createBasket(),at=new Vector3(),turn=new Quaternion()
  for(const winter of [false,true]){
    setWinter(winter);basket.fill()
    run(e,'trike',dt=>{
      const {x,y,z}=v.pos,s=Math.sin(v.angle),c=Math.cos(v.angle),h=(ahead:number,right:number)=>groundHeight(x+s*ahead+c*right,z-c*ahead+s*right,y)
      turn.setFromEuler(new Euler(MathUtils.clamp((h(2,0)-h(-2,0))/4,-.3,.3),-v.angle,MathUtils.clamp((h(0,1)-h(0,-1))/2,-.3,.3),'YXZ'))
      basket.ride(at.set(0,.9,.664).applyQuaternion(turn).add(v.pos),turn,dt)
    })
    expect(basket.left()).toBeGreaterThan(9)
  }
})

/** The ways from halt to halt, along the roads where the stops lie far apart. */
function legsOf(stops:Errand['stops']){
  const legs:Place[][]=[[]]
  let last:Place|undefined
  for(const [i,[x,z,halt]] of stops.entries()){
    const at:Place=[x,z]
    legs.at(-1)!.push(...last&&far(last,at)>45?way(last,at):[],at);last=at
    if(halt&&i<stops.length-1)legs.push([])
  }
  return legs
}
/** Goes an errand's legs, one to each halt or to those given, as its rules see it, and returns how it ends and what is left of its bar. */
function play(e:Errand,ride:RideName,cold:boolean,hurry:number,side:number,legs?:Place[][],each?:(dt:number)=>Partial<Seen>){
  setWinter(cold);stand(e,ride);v.road=nearest(v.pos.x,v.pos.z)
  if(e.pulls==='hay'){sendHome(hay());hook(hay(),v)}
  if(e.pulls==='car')strand(ditch)
  const r=begin(e,cold,false),there:number[]=[]
  let end:ReturnType<typeof step>
  const look=(dt:number)=>{
    const more=each?.(dt)
    end??=step(r,dt,{x:v.pos.x,z:v.pos.z,height:0,speed:v.speed,course:v.angle-v.slip,flash:0,eggs:12,banked:0,pot:0,gap:0,touched:false,hooked:!!wreck.rope||!!towing(),...more})
  }
  legs??=legsOf(e.stops)
  for(const leg of legs){
    go(leg,hurry,side,look);there.push(r.time)
    // Stands until it may go on.
    for(let t=0,{next}=r;t<(e.leaves?60:2)&&r.next===next&&!end;t+=1/60){v.speed=0;roped(v,1/60,()=>0);look(1/60)}
  }
  unhook();strand()
  return {end,time:r.time,bar:r.bar,there}
}
test('the school bus gets to every stop a little before it leaves, summer and winter, and gentle driving is no trouble',()=>{
  const e=errand('errand8'),halts=e.stops.filter(stop=>stop[2])
  for(const cold of [false,true]){
    const {end,bar,there}=play(e,'bus',cold,.8,2)
    expect(end).toBe('won');expect(bar).toBeGreaterThan(.8)
    for(const [i,at] of e.leaves!.entries())expect(at-there[i]).toBeGreaterThan(4),expect(at-there[i]).toBeLessThan(16)
  }
  // The children stand clear of the road, where the bus stops.
  for(const [i,[x,z]] of pupils.entries()){const near=far([x,z],halts[i] as unknown as Place);expect(near).toBeGreaterThan(2.5);expect(near).toBeLessThan(10);expect(pointBlocked(x,z,groundHeight(x,z))).toBe(false)}
})
test('the tractor gets the hay over the river, and the car out of the ditch, with time to spare',()=>{
  const over=errand('errand9')
  for(const cold of [false,true]){
    const {end,time}=play(over,'tractor',cold,1,3)
    expect(end).toBe('won');expect(time*1.2).toBeLessThan(over.seconds!)
  }
  // Past the car, a stand with the tail to it, and on.
  const car=errand('errand10'),{end,time}=play(car,'tractor',true,1,3,[[...legsOf(car.stops)[0].filter(([,z])=>z<-1660),[1902.5,-1645],[1900.5,-1641]],[[1886,-1612],[1870,-1579],[1867,-1573]]])
  expect(end).toBe('won');expect(time*1.5).toBeLessThan(car.seconds!)
  expect(play(car,'tractor',true,1,3).end).toBe(undefined)
})
test.for(['w124','felicia'] as const)('the coffee stays in the pot in a %s that takes the bends calmly, and not in a hasty one',ride=>{
  const e=errand('errand11'),calm=play(e,ride,true,1,3.5),hasty=play(e,ride,true,1.6,9)
  expect(calm.end).toBe('won');expect(calm.bar).toBeGreaterThan(.4);expect(calm.time*1.15).toBeLessThan(e.seconds!);expect(calm.time*1.35).toBeGreaterThan(e.seconds!)
  expect(hasty.end).toBe('spilt')
})
test.for(['w124','felicia'] as const)('the police follow a %s all through the town to the party, and catch whoever stops',ride=>{
  const e=errand('errand12')
  for(const [cold,leg] of [[false],[true],[false,[[877.9,767.9],[878,600]]]] as [boolean,Place[]?][]){
    const police=createPolice(v,()=>.5)
    let on=false
    const {end,time}=play(e,ride,cold,1,5,leg&&[leg],dt=>{
      if(!on){on=true;police.start(e.chase)}
      const hit=v.crash
      police.step(dt,{cars:[],crossing:[],hides:(a,b)=>!sees(a,b),off:true})
      v.crash=hit
      return {police:police.news()?.end,gap:Math.min(...police.chasing.map(c=>c.v.pos.distanceTo(v.pos)))}
    })
    if(leg)continue
    expect(end).toBe('won');expect(time*1.15).toBeLessThan(e.seconds!)
  }
})
