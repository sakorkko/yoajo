import * as T from 'three/webgpu'
import {cos,sin,smoothstep,uv,varying,vec3} from 'three/tsl'
import type {Vehicle} from '../rides/driving.js'
import {airlight} from '../render/lights.js'
import {puffs} from '../render/puffs.js'
import {leafColor,liesAt} from './ruska.js'
import {autumn} from '../weather/season.js'
import {cover,groundHeight} from '../map/surfaces.js'
import {wet} from '../weather/weather.js'

/** Whirls up the leaves behind the player's ride. Call what it returns every frame. */
export function createWhirl(scene:T.Scene){
  // `meta` is the size, the leaf's luck, its opacity and the height of the ground it falls to.
  const {mesh,emit,tick,flush}=puffs(scene,320,({spawn,velocity,meta,age,t})=>{
    const {y:luck}=meta,slow=age.mul(-1.9).exp().oneMinus().div(1.9),spin=luck.mul(9).add(5),phase=age.mul(spin).add(luck.mul(40))
    const y=spawn.y.add(velocity.y.mul(slow)).sub(age.mul(age).mul(.42)),flying=smoothstep(0,.25,y.sub(meta.w))
    const at=vec3(spawn.x.add(velocity.x.mul(slow)).add(sin(phase.mul(.6)).mul(.16).mul(flying)),y.max(meta.w.add(.03)),spawn.z.add(velocity.z.mul(slow)).add(cos(phase.mul(.5)).mul(.16).mul(flying)))
    // It tumbles, so one sees it from the side again and again.
    const a=varying(phase),q=uv().sub(.5).mul(2),c=cos(a),s=sin(a),u=q.x.mul(c).add(q.y.mul(s)),v=q.y.mul(c).sub(q.x.mul(s)),flat=varying(sin(phase.mul(1.3)).abs().mul(.5).add(.12))
    return {
      position:at,scale:meta.x,
      color:varying(leafColor(luck.mul(7).fract()).mul(1.25).mul(airlight(at))),
      opacity:smoothstep(0,.14,u.mul(u).oneMinus().mul(flat).sub(v.abs())).mul(varying(smoothstep(1,.8,t))),
    }
  })
  let due=0
  return (dt:number,v:Vehicle)=>{
    tick(dt)
    mesh.visible=autumn.value>0
    const speed=Math.abs(v.speed),{x,y,z}=v.pos
    if(!mesh.visible||speed<4||v.airborne||v.ride.flies||cover(x,z,y)==='solid')return
    // Wet ones cling to the road.
    due=Math.min(12,due+dt*Math.min(speed,30)*5*Math.max(.15,liesAt(x,z))*autumn.value*(1-.75*wet.value))
    const way=Math.sign(v.speed),s=Math.sin(v.angle)*way,c=Math.cos(v.angle)*way,{w,tail}=v.ride.box
    for(;due>1;due--){
      const side=(Math.random()<.5?-1:1)*(.35+Math.random()*.9)*w,back=tail-Math.random()*1.2,a=x+side*c-s*back,b=z+side*s+c*back,ground=groundHeight(a,b,y)
      const drag=speed*(.35+Math.random()*.45),out=side*(.5+Math.random()),up=1+Math.random()*Math.min(3.8,speed*.17)
      emit(a,ground+.05,b,s*drag+c*out,up,-c*drag+s*out,1.6+Math.random()*1.6,.08+Math.random()*.07,1,ground)
    }
    flush()
  }
}
