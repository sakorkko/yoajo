import {Euler,MathUtils,Quaternion,Vector3,type Object3D} from 'three/webgpu'
import type {Vehicle} from './driving.js'
import {move,recover} from '../map/collide.js'
import {blocked,groundHeight,vehicleHit} from '../map/surfaces.js'
import {crust,depthAt,fallen,firmAt,press} from '../snow/snowpack.js'
import {wrapAngle} from '../missions/ghost.js'
import {crashed} from './moving.js'

// A snowmobile that has gone over, as a heavy body in the snow: gravity turns it, its ends and edges dig in and catch, and it slides or rolls on
// down the hill until the snow has stopped it. Then the rider, whom thrown.ts shows, digs themselves out and heaves it back on its feet.
// sledding.ts says when it goes over, with `fall`, and then calls `tumble` in place of its own step. There is one at a time, the player's.
const {clamp,damp,smoothstep}=MathUtils
const G=9.81

// Where it touches the snow, in metres from the middle of its underside: right, up and back. Its other side is the mirror image.
const POINTS=([[.48,.06,-1.3],[.33,.5,-1.5],[.36,1.06,-.2],[.14,1.12,-.5],[.42,.36,.2],[.17,.84,.9],[.2,.04,1.25],[.2,.55,1.55]] as const).flatMap(([x,y,z])=>[new Vector3(x,y,z),new Vector3(-x,y,z)])
/** How high up in it its middle is. It turns about that. */
export const MIDDLE=.44
// How hard it is to turn about the axes across, up and along it, over its mass.
const HARD=[.74,.8,.2]
// How much each point is held up by the snow for every metre it is in it, in m/s², what holds it back along the snow for that, and how much it slides on what holds it up.
const HOLDS=7,PLOUGHS=1.7,SLIDES=.54
// The least of the snow that stays under it, as a share, and the fastest it goes and turns.
const FLOOR=.12,FAST=26,WHIRLS=7.5
/** How long the rider holds on to it as it goes over, in seconds. */
export const HANGS=.45
// How hard it is pulled on over until it is past standing on end, and pulled flat after that, in radians/s².
const PULLS=3.2,FLOPS=6
/** Seconds after it has come to rest: when the rider sits up, shakes off the snow, wades to the sled, heaves at it, and has it back on its feet. */
export const SITS=.55,SHAKES=1.05,WADES=1.6,HEAVES=2.3,STANDS=3

const c=new Vector3(),u=new Vector3(),w=new Vector3(),q=new Quaternion(),lay=new Quaternion(),stand=new Quaternion(),from=new Vector3(),to=new Vector3()
const n=new Vector3(),euler=new Euler(0,0,0,'YXZ'),arm=new Vector3(),t=new Vector3(),turned=new Vector3(),back=new Quaternion()
const state={calm:0,blow:0,quiet:0,loud:0,rears:0,rolls:0,gone:false}

