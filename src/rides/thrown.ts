import {MathUtils,Matrix4,Quaternion,Vector3,type Object3D} from 'three/webgpu'
import {depthAt,press} from '../snow/snowpack.js'
import {groundHeight} from '../map/surfaces.js'
import {reach,type Reach} from './driver.js'
import type {Vehicle} from './driving.js'
import {HANGS,HEAVES,SHAKES,SITS,WADES} from './tumbling.js'

// The rider of a snowmobile that goes over: they hang on to the bars for a moment, are thrown into the snow like a rag doll, sit up, shake the
// snow off, wade to the sled, heave it on its feet and climb back on. It moves the limbs that skidoo.ts poses while they ride, by eight points
// in the world, and reads from the vehicle only how it lies and since when, so the others' riders fall by it too.
const {clamp,damp,euclideanModulo,lerp,smoothstep}=MathUtils
const G=9.81
export const UPPER=.29,LOWER=.27,THIGH=.44,SHIN=.42
/** The rider's parts by their joints: the pairs are the left one and the right one. */
export type Limbs={torso:Object3D,head:Object3D}&Record<'arms'|'forearms'|'thighs'|'shins'|'feet',Object3D[]>
/** Seconds it takes to climb back on. */
const MOUNTS=.45

// Hips, shoulders, hands and feet, each the left one first. The first four hang together as the trunk, and the rest from them by a limb.
const HIP=.095,SHOULDER=.185,TRUNK=.42,N=8
const bones=([[0,1,2*HIP],[2,3,2*SHOULDER],[0,2,Math.hypot(TRUNK,SHOULDER-HIP)],[1,3,Math.hypot(TRUNK,SHOULDER-HIP)],[0,3,Math.hypot(TRUNK,SHOULDER+HIP)],[1,2,Math.hypot(TRUNK,SHOULDER+HIP)]] as const).map(([a,b,l])=>[a,b,l,l] as const)
const limbs=[[2,4,.2,UPPER+LOWER-.02],[3,5,.2,UPPER+LOWER-.02],[0,6,.34,THIGH+SHIN-.02],[1,7,.34,THIGH+SHIN-.02],[4,5,.16,9],[6,7,.14,9]] as const,joints=[...bones,...limbs]
const points=()=>Array.from({length:N},()=>new Vector3())
const top=(x:number,z:number,y:number)=>groundHeight(x,z,y)+depthAt(x,z,y)

const d=new Vector3(),x=new Vector3(),y=new Vector3(),z=new Vector3(),low=new Vector3(),high=new Vector3(),pole=new Vector3(),basis=new Matrix4(),inverse=new Matrix4(),nod=new Quaternion(),flat=new Vector3(1,0,0)

