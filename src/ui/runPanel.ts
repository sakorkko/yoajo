import * as T from 'three/webgpu'
import type {Vehicle} from '../rides/driving.js'
import {decimal,put,t} from '../page/i18n.js'

// The panel at the top of the screen in which a run shows: its name, clock, count, arrow and distance, with retry (T) and
// quit (X). The time trial and the errands share it, and only the one that took it last runs.
type Place={x:number,z:number}
export type Runner={retry():void,quit():void}
export type RunPanel=ReturnType<typeof createRunPanel>

/** Holds a vehicle at the start through a countdown, with a full bottle of nitrous; it may still rev. */
export function hold(v:Vehicle,{pos,angle}:{pos:T.Vector3,angle:number}){
  v.pos.copy(pos);v.angle=angle;v.speed=0;v.bottle=1;v.dry=false
}

export function createRunPanel(){
  const el=(id:string)=>document.getElementById(id)!
  const box=el('trial'),nav=el('trialNav'),countdown=el('countdown'),look=new T.Vector3()
  const name=el('trialName'),count=el('trialGates'),clock=el('trialTime'),line=el('trialBest')
  // What an errand asks and how it ended, and how much of a bar is left.
  const note=document.createElement('p'),bar=document.createElement('i')
  note.id='runNote';bar.id='runBar';box.append(bar,note)
  let owner:Runner|undefined
  el('retry').onclick=()=>owner?.retry()
  el('quit').onclick=()=>owner?.quit()
  return {
    box,nav,name,count,clock,line,note,bar,
    /** Shows the panel, empty, for a run that begins, and ends the one that had it. */
    take(next:Runner){
      if(owner!==next)owner?.quit()
      owner=next
      box.className=nav.className='';count.textContent=clock.textContent='';put(line,'plain','')
      box.hidden=nav.hidden=false;countdown.hidden=note.hidden=bar.hidden=true
    },
    free(last:Runner){
      if(owner!==last)return
      owner=undefined
      box.hidden=countdown.hidden=true
    },
    quit(){owner?.quit()},
    /** Whether another one's run has the panel. */
    busy:(me:Runner)=>!!owner&&owner!==me,
    /** Counts down to 0 and says go. */
    counting(time:number,shown=time<=.8){
      countdown.hidden=!shown
      countdown.textContent=time<0?String(Math.ceil(-time)):t('go')
    },
    /** Turns the arrow to a place, as the camera sees it, with a small one for the place after it. `on` is how many metres the way goes on from there. Returns the distance to it. */
    aim(v:Vehicle,cam:T.Camera|undefined,to:Place,after?:Place&{last:boolean},on=0){
      let fx=Math.sin(v.angle),fz=-Math.cos(v.angle)
      if(cam){
        cam.getWorldDirection(look)
        const len=Math.hypot(look.x,look.z)
        if(len>.05){fx=look.x/len;fz=look.z/len}
      }
      const turn=(p:Place)=>`rotate(${(Math.atan2(-fz*(p.x-v.pos.x)+fx*(p.z-v.pos.z),fx*(p.x-v.pos.x)+fz*(p.z-v.pos.z))*180/Math.PI).toFixed(1)} 24 24)`
      const dist=Math.hypot(to.x-v.pos.x,to.z-v.pos.z),way=dist+on,tick=el('trialAfter')
      el('trialArrow').setAttribute('transform',turn(to))
      el('trialDist').textContent=way<2000?Math.round(way)+' m':decimal(way/1000,1)+' km'
      tick.style.display=after?'':'none'
      if(after){
        tick.setAttribute('transform',turn(after))
        tick.setAttribute('fill',after.last?'#ff438e':'#56fff0')
      }
      return dist
    },
  }
}
