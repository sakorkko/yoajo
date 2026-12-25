import {createDrift,worth} from '../rides/drift.js'
import type {Vehicle} from '../rides/driving.js'
import {put} from '../page/i18n.js'
import {score as rank} from '../missions/results.js'
import {winter} from '../weather/season.js'

// Shows the drift score at the top of the screen while the car slides, and keeps the best one of each season.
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
const none={banked:0,pot:0}
/**
 * main.ts calls what this returns every frame, with `off` while a time trial or anything but the player drives.
 * It returns the points banked in that frame and what the open pot is worth.
 */
export function drifting(){
  // The points (b) and the multiplier (i) over a line that runs out before they are banked, with the class `on` while
  // seen and `banked`, `best` or `lost` at the end.
  const drift=createDrift(),score=document.createElement('div'),points=document.createElement('b'),times=document.createElement('i')
  score.id='drift';score.append(points,times);document.getElementById('hud')!.append(score)
  let hold=0
  menu()
  const show=(n:number,by:number,state:string)=>{
    points.textContent=spaced(n);times.textContent=by>1?'×'+String(by).replace('.5','½'):''
    score.className=state
  }
  return (dt:number,v:Vehicle,off:boolean)=>{
    if(off){drift.reset();hold=0;score.className='';return none}
    const end=drift.step(v,dt)
    let banked=0
    if(end){
      const total=worth(drift),record=end==='banked'&&total>best(winter)
      if(drift.pot>=LEAST){
        if(end==='banked'){banked=total;rank('drift',total)}
        if(record){localStorage.setItem(key(winter),String(total));menu()}
        show(end==='lost'?Math.round(drift.pot/10)*10:total,end==='lost'?drift.times:1,'on '+(record?'best':end))
        hold=end==='lost'?.8:1.6
      }
      drift.reset()
    }else if(drift.pot>=LEAST){
      hold=0
      show(Math.round(drift.pot/10)*10,drift.times,'on')
    }else if((hold-=dt)<=0)score.className=''
    if(score.className)score.style.setProperty('--left',Math.max(0,drift.left).toFixed(3))
    return {banked,pot:drift.pot>=LEAST?worth(drift):0}
  }
}
