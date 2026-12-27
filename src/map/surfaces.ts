import town from './town.js'
import {landmarks,modelAt,roofHeights,roofs} from '../town/landmarks.js'
import {altitude,culvert} from './elevation.js'
import {fellReady,fellRoad,fellRoads,fellYards,onFell} from '../fell/fell.js'
import {drop} from './levels.js'
import {at,lotLevel,outlines} from './sideroads.js'
import {point,routeStart,ringEnd,kerbed,junctions,crossings,rural,kerbOffset,outer,paved,pathEdge,island,islands,ring,arms,polar,splitterOutline} from '../render/stage.js'

import {tracks} from './railway.js'
import {bridgeHeight,deckHeight,deckHit,decks} from './bridge.js'
import {plan} from '../town/buildings.js'
import {churchHeight} from '../town/churches.js'
import {crossingBlocked,deckRails,streamRails,streamY} from './crossings.js'
import {iceHeight} from './iceTrack.js'
import {medians} from '../town/kuksa.js'
import {ICE_LEVEL,WATER_Y,berth,pierHeight,pierWalkable} from './pier.js'
import {sportsFences,sportsGrass,sportsGravel,sportsPaving,sportsSolids,turfNet} from '../town/sports.js'
import {sawmillFences,sawmillSolids} from '../town/sawmill.js'
import {lots,type Profile} from './roads.js'
import {corners,keep,type Line} from '../render/cells.js'
import {barrier,block,clear,contact,edgesAt,lean,SLACK,support,type Hit,type Rest,type Solid,type Thing} from './collide.js'
import {winter} from '../weather/season.js'
import {breathe} from '../page/pace.js'
import {release} from '../page/phone.js'
import type {Ride} from '../rides/rides.js'
import {onStrip,waters} from './strips.js'
import {WATERLINE,faces,onPond,pierRail,pierSides,pierTop} from './quarry.js'

