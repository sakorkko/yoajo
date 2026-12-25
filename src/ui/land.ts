import {TILE,feather,tile} from './arrival.js'
import {fell,upland} from '../fell/fell.js'
import type {Area} from './startMap.js'
import {HALF,across,legs,openings} from '../map/strips.js'
import {fineness} from '../page/phone.js'
import {open} from '../map/surfaces.js'
import {townBounds} from '../render/stage.js'

const canvasOf=(w:number,h:number)=>{const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return [canvas,canvas.getContext('2d')!] as const}
// A photo as the detail tiles are: grey, brighter and darker than the middle as the ground is against what is round it.
function relief(photo:HTMLImageElement){
  const {width:w,height:h}=photo,[canvas,c]=canvasOf(w,h),[blur,b]=canvasOf(w/40,h/40)
  c.drawImage(photo,0,0)
  c.globalCompositeOperation='saturation';c.fillStyle='#808080';c.fillRect(0,0,w,h)
  b.imageSmoothingQuality='high';b.drawImage(canvas,0,0,blur.width,blur.height)
  b.globalCompositeOperation='difference';b.fillStyle='#fff';b.fillRect(0,0,w,h)
  c.globalCompositeOperation='source-over';c.globalAlpha=.5;c.drawImage(blur,0,0,w,h)
  // Half the contrast went with the mixing.
  c.globalAlpha=1;c.globalCompositeOperation='overlay';c.drawImage(canvas,0,0)
  return canvas
}

/**
 * The land from above for the maps: the satellite photo that `under` draws, coloured detail over it where the game has land,
 * and the town's own photo. `changed` is called with what has loaded since. draw() paints it on a canvas whose unit is
 * a metre, `area` of it at `m` metres a pixel. renew() is for another season or time of day.
 */
export function createLand(under:(c:CanvasRenderingContext2D,high?:boolean)=>void,photo:HTMLImageElement,stripPhoto:HTMLImageElement,changed:(part:Area)=>void){
  // The land in squares of TILE metres, those drawn last at the end; undefined while one loads or where there is only the satellite photo.
  let tiles=new Map<string,HTMLCanvasElement|undefined>(),town:HTMLCanvasElement|undefined,strips:HTMLCanvasElement|undefined
  // Each row of the strips' photo fades out towards its sides.
  function stripRelief(){
    const canvas=relief(stripPhoto),{width:w,height:h}=canvas,c=canvas.getContext('2d')!,edge=c.createLinearGradient(0,0,0,h),rows=h/HALF/fineness
    for(let i=0;i<rows;i++)for(const [at,color] of [[.01,'#0000'],[.12,'#000'],[.88,'#000'],[.99,'#0000']] as const)edge.addColorStop((i+at)/rows,color)
    c.globalCompositeOperation='destination-in';c.fillStyle=edge;c.fillRect(0,0,w,h)
    return canvas
  }
  // The strips' photo lies along their roads, so it goes on in slices.
  function drawStrips(c:CanvasRenderingContext2D,x:number,z:number){
    let drawn=false
    for(const leg of legs){
      const [at,side]=leg.turned?[z,x]:[x,z]
      c.save()
      // Where a leg runs south, the picture's width goes down the map.
      if(leg.turned)c.transform(0,1,1,0,0,0)
      for(let u=Math.max(leg.from,Math.floor(at/20)*20);u<Math.min(leg.to,at+TILE);u+=20){
        const v=across(leg,u)-HALF
        if(v>side+TILE||v+2*HALF<side)continue
        // Each slice slants as the road does.
        c.save();c.transform(1,(across(leg,u+20)-HALF-v)/20,0,1,u,v)
        c.drawImage(strips??=stripRelief(),(leg.column+(u-leg.from)/2)*fineness,leg.row*HALF*fineness,10*fineness,HALF*fineness,0,0,20,2*HALF);c.restore();drawn=true
      }
      c.restore()
    }
    return drawn
  }
  async function load(key:string,i:number,j:number){
    const own=tiles,size=1024*fineness,[canvas,c]=canvasOf(size,size),image=await tile(i,j)
    if(own!==tiles)return
    c.scale(size/TILE,size/TILE);c.translate(-i*TILE,-j*TILE)
    under(c);c.globalCompositeOperation='overlay'
    if(image){c.drawImage(image,i*TILE,j*TILE,TILE,TILE);image.close()}
    else if(!drawStrips(c,i*TILE,j*TILE))return
    tiles.set(key,canvas);changed({x:i*TILE,z:j*TILE,w:TILE,h:TILE})
  }
  function drawTown(){
    const {x,z,w,h}=townBounds,[canvas,c]=canvasOf(photo.width,photo.height)
    c.scale(photo.width/w,photo.height/h);c.translate(-x,-z)
    under(c);c.globalCompositeOperation='overlay';c.drawImage(relief(photo),x,z,w,h)
    c.resetTransform();feather(c,photo.width,photo.height)
    return canvas
  }
  return {
    renew(){tiles=new Map();town=undefined},
    /** Gets the pictures of an area ready, one at a time, so that a map that opens there need not make them all at once. */
    async gather({x,z,w,h}:Area){
      for(let j=Math.floor(z/TILE);j*TILE<z+h;j++)for(let i=Math.floor(x/TILE);i*TILE<x+w;i++)if(!tiles.has(i+'_'+j)){
        tiles.set(i+'_'+j,undefined)
        await load(i+'_'+j,i,j);await new Promise(requestAnimationFrame)
      }
    },
    draw(c:CanvasRenderingContext2D,{x,z,w,h}:Area,m:number){
      const high=upland(z+h/2)
      under(c,high)
      if(high||m>5)return
      const seen=new Set<string>()
      for(let j=Math.floor(z/TILE);j*TILE<z+h;j++)for(let i=Math.floor(x/TILE);i*TILE<x+w;i++){
        const key=i+'_'+j,canvas=tiles.get(key)
        seen.add(key)
        if(!tiles.has(key))void load(key,i,j)
        tiles.delete(key);tiles.set(key,canvas)
        if(canvas)c.drawImage(canvas,i*TILE,j*TILE,TILE,TILE)
      }
      for(const key of tiles.keys())if(tiles.size>16&&!seen.has(key))tiles.delete(key)
      c.drawImage(town??=drawTown(),townBounds.x,townBounds.z,townBounds.w,townBounds.h)
    },
  }
}

