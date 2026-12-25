import {corners,grid,grown,keep,type Line} from '../render/cells.js'

type Position={x:number,z:number}
/** `tall` is the height of what is met and `pole` whether it is thin. `disc` is the one of a vehicle's discs that met it. */
export type Hit={nx:number,nz:number,depth:number,wall?:boolean,tall?:number,pole?:boolean,disc?:{x:number,z:number,r:number}}
/** A box to collide with, as surfaces.ts' `obstacle` takes it. Its height is that of what is drawn, above the ground it stands on. A square under half a metre is a round pole. */
export type Solid=[x:number,z:number,width:number,depth:number,height:number,angle?:number]
/**
 * A bridge's deck in its own frame: `s` metres from (x, z) along (ux, uz) and `o` metres to the right of that way. It
 * reaches from `from` to `to` and from `left` to `right`, with railings at some offsets, so high above it. Whoever passes below has
 * room up to `depth` under its surface `top`, clear of the `piers`. An `aloft` deck crosses a road that counts as the ground.
 * One climbs onto a deck from up to `step` below it, 1.5 m unless given. Between the offsets `walk` a walkway lies 16 cm higher.
 */
export type Deck={x:number,z:number,ux:number,uz:number,from:number,to:number,left:number,right:number,rails:[offset:number,height:number][],top:(s:number)=>number,depth:number,piers:{s:number,o:number,along:number,across:number}[],aloft?:boolean,step?:number,walk?:[number,number]}
/** A box centred between two points and turned along them. */
export const boxAlong=(a:Position,b:Position,width:number,length:number,height:number):Solid=>[(a.x+b.x)/2,(a.z+b.z)/2,width,length,height,-Math.atan2(b.x-a.x,b.z-a.z)]

/**
 * What the edges of one solid share: its height over its `foot`, the ground at a point. A closed outline is as high
 * all over as at its highest corner, while the top of a fence follows the ground. One `aloft` is in nobody's way who gives no height.
 */
export type Thing={height:number,foot:(x:number,z:number)=>number,outline?:Line,level?:number,aloft?:boolean}
// Each edge is six numbers in `edges`: where it starts, how far it goes along x and z, the square of its length and how thick it is to each side.
const EDGE=6,CELL=6,things:Thing[]=[],nearEdges=grid(CELL),blocks:Thing[]=[],nearBlocks=grid(CELL)
let edges=new Float64Array(EDGE*4096)
const cell=(x:number)=>Math.floor(x/CELL)
// All the trunks would take some 50 MB, so those of a square of 96 m come once somebody asks about a place in it or right beside it.
const woods=new Map<number,()=>void>(),wood=(i:number,j:number)=>(i>>4)*512+(j>>4)
/** Leaves what stands in the square of a point, all of it no thicker than a trunk, to `plant` when it is needed. */
export function planted(x:number,z:number,plant:()=>void){woods.set(wood(cell(x),cell(z)),plant)}
/** Which of those squares a point is in. */
export const woodOf=(x:number,z:number)=>wood(cell(x),cell(z))
function grow(x:number,z:number){
  if(!woods.size)return
  const a=cell(x),b=cell(z)
  for(let i=a-1>>4;i<=a+1>>4;i++)for(let j=b-1>>4;j<=b+1>>4;j++){
    const key=i*512+j,plant=woods.get(key)
    if(plant){woods.delete(key);plant()}
  }
}

// Keep the original edges alongside the raster. Sub-pixel poles and fences can
// disappear entirely in the canvas, and diagonal walls need a stable normal.
export function barrier(x:number,z:number,u:number,w:number,radius:number,of:Thing){
  const dx=u-x,dz=w-z,n=things.push(of)-1,pad=radius+1.3 // widest disc is the coach
  if(EDGE*things.length>edges.length)edges=grown(edges)
  edges.set([x,z,dx,dz,dx*dx+dz*dz,radius],EDGE*n)
  nearEdges.add(n,Math.min(x,u)-pad,Math.min(z,w)-pad,Math.max(x,u)+pad,Math.max(z,w)+pad)
}
/** A closed outline with walls all round. Returns it as it is kept. */
export function block(coords:number[][],of:Thing){
  coords.forEach(([x,z],i)=>{const [u,w]=coords.at(i-1)!;barrier(u,w,x,z,0,of)})
  const xs=coords.map(p=>p[0]),zs=coords.map(p=>p[1])
  nearBlocks.add(blocks.push(of)-1,Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs))
  return of.outline=keep(coords)
}