await breathe()
// The box round all one can drive on, which is the ground less a rim, so that its edge stays out of sight. In the south
// only the land along Paakkolantie is open. Strips run on along the roads to Kivalontie and round over the dam (strips.ts).
export const region={x:-1400,z:-2700,w:4100,h:4580}
// The whole world with the strips, in the same proportions, for the map.
export const world={x:-2600,z:-11300,w:21000,h:21000*region.h/region.w}
export const open=[{...region,h:4100},{...region,x:-700,w:760}]
/** Whether one can go there, `edge` metres or more from where the open land ends. */
export const inside=(x:number,z:number,edge=0)=>open.some(b=>x>=b.x+edge&&x<b.x+b.w-edge&&z>=b.z+edge&&z<b.z+b.h-edge)||onStrip(x,z,edge)||winter&&fellReady()&&onFell(x,z,edge)
const grass=0,ice=32,streamIce=33,pavement=64,street=128,kerb=192,solid=255,built=256
const frozen=(type:number)=>type===ice||type===streamIce
// Water is solid all the way up, unlike what is `built`, which one can be above. The town's own has some green in it.
const wet='#ff0040'
// What is loose, or grass behind a kerb, has some green in it, and what no plough clears some blue as well.
const loose='rgb('+pavement+',64,0)',wild='rgb('+pavement+',64,64)',paving=({surface,snow}:Profile)=>snow!==undefined?wild:surface==='asphalt'?pavement:loose
// The map is a half-metre raster in tiles. A tile keeps the marks that may touch it, in order, and is drawn on the one
// canvas and read back on the first query after its last mark, so land nobody visits costs next to nothing.
// A read back takes a millisecond or so: stamp obstacles in batches.
const side=256
type Mark={line:Line,style:string,width:number,add:boolean}
type Tile<Pixels>={x:number,z:number,marks:Mark[],pixels?:Pixels}
const tiles=new Map<number,Tile<Squares>>(),scratch=new Uint8Array((2*side)**2)
// Most of a tile is alike, so it is kept in squares of 16 pixels, and all that are of one kind throughout share theirs.
type Squares={at:Uint16Array,kinds:Uint8Array}
function squares(pixels:Uint8Array):Squares{
  const at=new Uint16Array((side/8)**2),from:number[]=[],plain=new Map<number,number>()
  for(let n=0;n<at.length;n++){
    const start=(n>>5)*32*side+(n&31)*16,kind=pixels[start]
    let even=true
    for(let row=0;even&&row<16;row++)for(let k=start+row*2*side,end=k+16;k<end;k++)if(pixels[k]!==kind){even=false;break}
    const same=even?plain.get(kind):undefined
    if(same!==undefined){at[n]=same;continue}
    at[n]=from.length
    if(even)plain.set(kind,from.length)
    from.push(start)
  }
  const kinds=new Uint8Array(from.length*256)
  from.forEach((start,n)=>{for(let row=0;row<16;row++)kinds.set(pixels.subarray(start+row*2*side,start+row*2*side+16),n*256+row*16)})
  return {at,kinds}
}
const nothing=squares(scratch)
const canvas=document.createElement('canvas')
canvas.width=canvas.height=2*side
const c=canvas.getContext('2d',{willReadFrequently:true})!
c.lineJoin=c.lineCap='round'
const tileKey=(i:number,j:number)=>i*1024+j
function stamp<Pixels>(tiles:Map<number,Tile<Pixels>>,line:Line,style:string,width:number,add=false,rim=0){
  let west=Infinity,east=-Infinity,north=Infinity,south=-Infinity
  for(let k=line.from;k<line.to;k+=2){
    west=Math.min(west,corners[k]);east=Math.max(east,corners[k]);north=Math.min(north,corners[k+1]);south=Math.max(south,corners[k+1])
  }
  const pad=width/2+1+rim,mark={line,style,width,add}
  for(let i=Math.floor((west-pad)/side);i<=(east+pad)/side;i++)for(let j=Math.floor((north-pad)/side);j<=(south+pad)/side;j++){
    const key=tileKey(i,j)
    let tile=tiles.get(key)
    if(!tile)tiles.set(key,tile={x:i*side,z:j*side,marks:[]})
    tile.marks.push(mark)
    tile.pixels=undefined
  }
}
// What of a mark is on a tile, if any, as places in `corners`: how many of `kept`. Of points on end that all lie past one side of it only the first
// and the last count, so a long road, whose box covers many tiles, costs each no more than its own stretch there.
const kept:number[]=[]
function clip({line:{from,to},width}:Mark,{x,z}:{x:number,z:number},rim=0){
  const pad=width/2+1+rim,west=x-pad,east=x+side+pad,north=z-pad,south=z+side+pad
  let past=15,run=0,last=-1,n=0
  for(let k=from;k<to;k+=2){
    const out=(corners[k]<west?1:corners[k]>east?2:0)|(corners[k+1]<north?4:corners[k+1]>south?8:0)
    past&=out
    if(run&out){run&=out;last=k;continue}
    if(last>=0)kept[n++]=last
    kept[n++]=k
    run=out;last=-1
  }
  if(last>=0)kept[n++]=last
  return past?0:n
}
function read(tile:Tile<Squares>){
  c.setTransform(1,0,0,1,0,0)
  c.clearRect(0,0,canvas.width,canvas.height)
  c.setTransform(2,0,0,2,-2*tile.x,-2*tile.z)
  // Only the part of the tile that the marks can reach is read.
  let west=side,east=0,north=side,south=0
  for(const mark of tile.marks){
    const n=clip(mark,tile),{style,width,add}=mark,pad=width/2+1
    if(!n)continue
    c.globalCompositeOperation=add?'lighter':'source-over'
    c.strokeStyle=c.fillStyle=style
    c.beginPath()
    for(let i=0;i<n;i++){
      const x=corners[kept[i]],z=corners[kept[i]+1]
      c.lineTo(x,z)
      west=Math.min(west,x-tile.x-pad);east=Math.max(east,x-tile.x+pad);north=Math.min(north,z-tile.z-pad);south=Math.max(south,z-tile.z+pad)
    }
    if(width){c.lineWidth=width;c.stroke()}
    else c.fill()
  }
  const x=Math.max(0,Math.floor(2*west)),y=Math.max(0,Math.floor(2*north)),w=Math.min(2*side,Math.ceil(2*east))-x,h=Math.min(2*side,Math.ceil(2*south))-y
  if(w<=0||h<=0)return nothing
  // All that is ever asked of a pixel fits in a byte, a quarter of what the canvas gives: from the lowest bit the kind
  // of ground (3 bits), firmly solid, green, a river outside the town, the stream and loose.
  const data=new Uint32Array(c.getImageData(x,y,w,h).data.buffer),pixels=scratch.fill(0)
  for(let i=0,to=y*2*side+x,last=0,kind=0;i<data.length;to+=2*side-w)for(const end=i+w;i<end;i++,to++){
    const rgba=data[i]
    // Neighbours are mostly alike.
    if(rgba!==last){
      const red=rgba&255,green=rgba>>8&255,blue=rgba>>16&255
      last=rgba;kind=red+32>>6|(red>224?8:0)|(green>127?16:green===64||blue>24&&Math.abs(green-blue)<3?128:0)|(blue%128?32:0)|(blue>96?64:0)
    }
    pixels[to]=kind
  }
  // Loading reads back a gigabyte in one go.
  release(data)
  return squares(pixels)
}

