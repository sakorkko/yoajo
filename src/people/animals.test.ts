import {beforeEach,expect,test,vi} from 'vitest'
import {frames,pose,reach} from './animalModel.js'
import {createAnimals,findPlaces,wild,type Comer} from './animals.js'
import '../town/placement.js'
import {setWinter} from '../weather/season.js'

const places=findPlaces(),far=places.filter((_,i)=>i%9===4)
beforeEach(()=>{setWinter(false);let n=7;vi.spyOn(Math,'random').mockImplementation(()=>(n=n*16807%2147483647)/2147483647)})
const quietly={quiet:false,dark:1,winter:false}
// A car on the right of the road, so many metres short of a place, that drives through it.
const car=({x,z,angle,half}:typeof places[number],short:number,speed:number):Comer=>({x:x-Math.sin(angle)*short+Math.cos(angle)*half/2,z:z+Math.cos(angle)*short+Math.sin(angle)*half/2,angle,speed,half:2.3,width:.95})
const on=(c:Comer,dt:number)=>{c.x+=Math.sin(c.angle)*c.speed*dt;c.z-=Math.cos(c.angle)*c.speed*dt}
/** How far an animal is from a car's sides, less than 0 inside. */
const room=(c:Comer,a:{x:number,z:number})=>{const dx=a.x-c.x,dz=a.z-c.z;return Math.max(Math.abs(dx*Math.cos(c.angle)+dz*Math.sin(c.angle))-c.width,Math.abs(dx*Math.sin(c.angle)-dz*Math.cos(c.angle))-c.half)}

test('they come only out of the town, off its bridges and away from the churchyard, on all the long roads',()=>{
  expect(places.length).toBeGreaterThan(500)
  for(const p of [{x:815,z:120},{x:1150,z:-400},{x:929,z:314}])expect(wild(p)).toBe(false)
  for(const p of places)expect(Math.hypot(p.x-815,p.z-120)).toBeGreaterThan(500)
  expect(places.some(p=>p.moose>5)).toBe(true)
})

test.each([4,14,28,55])('at %i m/s no car ever touches one, and hardly one has to be moved by hand',speed=>{
  let seen=0,jerks=0
  for(const [i,at] of far.slice(0,24).entries()){
    const herds=createAnimals(),c=car(at,150,speed),dt=1/30
    herds.gather(at,i%4?'reindeer':'moose',false)
    seen+=herds.animals.length
    for(let t=0;t<Math.min(40,300/speed);t+=dt){
      on(c,dt)
      const before=herds.animals.map(a=>[a.x,a.z])
      herds.step(dt,{p:c,way:c.angle,far:speed*dt,comers:[c],...quietly})
      herds.animals.forEach((a,k)=>{
        expect(room(c,a)).toBeGreaterThan(.3)
        if(before[k]&&Math.hypot(a.x-before[k][0],a.z-before[k][1])>.6)jerks++
      })
    }
  }
  expect(seen).toBeGreaterThan(70)
  expect(jerks).toBeLessThan(4)
})

test('they leave the road to a car that waits, and to the horn at once',()=>{
  for(const horn of [false,true]){
    let left=0
    for(const at of far.slice(0,12)){
      const herds=createAnimals(),c={...car(at,16,0),horn},dt=1/30
      herds.gather(at,'reindeer',false)
      for(let t=0;t<(horn?8:60);t+=dt)herds.step(dt,{p:c,way:c.angle,far:0,comers:[c],...quietly})
      left+=+herds.animals.every(a=>Math.abs((a.x-c.x)*Math.cos(c.angle)+(a.z-c.z)*Math.sin(c.angle))>1.3)
    }
    expect(left).toBeGreaterThan(horn?9:5)
  }
})

test('one meets some every few minutes out there, and none on the clock',()=>{
  const meet=(quiet:boolean)=>{
    const herds=createAnimals(),dt=.1
    let n=0,had=0
    // Up and down the longest road at 80 km/h for an hour.
    const line=places.filter(p=>p.reindeer===1).slice(0,220)
    for(let t=0,k=0;t<3600;t+=dt,k+=22*dt/40){
      const i=Math.floor(k)%(2*line.length-2),back=i>=line.length,p=line[back?2*line.length-2-i:i],way=p.angle+(back?Math.PI:0)
      herds.step(dt,{p,way,far:22*dt,comers:[],...quietly,quiet})
      if(herds.animals.length&&!had)n++
      had=herds.animals.length
    }
    return n
  }
  const n=meet(false)
  expect(n).toBeGreaterThan(6);expect(n).toBeLessThan(25)
  expect(meet(true)).toBe(0)
})

test('a leg reaches the place it is given',()=>{
  for(const {legs} of Object.values(frames))for(const leg of legs)for(const [y,z] of [[0,0],[.1,-.2],[.05,.25]]){
    const to=[leg.foot[0]-leg.hip[0]+y,leg.foot[1]-leg.hip[1]+z],[a,b]=reach(leg,to[0],to[1])
    const turn=([u,w]:number[],t:number)=>[u*Math.cos(t)-w*Math.sin(t),u*Math.sin(t)+w*Math.cos(t)]
    const shank=turn([leg.foot[0]-leg.knee[0],leg.foot[1]-leg.knee[1]],b),foot=turn([leg.knee[0]-leg.hip[0]+shank[0],leg.knee[1]-leg.hip[1]+shank[1]],a)
    // A leg that is out of reach is stretched towards it.
    if(Math.hypot(to[0],to[1])<Math.hypot(leg.knee[0]-leg.hip[0],leg.knee[1]-leg.hip[1])+Math.hypot(leg.foot[0]-leg.knee[0],leg.foot[1]-leg.knee[1])){expect(foot[0]).toBeCloseTo(to[0],2);expect(foot[1]).toBeCloseTo(to[1],2)}
  }
})

test.each([1.1,3,7])('a hoof on the ground stays where it is at %f m/s, in a bend too, and each leg is on the ground for part of a step',speed=>{
  const herds=createAnimals()
  herds.gather(far[3],'reindeer',false)
  const a=herds.animals[0],down=[0,0,0,0],dt=1/60
  Object.assign(a,{does:'go',speed,size:1,near:false})
  let steps=0,short=0
  for(let i=0;i<600;i++){
    a.yaw+=.5*dt;a.x+=Math.sin(a.yaw)*speed*dt;a.z-=Math.cos(a.yaw)*speed*dt
    const before=a.gait?.feet.map(f=>({...f}))
    pose(a,dt,i*dt,()=>0)
    a.gait!.feet.forEach((f,k)=>{
      if(f.t<0&&before?.[k].t!<0){down[k]++;expect([f.x,f.z]).toEqual([before![k].x,before![k].z])}
      // It needs a second to find its stride, since here it is at full speed at once.
      if(f.t<0&&i>60){steps++;if(Math.hypot(f.x-a.x,f.z-a.z)>1.15)short++}
    })
  }
  for(const n of down){expect(n).toBeGreaterThan(60);expect(n).toBeLessThan(500)}
  expect(short/steps).toBeLessThan(.03)
})
