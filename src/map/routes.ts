import {onFell} from '../fell/fell.js'
import {nearest,segments} from '../rides/driving.js'
import type {Ride} from '../rides/rides.js'

// The shortest way by road from anywhere in the town to one place, for the races that players make up: `routeTo` works out how far each junction is
// from there once, after which `left` and `way` cost next to nothing.

export type Spot=[x:number,z:number]
const far=([x,z]:Spot,[u,w]:Spot)=>Math.hypot(x-u,z-w)
type Segment=typeof segments[number]
type Net={at:Spot[],to:Map<number,number>[],ends:Map<Segment,[number,number]>}
let net:Net|undefined

/** The roads that `nearest` knows, as a net. Ways that meet without a shared point are joined, and so is a road that only a yard ties to the others. */
function knit():Net{
  const at:Spot[]=[],to:Net['to']=[],ends:Net['ends']=new Map(),ids=new Map<string,number>(),up:number[]=[]
  const root=(n:number)=>{while(up[n]!==n)n=up[n]=up[up[n]];return n}
  const node=(x:number,z:number)=>{
    const key=`${x.toFixed(1)},${z.toFixed(1)}`,n=ids.get(key)??at.length
    if(n===at.length){ids.set(key,n);at.push([x,z]);to.push(new Map());up.push(n)}
    return n
  }
  const join=(a:number,b:number,d=far(at[a],at[b]))=>{
    if(a===b)return
    for(const [p,q] of [[a,b],[b,a]])to[p].set(q,Math.min(d,to[p].get(q)??Infinity))
    up[root(a)]=root(b)
  }
  for(const s of segments)if(!onFell(s.x,s.z)){
    const pair:[number,number]=[node(s.x,s.z),node(s.x+s.dx,s.z+s.dz)]
    ends.set(s,pair);join(...pair)
  }
  /** Where a point of the net is closest to a segment, and how far. */
  const meet=([x,z]:Spot,s:Segment)=>{
    const t=Math.max(0,Math.min(1,((x-s.x)*s.dx+(z-s.z)*s.dz)/s.d)),on:Spot=[s.x+s.dx*t,s.z+s.dz*t]
    return {on,gap:far([x,z],on)}
  }
  const tie=(n:number,on:Spot,gap:number,[a,b]:[number,number])=>{join(n,a,gap+far(on,at[a]));join(n,b,gap+far(on,at[b]))}
  const roads=[...ends]
  for(const [s,pair] of roads)for(let n=0;n<at.length;n++){
    const [x,z]=at[n]
    if(x<Math.min(s.x,s.x+s.dx)-4||x>Math.max(s.x,s.x+s.dx)+4||z<Math.min(s.z,s.z+s.dz)-4||z>Math.max(s.z,s.z+s.dz)+4||pair.includes(n))continue
    const {on,gap}=meet(at[n],s)
    if(gap<4)tie(n,on,gap,pair)
  }
  for(;;){
    const sizes=new Map<number,number>()
    at.forEach((_,n)=>sizes.set(root(n),(sizes.get(root(n))??0)+1))
    if(sizes.size<2)return {at,to,ends}
    // The smallest of the loose parts, over its narrowest gap.
    const [loose]=[...sizes].reduce((a,b)=>b[1]<a[1]?b:a)
    let best:Parameters<typeof tie>|undefined
    for(let n=0;n<at.length;n++)if(root(n)===loose)for(const [s,pair] of roads)if(root(pair[0])!==loose){
      const {on,gap}=meet(at[n],s)
      if(gap<(best?.[2]??Infinity))best=[n,on,gap,pair]
    }
    tie(...best!)
  }
}

/** The ways to `goal` by road, and straight over the ground where that is no farther than the road is. */
export function routeTo(goal:Spot){
  const {at,to,ends}=net??=knit(),end=nearest(...goal),on:Spot=[end.x,end.z]
  const long=at.map(()=>Infinity),next=at.map(()=>-1),open=new Set<number>()
  for(const n of ends.get(end.street)??[]){long[n]=far(on,at[n]);open.add(n)}
  while(open.size){
    let n=-1
    for(const o of open)if(n<0||long[o]<long[n])n=o
    open.delete(n)
    for(const [m,d] of to[n])if(long[n]+d<long[m]){long[m]=long[n]+d;next[m]=n;open.add(m)}
  }
  /** Metres left from a place, and the end of its road through which the way goes, unless it goes straight there. */
  function from(place:Spot):[number,number?]{
    const road=nearest(...place),pair=ends.get(road.street),straight=far(place,goal),off=road.distance+end.distance
    if(!pair||road.street===end.street||straight<=off)return [straight]
    const by=pair.map(n=>far([road.x,road.z],at[n])+long[n]),n=+(by[1]<by[0])
    return [off+by[n],pair[n]]
  }
  return {
    left:(place:Spot)=>from(place)[0],
    /** The points of the way from a place, that and the goal among them. */
    way(place:Spot){
      const out=[place]
      let n=from(place)[1]
      if(n!==undefined){
        const {x,z}=nearest(...place)
        out.push([x,z]);for(;n>=0;n=next[n])out.push(at[n])
        out.push(on)
      }
      return [...out,goal]
    },
  }
}

/** A race from one place to another by any way: along the roads, or straight for what needs none. */
export function planRoute(start:Spot,goal:Spot,ride:Ride){
  const roads=routeTo(goal),straight=(r:Ride)=>!!r.sled||!!r.flies
  const left=(r:Ride,place:Spot)=>straight(r)?far(place,goal):roads.left(place)
  const way=(r:Ride,place:Spot)=>straight(r)?[place,goal]:roads.way(place)
  const path=new Path2D()
  for(const [x,z] of way(ride,start))path.lineTo(x,z)
  return {
    ends:[start,goal],
    /** For the maps. */
    path,
    long:left(ride,start),left,
    /** How much of the race somebody has behind them, 0 to 1. */
    done:(r:Ride,place:Spot)=>Math.max(0,Math.min(1,1-left(r,place)/left(r,start))),
    /** Where the way goes on some `metres` ahead. */
    ahead:(r:Ride,place:Spot,metres:number)=>way(r,place).find(p=>far(p,place)>metres)??goal,
  }
}
export type Route=ReturnType<typeof planRoute>