function levelOf({outline,foot}:Thing){
  let level=-Infinity
  for(let i=outline!.from;i<outline!.to;i+=2)level=Math.max(level,foot(corners[i],corners[i+1]))
  return level
}
const topOf=(of:Thing,x:number,z:number)=>(of.outline?of.level??=levelOf(of):of.foot(x,z))+of.height
// Rounding, and ground that rises along the way over a solid, must not put whoever stands on it inside.
export const SLACK=.05
// Whether someone `tall` whose feet are at height y passes over a solid at a point, or under the bridge it stands on.
const passes=(of:Thing,x:number,z:number,y:number|undefined,tall:number)=>y===undefined?!!of.aloft:y>topOf(of,x,z)-SLACK||y+tall<of.foot(x,z)
/** How far along an edge, 0 to 1, a place is nearest to it. `e` is where its numbers begin. */
const nearest=(e:number,x:number,z:number)=>edges[e+4]?Math.max(0,Math.min(1,((x-edges[e])*edges[e+2]+(z-edges[e+1])*edges[e+3])/edges[e+4])):0
// How far inside an outline a point is, or 0 outside it.
function inset({from,to}:Line,x:number,z:number){
  let inside=false,d2=Infinity
  for(let i=from,last=to-2;i<to;last=i,i+=2){
    const a=corners[i],b=corners[i+1],c=corners[last],d=corners[last+1],dx=c-a,dz=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)))
    if(b>z!==d>z&&x<a+(z-b)*dx/dz)inside=!inside
    d2=Math.min(d2,(x-a-t*dx)**2+(z-b-t*dz)**2)
  }
  return inside?Math.sqrt(d2):0
}

/** The deepest edge a disc meets. With `y`, the height of its feet, it passes over what is lower. */
export function contact(x:number,z:number,r:number,y?:number,tall=1.9){
  let hit:Hit|undefined
  grow(x,z)
  for(let end=nearEdges.at(x,z),k=nearEdges.next(0,end);k;k=nearEdges.next(k,end)){
    const n=nearEdges.id(k),e=EDGE*n,of=things[n],radius=edges[e+5],t=nearest(e,x,z),dx=x-edges[e]-edges[e+2]*t,dz=z-edges[e+1]-edges[e+3]*t,d2=dx*dx+dz*dz
    if(d2>=(r+radius)**2||passes(of,x-dx,z-dz,y,tall))continue
    const d=Math.sqrt(d2),depth=r+radius-d
    // What is no higher than a fence gives way to a scrape.
    if(!hit||depth>hit.depth)hit={nx:d?dx/d:1,nz:d?dz/d:0,depth,wall:of.height>2.2&&edges[e+4]>0,tall:of.height,pole:!edges[e+4]}
  }
  return hit
}
/** The edges near a point, each a wall `radius` thick to both sides along (dx, dz) from (x, z), and at least all within 1.3 m. */
export function edgesAt(x:number,z:number){
  grow(x,z)
  const list=[]
  for(let end=nearEdges.at(x,z),k=nearEdges.next(0,end);k;k=nearEdges.next(k,end)){
    const n=nearEdges.id(k),[a,b,dx,dz,length2,radius]=edges.subarray(EDGE*n)
    list.push({x:a,z:b,dx,dz,length2,radius,of:things[n]})
  }
  return list
}
/** Whether someone at height y is clear of all that stands at a point which the raster of surfaces.ts, half a metre fine, calls built on. */
export function clear(x:number,z:number,y:number,tall:number){
  grow(x,z)
  let within=false
  for(let end=nearBlocks.at(x,z),k=nearBlocks.next(0,end);k;k=nearBlocks.next(k,end)){
    const of=blocks[nearBlocks.id(k)]
    if(!inset(of.outline!,x,z))continue
    if(!passes(of,x,z,y,tall))return false
    within=true
  }
  if(within)return true
  // Outside them it is the blurred edge of something near, whose sides `contact` minds.
  for(let end=nearEdges.at(x,z),k=nearEdges.next(0,end);k;k=nearEdges.next(k,end)){
    const n=nearEdges.id(k),e=EDGE*n,t=nearest(e,x,z)
    if(Math.hypot(x-edges[e]-edges[e+2]*t,z-edges[e+1]-edges[e+3]*t)<edges[e+5]+.75&&passes(things[n],x,z,y,tall))return true
  }
  return false
}