type Turned=Pick<Vehicle,'pitch'|'angle'|'roll'>
/** Moves what carries a sled from where a fallen one is by `v.pos`, straight below its middle, to its own underside, or with -1 as `way` back. */
export function about({position}:Pick<Object3D,'position'>,{pitch,angle,roll}:Turned,way=1){
  arm.set(0,-MIDDLE*way,0).applyEuler(euler.set(pitch,-angle,roll));position.add(arm);position.y+=MIDDLE*way
}
/** Presses the shape of a fallen sled into the snow under it. */
export function print({pos:{x,y,z},pitch,angle,roll}:Turned&Pick<Vehicle,'pos'>){
  euler.set(pitch,-angle,roll)
  const low=POINTS.reduce((low,p)=>Math.min(low,arm.copy(p).setY(p.y-MIDDLE).applyEuler(euler).y),0),long=1.1*Math.cos(pitch),s=long*Math.sin(angle),c=long*Math.cos(angle)
  press(x-s,z+c,x+s,z-c,1,Math.max(.08,y+MIDDLE+low+.1-groundHeight(x,z,y)))
}
function slope(x:number,z:number,y:number){
  const at=(dx:number,dz:number)=>firmAt(x+dx,z+dz,y)
  return n.set(clamp((at(-.8,0)-at(.8,0))/1.6,-1.6,1.6),1,clamp((at(0,-.8)-at(0,.8))/1.6,-1.6,1.6)).normalize()
}
/** It goes over: from where it is `at`, which way it goes in m/s, how fast its nose comes up and its right side, in radians a second, and the point that it turns on, as in POINTS. */
export function fall(v:Vehicle,at:Vector3,way:Vector3,rears:number,rolls:number,on:Vector3){
  q.setFromEuler(euler.set(v.pitch,-v.angle,v.roll))
  c.set(0,MIDDLE,0).applyQuaternion(q).add(at)
  w.set(rears,0,rolls).applyQuaternion(q)
  u.copy(way).add(t.crossVectors(w,arm.set(-on.x,MIDDLE-on.y,-on.z).applyQuaternion(q)))
  Object.assign(state,{calm:0,blow:0,quiet:0,loud:.5,rears:Math.sign(rears),rolls:Math.sign(rolls),gone:!rolls&&on.z<=0})
  v.down=1e-6;v.rest=0;v.airborne=false;v.vy=v.lift=v.dip=v.ramp=0
}
/** Its turn as `v` keeps it. There are two ways to say each, and the one nearest to the last keeps the numbers from jumping. At rest it is the one with its pitch below upright, as riding on takes it. */
function say(v:Vehicle){
  euler.setFromQuaternion(q)
  const a=wrapAngle(-euler.y-v.angle),other=wrapAngle(a+Math.PI),far=(a:number,x:number,z:number)=>Math.abs(a)+Math.abs(wrapAngle(x-v.pitch))+Math.abs(wrapAngle(z-v.roll))
  const flips=!v.rest&&far(other,Math.PI-euler.x,euler.z+Math.PI)<far(a,euler.x,euler.z)
  v.angle+=flips?other:a
  v.pitch=wrapAngle(flips?Math.PI-euler.x:euler.x);v.roll=wrapAngle(flips?euler.z+Math.PI:euler.z)
  // What of that is not the hill's.
  const s=Math.sin(v.angle),o=Math.cos(v.angle)
  v.nose=wrapAngle(v.pitch-Math.atan((-n.x*s+n.z*o)/n.y));v.tip=wrapAngle(v.roll-Math.atan((-n.x*o-n.z*s)/n.y))
  v.pos.set(c.x,c.y-MIDDLE,c.z)
  v.sink=Math.max(0,firmAt(c.x,c.z,c.y)-crust(c.x,c.z,c.y)+depthAt(c.x,c.z,c.y)-v.pos.y)
}
// Packed lumps in the snow, which an end or an edge catches on.
const lumps=(x:number,z:number)=>{const a=Math.sin(x*3.1+1.3*Math.sin(z*1.7))*Math.sin(z*2.7+1.1*Math.sin(x*1.9));return .5+2.2*Math.max(0,a)}
// How readily the place at `arm` gives way to a push along `d`.
const eased=(d:Vector3)=>{
  turned.crossVectors(arm,d).applyQuaternion(back)
  const {x,y,z}=turned
  return 1+x*x/HARD[0]+y*y/HARD[1]+z*z/HARD[2]
}
function push(d:Vector3,much:number){
  u.addScaledVector(d,much)
  turned.crossVectors(arm,d).multiplyScalar(much).applyQuaternion(back)
  turned.set(turned.x/HARD[0],turned.y/HARD[1],turned.z/HARD[2]).applyQuaternion(q);w.add(turned)
}
type Touch={at:Vector3,most:number,held:number,drag:number}
const touches:Touch[]=POINTS.map(()=>({at:new Vector3(),most:0,held:0,drag:0})),spin=new Quaternion(),way=new Vector3()
function roll(v:Vehicle,dt:number){
  slope(c.x,c.z,c.y);back.copy(q).invert()
  u.y-=G*dt
  // The longer it goes the deeper the bars and the skis dig in, so that it comes to rest on any slope.
  let count=0;const digs=1+.2*Math.max(0,v.down-2.5)**2
  for(const p of POINTS){
    const touch=touches[count];arm.copy(touch.at.copy(p).setY(p.y-MIDDLE).applyQuaternion(q)).add(c)
    const {x,y,z}=arm,firm=firmAt(x,z,c.y),hard=crust(x,z,c.y),full=fallen(x,z,c.y)-hard,left=Math.max(0,depthAt(x,z,c.y)-hard)
    // What lies there may be pressed already, by itself too, and that holds as the untouched snow so far down does.
    if(y>firm+left+.03)continue
    const deep=(firm+full-y)*n.y,solid=full<.05||y<firm+FLOOR*full
    touch.most=solid?Infinity:HOLDS*deep*dt;touch.drag=solid?0:PLOUGHS*deep*dt*(.8+.1*u.length())*digs*lumps(x,z);touch.held=0
    count++
  }
  for(let i=0;i<6;i++)for(let k=0;k<count;k++){
    const touch=touches[k];arm.copy(touch.at)
    // Into the snow, which gives way when it gets too much, and never throws it back.
    const into=way.crossVectors(w,arm).add(u).dot(n),held=clamp(touch.held-into/eased(n),0,touch.most*(1-.2*Math.min(0,into)))
    push(n,held-touch.held);touch.held=held
    // And along it.
    way.crossVectors(w,arm).add(u);way.addScaledVector(n,-way.dot(n))
    const fast=way.length()
    if(fast>1e-4){way.divideScalar(fast);push(way,-Math.min(fast/eased(way),(SLIDES*digs*held+touch.drag*Math.min(1,fast/.4))/6))}
  }
  const held=touches.slice(0,count).reduce((sum,{held})=>sum+held,0)
  // Each time it comes down the snow flies.
  state.blow=state.blow*Math.exp(-9*dt)+Math.max(0,held-1.2*G*n.y*dt);state.loud+=dt
  if(state.blow>1.1&&state.loud>.45){v.shake=1;v.bursts.push([c.x,c.y-.3,c.z,Math.min(6,2+1.6*state.blow)]);state.loud=0}
  // The rider hangs on the bars and pulls it on over, and then its own weight does, until it is past standing on end.
  if(!state.gone){
    if(v.down>1.6||arm.set(0,1,0).applyQuaternion(q).dot(n)<-.3)state.gone=true
    way.set(state.rears,0,state.rolls).applyQuaternion(q);w.addScaledVector(way,PULLS*dt)
  }
  // It comes to lie flat, on its back, a side or its feet, whichever is nearest, as the snow gives way under what it stands on.
  else if(count>2){
    let best=0
    for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]){arm.set(x,y,0).applyQuaternion(q);const d=arm.dot(n);if(d>best){best=d;way.crossVectors(arm,n)}}
    w.addScaledVector(way,FLOPS*(1-smoothstep(u.length(),2.5,6))*dt)
  }
  u.clampLength(0,FAST);w.multiplyScalar(Math.exp(-(count?.6*digs:.1)*dt)).clampLength(0,WHIRLS)

  const dx=u.x*dt,dz=u.z*dt,hit=move(c,dx,dz,(x,z)=>vehicleHit(x,z,v.angle,v,v.pos.y),true)
  c.y+=u.y*dt
  if(hit){
    const x=hit.dx/dt-u.x,z=hit.dz/dt-u.z,lost=Math.hypot(x,z),{disc,nx,nz,tall=2,pole=false}=hit.first!
    if(disc)crashed(v,{x:disc.x-nx*disc.r,z:disc.z-nz*disc.r,dx:lost?x/lost:nx,dz:lost?z/lost:nz,lost,tall,pole})
    u.x+=1.25*x;u.z+=1.25*z
  }
  const turns=w.length()*dt
  if(turns>1e-7)q.premultiply(spin.setFromAxisAngle(way.copy(w).normalize(),turns)).normalize()
  // Never into the ground.
  let under=0
  for(const p of POINTS){arm.copy(p).setY(p.y-MIDDLE).applyQuaternion(q).add(c);under=Math.max(under,firmAt(arm.x,arm.z,c.y)-arm.y)}
  c.y+=Math.min(under,4*dt+.5*Math.max(0,under-.2))
  if(count<3)v.spin=damp(v.spin,16*+(v.down<.7),7,dt)
}
/** How it stands once it is back on its feet: nose down the hill, or as far towards that as it need be turned. */
function righted(v:Vehicle){
  slope(c.x,c.z,c.y)
  euler.setFromQuaternion(q)
  // The way its nose lies, or if that is up in the air, its belly.
  arm.set(0,0,-1).applyQuaternion(q)
  if(Math.hypot(arm.x,arm.z)<.4)arm.set(0,-1,0).applyQuaternion(q)
  const lies=Math.atan2(arm.x,-arm.z),off=wrapAngle(Math.atan2(n.x,-n.z)-lies),most=1.2,angle=Math.hypot(n.x,n.z)>.15?lies+Math.sign(off)*Math.max(0,Math.abs(off)-most):lies
  const s=Math.sin(angle),o=Math.cos(angle)
  stand.setFromEuler(euler.set(Math.atan((-n.x*s+n.z*o)/n.y),-angle,Math.atan((-n.x*o-n.z*s)/n.y)))
  lay.copy(q);from.copy(c);to.set(0,MIDDLE,0).applyQuaternion(stand)
  const full=fallen(c.x,c.z,c.y)-crust(c.x,c.z,c.y)
  to.x+=c.x;to.z+=c.z;to.y+=firmAt(c.x,c.z,c.y)+Math.max(FLOOR*full,full-.45)
}
/** Moves the fallen sled on. It is over once `v.down` is 0 again. */
export function tumble(v:Vehicle,dt:number){
  v.down+=dt
  for(const k of ['heft','lean','steer'] as const)v[k]=damp(v[k],0,5,dt)
  // The engine revs up as the track leaves the snow, and dies down.
  v.rpm=damp(v.rpm,v.down<.6?1:.12,v.down<.6?9:2.5,dt);v.spin=damp(v.spin,0,3,dt)
  if(!v.rest){
    const p={x:c.x,z:c.z}
    recover(p,(x,z)=>blocked(x,z,v.angle,v,v.pos.y));c.x=p.x;c.z=p.z
    roll(v,dt)
    state.calm=state.gone&&u.length()<.8&&w.length()<.9?state.calm+dt:0
    if(state.calm>.15||v.down>(u.length()<2.5?9:14)){v.rest=1e-6;u.set(0,0,0);w.set(0,0,0);righted(v)}
  }else{
    v.rest+=dt
    const share=smoothstep(v.rest,HEAVES,STANDS)
    if(share){
      q.slerpQuaternions(lay,stand,share);c.lerpVectors(from,to,share);c.y+=.35*Math.sin(Math.PI*share)*lay.angleTo(stand)/Math.PI
      if(v.rest>=STANDS){v.shake=1;v.bursts.push([c.x,c.y-.3,c.z,2])}
    }
  }
  const fast=Math.hypot(u.x,u.z)
  say(v)
  v.speed=fast;v.slip=fast>.05?wrapAngle(v.angle-Math.atan2(u.x,-u.z)):0
  if(v.rest<STANDS)return fast*dt
  // Back on its feet, turned about its underside again.
  v.pos.copy(to).sub(arm.set(0,MIDDLE,0).applyQuaternion(stand))
  v.down=v.rest=v.nose=v.tip=v.speed=v.slip=v.vy=v.spin=0
  return 0
}
