import * as T from 'three/webgpu'
import {beforeEach,expect,test,vi} from 'vitest'
vi.mock('../render/models.js',()=>({models:new Proxy({},{get:(_,name)=>name==='then'?undefined:[{geometry:new T.BoxGeometry(),material:new T.MeshBasicMaterial({name:'paint'})}],has:()=>true})}))
vi.mock('../rides/wipers.js',()=>({screens:{},need:()=>0,Beat:class{tick(){return false}},glassOf(){},createWipers:()=>({mesh:new T.Mesh(),lay(){}})}))
import {vehicles} from '../town/placement.js'
import {mount,nearest,place,rides,vehicle} from '../rides/driving.js'
import {ahead,limitAt,stops,trips} from './network.js'
import {createPeople} from '../people/people.js'
import {bearing,crossingPosts,crossings,dispatch,line,project,rail,stepTrains} from './train.js'
import {blocked,groundHeight,vehicleHit} from '../map/surfaces.js'
import town from '../map/town.js'
import {traffic} from './traffic.js'
import {createWalker} from '../people/walking.js'

const walker=createWalker()
beforeEach(()=>{
  walker.active=false
  line.train=undefined;line.wait=1e9
  mount(rides.coupe)
  place(1160,-450)
})
const named=(name:string)=>crossings.find(c=>c.name===name)!
/** Runs the trains until the one on the line has passed `s` by `by` metres. */
function pass(s:number,by:number,look=()=>{},left:typeof vehicles=[]){
  for(let i=0;i<2e4&&line.train;i++){
    stepTrains(1/60,vehicle,walker,left);look()
    if(line.train&&(line.train.head-s)*line.train.dir>by)return
  }
}

test('the wagons stay on the rails, buffer to buffer, all the way',()=>{
  const ends=[0,1].map(()=>rail(0)),a=rail(0),b=rail(0)
  for(const passenger of [true,false])for(let s=800;s<19000;s+=7){
    dispatch(passenger,1,s)
    const {wagons}=line.train!
    let tail:typeof a|undefined
    for(const w of wagons){
      // Its body hangs between its two bogies.
      rail(w.s+w.pivot/2,a);rail(w.s-w.pivot/2,b)
      const way=a.clone().sub(b).normalize(),middle=a.clone().add(b).multiplyScalar(.5)
      // The map's line has corners of up to 5 degrees, which a coach with 20 m between its bogies cuts by .443 m.
      expect(middle.distanceTo(rail(w.s,ends[0]))).toBeLessThan(.45)
      const nose=middle.clone().addScaledVector(way,w.length/2)
      if(tail){
        expect(tail.distanceTo(nose)).toBeLessThan(.4)
        // Neither bites into the next one.
        expect(tail.clone().sub(nose).dot(way)).toBeGreaterThan(-.05)
      }
      tail=middle.addScaledVector(way,-w.length/2)
    }
  }
})

test('the barriers are down whenever a train is on a crossing, and up when none is near',()=>{
  for(const passenger of [true,false])for(const dir of [1,-1] as const){
    const last=named('Louentie').s,first=named('Raanionperäntie').s
    dispatch(passenger,dir,dir>0?first-2500:last+2500)
    place(7035,-6180)
    const seen=new Set<string>()
    pass(dir>0?last:first,1200,()=>{
      const {train}=line
      if(!train)return
      for(const c of crossings)if(c.guarded){
        const ahead=(c.s-train.head)*train.dir
        if(ahead<6&&ahead>-train.length-4){expect([c.closed,c.down],c.name).toEqual([true,1]);seen.add(c.name)}
        if(ahead>train.speed*31||ahead<-train.length-train.speed*9)expect([c.closed,c.down],c.name).toEqual([false,0])
      }
    })
    expect(seen.size).toBe(4)
  }
})

test('each post stands beside its road and its boom reaches over the lane',()=>{
  const off=(x:number,z:number)=>Math.min(...town.roads.flatMap(([,,way])=>way.slice(1).map(([u,w],i)=>{
    const [a,b]=way[i],l=(u-a)**2+(w-b)**2,t=l?Math.max(0,Math.min(1,((x-a)*(u-a)+(z-b)*(w-b))/l)):0
    return Math.hypot(a+(u-a)*t-x,b+(w-b)*t-z)
  })))
  for(const {name,posts} of crossings)for(const {x,z,angle,reach} of posts){
    const edge=off(x,z)
    expect(edge,name).toBeGreaterThan(2.2);expect(edge,name).toBeLessThan(5)
    expect(off(x-Math.cos(angle)*reach,z-Math.sin(angle)*reach),name).toBeLessThan(1)
  }
})

test('a barrier leaves the other lane open, so nobody is shut in',()=>{
  const c=named('Louentie')
  dispatch(true,1,c.s-300)
  stepTrains(1/60,vehicle,walker,[])
  for(const {x,z,angle,reach} of c.posts)for(const [side,shut] of [[1,true],[-1,false]] as const){
    const across=reach-side*1.6
    expect(blocked(x-Math.cos(angle)*across,z-Math.sin(angle)*across,angle,vehicle)).toBe(shut)
  }
})

test('a car left on the track ends up beside it, whole and free to drive',()=>{
  // On a crossing, on the open line, askew, and on the narrow bridge over Kaisajoki.
  const spots=[...crossings.map(c=>[c.x,c.z] as const),[600,-1881.9],[-742.6,554.4]] as const
  for(const name of ['coupe','bus','skidoo'] as const)for(const [x,z] of spots)for(const turn of [0,.7,1.57])for(const dir of [1,-1] as const){
    mount(rides[name])
    const {s}=project({x,z}),at=rail(s)
    vehicle.pos.set(at.x,groundHeight(at.x,at.z,at.y),at.z);vehicle.angle=bearing(s)+turn
    dispatch(true,dir,s-dir*60)
    pass(s,line.train!.length+80)
    const p=project(vehicle.pos),where=`${name} ${x} ${z} ${turn} ${dir} at ${JSON.stringify(p)}`
    expect(Math.abs(p.o),where).toBeGreaterThan(2)
    expect(Math.abs(p.o),where).toBeLessThan(14)
    expect(vehicleHit(vehicle.pos.x,vehicle.pos.z,vehicle.angle,vehicle,vehicle.pos.y),where).toBeUndefined()
  }
})

