import {wrapAngle} from '../missions/ghost.js'
import type {Pose} from '../../server/protocol.js'

// The way of another player between the poses that come over the net. They are shown this many milliseconds late, so that the next ones are
// already here when they are needed, and by the sender's clock, so that it does not show if they came unevenly.
export const LATE=200
/** How long it goes on as it was going when nothing new comes. */
const ON=250
/** Faster than anything drives, in metres a millisecond: whoever did that was moved, and is not seen flying there. */
const LEAP=.13

const curved=['x','y','z','angle','pitch','roll'] as const,straight=['speed','steer','lean','rpm','lift','sink'] as const
const turns=new Set<string>(['angle','pitch','roll'])

// Two poses may say the same turn in two ways, as a sled does that goes over: all three half a turn on, the pitch mirrored. This is `p` in the way nearest to `b`.
function nearest(p:Pose,b:Pose){
  const far=({angle,pitch,roll}:Pose)=>Math.abs(wrapAngle(angle-b.angle))+Math.abs(wrapAngle(pitch-b.pitch))+Math.abs(wrapAngle(roll-b.roll))
  if(far(p)<3)return p
  const other={...p,angle:p.angle+Math.PI,pitch:Math.PI-p.pitch,roll:p.roll+Math.PI}
  return far(other)<far(p)?other:p
}

export function follow(){
  let poses:Pose[]=[],lag=Infinity,heard=-Infinity,ahead=0
  // A new pose moves them a little from where they were thought to be. That goes over smoothly.
  const off={x:0,y:0,z:0,angle:0};let since=-Infinity
  const eased=(now:number)=>Math.exp((since-now)/90)
  const track={
    push(pose:Pose,now:number){
      const last=poses.at(-1)
      if(last&&pose.t<=last.t)return
      const was=ahead?track.at(now):undefined
      take(pose,now)
      const is=was&&raw(now)
      since=-Infinity
      if(!is||leapt(was,{...is,t:was.t}))return
      off.x=was.x-is.x;off.y=was.y-is.y;off.z=was.z-is.z;off.angle=wrapAngle(was.angle-is.angle);since=now
    },
    /** Whether nothing has come for longer than a pause: three seconds from one who was moving, twelve from one who stood. */
    silent(now:number){const last=poses.at(-1);return !last||now-heard>(Math.abs(last.speed)>.5?3e3:12e3)},
    /** How fast they went last, in m/s along x and z. */
    get pace(){
      const b=poses.at(-1),a=poses.at(-2),span=a&&b?b.t-a.t:0
      return !a||!b||!span||span>4e2||Math.abs(b.speed)<.1||leapt(a,b)?[0,0] as const:[(b.x-a.x)/span*1e3,(b.z-a.z)/span*1e3] as const
    },
    /** Where they are to be shown, from here on this many milliseconds sooner: up to LATE, which is where they must be by now. */
    at(now:number,sooner=ahead):Pose|undefined{
      ahead=sooner
      const pose=raw(now),k=eased(now)
      return pose&&k>.01?{...pose,x:pose.x+off.x*k,y:pose.y+off.y*k,z:pose.z+off.z*k,angle:pose.angle+off.angle*k}:pose
    },
  }
  function take(pose:Pose,now:number){
    heard=now
    // How far the clocks are apart, with the quickest way over the net. It creeps up, for clocks that drift and connections that change.
    const behind=now-pose.t
    lag=behind<lag?behind:lag+(behind-lag)*.01
    poses.push(pose)
    while(poses.length>3&&poses[2].t<now-lag-LATE)poses.shift()
  }
  function raw(now:number):Pose|undefined{
    const t=now-lag-LATE+ahead,next=poses.findIndex(p=>p.t>t),last=poses.at(-1)
    if(!last)return
    if(next===0)return poses[0]
    if(next<0){
      const before=poses.at(-2),span=before?last.t-before.t:Infinity
      if(!before||span>4e2||Math.abs(last.speed)<.1||leapt(before,last))return last
      const on=Math.min(ON,t-last.t)/span
      return {...last,x:last.x+(last.x-before.x)*on,y:last.y+(last.y-before.y)*on,z:last.z+(last.z-before.z)*on,angle:last.angle+wrapAngle(last.angle-before.angle)*on}
    }
    const b=poses[next-1],c=nearest(poses[next],b)
    if(leapt(b,c))return b
    const a=next>1?nearest(poses[next-2],b):b,d=poses[next+1]?nearest(poses[next+1],b):c,span=c.t-b.t,u=(t-b.t)/span,out={...b}
    for(const k of curved){
      const off=(p:Pose)=>turns.has(k)?wrapAngle(p[k]-b[k]):p[k]-b[k],to=off(c)
      // The slopes at either end, per this span, as steep as between the poses on both sides of it.
      const m=a===b||leapt(a,b)?to:(to-off(a))/(c.t-a.t)*span,n=d===c||leapt(c,d)?to:off(d)/(d.t-b.t)*span
      out[k]=b[k]+u*(m+u*(3*to-2*m-n+u*(m+n-2*to)))
    }
    // What starts over, like the kicks of the kick-sled, does not run backwards.
    for(const k of straight)out[k]=Math.abs(c[k]-b[k])>.5&&k==='rpm'?c[k]:b[k]+(c[k]-b[k])*u
    return out
  }
  return track
}
const leapt=(a:Pose,b:Pose)=>Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)>5+LEAP*(b.t-a.t)
