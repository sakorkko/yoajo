import town from './town.js'
import {landmarks,modelAt} from './landmarks.js'
import {altitude,culvert} from './elevation.js'
import {drop} from './levels.js'
import {at,bankHeight,outlines} from './sideroads.js'
import {point,routeStart,ringEnd,kerbed,junctions,kerbOffset,outer,paved,island,islands,ring,arms,polar,splitterOutline,mainBankHeight} from './stage.js'

import {bridgeHeight,piers,rails} from './bridge.js'
import {crossingBlocked,streamRails,streamY} from './crossings.js'
import {iceHeight} from './iceTrack.js'
import {ICE_LEVEL,pierHeight,pierWalkable} from './pier.js'
import {sportsFence,sportsGrass,sportsPaving,sportsSolids} from './sports.js'
import {sawmillFences,sawmillSolids} from './sawmill.js'
import {lots} from './roads.js'
import {barrier,contact,type Hit} from './collide.js'
import {winter} from './season.js'

export const region={x:-88,z:-1140,w:2520,h:1680}
const grass=0,ice=32,streamIce=33,pavement=64,street=128,kerb=192,solid=255
const frozen=(type:number)=>type===ice||type===streamIce
const low='#ff0040'
const canvas=document.createElement('canvas')
canvas.width=2*region.w;canvas.height=2*region.h
const c=canvas.getContext('2d',{willReadFrequently:true})!
c.scale(2,2)
c.translate(-region.x,-region.z)
c.lineJoin=c.lineCap='round'

function mark(coords:number[][],value:number|string,width=0){
  if(value===low||value===solid&&coords!==town.river&&coords!==town.stream){
    for(let i=width?1:0;i<coords.length;i++){
      const [x,z]=coords.at(i-1)!,[u,w]=coords[i]
      barrier(x,z,u,w,width/2,value===low)
    }
  }
  c.beginPath()
  for(const [x,z] of coords)c.lineTo(x,z)
  c.strokeStyle=c.fillStyle=typeof value==='string'?value:'rgb('+value+',0,0)'
  if(width){c.lineWidth=width;c.stroke()}
  else c.fill()
}

// Rasterize once at half-metre resolution, including the generated scenery.
// Roads and bridges take precedence over the water polygon.
mark(town.river,solid)
mark(town.stream,solid)
for(const {coords} of lots)mark(coords,pavement)
// A raised path lies under the carriageways, so that the mouths crossing it stay level.
for(const {line:{profile:{walk}},rows} of outlines)if(walk)mark([...rows.map(r=>at(r,r.w)),...rows.map(r=>at(r,r.w+.2+walk)).reverse()],kerb)
// The outline can fold over itself in a sharp bend, so the centreline is stroked too.
for(const {line:{profile:{half,shoulder}},rows} of outlines){
  mark(rows.map(r=>[r.x,r.z]),pavement,2*half)
  mark([...rows.map(r=>at(r,r.w+shoulder)),...rows.map(r=>at(r,-r.w-shoulder)).reverse()],pavement)
}
// The raised verge or path runs out to the route's outer edge behind a kerb line that opens across
// side-street mouths (curving into them up to the stream); driveways and crossings there stay
// at street level. The rural west edge has a gravel shoulder instead. Islands are raised too.
const along=(from:number,to:number,offset:(s:number)=>number)=>Array.from({length:to-from+1},(_,i)=>{
  const p=point(from+i,offset(from+i))
  return [p.x,p.z]
})
const band=(from:number,to:number,inside:(s:number)=>number,outside:(s:number)=>number)=>[...along(from,to,inside),...along(from,to,outside).reverse()]
for(const side of [-1,1]){
  mark(band(routeStart,ringEnd,()=>0,s=>side*outer(s,side)),kerb)
  mark(band(routeStart,ringEnd,()=>0,s=>side*(kerbed(s)&&paved(s,side)?outer(s,side):Math.min(kerbOffset(s,side),outer(s,side)))),street)
}
const mouth=(s:number)=>junctions.some(j=>Math.abs(s-j)<6)
mark(band(1001,1249,()=>4,()=>4.9),pavement)
mark(band(1001,1249,s=>mouth(s)?6.5:4.9,()=>6.5),grass)
for(const [from,to] of [...islands.map(c=>[c-6,c+6]),[1272,ringEnd]])mark(band(from,to,s=>island(s),s=>-island(s)),kerb)
// Guard rails along the embankment over the stream.
for(const [side,from] of [[1,750],[-1,800]])mark(along(from,865,()=>side*6.2),low,.75)
// The roundabout: outer kerb, carriageway (out past the kerb line in the arms' mouths), the raised sett
// apron, the central island (grass mound inside its kerb) and the statue's plinth; then the side arms' splitters.
const circle=(r:number,from=0,to=360)=>Array.from({length:Math.ceil((to-from)/3)+1},(_,i)=>polar(Math.min(to,from+3*i),r))
mark(circle(19.3),kerb)
mark(circle(19),street)
for(const [,,mouth,half] of arms)mark([[ring.x,ring.z],...circle(21.5,mouth-half,mouth+half)],street)
mark(circle(12.2),kerb)
mark(circle(7.6),grass)
barrier(ring.x,ring.z,ring.x,ring.z,1.25,false)
c.beginPath();c.arc(ring.x,ring.z,1.25,0,Math.PI*2);c.fillStyle='rgb('+solid+',0,0)';c.fill()
for(const [bearing,nose] of arms.slice(1))mark(splitterOutline(bearing,nose),kerb)
for(const area of sportsPaving)mark(area,pavement)
for(const area of sportsGrass)mark(area,grass)
for(const footprint of [...town.buildings.map(b=>b[2]),...town.churches])mark(footprint,solid)

