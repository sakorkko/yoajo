import type {PerspectiveCamera} from 'three/webgpu'
import {createDrift,worth} from './drift.js'
import type {Vehicle} from './driving.js'
import {bell} from './eggSounds.js'
import {put} from './i18n.js'
import {winter} from './season.js'

// Shows the drift score while the vehicle slides, keeps the best one of each season and sounds it.
type Frame={v:Vehicle,camera:PerspectiveCamera,dt:number}
/**
 * How the score looks: puts `score` on the page with whatever else it draws, and may return what to do every frame it is
 * seen. `score` holds the points (b) and the multiplier (i). It has the class `on` while seen and `banked`, `best` or
 * `lost` at the end, and the properties --angle (radians, positive with the nose to the right) and --left (the grace, 1 to 0).
 */
export type Look=(score:HTMLElement)=>((frame:Frame)=>void)|void
const key=(cold:boolean)=>'yoajo.drift.'+(cold?'winter':'summer')
const best=(cold:boolean)=>Number(localStorage.getItem(key(cold)))||0
const spaced=(n:number)=>n.toLocaleString('fi')
// Smaller slides are neither shown nor banked.
const LEAST=100

function menu(){
  const line=document.getElementById('driftBest')!,[cold,warm]=[true,false].map(best)
  line.hidden=!cold&&!warm
  put(line,'driftBest',cold?spaced(cold):'–',warm?spaced(warm):'–')
}
/** main.ts calls what this returns every frame, with `off` while a time trial or anything but the player drives. */
export function drifting(look:Look){
  const drift=createDrift(),score=document.createElement('div'),points=document.createElement('b'),times=document.createElement('i')
  score.id='drift';score.append(points,times)
  const each=look(score)
  let hold=0,before=1
  menu()
  const show=(n:number,by:number,state:string)=>{
    points.textContent=spaced(n);times.textContent=by>1?'×'+String(by).replace('.5','½'):''
    score.className=state
  }
  return (dt:number,v:Vehicle,camera:PerspectiveCamera,off:boolean)=>{
    if(off){drift.reset();hold=0;score.className='';return}
    const end=drift.step(v,dt)
    if(end){
      const total=worth(drift),record=end==='banked'&&total>best(winter)
      if(drift.pot>=LEAST){
        if(record){localStorage.setItem(key(winter),String(total));menu()}
        show(end==='lost'?Math.round(drift.pot/10)*10:total,end==='lost'?drift.times:1,'on '+(record?'best':end))
        hold=end==='lost'?.8:1.6
        if(end==='lost')bell(147,.05,0,.35)
        else (record?[523,659,784]:[523,659]).forEach((pitch,i)=>bell(pitch,.035,i*.09,.5))
      }
      drift.reset();before=1
    }else if(drift.pot>=LEAST){
      if(drift.times>before)bell(330+66*drift.times,.025,0,.25)
      before=drift.times;hold=0
      show(Math.round(drift.pot/10)*10,drift.times,'on')
    }else if((hold-=dt)<=0)score.className=''
    if(!score.className)return
    score.style.setProperty('--angle',drift.angle.toFixed(3))
    score.style.setProperty('--left',Math.max(0,drift.left).toFixed(3))
    each?.({v,camera,dt})
  }
}
