import * as T from 'three/webgpu'
import {cos,exp,float,fract,length,mix,sin,smoothstep,texture,uniform,uv,vec2,vec3} from 'three/tsl'
import {night} from '../weather/daytime.js'
import {puffs} from '../render/puffs.js'
import {winter} from '../weather/season.js'
import {cover,groundHeight,onGravel} from '../map/surfaces.js'
import {wet} from '../weather/weather.js'
import {puddle,relief} from '../weather/wetness.js'
import type {Vehicle} from './driving.js'
import type {Contact} from '../snow/trails.js'

// The water that tyres throw off a wet road: a mist that hangs in the wake of the player's vehicle and of the traffic near the
// camera, red by the tail lamps, and sheets of drops where a wheel runs through a puddle.
type Traffic={mesh:{position:T.Vector3},half:number,width:number,angle:number,speed:number,brake:number}
const NEAR=80,DROPS=2

export function createSpray(scene:T.Scene){
  const air=uniform(new T.Color)
  // The last number of a puff is how red the lamps shine on it, plus DROPS for falling water.
  const {mesh,emit,tick,flush,rand}=puffs(scene,640,({spawn,velocity,meta,age,t})=>{
    const falls=meta.w.greaterThanEqual(DROPS).select(float(1),float(0)),drag=mix(1.3,.6,falls),q=uv().sub(.5)
    const along=exp(age.mul(drag).negate()).oneMinus().div(drag)
    const up=mix(velocity.y.mul(age).mul(exp(age.mul(-1.4))).sub(age.mul(age).mul(.25)),velocity.y.mul(age).sub(age.mul(age).mul(4.9)),falls)
    const size=meta.x.mul(mix(t.sqrt().mul(2.2).add(.5),t.mul(1.1).add(.6),falls)),turn=meta.y.mul(6.283)
    // Mist is soft; a sheet of water is torn into drops.
    const soft=smoothstep(0,.5,length(q)).oneMinus().pow(1.5)
    const torn=texture(relief,q.mul(1.1).add(vec2(turn,turn.mul(1.7)))).r.mul(.45).add(texture(relief,q.mul(vec2(4.6,2.9)).add(vec2(turn.mul(2.3),turn))).r.mul(.55))
    const wisp=sin(q.x.mul(9).add(turn)).mul(cos(q.y.mul(8).sub(turn))).mul(.3).add(.8)
    // It thins out into the road rather than being cut off by it.
    const above=smoothstep(-.12,.3,up.add(q.y.mul(size)).add(.1))
    const red=fract(meta.w).mul(t.oneMinus().pow(2)).mul(night.mul(.75).add(.25))
    return {
      position:spawn.add(vec3(velocity.x.mul(along),up,velocity.z.mul(along))),scale:size,
      color:mix(air.mul(mix(1.15,1.5,falls)),vec3(.9,.045,.06),red),
      opacity:soft.mul(mix(wisp,smoothstep(.3,1,torn).mul(1.5).add(.12),falls)).mul(smoothstep(0,.08,t)).mul(smoothstep(.25,1,t).oneMinus()).mul(above).mul(meta.z),
    }
  })
  mesh.visible=false
  let idle=9
  // One wheel for a frame: `share` of the water a car's tyre throws, `lamp` how red its mist is, and `out` the side it splashes to.
  function wheel(x:number,z:number,y:number,dx:number,dz:number,out:number,speed:number,dt:number,share:number,lamp:number,rear:boolean){
    const pace=Math.min(1.5,speed/25),ground=cover(x,z,y)
    if(pace<.12||ground==='solid'||ground==='ice')return
    const pool=ground==='road'?puddle(x,z):0,film=Math.min(1,wet.value*1.6)*(ground==='road'?onGravel(x,z)?.4:1:.15),h=groundHeight(x,z,y)
    const some=(rate:number)=>Math.floor(rate*dt+rand())
    if(rear)for(let n=some(film*share*pace*140);n--;){
      const drawn=speed*(.18+.3*rand()),side=(rand()-.5)*1.6+out*.5
      emit(x-dx*(.3+rand()*.8)+dz*(rand()-.5)*.3,h+.12+rand()*.25,z-dz*(.3+rand()*.8)-dx*(rand()-.5)*.3,
        dx*drawn-dz*side,(.7+rand()*1.3)*pace,dz*drawn+dx*side,.55+rand()*.7,.6+pace*.7*(.6+rand()*.8),film*(.05+.075*pace)*(.7+rand()*.6),lamp*(.6+rand()*.35))
    }
    if(pool>.3)for(let n=some(pool*share*Math.min(speed,18)*9);n--;){
      const away=out*(1.2+rand()*2.6)*(.4+pace),drawn=speed*(.25+rand()*.3)
      emit(x-dz*out*.15,h+.06,z+dx*out*.15,dx*drawn-dz*away,(1.2+rand()*2.2)*(.35+pace),dz*drawn+dx*away,.45+rand()*.4,.55+rand()*.7,.42*pool,DROPS+(rear?lamp*.4:0))
    }
  }
  return (v:Vehicle,contacts:Contact[],cars:readonly Traffic[],camera:T.Camera,haze:T.Color,braking:boolean,dt:number)=>{
    const on=!winter&&wet.value>.02
    idle=on?0:idle+dt
    mesh.visible=idle<2&&!winter
    if(!mesh.visible)return
    tick(dt);air.value.copy(haze)
    if(on){
      const {spray}=v.ride,speed=Math.abs(v.speed)
      if(spray&&!v.airborne){
        const c=Math.cos(v.angle),s=Math.sin(v.angle),dir=v.angle-v.slip,way=Math.sign(v.speed),dx=Math.sin(dir)*way,dz=-Math.cos(dir)*way
        for(const [lx,lz] of contacts)wheel(v.pos.x+lx*c-lz*s,v.pos.z+lx*s+lz*c,v.pos.y,dx,dz,Math.sign(lx)*way,speed,dt,1,braking?.95:.6,lz>0)
      }
      for(const {mesh:{position:p},half,width,angle,speed,brake} of cars)if(p.distanceToSquared(camera.position)<NEAR*NEAR){
        const dx=Math.sin(angle),dz=-Math.cos(angle)
        // The town's traffic is slow, and its spray is what one sees from behind, so it throws a little more.
        for(const side of [-1,1])wheel(p.x-dx*half*.6-dz*side*width*.8,p.z-dz*half*.6+dx*side*width*.8,p.y,dx,dz,side,speed*1.3,dt,.8,brake>0?.95:.6,true)
      }
    }
    flush()
  }
}
