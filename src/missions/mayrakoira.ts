import * as T from 'three/webgpu'
import {fade} from '../weather/daytime.js'
import type {Models} from '../secrets/eggs.js'
import {rideMaterial} from '../render/models.js'
import {paint} from '../render/stage.js'

// Draws the twelve-pack of beer that two errands are about: the carton of models/mayrakoira.sculta in the print of an older Karhu.

const LONG=400,DEEP=133,TALL=117,GOLD='#d3a65c',RED='#b3151d',WHITE='#f4f1ea',BLACK='#0d0b0b'
type Pen=CanvasRenderingContext2D

// Tufts of fur down the cheek.
const fur=[[40,30],...[45,60,75].flatMap((y,row)=>[0,1,2,3].map(i=>[37.8-i*5.6-row*2.2,y+i*4]))].map(([x,y])=>`M${x} ${y}q2.6 7-2.4 15q-2.6-7 2.4-15Z`).join('')
// The head from the front, its right half on x from 0 to 48 and y from 0 to 104. The dark under it hides the band.
const head=([
  [BLACK,'M-1 5L20 7C25-2 46-1 46 13C46 21 43 25 42 29C48 44 48 62 42 80L33 96L18 103L-1 104Z'],
  [GOLD,'M22 11C24 0 43 0 43 13C43 19 40 23 37 25L34 21C39 15 36 6 30 8C27 9 26 12 26 14Z'],
  [GOLD,'M-1 9C9 8 20 9 28 16C34 21 37 26 38 31C30 28 20 31 11 41L9 46L10 56C13 61 14 67 13 74L-1 74Z'],
  [GOLD,'M12.5 46L27 38.5C27 43 20 47 13 48.5Z'],
  [GOLD,fur],
  [GOLD,'M-1 72L13 72C17 79 16 88 12 95L10 91L8 97L5 93L2 98L-1 94Z'],
  [BLACK,'M-1 54C5 53 11 53 11 57C11 62 6 67 2 69L1.2 77L-1 77Z'],
  [BLACK,'M-1 76C4 74 12 77 12 84C12 89 9 91 5 91L-1 91Z'],
  [RED,'M-1 83C4 82 7 84 7 86.5C7 89 4 90 -1 90Z'],
] as const).map(([color,path])=>[color,new Path2D(path)] as const)
function bear(c:Pen,x:number,y:number,tall:number){
  c.save();c.translate(x,y);c.scale(tall/104,tall/104)
  for(const [color,path] of head){c.fillStyle=color;c.fill(path);c.scale(-1,1);c.fill(path)}
  c.restore()
}
function words(c:Pen,text:string,x:number,y:number,cap:number,wide:number,color:string,rim=0){
  c.save();c.translate(x,y);c.font=`800 ${cap/.7}px Barlow`;c.textAlign='center'
  c.scale(wide/c.measureText(text).width,1)
  if(rim){c.lineJoin='round';c.lineWidth=rim*2;c.strokeStyle=BLACK;c.strokeText(text,0,0)}
  c.fillStyle=color;c.fillText(text,0,0);c.restore()
}
// The red field between gold edges, which comes to a point at both ends.
function band(c:Pen,left:number,right:number,top:number,low:number){
  const middle=(top+low)/2,slant=(low-top)*.3
  for(const [color,inset] of [[GOLD,0],[BLACK,2.6],[RED,3.4]] as const){
    c.fillStyle=color;c.beginPath()
    c.moveTo(left+inset*1.2,middle);c.lineTo(left+slant+inset,top+inset);c.lineTo(right-slant-inset,top+inset)
    c.lineTo(right-inset*1.2,middle);c.lineTo(right-slant-inset,low-inset);c.lineTo(left+slant+inset,low-inset);c.fill()
  }
}
// In millimetres: the long side, under it the top, and under that an end. Each is as one sees it from outside.
const print=()=>paint(1024,1024,(c,w)=>{
  c.scale(w/LONG,w/LONG);c.fillStyle=BLACK;c.fillRect(0,0,LONG,LONG)
  band(c,12,388,24,86)
  bear(c,78,6,106)
  words(c,'KARHU',250,74,38,212,WHITE,1.6)
  words(c,'TÄYTTÄ OLUTTA',206,103,8.5,100,WHITE)
  words(c,'12 × 33 cl',330,103,8.5,56,GOLD)
  words(c,'4,6',350,18,9,20,GOLD)
  // The top reads from both sides of the strap.
  c.translate(0,TALL)
  for(const turn of [0,1]){
    c.save();if(turn){c.translate(LONG,DEEP);c.rotate(Math.PI)}
    words(c,'KARHU',200,121,28,164,WHITE);bear(c,54,19,95);c.restore()
  }
  c.translate(0,DEEP)
  band(c,6,127,46,93);bear(c,DEEP/2,4,58)
  words(c,'KARHU',DEEP/2,83,24,92,WHITE,1.2)
  words(c,'TÄYTTÄ OLUTTA',DEEP/2,107,7,72,WHITE)
})

// Gives every triangle its place in the print by the way it faces.
function unfold(from:T.BufferGeometry){
  const g=from.toNonIndexed(),p=g.attributes.position,uv=new Float32Array(p.count*2),[a,b,c]=[0,1,2].map(()=>new T.Vector3())
  for(let i=0;i<p.count;i+=3){
    a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2)
    const way=b.clone().sub(a).cross(c.clone().sub(a)),[x,y,z]=way.toArray().map(Math.abs)
    for(const [k,v] of [a,b,c].entries()){
      const mx=v.x*1000,my=v.y*1000,mz=v.z*1000
      const [across,down]=y>x&&y>z?[LONG/2+mx,TALL+DEEP/2+mz]:z>x?[LONG/2+mx*Math.sign(way.z),TALL-my]:[DEEP/2-mz*Math.sign(way.x),2*TALL+DEEP-my]
      uv.set([across/LONG,1-down/LONG],2*(i+k))
    }
  }
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  return g
}

/** The twelve-pack, standing on its own origin one long side to the north and one to the south. Its print glows a little at night, so that it needs no lamp. Snow does not settle on it. */
export function twelvePack(models:Models){
  const pack=new T.Group(),map=print()
  const printed=new T.MeshStandardMaterial({map,roughness:.5,emissive:0xffffff,emissiveMap:map,emissiveIntensity:.4})
  fade(printed)
  for(const {material,geometry} of models.mayrakoira){
    const carton=material.name==='carton',mesh=new T.Mesh(carton?unfold(geometry):geometry,carton?printed:rideMaterial)
    mesh.castShadow=mesh.receiveShadow=true;pack.add(mesh)
  }
  return pack
}
