import {beforeEach,expect,test} from 'vitest'
import {vehicles} from './placement.js'
import {mount,place,rides,vehicle} from './driving.js'
import {createPeople} from './people.js'
import {bearing,crossingPosts,crossings,dispatch,line,onLand,project,rail,stepTrains} from './train.js'
import {blocked,groundHeight,vehicleHit} from './surfaces.js'
import town from './town.js'
import {createWalker} from './walking.js'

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
      // Where no rails are drawn, the way across to the next ones may have a corner.
      if(!onLand(w.s+30)||!onLand(w.s-30)){tail=undefined;continue}
      // Its body hangs between its two bogies.
      rail(w.s+w.pivot/2,a);rail(w.s-w.pivot/2,b)
      const way=a.clone().sub(b).normalize(),middle=a.clone().add(b).multiplyScalar(.5)
      // The map's line has a corner of 5 degrees near Loue, which a coach cuts by .41 m.
      expect(middle.distanceTo(rail(w.s,ends[0]))).toBeLessThan(.42)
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
  const over=createPeople().people.flatMap(p=>[p.from,...p.from.links.map(l=>l.to)]).filter(s=>{const p=project(s);return Math.abs(p.o)<2.5&&p.d<4&&onLand(p.s)})
  expect(over).toEqual([])
  for(const [x,z] of crossingPosts)expect(Math.abs(project({x,z}).o)).toBeGreaterThan(3)
})
