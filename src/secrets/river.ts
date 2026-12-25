import {MathUtils} from 'three/webgpu'
import type {Solid} from '../map/collide.js'
import town from '../map/town.js'

// The secrets of the Kemijoki, without a scene: fisherman.ts, monster.ts and duck.ts draw them.

// Someone fishes through the ice of the Kemijoki, just upstream of the big bridge. A horn makes them shake a fist; whoever
// waits quietly nearby sees them pull up a pike as long as a child. They face `yaw`, with the hole 0.85 m ahead.
export const seat={x:590,z:146,yaw:2.5}
/** A point on the map, `side` to the right and `ahead`. */
const at=(side:number,ahead:number)=>[seat.x+side*Math.cos(seat.yaw)+ahead*Math.sin(seat.yaw),seat.z+side*Math.sin(seat.yaw)-ahead*Math.cos(seat.yaw)] as const
// The fisher, the hole, the auger and the pulk. The river is solid in summer anyway.
export const fishermanSolids=[[0,0],[0,.8],[.65,.5],[-.95,.3],[-.8,-.25]].map(([a,b]):Solid=>[...at(a,b),.5,.5,1.3])

/** The giant rubber duck off the boat ramp at the end of Museotie, which it looks at in winter. It is found from `near` metres off. */
export const duckAt={x:672,z:345,yaw:1.35,near:36}
export const duckSolid:Solid=[duckAt.x,duckAt.z,3.6,4.4,4,duckAt.yaw]

export const PATIENCE=12
type Does='jig'|'fist'|'pull'|'show'|'rest'
// How long each lasts; `jig` lasts until someone has waited quietly for `PATIENCE`.
const lasts:Record<Does,number>={jig:Infinity,fist:3,pull:3.6,show:6,rest:45}
/** What the fisher is up to, `t` seconds into it. `step` returns what they start on. */
export function createFisher(){
  const f={does:'jig' as Does,t:0,quiet:0,step(dt:number,{away,speed,honking}:{away:number,speed:number,honking:boolean}):Does|undefined{
    const start=(does:Does)=>{f.does=does;f.t=0;f.quiet=0;return does}
    f.t+=dt
    if(honking&&away<60&&(f.does==='jig'||f.does==='rest'))return start('fist')
    if(f.t>lasts[f.does])return start(({pull:'show',show:'rest'} as const)[f.does as 'pull'|'show']??'jig')
    if(f.does!=='jig')return
    f.quiet=away<25&&speed<2?f.quiet+dt:0
    if(f.quiet>PATIENCE)return start('pull')
  }}
  return f
}

const [[x0,z0],[x1,z1]]=town.bridge,span=Math.hypot(x1-x0,z1-z0),ux=(x1-x0)/span,uz=(z1-z0)/span
// A round of the monster is two straights across the bridge, joined by half circles. It is centred on the middle pier, so each straight
// passes halfway between two piers.
const wide=span/20,long=46,bend=Math.PI*wide,round=2*(2*long+bend)
/** Where the monster is `d` metres into its rounds, which way it heads and how sharply it turns, to the right if positive. */
export function course(d:number){
  d=MathUtils.euclideanModulo(d,round)
  const back=d>=round/2,s=back?d-round/2:d,sign=back?-1:1,a=Math.max(0,s-2*long)/wide
  // Across the river to the left of the bridge's way, and downstream.
  const o=-sign*wide*Math.cos(a),n=sign*(Math.min(s,2*long)-long+wide*Math.sin(a))
  const heading=sign*Math.cos(a),side=sign*Math.sin(a)
  const dx=ux*side-uz*heading,dz=uz*side+ux*heading
  return {x:(x0+x1)/2+ux*o-uz*n,z:(z0+z1)/2+uz*o+ux*n,yaw:Math.atan2(dx,-dz),turn:a?-1/wide:0}
}