test('a parked car is shoved off too, and the player on foot leaps clear',()=>{
  const c=named('Louentie'),car=vehicles.find(p=>p.name==='car-suv')!,at=rail(c.s)
  car.take();car.leave(at.clone().setY(groundHeight(at.x,at.z)),0)
  walker.active=true;walker.pos.copy(rail(c.s+30));walker.pos.y=groundHeight(walker.pos.x,walker.pos.z)
  dispatch(false,1,c.s-100)
  let nearest=9
  pass(c.s,line.train!.length+60,()=>{
    const {train}=line,p=project(walker.pos)
    if(train&&p.s<train.head+.5&&p.s>train.head-train.length)nearest=Math.min(nearest,Math.abs(p.o))
  },[car])
  expect(nearest).toBeGreaterThan(2)
  expect(Math.abs(project(car.pos).o)).toBeGreaterThan(2.2)
  car.putBack()
})

test('a train passes under Ossauksentie and over Siltatie without touching the traffic there',()=>{
  for(const [x,z] of [[14454,-8302],[-497.6,-12.8]]){
    const p=project({x,z}),at=rail(p.s),road=groundHeight(at.x,at.z,x>0?at.y+9:at.y-6)
    vehicle.pos.set(at.x,road,at.z)
    dispatch(true,1,p.s-40);pass(p.s,200)
    expect(vehicle.pos.x).toBe(at.x)
    // The deck's beams reach 1.2 m below its road.
    if(x>0)expect(road-1.2).toBeGreaterThan(at.y+5.28)
  }
})

test('nobody in town walks over the line, and the posts stand clear of the train',()=>{
  const over=createPeople().people.flatMap(p=>[p.from,...p.from.links.map(l=>l.to)]).filter(s=>{const p=project(s);return Math.abs(p.o)<2.5&&p.d<4})
  expect(over).toEqual([])
  for(const [x,z] of crossingPosts)expect(Math.abs(project({x,z}).o)).toBeGreaterThan(3)
})

test('no vehicle of the traffic is ever on the track with a train, and none waits on it for the road beyond to clear',()=>{
  const t=traffic(new T.Scene(),[new T.Group()]),c=named('Louentie'),empty=()=>{line.train=undefined},step=()=>{stepTrains(1/30,vehicle,walker,[],t.cars);t.step(1/30,vehicle,nearest)}
  let crossed=0,waited=0,trains=0
  for(let round=0;round<24;round++){
    // The roads fill anew when the player comes back.
    empty();place(1160,-450);step()
    // They stand out of the way, or parked in either lane just past the track.
    const side=round%3-1,{angle}=c.ways[side<0?1:0],on=side?14:0,off=side?1.7:40
    vehicle.angle=angle;vehicle.speed=0
    vehicle.pos.set(c.x+Math.sin(angle)*on+Math.cos(angle)*off,0,c.z-Math.cos(angle)*on+Math.sin(angle)*off)
    vehicle.pos.y=groundHeight(vehicle.pos.x,vehicle.pos.z)
    const was=new Map<object,number>()
    for(let i=0;i<30*250;i++){
      step()
      const {train}=line
      for(const car of t.cars)if(car.trip){
        const p=car.mesh.position,d=Math.hypot(p.x-c.x,p.z-c.z)
        if(d>620)continue
        const {s,o}=project(p),turn=car.angle-bearing(s),before=was.get(car)
        was.set(car,o)
        if(before!==undefined&&before*o<0)crossed++
        if(car.speed<.1&&c.closed)waited++
        const over=Math.abs(o)<1.7+car.half*Math.abs(Math.sin(turn))+car.width*Math.abs(Math.cos(turn))
        if(over)expect(car.speed,'it stands on the track').toBeGreaterThan(1)
        if(over&&train){
          const far=(s-train.head)*train.dir
          expect(far<-train.length-3||far>train.speed*5,`a train ${far} m off`).toBe(true)
        }
        // A train is announced as this one nears, now so late that it is over already, now so early that the two would meet.
        if(!train&&!c.down&&before!==undefined&&Math.abs(o)<Math.abs(before)&&d<(trains%4?220+trains*53%320:10+trains*13%90)){
          const passenger=trains%4<2,dir=trains%2?1:-1
          trains++;dispatch(passenger,dir,c.s-dir*(passenger?38:23)*31)
        }
      }
      if(train&&(train.head-c.s)*train.dir>train.length+60)empty()
    }
  }
  stops.clear()
  expect(trains).toBeGreaterThan(8);expect(waited).toBeGreaterThan(0);expect(crossed).toBeGreaterThan(4)
},60_000)

test('the longest lorry, setting off as the lights come on, is over the track long before the train',()=>{
  const {x,z,all}=named('Louentie'),{lane}=trips.find(({lane})=>ahead(lane,0,x,z,4,lane.length)!==undefined)!,at=ahead(lane,0,x,z,4,lane.length)!
  let u=at-all.clear,speed=0,time=0
  for(;u-at<23.4+4;time+=1/30){speed=Math.min(limitAt(lane,u)*.82,speed+2.6/30*(1-speed/45));u+=speed/30}
  expect(time).toBeLessThan(10)
})
