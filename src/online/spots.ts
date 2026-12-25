import {lane,nearest,type Vehicle} from '../rides/driving.js'
import type {Ride} from '../rides/rides.js'
import {snowTop} from '../snow/snowpack.js'
import {blocked,inside} from '../map/surfaces.js'

// Where players who come to the same place stand, so that nobody is inside another.

export type Body={ride:Ride,pos:{x:number,z:number},angle:number}
/** Whether two vehicles come nearer each other than `gap` metres, as seen from above. */
export function meets(a:Body,b:Body,gap=0){
  const [p,q]=[a,b].map(({ride:{box:{w,nose,tail}},pos,angle})=>{
    const s=Math.sin(angle),c=Math.cos(angle),mid=(nose-tail)/2
    return {x:pos.x+s*mid,z:pos.z-c*mid,sides:[[c,s,w],[s,-c,(nose+tail)/2]]}
  })
  return [...p.sides,...q.sides].every(([x,z])=>{
    const reach=(sides:number[][])=>sides.reduce((sum,[u,w,half])=>sum+half*Math.abs(u*x+w*z),0)
    return Math.abs((q.x-p.x)*x+(q.z-p.z)*z)<reach(p.sides)+reach(q.sides)+gap
  })
}
/** Moves the player's vehicle to the nearest free place, on the road if it stands on one, if any of the `others` is where it is. */
export function makeRoom(v:Vehicle,others:readonly Body[]){
  if(!others.some(o=>meets(v,o,.3)))return
  const {x,z}=v.pos,road=nearest(x,z),paved=road.distance<road.street.half+1
  for(let r=3;r<=240;r+=3)for(let i=0;i<12;i++){
    const u=x+r*Math.sin(v.angle+i*Math.PI/6),w=z-r*Math.cos(v.angle+i*Math.PI/6)
    if(!inside(u,w))continue
    const to=nearest(u,w),angle=paved?to.street.angle+(Math.cos(to.street.angle-v.angle)<0?Math.PI:0):v.angle
    const pos=paved?lane(to,angle,v):{x:u,z:w}
    if(blocked(pos.x,pos.z,angle,v)||others.some(o=>meets({ride:v.ride,pos,angle},o,1.5)))continue
    v.pos.set(pos.x,snowTop(pos.x,pos.z),pos.z);v.angle=angle;v.road=nearest(pos.x,pos.z)
    return
  }
}
/** The place of the `i`th on a grid that starts at (x, z), on either side in turn, which follows the road back from there: x, z and the angle. */
export function gridSpot(x:number,z:number,angle:number,i:number,v:{ride:Ride}):[number,number,number]{
  let half=2
  for(let row=0;row<=i;row++){
    if(row){x-=4.6*Math.sin(angle);z+=4.6*Math.cos(angle)}
    const road=nearest(x,z),turned=road.street.angle+(Math.cos(road.street.angle-angle)<0?Math.PI:0)
    // Not onto a road that only crosses this one.
    if(road.distance>12||Math.cos(turned-angle)<.6)continue
    ({x,z}=road);angle=turned;half=road.street.half
  }
  const side=(i%2?-1:1)*Math.min(half/2,2),u=x+side*Math.cos(angle),w=z+side*Math.sin(angle)
  return blocked(u,w,angle,v)?[x,z,angle]:[u,w,angle]
}