type Outline=Line|readonly (readonly number[])[]
function mark(line:Outline,value:number|string,width=0,add=false){
  stamp(tiles,'from' in line?line:keep(line),typeof value==='string'?value:'rgb('+value+',0,0)',width,add)
}
// Beside it is a map of what the ploughs keep clear, white on black, for the loose snow. It is read back by its soft edges as how far
// each pixel is from the nearest edge, in 1/32 m and up to RIM metres, so that a road aslant to the pixels has a straight edge.
const RIM=4,ROW=2*(side+2*RIM),sweeps=new Map<number,Tile<Int8Array>>(),far=new Float32Array(ROW*ROW)
const sheet=document.createElement('canvas')
sheet.width=sheet.height=ROW
const s=sheet.getContext('2d',{willReadFrequently:true})!
s.lineJoin=s.lineCap='round'
/** Marks an area, or a line `width` metres wide, as ploughed, or as left under the snow. The last mark of a place counts. */
function plough(line:Outline,clear=true,width=0){stamp(sweeps,'from' in line?line:keep(line),clear?'#fff':'#000',width,false,RIM)}
function measure(tile:Tile<Int8Array>){
  s.setTransform(1,0,0,1,0,0)
  s.fillStyle='#000';s.fillRect(0,0,ROW,ROW)
  s.setTransform(2,0,0,2,2*(RIM-tile.x),2*(RIM-tile.z))
  for(const mark of tile.marks){
    const n=clip(mark,tile,RIM)
    if(!n)continue
    s.strokeStyle=s.fillStyle=mark.style;s.lineWidth=mark.width
    s.beginPath()
    for(let i=0;i<n;i++)s.lineTo(corners[kept[i]],corners[kept[i]+1])
    if(mark.width)s.stroke();else s.fill()
  }
  const data=new Uint32Array(s.getImageData(0,0,ROW,ROW).data.buffer),pixels=new Int8Array(ROW*ROW)
  for(let k=0;k<far.length;k++){const white=data[k]&255;far[k]=white?white<255?.25-white/510:-RIM:RIM}
  release(data)
  // Every pixel off the edges hears from its neighbours, first from those before it and then from those after it.
  for(const way of [1,-1])for(let n=ROW+1;n<far.length-ROW-1;n++){
    const k=way>0?n:far.length-1-n,d=far[k]
    if(d>.25)far[k]=Math.min(d,Math.max(far[k-way],-.25)+.5,Math.max(far[k-way*ROW],-.25)+.5,Math.max(far[k-way*(ROW+1)],-.25)+.707,Math.max(far[k-way*(ROW-1)],-.25)+.707)
    else if(d<-.25)far[k]=Math.max(d,Math.min(far[k-way],.25)-.5,Math.min(far[k-way*ROW],.25)-.5,Math.min(far[k-way*(ROW+1)],.25)-.707,Math.min(far[k-way*(ROW-1)],.25)-.707)
  }
  for(let k=0;k<far.length;k++)pixels[k]=Math.max(-127,Math.min(127,Math.round(far[k]*32)))
  return pixels
}
/** How many metres a place is from the nearest edge of what is ploughed, less than 0 on it, and 4 at most either way. */
export function ploughed(x:number,z:number){
  const tile=sweeps.get(tileKey(Math.floor(x/side),Math.floor(z/side)))
  if(!tile)return RIM
  const map=tile.pixels??=measure(tile),u=(x-tile.x+RIM)*2-.5,v=(z-tile.z+RIM)*2-.5,a=Math.floor(u),b=Math.floor(v),k=b*ROW+a,p=u-a,q=v-b
  return ((map[k]*(1-p)+map[k+1]*p)*(1-q)+(map[k+ROW]*(1-p)+map[k+ROW+1]*p)*q)/32
}
// What solids stand on: a bridge's deck or the ground.
const foot=(x:number,z:number)=>bridgeHeight(x,z)??altitude(x,z)-drop.land
function rail(line:number[][],width:number,of:Thing){for(let i=1;i<line.length;i++)barrier(line[i-1][0],line[i-1][1],line[i][0],line[i][1],width/2,of)}
// Only placement.ts and tests call this and `obstacle`.
/** A solid along a line, whose top follows the ground. */
export function fence(line:number[][],height:number,width:number){
  rail(line,width,{height,foot})
  mark(line,solid,width)
}
function raise(coords:number[][],height:number){
  mark(block(coords,{height,foot}),solid)
}