/** What holds someone up in the air: how high, which way they lean off it (nx, nz), and whether they have room to stand there. */
export type Rest={top:number,nx:number,nz:number,room:boolean}
/** Adds a push off a solid whose nearest point is (dx, dz) away. */
export function lean(rest:Rest,top:number,dx:number,dz:number){
  const d2=dx*dx+dz*dz
  rest.top=Math.max(rest.top,top)
  if(d2){rest.nx+=dx/d2;rest.nz+=dz/d2}else rest.nx+=100
}
/** Adds to `rest` the solids under a disc of someone whose middle is at p. */
export function support(rest:Rest,x:number,z:number,r:number,p:{x:number,y:number,z:number}){
  grow(x,z)
  for(let end=nearEdges.at(x,z),k=nearEdges.next(0,end);k;k=nearEdges.next(k,end)){
    const n=nearEdges.id(k),e=EDGE*n,of=things[n],t=nearest(e,x,z),u=edges[e]+edges[e+2]*t,w=edges[e+1]+edges[e+3]*t
    if((x-u)**2+(z-w)**2>=(r+edges[e+5])**2)continue
    const top=topOf(of,u,w)
    if(top>p.y+SLACK)continue
    const s=nearest(e,p.x,p.z),out=of.outline&&inset(of.outline,p.x,p.z)?-1:1
    lean(rest,top,out*(p.x-edges[e]-edges[e+2]*s),out*(p.z-edges[e+1]-edges[e+3]*s))
  }
  for(let end=nearBlocks.at(x,z),k=nearBlocks.next(0,end);k;k=nearBlocks.next(k,end)){
    const of=blocks[nearBlocks.id(k)],top=topOf(of,x,z)
    if(top>p.y+SLACK||!inset(of.outline!,x,z))continue
    rest.top=Math.max(rest.top,top)
    rest.room||=inset(of.outline!,p.x,p.z)>.4
  }
}

// Project each step onto the contact tangent. A second contact can close a
// corner, so only accept positions that clear the entire footprint. Returns what is left of the movement after a hit, and the first one.
export function move(p:Position,dx:number,dz:number,probe:(x:number,z:number)=>Hit|undefined,driving=false){
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.25))
  let first:Hit|undefined
  for(let i=0;i<count;i++){
    let x=p.x+dx/count,z=p.z+dz/count
    let h=probe(x,z)
    for(let j=0;h&&j<3;j++){
      first??=h
      const {nx,nz,depth}=h
      const normal=dx*nx+dz*nz
      // A bumper can scrape a flat facade at a shallow angle, but catches
      // sooner than on a round post or a yielding chain-link fence.
      const limit=driving&&h.wall?1/3:.93
      if(!depth||normal<-limit*Math.hypot(dx,dz))return {dx:0,dz:0,first}
      if(normal<0){dx-=normal*nx;dz-=normal*nz}
      x+=nx*(depth+.0001);z+=nz*(depth+.0001)
      h=probe(x,z)
    }
    if(h)return {dx:0,dz:0,first:first??h}
    p.x=x;p.z=z
  }
  if(first)return {dx,dz,first}
}

// Only for an invalid starting pose (teleport, landing or a change of vehicle).
// Search outwards, then refine the first clear radius along the best ray.
export function recover(p:Position,blocked:(x:number,z:number)=>boolean){
  if(!blocked(p.x,p.z))return
  for(let r=.05;r<3000;r*=1.3){
    let best=Infinity,x=p.x,z=p.z
    for(let i=0;i<32;i++){
      const dx=Math.cos(i*Math.PI/16),dz=Math.sin(i*Math.PI/16)
      if(blocked(p.x+r*dx,p.z+r*dz))continue
      let lo=0,hi=r
      while(hi-lo>.002){
        const mid=(lo+hi)/2
        if(blocked(p.x+mid*dx,p.z+mid*dz))lo=mid
        else hi=mid
      }
      if(hi<best){best=hi;x=p.x+hi*dx;z=p.z+hi*dz}
    }
    if(best<Infinity){p.x=x;p.z=z;return}
  }
}
