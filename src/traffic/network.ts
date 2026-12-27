import {CatmullRomCurve3,MathUtils,Vector3} from 'three/webgpu'
import {causeway,laneOffset,roads,type Profile} from '../map/roads.js'
import {at,stations} from '../map/sideroads.js'
import {heading,island,kerbOffset,point,polar,routeStart,section} from '../render/stage.js'
import {groundHeight} from '../map/surfaces.js'
import town from '../map/town.js'

// The lanes that traffic drives: the town's loop, and every trip along the through roads outside it. No scene, no vehicles.
const STEP=3
/** A lane as a point every STEP metres, with its height, looked up when it is first asked for, and how fast one can drive there with the bends ahead. */
export type Lane={x:Float32Array,z:Float32Array,y:Float32Array,limit:Float32Array,length:number,closed:boolean,
  // Where a turn crosses or joins the traffic of a junction: how far along one stops, and the junction.
  gives:{u:number,x:number,z:number}[]}
type Knot=[x:number,z:number,limit:number]

/** Places where traffic must wait now, such as a level crossing with a train coming: drivers stop `clear` metres short of one that lies ahead in their lane. Whoever is past that line drives on. */
export const stops=new Set<{x:number,z:number,clear:number}>()

function lane(knots:Knot[],closed:boolean,grip:number,corners:[number,number,number][]=[]):Lane{
  const along=[0]
  if(closed)knots=[...knots,knots[0]]
  for(let i=1;i<knots.length;i++)along.push(along[i-1]+Math.hypot(knots[i][0]-knots[i-1][0],knots[i][1]-knots[i-1][1]))
  const n=Math.round(along.at(-1)!/STEP),step=along.at(-1)!/n,count=closed?n:n+1
  const x=new Float32Array(count),z=new Float32Array(count),limit=new Float32Array(count)
  for(let i=0,k=1;i<count;i++){
    while(k<knots.length-1&&along[k]<i*step)k++
    const [a,b,v]=knots[k-1],[c,d]=knots[k],t=(i*step-along[k-1])/(along[k]-along[k-1]||1)
    x[i]=a+(c-a)*t;z[i]=b+(d-b)*t;limit[i]=v
  }
  const id=closed?(i:number)=>(i+count)%count:(i:number)=>MathUtils.clamp(i,0,count-1)
  const way=(i:number,j:number)=>Math.atan2(x[id(j)]-x[id(i)],z[id(j)]-z[id(i)])
  for(let i=0;i<count;i++){
    const turn=Math.abs(MathUtils.euclideanModulo(way(i,i+2)-way(i-2,i)+Math.PI,2*Math.PI)-Math.PI)/(2*STEP)
    if(closed||i>1&&i<count-2)limit[i]=Math.min(limit[i],Math.max(2.5,Math.sqrt(grip/Math.max(turn,1e-4))))
  }
  // An open lane ends with whoever got there standing; before a slower place one brakes in time.
  if(!closed)limit.fill(0,count-6)
  for(let i=closed?2*count:count-2;i>=0;i--)limit[id(i)]=Math.min(limit[id(i)],Math.sqrt(limit[id(i+1)]**2+3.2*STEP))
  const gives=corners.map(([k,u,w])=>({u:along[k],x:u,z:w}))
  return {x,z,y:new Float32Array(count).fill(NaN),limit,length:count*STEP-(closed?0:STEP),closed,gives}
}
/** Writes where `u` metres along a lane is. */
export function locate({x,z,y,closed}:Lane,u:number,to:{x:number,y:number,z:number}){
  const n=x.length,f=closed?MathUtils.euclideanModulo(u/STEP,n):MathUtils.clamp(u/STEP,0,n-1.001),i=Math.floor(f)%n,j=(i+1)%n,t=f-Math.floor(f)
  for(const k of [i,j])if(isNaN(y[k]))y[k]=groundHeight(x[k],z[k])
  to.x=x[i]+(x[j]-x[i])*t;to.y=y[i]+(y[j]-y[i])*t;to.z=z[i]+(z[j]-z[i])*t
}
export const limitAt=({limit,closed}:Lane,u:number)=>limit[closed?Math.floor(u/STEP)%limit.length:MathUtils.clamp(Math.round(u/STEP),0,limit.length-1)]
/** How far ahead of `u` a place lies in the lane, if it is within `side` metres of its middle and `look` metres on. */
export function ahead({x,z,closed}:Lane,u:number,px:number,pz:number,side:number,look:number){
  const n=x.length,from=Math.floor(u/STEP)
  for(let i=from,end=from+look/STEP;i<=end;i++){
    if(!closed&&i>=n-1)return
    const a=i%n,b=(a+1)%n,dx=x[b]-x[a],dz=z[b]-z[a],l=dx*dx+dz*dz||1,rx=px-x[a],rz=pz-z[a],t=(rx*dx+rz*dz)/l
    if(t>=-.2&&t<=1.2&&(rx*dz-rz*dx)**2<side*side*l){
      const d=(i+t)*STEP-u
      if(d>=0)return d
    }
  }
}

