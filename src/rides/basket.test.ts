import {expect,test} from 'vitest'
import {Euler,MathUtils,Quaternion,Vector3} from 'three/webgpu'
import {createBasket} from './basket.js'
import {coast,drive,mount,nearest,place,rides,vehicle as v} from './driving.js'
import '../town/placement.js'
import {setWinter} from '../weather/season.js'
import {groundHeight} from '../map/surfaces.js'
import town from '../map/town.js'

type Point=[x:number,z:number]
// The way from K-Market through the small streets behind it and then down Keskustie to the roundabout, a point to each metre.
const links=new Map<string,Point[]>(),middle:Point[]=[[1181,-497]]
for(const way of [town.route,town.bridge,...town.roads.filter(([kind])=>kind!=='cycleway'&&kind!=='footway').map(([,,way])=>way)])
  for(let i=1;i<way.length;i++)for(const [a,b] of [[way[i-1],way[i]],[way[i],way[i-1]]])links.set(String(a),[...links.get(String(a))??[],b as Point])
const nodes=[...links.keys()].map(k=>k.split(',').map(Number) as Point),away=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])
for(const [x,z] of [[1186,-497],[1226,-491],[1216,-428],[1149,-436],[1008.3,-7.9]] as Point[]){
  const near=(p:Point)=>nodes.reduce((best,n)=>away(p,n)<away(p,best)?n:best),from=near(middle.at(-1)!),to=near([x,z])
  const far=new Map([[String(from),0]]),back=new Map<string,Point>(),open=[from]
  while(open.length){
    open.sort((a,b)=>far.get(String(b))!-far.get(String(a))!)
    const a=open.pop()!
    for(const b of links.get(String(a))!){
      const d=far.get(String(a))!+away(a,b)
      if(d<(far.get(String(b))??Infinity)){far.set(String(b),d);back.set(String(b),a);open.push(b)}
    }
  }
  const leg:Point[]=[]
  for(let at:Point|undefined=to;at&&String(at)!==String(from);at=back.get(String(at)))leg.unshift(at)
  for(const to of leg){
    const from=middle.at(-1)!,n=Math.ceil(away(from,to))
    for(let i=1;i<=n;i++)middle.push([from[0]+(to[0]-from[0])*i/n,from[1]+(to[1]-from[1])*i/n])
  }
}
// In the right-hand lane.
const line=middle.map(([x,z],i):Point=>{
  const a=middle[Math.max(0,i-3)],b=middle[Math.min(middle.length-1,i+3)],aside=nearest(x,z).street.half*.5/away(a,b)
  return [x-(b[1]-a[1])*aside,z+(b[0]-a[0])*aside]
})
const bend=line.map((_,i)=>{
  const [a,b,c]=[line[Math.max(0,i-5)],line[i],line[Math.min(line.length-1,i+5)]],turn=Math.atan2(c[0]-b[0],b[1]-c[1])-Math.atan2(b[0]-a[0],a[1]-b[1])
  return Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))/7
})
/** Rides along the line by the keys, slowing down for the bends or never, and tells `each` frame how the basket is. */
function ride(careful:boolean,fps:number,each:(at:Vector3,turn:Quaternion,done:number)=>void){
  mount(rides.trike);place(...line[0]);v.angle=Math.atan2(line[3][0]-line[0][0],line[0][1]-line[3][1])
  const at=new Vector3(),turn=new Quaternion(),dt=1/fps
  let i=0,time=0
  while(i<line.length-4&&(time+=dt)<240){
    const here:Point=[v.pos.x,v.pos.z]
    for(let k=i+1;k<Math.min(line.length,i+9);k++)if(away(line[k],here)<away(line[i],here))i=k
    const to=line[Math.min(line.length-1,i+3+Math.round(v.speed*.35))],off=Math.atan2(to[0]-v.pos.x,v.pos.z-to[1])-v.angle,wrong=Math.atan2(Math.sin(off),Math.cos(off))
    let most=99
    if(careful)for(let k=0;k<30&&i+k<line.length;k++)most=Math.min(most,Math.sqrt(2/Math.max(.02,bend[i+k])+2*1.5*Math.max(0,k-3)))
    const input={...coast,gas:v.speed<most,brake:v.speed>most+1,steer:Math.abs(wrong)>.09?Math.sign(wrong):0}
    for(let t=dt;t>1e-9;t-=1/120)drive(Math.min(t,1/120),input)
    const {x,y,z}=v.pos,s=Math.sin(v.angle),c=Math.cos(v.angle),h=(ahead:number,right:number)=>groundHeight(x+s*ahead+c*right,z-c*ahead+s*right,y)
    turn.setFromEuler(new Euler(MathUtils.clamp((h(2,0)-h(-2,0))/4,-.3,.3),-v.angle,MathUtils.clamp((h(0,1)-h(0,-1))/2,-.3,.3),'YXZ'))
    each(at.set(0,.9,.664).applyQuaternion(turn).add(v.pos),turn,i)
  }
  return {time,done:i,of:line.length}
}
const still=new Quaternion()
/** How many are lost on a basket that moves at `way(t)` m/s and is `up(t)` metres higher. */
function lost(fps:number,way:(t:number)=>number,up=(_:number)=>0){
  const basket=createBasket(),at=new Vector3()
  basket.fill()
  for(let t=0;t<3.5;t+=1/fps){at.z-=way(t)/fps;at.y=up(t);basket.ride(at,still,1/fps)}
  return 12-basket.left()
}
const rates=[30,60,144]

test.each(rates)('eggs at rest stay at rest, and shoves cost what they should at %i frames a second',fps=>{
  const basket=createBasket(),at=new Vector3()
  basket.fill()
  const before=basket.eggs.map(e=>e.at.clone())
  for(let i=0;i<4*fps;i++)basket.ride(at,still,1/fps)
  expect(basket.left()).toBe(12)
  basket.eggs.forEach((e,i)=>expect(e.at.distanceTo(before[i])).toBeLessThan(.012))
  // The trike's own brakes, from a speed after a second.
  const brake=(from:number)=>lost(fps,t=>{let u=from;for(let s=1;s<t&&u>0;s+=.01)u=Math.max(0,u-(5.15+u*u*.023)*.01);return u})
  expect(brake(4)).toBe(0)
  for(const n of [brake(10),lost(fps,()=>10,t=>t>1?.12:0)]){expect(n).toBeGreaterThan(0);expect(n).toBeLessThan(5)}
  expect(lost(fps,()=>3,t=>t>1?.12:0)).toBe(0)
  expect(lost(fps,t=>t<1?9:0)).toBeGreaterThan(6)
})

test.each([[30,false],[60,false],[144,false],[60,true]] as const)('at %i frames a second, winter %s, slowing for the bends keeps twelve and never slowing loses most',(fps,winter)=>{
  setWinter(winter)
  const basket=createBasket()
  basket.fill()
  ride(true,fps,(at,turn)=>basket.ride(at,turn,1/fps))
  expect(basket.left()).toBe(12)
  basket.fill()
  let first=0
  ride(false,fps,(at,turn,done)=>{basket.ride(at,turn,1/fps);if(done<80)first=12-basket.left()})
  // The first bend takes some, and the rest of them most.
  expect(first).toBeGreaterThan(1);expect(first).toBeLessThan(8)
  // With under six the errand is lost.
  expect(basket.left()).toBeLessThan(6)
},30000)
