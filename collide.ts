type Position={x:number,z:number}
type Edge=Position & {dx:number,dz:number,length2:number,radius:number,low:boolean}
export type Hit={nx:number,nz:number,depth:number,wall?:boolean}
/** A box to collide with, as surfaces.ts' `obstacle` takes it. A car can jump over a low one, and a square under half a metre is a round pole. */
export type Solid=[x:number,z:number,width:number,depth:number,angle?:number,low?:boolean]
/**
 * A bridge's deck in its own frame: `s` metres from (x, z) along (ux, uz) and `o` metres to the right of that way. It
 * reaches from `from` to `to` and from `left` to `right`, with railings at the offsets `rails`. Whoever passes below has
 * room up to `depth` under its surface `top`, clear of the `piers`. An `aloft` deck crosses a road that counts as the ground.
 * One climbs onto a deck from up to `step` below it, 1.5 m unless given. Between the offsets `walk` a walkway lies 16 cm higher.
 */
export type Deck={x:number,z:number,ux:number,uz:number,from:number,to:number,left:number,right:number,rails:number[],top:(s:number)=>number,depth:number,piers:{s:number,o:number,along:number,across:number}[],aloft?:boolean,step?:number,walk?:[number,number]}
/** A box centred between two points and turned along them. */
export const boxAlong=(a:Position,b:Position,width:number,length:number,low=false):Solid=>[(a.x+b.x)/2,(a.z+b.z)/2,width,length,-Math.atan2(b.x-a.x,b.z-a.z),low]

const cells=new Map<number,Edge[]>()
const cell=(x:number)=>Math.floor(x/6)

// Keep the original edges alongside the raster. Sub-pixel poles and fences can
// disappear entirely in the canvas, and diagonal walls need a stable normal.
export function barrier(x:number,z:number,u:number,w:number,radius:number,low:boolean){
  const dx=u-x,dz=w-z,edge={x,z,dx,dz,length2:dx*dx+dz*dz,radius,low}
  const pad=radius+1.3 // widest disc is the coach
  for(let i=cell(Math.min(x,u)-pad);i<=cell(Math.max(x,u)+pad);i++){
    for(let j=cell(Math.min(z,w)-pad);j<=cell(Math.max(z,w)+pad);j++){
      const key=i*1024+j
      let list=cells.get(key)
      if(!list)cells.set(key,list=[])
      list.push(edge)
    }
  }
}

export function contact(x:number,z:number,r:number,above:boolean){
  const list=cells.get(cell(x)*1024+cell(z))
  if(!list)return
  let hit:Hit|undefined
  for(const e of list){
    if(above&&e.low)continue
    const a=x-e.x,b=z-e.z
    const t=e.length2?Math.max(0,Math.min(1,(a*e.dx+b*e.dz)/e.length2)):0
    const dx=a-e.dx*t,dz=b-e.dz*t,d2=dx*dx+dz*dz
    if(d2>=(r+e.radius)**2)continue
    const d=Math.sqrt(d2),depth=r+e.radius-d
    if(!hit||depth>hit.depth)hit={nx:d?dx/d:1,nz:d?dz/d:0,depth,wall:!e.low&&e.length2>0}
  }
  return hit
}

// Project each step onto the contact tangent. A second contact can close a
// corner, so only accept positions that clear the entire footprint.
export function move(p:Position,dx:number,dz:number,probe:(x:number,z:number)=>Hit|undefined,driving=false){
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.25))
  let hit=false
  for(let i=0;i<count;i++){
    let x=p.x+dx/count,z=p.z+dz/count
    let h=probe(x,z)
    for(let j=0;h&&j<3;j++){
      hit=true
      const {nx,nz,depth}=h
      const normal=dx*nx+dz*nz
      // A bumper can scrape a flat facade at a shallow angle, but catches
      // sooner than on a round post or a yielding chain-link fence.
      const limit=driving&&h.wall?1/3:.93
      if(!depth||normal<-limit*Math.hypot(dx,dz))return {dx:0,dz:0}
      if(normal<0){dx-=normal*nx;dz-=normal*nz}
      x+=nx*(depth+.0001);z+=nz*(depth+.0001)
      h=probe(x,z)
    }
    if(h)return {dx:0,dz:0}
    p.x=x;p.z=z
  }
  if(hit)return {dx,dz}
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