// The town's loop. Everyone drives it, so nobody vanishes at the roundabout: down the route, right onto Siltatie and over
// the bridge, back over it, three quarters round the roundabout and up the route again, turning round at the far ends.
const [[x0,z0],[x1,z1]]=town.bridge,bearing=Math.atan2(x1-x0,z0-z1)
const routeEnd=1266,bridgeEnd=660,routeFar=routeStart+3,bridgeFar=-202
// Keeping right in the lane, dir 1 towards the roundabout, s stations along the route or metres along the bridge's line.
function inTown(bridge:boolean,dir:number,s:number,width:number){
  const refuge=bridge?0:island(s)
  const offset=dir*Math.max(laneOffset(bridge?causeway.half:Math.min(section(s).half,kerbOffset(s,dir)),width),refuge&&refuge+width+.1)
  const angle=bridge?bearing:heading(s)
  return bridge?new Vector3(x0+s*Math.sin(angle)+offset*Math.cos(angle),0,z0-s*Math.cos(angle)+offset*Math.sin(angle)):point(s,offset).setY(0)
}
function townLoop(width:number){
  const spot=(bridge:boolean,dir:number,s:number)=>inTown(bridge,dir,s,width)
  const ring=(...bearings:number[])=>bearings.map(b=>{const [x,z]=polar(b,15.5);return new Vector3(x,0,z)})
  const curve=(...points:Vector3[]):Knot[]=>new CatmullRomCurve3(points,false,'centripetal').getSpacedPoints(24).map(p=>[p.x,p.z,8])
  const run=(bridge:boolean,dir:number,from:number,to:number):Knot[]=>Array.from({length:Math.ceil(Math.abs(to-from)/2)},(_,i)=>{
    const p=spot(bridge,dir,from+Math.sign(to-from)*2*i)
    return [p.x,p.z,bridge?14:10]
  })
  return lane([
    ...run(false,1,routeFar,routeEnd),
    ...curve(spot(false,1,routeEnd),spot(false,1,routeEnd+6),...ring(345),spot(true,-1,bridgeEnd+6),spot(true,-1,bridgeEnd)),
    ...run(true,-1,bridgeEnd,bridgeFar),...run(true,1,bridgeFar,bridgeEnd),
    ...curve(spot(true,1,bridgeEnd),spot(true,1,bridgeEnd+6),...ring(265,235,205,175,145,115,85,55),spot(false,-1,routeEnd+6),spot(false,-1,routeEnd)),
    ...run(false,-1,routeEnd,routeFar),
  ],true,4)
}
export const loops={car:townLoop(.9),wide:townLoop(1.31)}

