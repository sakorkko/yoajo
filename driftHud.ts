import {MathUtils,Vector3,type PerspectiveCamera} from 'three/webgpu'
import {createDrift,worth} from './drift.js'
import type {Vehicle} from './driving.js'
import {put} from './i18n.js'
import {winter} from './season.js'

// Shows the drift score beside the car while it slides, and keeps the best one of each season.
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
const at=new Vector3(),beside=new Vector3()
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
  let hold=0,side=-1,seen=0
  menu()
  const show=(n:number,by:number,state:string)=>{
    points.textContent=spaced(n);times.textContent=by>1?'×'+String(by).replace('.5','½'):''
    score.className=state
  }
  function place(dt:number,v:Vehicle,camera:PerspectiveCamera){
    score.style.setProperty('--left',Math.max(0,drift.left).toFixed(3))
    const want=drift.angle?-Math.sign(drift.angle):side
    // It fades on one side and comes up on the other, so that it never crosses the car.
    seen=MathUtils.clamp(seen+(want===side?dt:-dt)*8,0,1)
    if(!seen)side=want
    const reach=v.ride.box.w+v.ride.box.tail*.62+.25
    at.copy(v.pos);at.y+=.9
    beside.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(side*reach).add(at).project(camera)
    const w=score.offsetWidth,edge=(beside.x+1)/2*innerWidth-(side<0?w:0),x=MathUtils.clamp(edge,12,innerWidth-w-12)
    // A narrow screen has no room beside the car, so there it goes over the roof.
    if(x!==edge){at.y=v.pos.y+v.ride.height+.35;beside.copy(at).project(camera)}
    const y=(1-beside.y)/2*innerHeight
    score.style.opacity=String(seen)
    score.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(-50%)`
    score.style.textAlign=side<0?'right':'left'
  }
  return (dt:number,v:Vehicle,camera:PerspectiveCamera,off:boolean)=>{
    if(off){drift.reset();hold=0;score.className='';return none}
    const end=drift.step(v,dt)
    let banked=0
    if(end){
      const total=worth(drift),record=end==='banked'&&total>best(winter)
      if(drift.pot>=LEAST){
        if(end==='banked')banked=total
        if(record){localStorage.setItem(key(winter),String(total));menu()}
        show(end==='lost'?Math.round(drift.pot/10)*10:total,end==='lost'?drift.times:1,'on '+(record?'best':end))
        hold=end==='lost'?.8:1.6
      }
      drift.reset()
    }else if(drift.pot>=LEAST){
      hold=0
      show(Math.round(drift.pot/10)*10,drift.times,'on')
    }else if((hold-=dt)<=0)score.className=''
    if(score.className)place(dt,v,camera)
    return {banked,pot:drift.pot>=LEAST?worth(drift):0}
  }
}
