import town from './town.js'
import {altitude} from './elevation.js'
import {at,outlines} from './sideroads.js'
import {point,routeStart,ringEnd,kerbed,junctions,kerbOffset,outer,paved,island,islands,ring,arms,polar,splitterOutline} from './stage.js'

import {bridgeHeight,piers,rails} from './bridge.js'
import {crossingBlocked} from './crossings.js'
import {ICE_LEVEL,WATER_Y,pierHeight,pierWalkable} from './pier.js'
import {sportsFence,sportsGrass,sportsPaving,sportsSolids} from './sports.js'
import {sawmillSolids,sawmillYards} from './sawmill.js'
import {winter} from './season.js'

export const region={x:-88,z:-1140,w:2520,h:1680}
const grass=0,ice=32,pavement=64,street=128,kerb=192,solid=255
const low='#ff0040'
const canvas=document.createElement('canvas')
canvas.width=2*region.w;canvas.height=2*region.h
const c=canvas.getContext('2d',{willReadFrequently:true})!
c.scale(2,2)
c.translate(-region.x,-region.z)
c.lineJoin=c.lineCap='round'

function mark(coords:number[][],value:number|string,width=0){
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
for(const lot of [...town.parking,...sawmillYards.map(y=>y.coords)])mark(lot,pavement)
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
// apron and the central island; then the side arms' splitters.
const circle=(r:number,from=0,to=360)=>Array.from({length:Math.ceil((to-from)/3)+1},(_,i)=>polar(Math.min(to,from+3*i),r))
mark(circle(19.3),kerb)
mark(circle(19),street)
for(const [,,mouth,half] of arms)mark([[ring.x,ring.z],...circle(21.5,mouth-half,mouth+half)],street)
mark(circle(12.2),kerb)
mark(circle(7.8),solid)
for(const [bearing,nose] of arms.slice(1))mark(splitterOutline(bearing,nose),kerb)
for(const area of sportsPaving)mark(area,pavement)
for(const area of sportsGrass)mark(area,grass)
for(const footprint of [...town.buildings.map(b=>b[2]),...town.churches])mark(footprint,solid)

mark(town.bridge,pavement,8)
for(const rail of rails)mark(rail,low,.7)
for(const deck of pierWalkable)mark(deck,pavement)
for(const seg of sportsFence)mark(seg,low,.6)
for(const poly of [...sportsSolids,...sawmillSolids])mark(poly,solid)
// The river's ice goes in the other channels, added over whatever lies on the water: green where it
// freezes, blue where the bridge piers stand in it.
c.globalCompositeOperation='lighter'
mark(town.river,'#00ff00')
for(const pier of piers)mark(pier,'#0000ff')
c.globalCompositeOperation='source-over'

// The raster's pixels, read back on the first query after it was last drawn on.
let pixels:Uint8ClampedArray|undefined
export function obstacle(x:number,z:number,width:number,depth:number,angle=0,short=false){
  c.save()
  c.translate(x,z)
  c.rotate(angle)
  c.fillStyle=short?low:'#ff0000'
  c.fillRect(-width/2,-depth/2,width,depth)
  c.restore()
  pixels=undefined
}

// In winter, down at water level, the frozen river is ice wherever no pier stands; above it the bridge keeps its surface.
function surface(x:number,z:number,y?:number){
  const u=Math.floor((x-region.x)*2),v=Math.floor((z-region.z)*2)
  if(u<0||v<0||u>=canvas.width||v>=canvas.height||x>2420)return solid
  pixels??=c.getImageData(0,0,canvas.width,canvas.height).data
  const i=4*(v*canvas.width+u)
  // Over open river a jump can start well above ICE_LEVEL. Keep elevated roads and decks intact.
  const blue=pixels[i+2]
  if(winter&&pixels[i+1]>127&&(y===undefined||y<=ICE_LEVEL||pixels[i]>224&&bridgeHeight(x,z,y)===undefined))return blue>127?solid:ice
  // Rails, fences and parked cars use the low bits of blue. Keep buildings and water solid.
  if(blue>0&&blue<=64&&y!==undefined&&y>(bridgeHeight(x,z,y)??altitude(x,z)-.7)+2.5)return grass
  return Math.round(pixels[i]/64)*64
}
export function onGrass(x:number,z:number){return surface(x,z)===grass}
// What a point is, for handling: road (any paving), snow (unpaved ground in winter), grass, ice (the frozen river) or solid.
export function cover(x:number,z:number,y?:number){
  const type=surface(x,z,y)
  return type===ice?'ice':type===grass?winter?'snow':'grass':type===solid?'solid':'road'
}
export function groundHeight(x:number,z:number,y?:number){
  const type=surface(x,z,y)
  return bridgeHeight(x,z,y)??pierHeight(x,z)??(type===ice?WATER_Y+.06:altitude(x,z)-(type===street?.62:type===kerb?.52:type===pavement?.69:.78))
}

export function pointBlocked(x:number,z:number,y?:number){
  return surface(x,z,y)>kerb||crossingBlocked(x,z,y,false)
}

// Check the car footprint rather than constraining the centre to a street.
export function blocked(x:number,z:number,angle:number,{cycling,bus,sled}:{cycling?:boolean,bus?:boolean,sled?:boolean}={},y?:number){
  // From the ice a vehicle climbs out only where the bank is low.
  const dx=Math.sin(angle),dz=-Math.cos(angle),bank=y!==undefined&&surface(x,z,y)===ice?y+1.5:Infinity
  if(cycling){
    for(let i=-.96;i<=.96;i+=.24){
      const width=i<-.24?.56:.19
      for(const j of [-width,0,width]){
        const px=x+dx*i-dz*j,pz=z+dz*i+dx*j
        if(surface(px,pz,y)>kerb||crossingBlocked(px,pz,y,false)||groundHeight(px,pz,y)>bank)return true
      }
    }
    return false
  }
  const length=bus?6:sled?1.55:1.95,width=bus?1.3:sled?.59:.9
  for(let i=-length;i<=length;i+=length/Math.ceil(length/.49))for(let j=-3;j<=3;j++){
    const lateral=j*width/3,px=x+dx*i-dz*lateral,pz=z+dz*i+dx*lateral
    if(surface(px,pz,y)>kerb||crossingBlocked(px,pz,y,bus)||groundHeight(px,pz,y)>bank)return true
  }
  return false
}