mark(town.bridge,pavement,8)
for(const rail of rails)mark(rail,low,.7)
for(const {line,width} of streamRails)mark(line,low,width)
for(const deck of pierWalkable)mark(deck,pavement)
for(const seg of sportsFence)mark(seg,low,.6)
for(const seg of sawmillFences)mark(seg,low,.3)
for(const poly of [...sportsSolids,...sawmillSolids])mark(poly,solid)
// Green marks freezable water under roads. Blue distinguishes the higher
// stream (128) from the river (0) and its bridge piers (255).
c.globalCompositeOperation='lighter'
mark(town.river,'#00ff00')
mark(town.stream,'#00ff80')
for(const pier of piers)mark(pier,'#0000ff')
c.globalCompositeOperation='source-over'

// The raster's pixels, read back on the first query after it was last drawn on. A read back takes tens of
// milliseconds, so stamp obstacles in batches. Only placement.ts and tests call the two functions below.
let pixels:Uint8ClampedArray|undefined
export function obstacle(x:number,z:number,width:number,depth:number,angle=0,short=false){
  if(width===depth&&width<=.5){
    barrier(x,z,x,z,width/2,short)
    return
  }
  const s=Math.sin(angle),cos=Math.cos(angle)
  mark([[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[
    x+(i*width*cos-j*depth*s)/2,z+(i*width*s+j*depth*cos)/2,
  ]),short?low:solid)
  pixels=undefined
}
// The parts of modelled buildings outside their footprints. Sculta +Y runs along the footprint's first edge.
for(const [,name,[[x,z],[u,v]]] of town.buildings){
  const model=modelAt.get(name),yaw=Math.atan2(x-u,z-v),sin=Math.sin(yaw),cos=Math.cos(yaw)
  if(model)for(const [a,b,width,depth,low] of landmarks[model].solids??[])obstacle(x+a*cos-b*sin,z-a*sin-b*cos,width,depth,-yaw,low)
}
// Oriented solid boxes that exist only while `winter` is true (parked snowmobiles, snow piles).
const winterBoxes:{x:number,z:number,hw:number,hd:number,c:number,s:number}[]=[]
export function winterObstacle(x:number,z:number,width:number,depth:number,angle=0){
  winterBoxes.push({x,z,hw:width/2,hd:depth/2,c:Math.cos(angle),s:Math.sin(angle)})
}
function winterHit(x:number,z:number,r:number):Hit|undefined{
  for(const b of winterBoxes){
    const dx=x-b.x,dz=z-b.z,lx=dx*b.c+dz*b.s,lz=-dx*b.s+dz*b.c
    const cx=Math.max(-b.hw,Math.min(b.hw,lx)),cz=Math.max(-b.hd,Math.min(b.hd,lz))
    const rx=lx-cx,rz=lz-cz,d2=rx*rx+rz*rz
    if(d2>=r*r)continue
    const d=Math.sqrt(d2),ux=d?rx/d:1,uz=d?rz/d:0
    return {nx:ux*b.c-uz*b.s,nz:ux*b.s+uz*b.c,depth:r-d,wall:true}
  }
}

// In winter, down at water level, the frozen river is ice wherever no pier stands; above it the bridge keeps its surface.
function surface(x:number,z:number,y?:number){
  const u=Math.floor((x-region.x)*2),v=Math.floor((z-region.z)*2)
  if(u<0||v<0||u>=canvas.width||v>=canvas.height||x>2420)return solid
  pixels??=c.getImageData(0,0,canvas.width,canvas.height).data
  const i=4*(v*canvas.width+u)
  // Over open river a jump can start well above ICE_LEVEL. Keep elevated roads and decks intact.
  const blue=pixels[i+2]
  if(winter&&pixels[i+1]>127){
    // The river polygon continues beneath Keskustie's solid fill.
    if(x>1050&&x<1105&&culvert(x,z,0,6,true)){
      if(y!==undefined&&y<=ICE_LEVEL)return solid
    }else if(y!==undefined&&y<=ICE_LEVEL||pixels[i]>224&&bridgeHeight(x,z,y)===undefined){
      if(blue>208)return solid
      if(blue>96)return altitude(x,z)-drop.land>streamY?grass:streamIce
      return ice
    }
  }
  // Rails, fences and parked cars use the low bits of blue. Keep buildings and water solid.
  if(blue>0&&blue<=64&&y!==undefined&&y>(bridgeHeight(x,z,y)??altitude(x,z)-.7)+2.5)return grass
  return Math.round(pixels[i]/64)*64
}
export function onStream(x:number,z:number,y?:number){return surface(x,z,y)===streamIce}
export function onGrass(x:number,z:number){return surface(x,z)===grass&&!contact(x,z,0,false)}
// What a point is, for handling: road (any paving), snow (unpaved ground in winter), grass, ice (the frozen river) or solid.
export function cover(x:number,z:number,y?:number){
  const type=surface(x,z,y)
  return frozen(type)?'ice':type===grass?winter?'snow':'grass':type>kerb?'solid':'road'
}
// Which snowbank a point lies on, in either season: the main route's verge, a side road's or none.
export function ploughed(x:number,z:number){
  return mainBankHeight(x,z)>-Infinity?'main':bankHeight(x,z)>-Infinity?'side':undefined
}
// How deep a car wades there, at most 1 m, measured from the kerb on the main route and from the land beside a side road.
export function bankDepth(x:number,z:number){
  const base=altitude(x,z)
  return Math.max(0,Math.min(1,Math.max(bankHeight(x,z)-(base-drop.land),mainBankHeight(x,z)-(base-drop.kerb))))
}
// The top of the winter snowbank on ground at height `base`, or `base` where none lies. A bank 1.5 m or more above belongs to another level.
export function piled(x:number,z:number,base:number){
  if(!winter)return base
  const bank=Math.max(bankHeight(x,z),mainBankHeight(x,z))
  return bank>base&&bank-base<1.5?bank:base
}
// Cars plough through the winter snowbanks; only snowmobiles and walkers ride up them (banks=true).
// Street furniture passes banks=false, because it stays when the banks melt.
export function groundHeight(x:number,z:number,y?:number,banks=true){
  const type=surface(x,z,y)
  if(type===streamIce)return streamY
  const r=Math.hypot(x-ring.x,z-ring.z)
  if(r<12.1)return altitude(x,z)-drop.street+(r>7.8?.07:r>7.6?.15:.15+.35*(1-(r/7.6)**2)+(winter?.3:0))
  const base=bridgeHeight(x,z,y)??pierHeight(x,z)??(type===ice?iceHeight(x,z):altitude(x,z)-(type===street?drop.street:type===kerb?drop.kerb:type===pavement?drop.paving:drop.land))
  return banks?piled(x,z,base):base
}

export function pointBlocked(x:number,z:number,y?:number){
  return surface(x,z,y)>kerb||crossingBlocked(x,z,y,false)||!!contact(x,z,0,false)
}

const stop={nx:0,nz:0,depth:0}
export function disc(x:number,z:number,r:number,y?:number,bus=false,bank=Infinity){
  const type=surface(x,z,y)
  const above=frozen(type)||y!==undefined&&y>(bridgeHeight(x,z,y)??altitude(x,z)-.7)+2.5
  const hit=contact(x,z,r,above)
  if(hit)return hit
  if(winter&&!above){const wh=winterHit(x,z,r);if(wh)return wh}
  if(type>kerb||crossingBlocked(x,z,y,bus,r)||bank<Infinity&&!frozen(type)&&groundHeight(x,z,y)>bank)return stop
}

// Overlapping discs give rounded bumpers and a narrow front wheel on the trike.
const body=(l:number,r:number,n:number)=>Array.from({length:n+1},(_,i)=>[(l-r)*(2*i/n-1),r])
const coupe=body(2.15,.9,5),coach=body(6,1.3,16),snowmobile=body(1.55,.59,5)
const trike=[[-.41,.56],[.1,.26],[.4,.2],[.76,.2]]
type Ride={cycling?:boolean,bus?:boolean,sled?:boolean}
export function vehicleHit(x:number,z:number,angle:number,{cycling,bus,sled}:Ride,y?:number){
  const dx=Math.sin(angle),dz=-Math.cos(angle)
  const bank=y!==undefined&&frozen(surface(x,z,y))?y+(sled?2:1.5):Infinity
  let deepest:Hit|undefined
  for(const [offset,r] of bus?coach:cycling?trike:sled?snowmobile:coupe){
    const hit=disc(x+dx*offset,z+dz*offset,r,y,bus,bank)
    if(hit&&(!deepest||hit.depth>deepest.depth))deepest=hit
  }
  return deepest
}

export function blocked(x:number,z:number,angle:number,v:Ride={},y?:number){
  return !!vehicleHit(x,z,angle,v,y)
}
