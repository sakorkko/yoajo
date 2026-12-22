import {MathUtils} from 'three/webgpu'
import {getWeather,setAurora,setWeather} from './atmosphere.js'
import {day} from './daytime.js'
import {at,knees,seat,settled,tub} from './palju.js'
import {winter} from './season.js'
import {find,say} from './secrets.js'
import {groundHeight} from './surfaces.js'
import type {Walker} from './walking.js'

// Seconds to sit down, the height that puts the walker's eyes just over the rim, and how far they lean back.
const SIT=2,LOW=tub.y+1.3-1.62,LEAN=.27
let t=0,from={x:0,y:0,z:0,yaw:0,pitch:0},weather:ReturnType<typeof getWeather>['override']=null
/** Bathing in the tub: main.ts asks `near` for the hint, and calls `step` instead of walking while `on`. `leave` ends it however the walk ends. */
export const bath={
  on:false,
  near:(w:Walker)=>Math.hypot(w.pos.x-tub.x,w.pos.z-tub.z)<2.6&&w.grounded,
  enter(w:Walker){
    bath.on=true;t=0
    from={...w.pos,yaw:Math.atan2(Math.sin(w.yaw),Math.cos(w.yaw)),pitch:w.pitch}
    // The camera sees through the walker's eyes, which hides the standing body.
    w.view=1;w.speed=0;w.sprint=false
    weather=getWeather().override
    setWeather('clear',false);setAurora(1)
  },
  leave(w:Walker){
    if(!bath.on)return
    bath.on=knees.visible=false;settled.value=0
    setWeather(weather,false);setAurora(null)
    const [x,z]=at(-2.35,.1)
    w.pos.set(x,groundHeight(x,z),z)
    w.view=0;w.pitch=-.18;w.facing=w.yaw
  },
  step(w:Walker,dt:number){
    const before=t
    t+=dt
    settled.value=MathUtils.smoothstep(t,0,SIT)
    if(before>SIT)return
    // Over the rim first, then down into the water and back.
    const over=MathUtils.smoothstep(t,0,SIT*.6),down=MathUtils.smoothstep(t,SIT*.35,SIT),mix=MathUtils.lerp
    w.pos.set(mix(from.x,seat.x,over),mix(from.y,LOW,down)+.45*Math.sin(over*Math.PI),mix(from.z,seat.z,over))
    w.yaw=mix(from.yaw,seat.yaw,over);w.pitch=mix(from.pitch,LEAN,down)
    knees.visible=t>SIT*.6
    if(t>SIT){find('bath');say(winter&&!day?'bathLights':'bathFound')}
  },
}
