import town from './town.js'
import {altitude} from './elevation.js'
import {smallDeck,point,length,junctions,centreSpan,kerbOffset,outer,paved,island,islands} from './stage.js'

import {bridgeHeight,rails} from './bridge.js'

export const region={x:-88,z:-1140,w:1820,h:1638}
const grass=0,pavement=64,street=128,kerb=192,solid=255
const canvas=document.createElement('canvas')
canvas.width=2*region.w;canvas.height=2*region.h
const c=canvas.getContext('2d')!
c.scale(2,2)
c.translate(-region.x,-region.z)
c.lineJoin=c.lineCap='round'

function mark(coords:number[][],value:number,width=0){
  c.beginPath()
  for(const [x,z] of coords)c.lineTo(x,z)
  c.strokeStyle=c.fillStyle='rgb('+value+',0,0)'
  if(width){c.lineWidth=width;c.stroke()}
  else c.fill()
}

// Rasterize once at half-metre resolution, including the generated scenery.
// Roads and bridges take precedence over the water polygon.
mark(town.river,solid)
for(const lot of town.parking)mark(lot,pavement)
for(const [type,,coords] of town.roads){
  mark(coords,pavement,['footway','cycleway'].includes(type)?2.2:type==='service'?3.8:6.2)
}
const route:number[][]=[]
for(let s=-70;s<=length+38;s++){
  const p=point(s)
  route.push([p.x,p.z])
}
mark(route,kerb,12.8)
for(const j of junctions)mark(route.slice(j+65,j+76),pavement,13)
mark(route,street,7.8)
// Through the centre the raised verge and path run out to the outer edge, behind a kerb line that
// curves into side streets; driveways and crossings stay at street level. Islands are raised too.
const along=(from:number,to:number,offset:(s:number)=>number)=>Array.from({length:to-from+1},(_,i)=>{
  const p=point(from+i,offset(from+i))
  return [p.x,p.z]
})
for(const side of [-1,1]){
  const [from,to]=centreSpan
  const span=(offset:(s:number)=>number)=>[...along(from,to,()=>0),...along(from,to,offset).reverse()]
  mark(span(s=>side*outer(s,side)),kerb)
  mark(span(s=>side*(paved(s,side)?outer(s,side):Math.min(kerbOffset(s,side),outer(s,side)))),street)
}
for(const c of islands)mark([...along(c-6,c+6,s=>island(s)),...along(c-6,c+6,s=>-island(s)).reverse()],kerb)
for(const side of [-1,1])mark([831,865].map(s=>{
  const p=point(s,side*6.2)
  return [p.x,p.z]
}),solid,.75)
for(const footprint of [...town.buildings.map(b=>b[2]),...town.churches])mark(footprint,solid)

mark(town.bridge,pavement,8)
for(const rail of rails)mark(rail,solid,.7)

export function obstacle(x:number,z:number,width:number,depth:number,angle=0){
  c.save()
  c.translate(x,z)
  c.rotate(angle)
  c.fillStyle='#ff0000'
  c.fillRect(-width/2,-depth/2,width,depth)
  c.restore()
}

let pixels:Uint8ClampedArray|undefined
function surface(x:number,z:number){
  const u=Math.floor((x-region.x)*2),v=Math.floor((z-region.z)*2)
  if(u<0||v<0||u>=canvas.width||v>=canvas.height||x>1729)return solid
  pixels??=c.getImageData(0,0,canvas.width,canvas.height).data
  return Math.round(pixels[4*(v*canvas.width+u)]/64)*64
}
export function onGrass(x:number,z:number){return surface(x,z)===grass}
export function groundHeight(x:number,z:number){
  const type=surface(x,z)
  return smallDeck(x,z)??bridgeHeight(x,z)??altitude(x,z)-(type===street?.62:type===kerb?.52:type===pavement?.69:.78)
}

// Check the car footprint rather than constraining the centre to a street.
export function blocked(x:number,z:number,angle:number,{cycling,bus}:{cycling?:boolean,bus?:boolean}={}){
  const dx=Math.sin(angle),dz=-Math.cos(angle)
  if(cycling){
    for(let i=-.96;i<=.96;i+=.24){
      const width=i<-.24?.56:.19
      for(const j of [-width,0,width])if(surface(x+dx*i-dz*j,z+dz*i+dx*j)>kerb)return true
    }
    return false
  }
  const length=bus?6:1.95,width=bus?1.3:.9
  for(let i=-length;i<=length;i+=length/Math.ceil(length/.49))for(let j=-3;j<=3;j++){
    const lateral=j*width/3
    if(surface(x+dx*i-dz*lateral,z+dz*i+dx*lateral)>kerb)return true
  }
  return false
}
