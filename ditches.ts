import town from './town.js'
import {lines,lots} from './roads.js'
import roadside from './roadside.json' with {type:'json'}
import {spans,stripAltitude} from './strips.js'

// Where the ditches run along the bigger roads (`ditch` in their profile), whose shape the survey has. Their banks lie past the
// edge of the shoulder on both sides and end where something else needs the ground: another road, a yard, a house or a bridge.

// Where a bank starts and ends, in metres out from the hard edge.
const TOP=.3,END=5.3
const smoothstep=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
type Seg={x:number,z:number,dx:number,dz:number,d:number,r:number}
const size=16
function grid<S extends Seg>(){
  const cells=new Map<number,S[]>()
  return {
    add(s:S,reach:number){
      const r=s.r+reach
      for(let i=Math.floor((Math.min(s.x,s.x+s.dx)-r)/size);i<=(Math.max(s.x,s.x+s.dx)+r)/size;i++)for(let j=Math.floor((Math.min(s.z,s.z+s.dz)-r)/size);j<=(Math.max(s.z,s.z+s.dz)+r)/size;j++){
        const key=i*4096+j,list=cells.get(key)
        if(list)list.push(s);else cells.set(key,[s])
      }
    },
    at:(x:number,z:number)=>cells.get(Math.floor(x/size)*4096+Math.floor(z/size)),
  }
}
const distance=({x,z,dx,dz,d}:Seg,px:number,pz:number)=>{
  const t=d?Math.min(1,Math.max(0,((px-x)*dx+(pz-z)*dz)/d)):0
  return Math.hypot(px-x-t*dx,pz-z-t*dz)
}

// All that a ditch stops for, as segments with the room they need to each side; a polygon's inside is never reached without crossing its edge.
const taken=grid<Seg&{line:number}>()
function take(coords:readonly (readonly number[])[],r:number,line=-1,closed=false){
  for(let i=closed?0:1;i<coords.length;i++){
    const [x,z]=coords[(i||coords.length)-1],[u,v]=coords[i]
    taken.add({x,z,dx:u-x,dz:v-z,d:(u-x)**2+(v-z)**2,r,line},0)
  }
}
for(const {id,coords,profile:{half,shoulder,rank}} of lines)take(coords,half+shoulder+(rank<2?1:4),id)
take(town.route,12)
for(const {coords} of lots)take(coords,2,-1,true)
for(const b of town.buildings)take(b[2],3,-1,true)
for(const water of [town.river,town.stream])take(water,5,-1,true)
for(const {x,z,ux,uz,half} of spans)take([[x-ux*(half+8),z-uz*(half+8)],[x+ux*(half+8),z+uz*(half+8)]],12)
// Ossauksentie has none on its embankments, where the guard rails are, nor by the dam.
for(const [road,x,z,u,w] of roadside.rails as [string,number,number,number,number][])if(road==='Ossauksentie')take([[x,z],[u,w]],14)
take([[16420,-8171.5],[16062,-8230]],14);take([[15638,-8074],[15419,-8030],[15198,-8035]],14)
const free=(x:number,z:number,line:number)=>!taken.at(x,z)?.some(s=>s.line!==line&&distance(s,x,z)<s.r)

const dug=grid<Seg&{line:number}>()
for(const {id,coords,profile:{half,shoulder,ditch}} of lines)if(ditch)for(let i=1;i<coords.length;i++){
  const [x,z]=coords[i-1],[u,v]=coords[i]
  dug.add({x,z,dx:u-x,dz:v-z,d:(u-x)**2+(v-z)**2,r:half+shoulder,line:id},END)
}

/** Where the railway to Rovaniemi passes under Ossauksentie, and its way there. */
export const underpass={x:14455.4,z:-8302.7,ux:.9763,uz:-.2163,bed:45.4}
/** The level crossings with barriers, Raanionperäntie, Jounila, Louesaarentie and Louentie, where the rails lie flush with the road: the railway's way there and how far along it the road reaches. */
export const crossings=[{x:6053.9,z:-5532.7,ux:.8661,uz:-.4999,clear:3},{x:7062.2,z:-6104.7,ux:.8695,uz:-.494,clear:3},{x:7564.6,z:-6390.3,ux:.8678,uz:-.4969,clear:4},{x:8372.6,z:-6847.3,ux:.8685,uz:-.4957,clear:7.5}]
const across=(at:{x:number,z:number,ux:number,uz:number},x:number,z:number)=>
  [Math.abs((x-at.x)*at.ux+(z-at.z)*at.uz),Math.abs((z-at.z)*at.ux-(x-at.x)*at.uz)]
/** How far past the middle of the railway a point on a level crossing is, in metres, negative on its near side. */
export function overRails(x:number,z:number){
  const at=crossings.find(c=>Math.abs(c.x-x)<12&&Math.abs(c.z-z)<12)
  return at&&(z-at.z)*at.ux-(x-at.x)*at.uz
}
/** How deep the ground is dug out for the railway at a point. */
export function cutting(x:number,z:number){
  const [s,o]=across(underpass,x,z)
  // The survey runs the road's embankment on under the bridge.
  if(s<45&&o<22)return Math.max(0,stripAltitude(x,z)-44.8-Math.max(0,o-9.5)*1.15)
  // Beside the road the rails lie lower than the survey's coarse ground.
  for(const at of crossings){
    const [t,q]=across(at,x,z)
    if(t<30&&q<6)return .6*smoothstep(at.clear,at.clear+2,t)*smoothstep(30,18,t)*smoothstep(6,3.5,q)
  }
  return 0
}
/** Whether a point is on a ditch's bank, past the shoulder's edge, where nobody mows. */
export const ditch=(x:number,z:number)=>!!dug.at(x,z)?.some(s=>{const o=distance(s,x,z)-s.r;return o>TOP&&o<END&&free(x,z,s.line)})
/** Whether a ditch passes within a few metres of a point. */
export const nearDitch=(x:number,z:number)=>!!dug.at(x,z)?.some(s=>distance(s,x,z)<s.r+END+3)