// Roads take precedence over the water polygon.
mark(town.river,solid)
mark(town.stream,solid)
// The rivers outside the town never freeze over. Their shores are no walls, which would stand across the bridges.
// `onPond` tells of the quarry's.
for(const {coords,beach} of waters)if(!beach)mark(coords,wet)
// A raised path lies under the carriageways, so that the mouths crossing it stay level.
await breathe()
for(const {line:{profile:{walk}},rows} of outlines)if(walk){
  const path=[...rows.map(r=>at(r,r.w)),...rows.map(r=>at(r,r.w+.2+walk)).reverse()]
  mark(path,kerb);plough(path)
}
// Stacked as they are drawn, so that a gravel lane ends under the street it joins and a car park hides the lanes below it.
// The outline can fold over itself in a sharp bend, so the centreline is stroked too.
const stacked=[...outlines].sort((a,b)=>a.line.level-b.line.level)
await breathe()
for(const under of [true,false]){
  for(const {line:{level,profile},rows} of stacked)if(level<lotLevel===under){
    await breathe()
    const {half,shoulder,ragged,rank,snow}=profile
    mark(rows.map(r=>[r.x,r.z]),paving(profile),2*half)
    mark([...rows.map(r=>at(r,r.w+shoulder)),...rows.map(r=>at(r,-r.w-shoulder)).reverse()],paving(profile))
    if(snow!==undefined)continue
    // The snow lies on the shoulders, up to where the paving crumbles.
    plough(rows.slice(1,-1).map(r=>[r.x,r.z]),true,2*(half-ragged))
    plough([...rows.map(r=>at(r,r.w-ragged)),...rows.map(r=>at(r,ragged-r.w)).reverse()])
    // At a road's end the plough goes on past the paving, far enough for a car to stand there.
    if(rank>1)for(const end of [rows.slice(0,2),rows.slice(-2)])plough(end.map(r=>[r.x,r.z]),true,6.4)
  }
  if(under)for(const {coords,profile} of lots){mark(coords,paving(profile));plough(coords)}
}
// The raised verge or path runs out to the route's outer edge behind a kerb line that opens across
// side-street mouths (curving into them up to the stream); driveways and crossings there stay
// at street level. The rural west edge has a gravel shoulder instead. Islands are raised too.
const along=(from:number,to:number,offset:(s:number)=>number)=>Array.from({length:to-from+1},(_,i)=>{
  const p=point(from+i,offset(from+i))
  return [p.x,p.z]
})
const band=(from:number,to:number,inside:(s:number)=>number,outside:(s:number)=>number)=>[...along(from,to,inside),...along(from,to,outside).reverse()]
// Leaves the snow between two offsets, along every run of stations that has any, and `past` its last.
const snowy=(from:number,to:number,has:(s:number)=>boolean,inside:(s:number)=>number,outside:(s:number)=>number,past=0)=>{
  for(let s=from,start=from;s<=to;s++)if(!has(s))start=s+1;else if(s===to||!has(s+1))plough(band(start,s+past,inside,outside),false)
}
// It hangs over the kerbs, or its edge would fray where they stand higher than what is before them.
const DRAPE=.15
const kerbAt=(s:number,side:number)=>Math.min(kerbOffset(s,side),outer(s,side))
await breathe()
for(const side of [-1,1]){
  await breathe()
  mark(band(routeStart,ringEnd,()=>0,s=>side*outer(s,side)),kerb);plough(band(routeStart,ringEnd,()=>0,s=>side*(rural(s,side)?4:outer(s,side))))
  mark(band(routeStart,ringEnd,()=>0,s=>side*(kerbed(s)&&paved(s,side)?outer(s,side):kerbAt(s,side))),street)
  // The verge is grass, then gravel.
  mark(band(routeStart,ringEnd,s=>side*kerbAt(s,side),s=>side*(kerbed(s)&&!paved(s,side)?Math.max(kerbAt(s,side),Math.min(pathEdge(s,side),outer(s,side))):kerbAt(s,side))),'rgb(0,64,0)',0,true)
  const rim=(s:number)=>Math.min(kerbOffset(s,side)-DRAPE,outer(s,side))
  snowy(routeStart,ringEnd,s=>kerbed(s)&&!paved(s,side),s=>side*rim(s),s=>side*Math.max(rim(s),Math.min(pathEdge(s,side)+DRAPE,outer(s,side))),1)
}
const mouth=(s:number)=>junctions.some(j=>Math.abs(s-j)<6)
mark(band(1001,1249,()=>4,()=>4.9),loose)
mark(band(1001,1249,s=>mouth(s)?6.5:4.9,()=>6.5),grass)
for(const [from,to] of [...islands.map(c=>[c-6,c+6]),[1272,ringEnd]]){
  mark(band(from,to,s=>island(s),s=>-island(s)),kerb)
  snowy(from,to,s=>!crossings.some(c=>Math.abs(s-c)<2),s=>island(s)+DRAPE,s=>-island(s)-DRAPE)
}
// Guard rails along the embankment over the stream.
for(const [side,from] of [[1,750],[-1,800]])fence(along(from,865,()=>side*6.2),.74,.75)
// The roundabout: outer kerb, carriageway (out past the kerb line in the arms' mouths), the raised sett
// apron, the central island (grass mound inside its kerb) and the statue's plinth; then the side arms' splitters.
const circle=(r:number,from=0,to=360)=>Array.from({length:Math.ceil((to-from)/3)+1},(_,i)=>polar(Math.min(to,from+3*i),r))
mark(circle(19.3),kerb);plough(circle(19.3))
mark(circle(19),street)
for(const [,,mouth,half] of arms){
  const open=[[ring.x,ring.z],...circle(21.5,mouth-half,mouth+half)]
  mark(open,street);plough(open)
}
mark(circle(12.2),kerb)
mark(circle(7.6),grass);plough(circle(7.6),false)
barrier(ring.x,ring.z,ring.x,ring.z,1.25,{height:4.3,foot})
mark(circle(1.25),solid)
for(const island of [...arms.slice(1).map(([bearing,nose])=>splitterOutline(bearing,nose)),...medians]){mark(island,kerb);plough(island,false);plough([...island,island[0]],false,2*DRAPE)}
for(const area of sportsPaving){mark(area,pavement);plough(area)}
for(const area of sportsGravel){mark(area,loose);plough(area)}
for(const area of sportsGrass){mark(area,grass);plough(area,false)}
await breathe()
for(const building of town.buildings)if(!roofs.has(building[1])){
  await breathe()
  const {solid:walls,top,port}=plan(building)
  raise(port?walls:building[2],roofHeights.get(building[1])??top)
  if(port){mark(port.corners,loose);plough(port.corners)}
}
for(const footprint of town.churches)raise(footprint,churchHeight)