/** The outlines of all the land one can go to, which overlap: the same as `inside` in surfaces.ts. */
export const outlines=[...[...open,fell].map(({x,z,w,h})=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]]),...openings].map(ring=>new Path2D('M'+ring.join('L')+'Z'))
const [hatch,h]=canvasOf(12,12)
h.strokeStyle='#ff418b30';h.lineWidth=2.2
h.beginPath();for(const o of [-12,0,12]){h.moveTo(o-2,14);h.lineTo(o+14,-2)};h.stroke()
const [veil,v]=canvasOf(1,1)
/** Lays red over the land one cannot go to, on a map of `area` whose lines are `px` pixels wide. */
export function drawClosed(c:CanvasRenderingContext2D,{x,z,w}:Area,px:number){
  const {width,height}=c.canvas,scale=width/w
  if(veil.width!==width||veil.height!==height){veil.width=width;veil.height=height}
  v.resetTransform();v.globalCompositeOperation='copy';v.fillStyle='#780d345e';v.fillRect(0,0,width,height)
  v.globalCompositeOperation='source-over'
  // The hatching stays on the ground when the map is dragged.
  const lines=v.createPattern(hatch,'repeat')!
  lines.setTransform(new DOMMatrix([px,0,0,px,-x*scale%(12*px),-z*scale%(12*px)]));v.fillStyle=lines;v.fillRect(0,0,width,height)
  v.scale(scale,scale);v.translate(-x,-z);v.lineJoin='round'
  // Half of each line falls on open land, and goes with it.
  for(const [wide,color] of [[14,'#ff418b30'],[3.5,'#ff6a9f']] as const){v.lineWidth=wide*px/scale;v.strokeStyle=color;for(const ring of outlines)v.stroke(ring)}
  v.globalCompositeOperation='destination-out';v.fillStyle='#000'
  for(const ring of outlines)v.fill(ring)
  c.save();c.resetTransform();c.drawImage(veil,0,0);c.restore()
}
