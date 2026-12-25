import {crashed} from '../rides/moving.js'
import {push,velocity} from '../traffic/police.js'
import type {Vehicle} from '../rides/driving.js'
import type {Ride} from '../rides/rides.js'
import {blocked} from '../map/surfaces.js'
import {contact,struck} from '../traffic/traffic.js'

// Two players who run into each other. Each page moves only its own player, by half of what happens, and the other page does the other half,
// since both show the other where they are by now (`follow.ts`).

const weigh=({pro,voice}:Ride)=>pro?.mass??(voice==='tractor'?4000:350)
/** How much of the speed they meet at throws them apart again. */
const BOUNCE=.3
/** The most that one is moved aside at once, in metres, so that two who appear in one place part softly. */
const ASIDE=.12
/** Seconds until the other's poses tell what a push did to them. Until then it is reckoned. */
const TOLD=.35

/** Another player as one runs into them: their vehicle, and how fast that goes over the ground, in m/s. */
export type Rival={v:Pick<Vehicle,'pos'|'angle'|'ride'>,vx:number,vz:number}
/** The pushes between the player and one other, to be asked every frame. */
export function bumper(){
  let given={x:0,z:0},left=0
  return (me:Vehicle,{v,vx,vz}:Rival,dt:number)=>{
    left-=dt
    if(left<=0)given={x:0,z:0}
    const p=me.pos,q=v.pos
    if(me.ride.flies||v.ride.flies||Math.hypot(p.x-q.x,p.z-q.z)>20||p.y-q.y>v.ride.box.tall||q.y-p.y>me.ride.box.tall)return
    // Its box lies round the middle between nose and tail.
    const {w,nose,tail}=v.ride.box,back=(tail-nose)/2,body={half:(nose+tail)/2,width:w,angle:v.angle,mesh:{position:{x:q.x-Math.sin(v.angle)*back,z:q.z+Math.cos(v.angle)*back}}}
    const hit=contact(me,body)
    if(!hit)return
    const {nx,nz,depth}=hit,mass=weigh(me.ride),other=weigh(v.ride),share=other/(mass+other),aside=Math.min(ASIDE,depth*Math.max(.3,share))
    if(!blocked(p.x+nx*aside,p.z+nz*aside,me.angle,me,p.y)){p.x+=nx*aside;p.z+=nz*aside}
    const [a,b]=velocity(me),closing=(vx+given.x-a)*nx+(vz+given.z-b)*nz
    if(closing<=0)return
    const all=(1+BOUNCE)*closing,mine=all*share
    if(mine>1)crashed(me,{...struck(me,body),dx:nx,dz:nz,lost:mine,tall:v.ride.box.tall,pole:false})
    push(me,nx*mine,nz*mine)
    given.x-=nx*(all-mine);given.z-=nz*(all-mine);left=TOLD
  }
}