for(const {line,width,height} of streamRails)fence(line,height,width)
// These stand over the path in the underpass, so the raster leaves them out.
for(const {line,width,height} of deckRails)rail(line,width,{height,foot})
await breathe()
for(const {x,z,ux,uz,from,to,rails,top,aloft} of decks)for(const [o,height] of rails)
  rail([from,to].map(s=>[x+s*ux-o*uz,z+s*uz+o*ux]),.32,{height,aloft,foot:(u,w)=>top((u-x)*ux+(w-z)*uz)})
for(const deck of pierWalkable){mark(deck,pavement);plough(deck)}
for(const [line,height] of sportsFences)fence(line,height,.6)
fence(turfNet,6.5,.6)
for(const line of sawmillFences)fence(line,2.1,.3)
for(const {line,half} of fellRoads){mark(line,pavement,2*half);plough(line,true,2*half)}
for(const yard of fellYards){mark(yard,pavement);plough(yard)}
// The quarry's rock, and its pier.
for(const {line,top} of faces)rail(line,1.2,{height:3,foot:()=>top-3})
rail(pierRail,.1,{height:1.05,foot:(x,z)=>pierTop(x,z)??WATERLINE+.4})
rail(pierSides,.2,{height:1.2,foot:()=>WATERLINE-1})
for(const track of tracks)plough(track.map(r=>[r.x,r.z]),true,5)
for(const line of town.platforms)plough(line,true,2.4)
for(const [outline,height] of [...sportsSolids,...sawmillSolids])raise(outline,height)
// Green marks freezable water under roads. Blue distinguishes the higher
// stream (128) from the river (0).
mark(town.river,'#00ff00',0,true)
mark(town.stream,'#00ff80',0,true)