// The through roads as a graph of their nodes. Nelostie's carriageways and ramps at Kuksa are one-way, the way they are drawn.
type Node={x:number,z:number,links:{to:Node,name:string,profile:Profile,alone:boolean}[]}
const nodes=new Map<string,Node>()
const through=new Set(['Nelostie','Itäpuolentie','Ossauksentie','Louentie','Siltatie','Paakkolantie','Lehmikummuntie','Kivalontie','Varejoentie'])
for(const {kind,name,coords,profile} of roads)if(through.has(name)){
  const [first,...rest]=coords.map(([x,z])=>{
    const key=x+' '+z
    if(!nodes.has(key))nodes.set(key,{x,z,links:[]})
    return nodes.get(key)!
  }),alone=kind==='trunk_link'
  let from=first
  for(const to of rest){
    from.links.push({to,name,profile,alone})
    if(!alone)to.links.push({to:from,name,profile,alone})
    from=to
  }
}
type Link=Node['links'][number]
const nodeAt=([x,z]:number[])=>[...nodes.values()].reduce((a,b)=>Math.hypot(b.x-x,b.z-z)<Math.hypot(a.x-x,a.z-z)?b:a)
// The shortest way between two nodes.
function way(from:Node,to:Node){
  const far=new Map([[from,0]]),via=new Map<Node,[Node,Link]>(),open=new Set([from])
  while(open.size){
    let node!:Node,least=Infinity
    for(const n of open)if(far.get(n)!<least){node=n;least=far.get(n)!}
    if(node===to)break
    open.delete(node)
    for(const link of node.links){
      const d=least+Math.hypot(link.to.x-node.x,link.to.z-node.z)
      if(d<(far.get(link.to)??Infinity)){far.set(link.to,d);via.set(link.to,[node,link]);open.add(link.to)}
    }
  }
  const out:{from:Node,link:Link}[]=[]
  for(let n=to;n!==from;){const [before,link]=via.get(n)!;out.unshift({from:before,link});n=before}
  return out
}
// How fast one drives there, m/s: 100 km/h on Nelostie, 80 on the other roads, 60 on gravel, at Kuksa and on the smaller ones, 50 by the town.
function pace({name,profile,alone}:Link,x:number,z:number){
  if(name==='Nelostie')return alone?22:27.5
  if(Math.hypot(x-1150,z)<950)return 14
  return name==='Itäpuolentie'||name==='Ossauksentie'||name==='Varejoentie'?22:17
}
const SHARP=.6
function trip(...stopsAt:number[][]){
  const links=stopsAt.slice(1).flatMap((to,i)=>way(nodeAt(stopsAt[i]),nodeAt(to)))
  // Pieces of one cross-section without a corner, each a lane of its own beside its centre line.
  const pieces:{link:Link,coords:[number,number][],turn:number}[]=[]
  let before=0
  for(const {from,link} of links){
    const angle=Math.atan2(link.to.x-from.x,from.z-link.to.z),turn=MathUtils.euclideanModulo(angle-before+Math.PI,2*Math.PI)-Math.PI,last=pieces.at(-1)
    if(last&&last.link.profile===link.profile&&last.link.alone===link.alone&&Math.abs(turn)<SHARP)last.coords.push([link.to.x,link.to.z])
    else pieces.push({link,coords:[[from.x,from.z],[link.to.x,link.to.z]],turn})
    before=angle
  }
  const knots:Knot[]=[],corners:[number,number,number][]=[]
  for(const [i,{link,coords,turn}] of pieces.entries()){
    const {half,lines}=link.profile,offset=Math.max(...lines??[half-.25])/2
    const rows=stations(coords),length=rows.at(-1)!.along,sharp=(k:number)=>k>0&&k<pieces.length&&Math.abs(pieces[k].turn)>SHARP
    const cut=(k:number)=>k&&k<pieces.length?Math.min(sharp(k)?14:6,.4*length):0
    const middle=rows.length>>1,kept=rows.filter(r=>r.along>=cut(i)&&r.along<=length-cut(i+1)),piece=(kept.length>1?kept:rows.slice(middle-1,middle+1)).map((r):Knot=>[...at(r,-offset),pace(link,r.x,r.z)])
    // From the piece before in one curve.
    if(i){
      const [[a,b],[c,d]]=knots.slice(-2),[[u,w],[s,t]]=piece,reach=1.15*Math.hypot(u-c,w-d),l=reach/Math.hypot(c-a,d-b),m=reach/Math.hypot(s-u,t-w)
      // Leaving a road to the right takes no waiting; a turn over the oncoming lane or out of a lesser road does.
      if(sharp(i)&&(turn<0||link.profile.rank>pieces[i-1].link.profile.rank))corners.push([knots.length-1,...coords[0]])
      for(let k=1;k<10;k++){
        const f=k/10,g=f*f,h=g*f,p=2*h-3*g+1,q=h-2*g+f,r=3*g-2*h,e=h-g
        knots.push([p*c+q*(c-a)*l+r*u+e*(s-u)*m,p*d+q*(d-b)*l+r*w+e*(t-w)*m,pace(link,u,w)])
      }
    }
    knots.push(...piece)
  }
  return lane(knots,false,2.2,corners)
}
const south=[-1216.6,1399],dam=[15700,-8080],itaSouth=[1189.4,1399]
/** The trips outside the town, each driven both ways, with a vehicle every `gap` metres; `lorries` go on some. Trips share roads, so Nelostie gets the sum of its own. */
export const trips=([
  [1900,true,south,[15459.3,-9052.5]],
  [8000,true,south,dam,itaSouth],
  [5500,false,itaSouth,[17308.7,-8301.9]],
  [8000,false,itaSouth,[12415.6,10970.4]],
  [6000,false,south,[-335.1,1879]],
  [9000,false,south,[8813.1,-6978.9]],
  [7000,false,south,[-1495.1,-2068.6]],
] as [gap:number,lorries:boolean,...number[][]][]).flatMap(([gap,lorries,...at])=>[at,[...at].reverse()].map(at=>({gap,lorries,lane:trip(...at)})))
