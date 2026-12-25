// The map the page opens on while the game loads: the land from high up, in the season and time of day the player left it in,
// closing in slowly on where the vehicle stands. loading.ts opens it before the main bundle is there. When all is loaded,
// takeOff() hands it to arrival.ts, which dives from the very view it has come to.

import {fell,onFell} from '../fell/fell.js'
import {fineness,phone,unit} from '../page/phone.js'
import {kept} from '../page/saves.js'

/** The satellite square in public/space that ends in -2: its west and north edge and its width in metres. */
export const SQUARE=[-5300,-14300,25600] as const
/** The same of the pictures of the fell, `fell-far` and `fell-near`. */
export const HEIGHTS=[[-13480,-480,40960],[fell.x,fell.z,fell.w]] as const
/** What a screen shows of the world, in metres. */
export type Area={x:number,z:number,w:number,h:number}
/** A map that fills the screen: its picture, laid in a world whose unit is a metre, and what the screen shows of it. */
export type Chart={picture:HTMLElement,area:Area}
/** Lays a picture in that world: its corner, and the metres in each of its pixels. */
export const lay=(el:HTMLElement,x:number,z:number,metres:number)=>{el.style.transform=`translate(${x}px,${z}px) scale(${metres})`}

/** What is laid over the day's pictures to make them the evening's. */
export const DUSK={summer:'#1a1216a6',autumn:'#1a1216a6',winter:'#0e1a40b4'}
/** What the fell's pictures are multiplied by at night. */
export const DARK='#26375c'

// Each picture is a layer of its own, which has as many pixels as the screen has for its size on the page: nine times its own on a phone, 240 MB. So
// there it lies on the page as small as makes them its own.
const DENSE=phone?devicePixelRatio:1
const WIDE=22000,PX=10/fineness,space=document.getElementById('space')!
const picture=document.createElement('div')
let film:Animation|undefined,marked=false,at={x:700,z:-400},[west,north,size]:readonly [number,number,number]=SQUARE
const scale=()=>Math.max(innerWidth,innerHeight)/WIDE
// A minute's slow approach, which the browser moves by itself however busy the game is with loading.
function drift(){
  const time=film?.currentTime??0
  const view=(near:number)=>{
    const s=scale()*near,middle=(at:number,from:number,screen:number)=>Math.min(from+size-screen/2/s,Math.max(from+screen/2/s,at))
    return {transform:`translate(${innerWidth/2}px,${innerHeight/2}px) scale(${s}) translate(${-middle(at.x,west,innerWidth)}px,${-middle(at.z,north,innerHeight)}px)`}
  }
  film?.cancel()
  film=picture.animate([view(1),view(matchMedia('(prefers-reduced-motion:reduce)').matches?1:1.5)],{duration:60000,fill:'both'})
  film.currentTime=time
}
function add<E extends HTMLElement>(el:E,x:number,z:number,metres:number){
  lay(el,x,z,metres);picture.append(el)
  return el
}
function mark({x,z,angle}:{x:number,z:number,angle:number}){
  const el=add(document.createElement('canvas'),0,0,1),c=el.getContext('2d')!
  el.width=el.height=128;marked=true
  el.style.transform=`translate(${x}px,${z}px) rotate(${angle}rad) scale(${.5*unit()/scale()}) translate(-64px,-64px)`
  c.translate(64,64);c.scale(2,2)
  c.beginPath();c.moveTo(0,-24);c.lineTo(17,17);c.lineTo(0,11);c.lineTo(-17,17);c.closePath()
  c.lineWidth=6;c.strokeStyle='#171526';c.stroke();c.fillStyle='#ff418b';c.fill()
}
export async function openMap(){
  const saved=JSON.parse(kept('place')??'null') as {x:number,z:number,angle:number}|null
  const picked=localStorage.getItem('yoajo.season'),season=picked==='winter'||picked==='autumn'?picked:'summer',time=localStorage.getItem('yoajo.time')??'night'
  const high=season==='winter'&&!!saved&&onFell(saved.x,saved.z)
  if(high){
    [west,north,size]=HEIGHTS[0]
    for(const [n,name] of ['far','near'].entries()){
      const [x,z,w]=HEIGHTS[n],px=n?2560:2048,land=add(new Image(px/DENSE,px/DENSE),x,z,w/px*DENSE)
      land.onload=()=>land.classList.add('seen');land.src=`./space/fell-${name}.avif`
    }
    if(time==='night')Object.assign(add(document.createElement('i'),west,north,size).style,{width:'1px',height:'1px',background:DARK,mixBlendMode:'multiply'})
  }else
  // A small picture comes at once, and the sharp one over it.
  for(const [name,px] of [['start',640],['2',2560]] as const){
    const land=add(new Image(px/DENSE,px/DENSE),west,north,size/px*DENSE)
    land.fetchPriority='high'
    land.onload=()=>land.classList.add('seen')
    land.src=`./space/${season}-${time==='night'?'night':'day'}-${name}.avif`
  }
  // Kaamos is what the evening was before.
  if(time==='evening'||time==='kaamos'){
    const dusk=add(document.createElement('i'),west,north,size)
    dusk.style.cssText+=`;width:1px;height:1px;background:${DUSK[season]}`
  }
  picture.id='chart'
  if(saved){at=saved;mark(saved)}
  space.append(picture);drift()
  addEventListener('resize',drift)
  if(high)return
  // The bundle knows the roads too, but it waits for the models.
  const {roads,route,first}:{roads:string,route:string,first:{x:number,z:number,angle:number}}=await (await fetch('./models/roads.json')).json()
  const el=document.createElement('canvas'),c=el.getContext('2d')!,pixel=1/scale()
  el.className='roads';el.width=el.height=size/PX
  picture.insertBefore(add(el,west,north,PX),picture.querySelector('canvas'))
  c.scale(1/PX,1/PX);c.translate(-west,-north);c.lineJoin=c.lineCap='round'
  for(const [line,color] of [[roads,'#9babc9'],[route,'#ffffff']] as const){
    const path=new Path2D(line)
    c.lineWidth=6*pixel;c.strokeStyle='#071423';c.stroke(path)
    c.lineWidth=3*pixel;c.strokeStyle=color;c.stroke(path)
  }
  if(!marked)mark(first)
}
/** The map as it is on the screen now, still from here on, for the dive. */
export function takeOff():Chart{
  removeEventListener('resize',drift);film?.pause()
  const {a,e,f}=new DOMMatrix(getComputedStyle(picture).transform)
  // Without its name nothing in it fades in anew when it moves.
  picture.removeAttribute('id')
  return {picture,area:{x:-e/a,z:-f/a,w:innerWidth/a,h:innerHeight/a}}
}