export function createThrown(space:Object3D,{torso,head,arms,forearms,thighs,shins,feet}:Limbs){
  const at=points(),speed=points(),was=points(),start=points(),goal=points(),here=points()
  let on:'seat'|'thrown'|'back'='seat',since=0,known=false,turn=0,plunged=0,lain=false,shaken=0,facing=0
  let limb:Reach|undefined
  const origin=new Vector3(),beside=new Vector3(),out=new Vector3()

  /** Where the limbs are now, in the space of the sled. */
  function read(into:Vector3[]){
    for(const i of [0,1]){
      into[i].copy(thighs[i].position)
      into[2+i].copy(arms[i].position)
      into[4+i].set(0,-LOWER*forearms[i].scale.y,0).applyQuaternion(forearms[i].quaternion).add(forearms[i].position)
      into[6+i].copy(feet[i].position)
    }
  }
  /** Puts the limbs where the points are. `look` turns the head up. */
  function write(look:number){
    inverse.copy(space.matrixWorld).invert()
    at.forEach((p,i)=>here[i].copy(p).applyMatrix4(inverse))
    low.addVectors(here[0],here[1]).multiplyScalar(.5);high.addVectors(here[2],here[3]).multiplyScalar(.5)
    y.subVectors(high,low).normalize();x.subVectors(here[3],here[2]).add(here[1]).sub(here[0]);x.addScaledVector(y,-x.dot(y)).normalize();z.crossVectors(x,y)
    torso.quaternion.setFromRotationMatrix(basis.makeBasis(x,y,z))
    torso.position.copy(low).addScaledVector(y,.02)
    head.position.copy(torso.position).addScaledVector(y,.5)
    head.quaternion.copy(torso.quaternion).multiply(nod.setFromAxisAngle(flat,look))
    const bend=(from:Vector3,to:Vector3,[upper,lower]:[Object3D,Object3D],l:number,m:number)=>{
      const {middle,top,bottom,stretch}=limb=reach(from,to,pole,l,m,limb)
      upper.position.copy(from);upper.quaternion.copy(top);upper.scale.y=stretch
      lower.position.copy(middle);lower.quaternion.copy(bottom);lower.scale.y=stretch
      return bottom
    }
    for(const i of [0,1]){
      const side=i*2-1
      pole.copy(x).multiplyScalar(side*.8).addScaledVector(y,-.5).addScaledVector(z,.45)
      bend(here[2+i],here[4+i],[arms[i],forearms[i]],UPPER,LOWER)
      pole.copy(z).multiplyScalar(-1).addScaledVector(x,side*.3).addScaledVector(y,.15)
      const bottom=bend(here[i],here[6+i],[thighs[i],shins[i]],THIGH,SHIN)
      feet[i].position.copy(here[6+i]);feet[i].quaternion.copy(bottom)
    }
  }
  /** Pulls the points together again, as far apart as the body lets them be. */
  function hold(times:number){
    while(times--)for(const [a,b,least,most] of joints){
      const p=at[a],q=at[b];d.subVectors(q,p)
      const far=d.length()||1e-3,off=far-clamp(far,least,most)
      // The trunk is heavier than a hand.
      if(off){const share=a<4&&b>3?.25:.5;d.multiplyScalar(off/far);p.addScaledVector(d,share);q.addScaledVector(d,share-1)}
    }
  }
  const bars=[new Vector3(-.3,1.02,-.2),new Vector3(.3,1.02,-.2)]
  /** Thrown: under their own weight, held up and back by the snow, and pushed about by the sled. */
  function flail(v:Vehicle,dt:number){
    inverse.copy(space.matrixWorld).invert()
    // Whoever lies above the sled slides on down after it.
    const middle=low.addVectors(at[0],at[3]).multiplyScalar(.5),gap=Math.hypot(v.pos.x-middle.x,v.pos.z-middle.z),after=v.pos.y<middle.y-.7||Math.abs(v.speed)>4?smoothstep(gap,2,5):0
    at.forEach((p,i)=>{
      const s=speed[i];was[i].copy(p)
      s.y-=G*dt
      const deep=top(p.x,p.z,p.y)-p.y
      if(deep>0){
        const keep=Math.exp(-(3+9*Math.min(.7,deep))*(1-.7*smoothstep(s.length(),3,8))*(1-.75*after)*dt)
        s.x*=keep;s.z*=keep
        // They sink in a little way and are held.
        if(s.y<0)s.y=Math.min(0,(s.y+G*Math.min(1.5,deep/.24)*dt)*Math.exp(-3*dt))
        if(i<4&&s.length()>2.2&&plunged>.4){v.bursts.push([p.x,p.y+.2,p.z,Math.min(4,1+s.length()*.4)]);plunged=0}
        // Along the slope, or they would skim off it.
        if(after)s.addScaledVector(d.subVectors(v.pos,p).normalize(),9*after*dt)
      }
      s.clampLength(0,14)
      p.addScaledVector(s,dt)
      p.y=Math.max(p.y,groundHeight(p.x,p.z,p.y)+.1)
    })
    // They let go of the bars before the sled is all the way over.
    if(since<HANGS*.7)for(const i of [0,1])at[4+i].copy(bars[i]).applyMatrix4(space.matrixWorld)
    // The sled is hard, and lies on whoever is under it.
    else for(const p of at){
      d.copy(p).applyMatrix4(inverse)
      const side=.36-Math.abs(d.x),over=.98-d.y,under=d.y-.1,end=1.35-Math.abs(d.z)
      if(side<0||over<0||under<0||end<0)continue
      if(over<side)d.y+=over;else d.x+=(d.x<0?-side:side)
      p.lerp(d.applyMatrix4(space.matrixWorld),Math.min(1,12*dt))
      // Under half a metre or so the snow is packed.
      p.y=Math.max(p.y,top(p.x,p.z,p.y)-.6)
    }
    hold(4)
    at.forEach((p,i)=>speed[i].subVectors(p,was[i]).divideScalar(dt))
  }
  // A pose, by how far each point is to the right, up from the top of the snow and ahead of where they are, facing `facing`.
  const put=(i:number,right:number,up:number,ahead:number)=>{
    const s=Math.sin(facing),c=Math.cos(facing),px=origin.x+right*c+ahead*s,pz=origin.z+right*s-ahead*c
    goal[i].set(px,origin.y+up,pz)
  }
  const both=(i:number,right:number,up:number,ahead:number,apart=0)=>{put(i,-right,up+apart,ahead+apart);put(i+1,right,up-apart,ahead-apart)}
  /** Digs themselves out: an arm comes up, they sit, shake, wade to the sled and heave. */
  function rise(v:Vehicle,dt:number){
    const t=v.rest
    if(!lain){
      lain=true;shaken=0;start.forEach((p,i)=>p.copy(at[i]))
      origin.addVectors(at[0],at[1]).multiplyScalar(.5)
      // Beside the sled, on the side they are on.
      const dx=origin.x-v.pos.x,dz=origin.z-v.pos.z,s=Math.sin(v.angle),c=Math.cos(v.angle),side=dx*c+dz*s<0?-1:1
      // Whoever lies under it crawls out to that side first.
      const long=dz*c-dx*s,aside=side*Math.max(Math.abs(dx*c+dz*s),Math.abs(long)<2.1?1.15:0)
      out.set(v.pos.x+aside*c-long*s,0,v.pos.z+aside*s+long*c)
      beside.set(v.pos.x+side*.95*c,0,v.pos.z+side*.95*s)
      const {x,y,z}=origin;press(x-.3*Math.sign(dx||1),z,x+.3*Math.sign(dx||1),z,.8,Math.max(.1,y-groundHeight(x,z,y)))
    }
    const far=Math.hypot(beside.x-start[0].x,beside.z-start[0].z),sets=WADES-clamp((far-3)*.12,0,.45),walks=smoothstep(t,sets,HEAVES),crawls=smoothstep(t,.1,SITS+.1),hx=lerp(start[0].x,out.x,crawls),hz=lerp(start[0].z,out.z,crawls)
    origin.x=lerp(hx,beside.x,walks);origin.z=lerp(hz,beside.z,walks);origin.y=top(origin.x,origin.z,v.pos.y+1)
    const to=Math.atan2(v.pos.x-origin.x,origin.z-v.pos.z)
    facing=to
    if(t<SITS){
      // One arm pokes out of the snow and waves.
      const wave=.16*Math.sin(t*16);both(0,HIP,-.22,0);both(2,SHOULDER,-.12,-.4);both(6,.16,-.18,.75);put(4,-.4,-.05,-.3);put(5,.2+wave,.4,-.35)
    }else if(t<SHAKES){both(0,HIP,-.02,0);both(2,SHOULDER,.39,-.08);both(4,.42,.05,-.12);both(6,.17,-.12,.68)}
    else if(t<sets){
      const a=Math.sin((t-SHAKES)*24),turned=.45*a;facing+=turned
      both(0,HIP,.08,0);both(2,SHOULDER,.5,.02);both(4,.5,.5,.1,.14*a);both(6,.17,-.25,.5)
      if(t-SHAKES>shaken*.15){shaken++;v.bursts.push([origin.x,origin.y+.4,origin.z,1.3])}
    }else{
      const steps=(t-sets)*15,a=Math.sin(steps),lift=(k:number)=>Math.max(0,Math.sin(steps+k)),heaves=smoothstep(t,HEAVES-.1,HEAVES+.25)
      both(0,HIP,.42+.05*Math.abs(a)-.16*heaves,-.1*heaves);both(2,SHOULDER,.8-.22*heaves,.2+.2*heaves);both(4,lerp(.4,.24,heaves),lerp(.75,.4,heaves),lerp(.3,.62,heaves),.2*a*(1-heaves))
      put(6,-.13,-.42+.3*lift(0)*(1-heaves),.28*a*(1-heaves)-.25*heaves);put(7,.13,-.42+.3*lift(Math.PI)*(1-heaves),-.28*a*(1-heaves)+.1*heaves)
    }
    const quick=t<SITS?7:t<SHAKES?9:16
    at.forEach((p,i)=>{for(const k of ['x','y','z'] as const)p[k]=damp(p[k],goal[i][k],quick,dt)})
    hold(6)
  }
  return {
    /** Where the head is in the world, while they are off the sled. */
    head:new Vector3(),
    /** Whether they are off it, or on their way back. */
    get off(){return on!=='seat'},
    /** Called each frame after the limbs have been posed as in riding and `space` has its place in the world. */
    update(v:Vehicle,dt:number){
      if(!v.down&&on==='seat')return
      if(!dt){if(on!=='seat')write(0);return}
      if(v.down&&on!=='thrown'){on='thrown';since=0;known=lain=false;plunged=0}
      if(on==='thrown'&&!v.down){on='back';since=0;start.forEach((p,i)=>p.copy(at[i]));if(at[0].distanceTo(v.pos)>6)on='seat'}
      if(on==='seat')return
      since+=dt;plunged+=dt
      if(on==='back'){
        read(goal)
        const t=smoothstep(since,0,MOUNTS)
        at.forEach((p,i)=>{p.lerpVectors(start[i],goal[i].applyMatrix4(space.matrixWorld),t);p.y+=(i>5?.5:.3)*Math.sin(Math.PI*t)})
        if(since>=MOUNTS){on='seat';return}
        hold(3)
      }else if(!known){
        // Once they are seen in two places, one knows how fast they go.
        read(goal);goal.forEach(p=>p.applyMatrix4(space.matrixWorld))
        if(since>dt){at.forEach((p,i)=>{speed[i].subVectors(goal[i],p).divideScalar(dt).clampLength(0,Math.max(4,Math.abs(v.speed)+1.5))});known=true}
        at.forEach((p,i)=>p.copy(goal[i]))
      }else if(v.rest)rise(v,dt)
      else{lain=false;for(let t=dt;t>1e-6;t-=1/120)flail(v,Math.min(t,1/120))}
      turn=damp(turn,v.rest?.1:.25*Math.sin(euclideanModulo(since*9,2*Math.PI)),8,dt)
      write(turn)
      this.head.copy(head.position).addScaledVector(y,.12).applyMatrix4(space.matrixWorld)
    },
  }
}