export function obstacle(...[x,z,width,depth,height,angle=0]:Solid){
  if(width===depth&&width<=.5){
    barrier(x,z,x,z,width/2,{height,foot})
    return
  }
  const s=Math.sin(angle),cos=Math.cos(angle)
  raise([[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[
    x+(i*width*cos-j*depth*s)/2,z+(i*width*s+j*depth*cos)/2,
  ]),height)
}
// The parts of modelled buildings outside their footprints. Sculta +Y runs along the footprint's first edge.
await breathe()
for(const [,name,[[x,z],[u,v]]] of town.buildings){
  const model=modelAt.get(name),yaw=Math.atan2(x-u,z-v),sin=Math.sin(yaw),cos=Math.cos(yaw)
  if(model)for(const [a,b,width,depth,height] of landmarks[model].solids??[])obstacle(x+a*cos-b*sin,z-a*sin-b*cos,width,depth,height,-yaw)
}
// Oriented solid boxes that come and go: vehicles, and those that are there only while `winter` is true.
type Box={x:number,z:number,hw:number,hd:number,c:number,s:number,foot:number,top:number,cold:boolean}
const box=([x,z,width,depth,height,angle=0]:Solid,cold:boolean,under=foot(x,z)):Box=>({x,z,hw:width/2,hd:depth/2,c:Math.cos(angle),s:Math.sin(angle),foot:under,top:under+height,cold})
const boxes=new Set<Box>()
export function winterObstacle(...solid:Solid){boxes.add(box(solid,true))}
/** For a solid that moves. The function it returns stands its box somewhere, there only in winter if `cold`, at the height `under` or on the ground, or takes it away. */
export function movableObstacle(){
  let now:Box|undefined
  return (solid?:Solid,cold=false,under?:number)=>{
    if(now)boxes.delete(now)
    now=solid&&box(solid,cold,under)
    if(now)boxes.add(now)
  }
}
/** What stands within a cell of 6 m round a point, as boxes turned by `angle`, for the loose parts of a car to bump into. */
export function solidsNear(x:number,z:number){
  const fixed=edgesAt(x,z).filter(e=>!e.of.aloft).map(e=>({x:e.x+e.dx/2,z:e.z+e.dz/2,width:Math.max(.2,2*e.radius),depth:Math.sqrt(e.length2)+Math.max(.2,2*e.radius),foot:e.of.foot(e.x+e.dx/2,e.z+e.dz/2),height:e.of.height,angle:Math.atan2(-e.dx,e.dz)}))
  return [...fixed,...[...boxes].filter(b=>(!b.cold||winter)&&Math.hypot(b.x-x,b.z-z)<8).map(b=>({x:b.x,z:b.z,width:2*b.hw,depth:2*b.hd,foot:b.foot,height:b.top-b.foot,angle:Math.atan2(b.s,b.c)}))]
}
const across=(b:Box,x:number,z:number)=>(x-b.x)*b.c+(z-b.z)*b.s,lengthwise=(b:Box,x:number,z:number)=>(z-b.z)*b.c-(x-b.x)*b.s
const clamp=(v:number,most:number)=>Math.max(-most,Math.min(most,v))
function boxHit(x:number,z:number,r:number,y?:number,tall=1.9):Hit|undefined{
  for(const b of boxes){
    if(Math.abs(x-b.x)>r+b.hw+b.hd||b.cold&&!winter||y!==undefined&&(y>b.top-SLACK||y+tall<b.foot))continue
    const lx=across(b,x,z),lz=lengthwise(b,x,z),rx=lx-clamp(lx,b.hw),rz=lz-clamp(lz,b.hd),d2=rx*rx+rz*rz
    if(d2>=r*r)continue
    const d=Math.sqrt(d2),ux=d?rx/d:1,uz=d?rz/d:0
    return {nx:ux*b.c-uz*b.s,nz:ux*b.s+uz*b.c,depth:r-d,wall:true,tall:b.top-b.foot}
  }
}

function pixelAt(x:number,z:number){
  const tile=tiles.get(tileKey(Math.floor(x/side),Math.floor(z/side)))
  if(!tile)return 0
  const {at,kinds}=tile.pixels??=read(tile),px=Math.floor((x-tile.x)*2),pz=Math.floor((z-tile.z)*2)
  return kinds[at[(pz>>4)*32+(px>>4)]*256+(pz&15)*16+(px&15)]
}
// Gravel, wood chips or the main street's verge, under the snow in winter.
export const onGravel=(x:number,z:number)=>pixelAt(x,z)>127
/** On a track, a path or a trail that no plough clears: a road in summer, and snow with the rest of the land in winter. */
export const onTrack=(x:number,z:number)=>(pixelAt(x,z)&183)===161
/** Paved or worn, whatever the season, and also where the roads run on past the open land. */
export const onWay=(x:number,z:number)=>{const type=(pixelAt(x,z)&7)*64;return type===pavement||type===street}

// What a wheel rolls on, for its sound. In winter every road is packed snow.
export function footing(x:number,z:number,y?:number){
  const type=surface(x,z,y),green=type===grass||type===kerb&&onGravel(x,z)
  if(winter)return frozen(type)?'ice':green?'snow':'packed'
  return green?'grass':type===pavement&&onGravel(x,z)&&!onDeck(x,z,y)?'gravel':'asphalt'
}
export const onDeck=(x:number,z:number,y?:number)=>deckHeight(x,z,y)!==undefined

// In winter, down at water level, the frozen river is ice; above it the bridge keeps its surface.
function surface(x:number,z:number,y?:number){
  if(!inside(x,z))return solid
  if(deckHeight(x,z,y)!==undefined)return pavement
  if(pierTop(x,z)!==undefined)return pavement
  if(onPond(x,z))return winter?ice:solid
  // The raster knows nothing of the decks, so a road that runs onto one is drawn over the water below it.
  const beneath=y!==undefined&&deckHeight(x,z)!==undefined
  const pixel=pixelAt(x,z),green=pixel&16
  // Over open river a jump can start well above ICE_LEVEL. Keep elevated roads and decks intact.
  if(beneath&&!winter&&green)return solid
  if(winter&&green){
    // The river polygon continues beneath the solid fills that carry roads over it.
    if(culvert(x,z,0,6,true)){
      if(y!==undefined&&y<=ICE_LEVEL)return solid
    }else if(y!==undefined&&y<=ICE_LEVEL||beneath||pixel&8&&bridgeHeight(x,z,y)===undefined){
      if(pixel&64)return altitude(x,z)-drop.land>streamY?grass:streamIce
      return ice
    }
  }
  if(winter&&(pixel&183)===161)return grass
  const type=(pixel&7)*64
  return type>kerb?pixel&48?solid:built:type
}
/** How far below altitude() the ground lies under the snow at a place, or, on what is ploughed, somewhat lower than that is drawn. */
export function bed(x:number,z:number,clear:boolean){
  const type=(pixelAt(x,z)&7)*64,raised=type===street||type===kerb
  return clear?type===street?.67:type===kerb?.56:type?.72:drop.land:raised?drop.kerb:onTrack(x,z)?drop.paving:drop.land
}
export function onStream(x:number,z:number,y?:number){return surface(x,z,y)===streamIce}
export const onRiver=(x:number,z:number)=>!!(pixelAt(x,z)&16)
export function onGrass(x:number,z:number){return surface(x,z)===grass&&!onTrack(x,z)&&!contact(x,z,0)}
/** The height of the winter's ice on the town's waters, wherever the map has those. */
export function iceAt(x:number,z:number){const pixel=pixelAt(x,z);return pixel&16?pixel&64?streamY:iceHeight(x,z):undefined}
/** How high the open water at a place stands, for someone at height `y`, or undefined where there is none. In winter all of it counts as frozen. */
export function waterAt(x:number,z:number,y?:number){
  if(winter||!inside(x,z)||deckHeight(x,z,y)!==undefined)return
  if(onPond(x,z))return pierTop(x,z)===undefined?WATERLINE:undefined
  const pixel=pixelAt(x,z),beneath=y!==undefined&&deckHeight(x,z)!==undefined
  if(!beneath&&(pixel&7)*64<=kerb)return
  if(pixel&16)return berth(x,z)?undefined:pixel&64?streamY:WATER_Y
  if(beneath||pixel&32)for(const {level,beach,depth} of waters)if(!beach&&depth(x,z)>0)return level-.53
}
/** The grass between the main street's kerb and its path. */
export const onVerge=(x:number,z:number)=>surface(x,z)===kerb&&onGravel(x,z)
// What a point is, for handling: road (any paving), snow (unpaved ground in winter, the main street's verges too), grass, ice (the frozen river) or solid.
export function cover(x:number,z:number,y?:number){
  const type=surface(x,z,y)
  return frozen(type)?'ice':winter&&type===kerb&&onGravel(x,z)?'snow':type===grass?winter?'snow':'grass':type>kerb?'solid':'road'
}
export function groundHeight(x:number,z:number,y?:number){
  if(onFell(x,z))return altitude(x,z)-drop.land
  const type=surface(x,z,y)
  if(type===streamIce)return streamY
  if(type===ice&&onPond(x,z))return WATERLINE
  const r=Math.hypot(x-ring.x,z-ring.z)
  if(r<12.1)return altitude(x,z)-drop.street+(r>7.8?.07:r>7.6?.15:.15+.35*(1-(r/7.6)**2))
  // The bank of grass behind its outer kerb.
  if(type===grass&&r<23)return altitude(x,z)-drop.street+.13-.26*(r-19.3)/3.7
  return bridgeHeight(x,z,y)??pierHeight(x,z)??pierTop(x,z)??(type===ice?iceHeight(x,z):altitude(x,z)-(type===street?drop.street:type===kerb?drop.kerb:type===pavement||type===grass&&onTrack(x,z)?drop.paving:drop.land))
}

export function pointBlocked(x:number,z:number,y?:number){
  return surface(x,z,y)>kerb||crossingBlocked(x,z,y)||!!deckHit(x,z,0,y,0)||!!contact(x,z,0,y,0)||!!boxHit(x,z,.05)
}

const stop={nx:0,nz:0,depth:0}
/** What a disc meets, for someone at height y if given. `bank` is how high a shore they climb, and `skims` whether open water carries them. */
export function disc(x:number,z:number,r:number,y?:number,height?:number,bank=Infinity,skims=false){
  const hit=contact(x,z,r,y,height)??deckHit(x,z,r,y,height)??boxHit(x,z,r,y,height)
  if(hit)return hit
  const type=surface(x,z,y)
  if(skims&&waterAt(x,z,y)!==undefined)return
  if(type>kerb&&!(type===built&&y!==undefined&&clear(x,z,y,height??1.9))||crossingBlocked(x,z,y,height,r)||bank<Infinity&&!frozen(type)&&groundHeight(x,z,y)>bank)return stop
}

/**
 * The highest solid under someone's discs, for whoever has left the ground, and how fast they slide off it, in m/s. They stay
 * where their middle has room on it, but not on a vehicle.
 */
export function perch(p:{x:number,y:number,z:number},discs:readonly (readonly number[])[],angle=0){
  const rest:Rest={top:-Infinity,nx:0,nz:0,room:false},dx=Math.sin(angle),dz=-Math.cos(angle)
  for(const [offset,r] of discs){
    const x=p.x+dx*offset,z=p.z+dz*offset
    support(rest,x,z,r,p)
    for(const b of boxes){
      if(b.cold&&!winter||b.top>p.y+SLACK||Math.hypot(Math.max(0,Math.abs(across(b,x,z))-b.hw),Math.max(0,Math.abs(lengthwise(b,x,z))-b.hd))>=r)continue
      // Off the nearest side.
      let lx=across(b,p.x,p.z),lz=lengthwise(b,p.x,p.z)
      if(b.hw-Math.abs(lx)<b.hd-Math.abs(lz))lz=0
      else lx=0
      lean(rest,b.top,lx*b.c-lz*b.s,lx*b.s+lz*b.c)
    }
  }
  if(rest.top===-Infinity)return
  const push=rest.room?0:2/Math.max(1,Math.hypot(rest.nx,rest.nz))
  return {top:rest.top,nx:rest.nx*push,nz:rest.nz*push}
}

// The deep snow beside the fell's ploughed ground bogs down all that has no skis, and stops it some 6 m in, without a dent.
function drifted(x:number,z:number,r:number):Hit|undefined{
  if(!onFell(x,z))return
  const depth=fellRoad(x,z)+Math.min(r,1)-7
  if(depth<=0)return
  const nx=fellRoad(x-1,z)-fellRoad(x+1,z),nz=fellRoad(x,z-1)-fellRoad(x,z+1),d=Math.hypot(nx,nz)
  return d?{nx:nx/d,nz:nz/d,depth,tall:.6}:{nx:0,nz:0,depth:0}
}
export function vehicleHit(x:number,z:number,angle:number,{ride}:{ride:Ride},y?:number){
  const dx=Math.sin(angle),dz=-Math.cos(angle)
  // Only a sled that is there already, at some height, may be on open water: nobody is put there.
  const skims=!!ride.sled&&y!==undefined,bank=y!==undefined&&(frozen(surface(x,z,y))||skims&&waterAt(x,z,y)!==undefined)?y+(ride.skis?2:1.5):Infinity
  let deepest:Hit|undefined
  for(const [offset,r] of ride.discs){
    const at={x:x+dx*offset,z:z+dz*offset,r},solid=disc(at.x,at.z,r,y,ride.height,bank,skims),hit=solid??(ride.skis||ride.flies?undefined:drifted(at.x,at.z,r))
    if(hit&&(!deepest||hit.depth>deepest.depth))deepest={...hit,disc:solid&&at}
  }
  return deepest
}

export function blocked(x:number,z:number,angle:number,v:{ride:Ride},y?:number){
  return !!vehicleHit(x,z,angle,v,y)
}
