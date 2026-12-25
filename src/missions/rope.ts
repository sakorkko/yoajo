import {Vector3} from 'three/webgpu'
import type {Vehicle} from '../rides/driving.js'
import {rides} from '../rides/rides.js'
import {depthAt,fallen,press} from '../snow/snowpack.js'
import {cover,groundHeight,movableObstacle,vehicleHit} from '../map/surfaces.js'
import {towerOf,trailers} from '../rides/trailers.js'

// The neighbour's car in the ditch and the rope that the tractor pulls it out with, without the page; errandProps.ts draws them.
// The rope takes hold by itself once the tractor stands with its tail near enough, and only pulls.
export const ditched='car-saloon'
const ride=rides[ditched],solid=movableObstacle()
/** How far ahead of its middle the car has the eye for the rope, and how far behind it the axle that it turns about. */
const EYE=2.15,AXLE=1.3
const LONG=9,SHORT=4
// What it takes to drag the car, in m/s² off the tractor's push: out of the snow, and once it rolls on the road.
const STUCK=3.4,ROLLS=.9

/** The farm trailer whose bales go over the river. */
export const hay=()=>trailers.findLast(({name})=>name==='farm')!

export type Place=readonly [x:number,z:number,angle:number]
export const wreck={
  /** Whether it is out in the world at all. */
  there:false,
  /** Whether it still waits for a rope, or hangs on one. */
  wants:false,pos:new Vector3(),angle:0,
  /** How long the rope is, 0 until it has taken hold. */
  rope:0,
}
/** Where the rope is tied to the car. */
export const eye=()=>({x:wreck.pos.x+EYE*Math.sin(wreck.angle),z:wreck.pos.z-EYE*Math.cos(wreck.angle)})
/** Where the rope ends on the tractor. */
export const ballOf=(v:Vehicle)=>{const {back}=towerOf(v)??{back:2};return {x:v.pos.x-back*Math.sin(v.angle),z:v.pos.z+back*Math.cos(v.angle)}}
function stand(){
  const {pos,angle}=wreck,{w,nose,tail,tall}=ride.box
  // Its wheels sink into two thirds of loose snow, as a trailer's do.
  pos.y=groundHeight(pos.x,pos.z,pos.y)+Math.min(depthAt(pos.x,pos.z,pos.y),fallen(pos.x,pos.z,pos.y)*.35)
  solid([pos.x,pos.z,2*w,nose+tail,tall,angle],false,pos.y)
}
/** Puts the car in its ditch, or takes it out of the world. */
export function strand(at?:Place){
  wreck.rope=0;wreck.there=wreck.wants=!!at
  if(!at){solid();return}
  wreck.pos.set(at[0],groundHeight(at[0],at[1]),at[1]);wreck.angle=at[2]
  stand()
}
/** Takes the rope off, once the car is where it belongs. */
export function letGo(){wreck.rope=0;wreck.wants=false}
/** Runs a step of driving, `drive`, with the car on the rope. It changes nothing while there is none. */
export function roped(v:Vehicle,dt:number,drive:()=>number){
  if(!wreck.wants||!towerOf(v))return drive()
  const {x,y,z}=v.pos,{angle}=v,travelled=drive(),ball=ballOf(v),{pos}=wreck,from=eye(),far=Math.hypot(ball.x-from.x,ball.z-from.z)
  if(!wreck.rope&&far<LONG&&Math.abs(v.speed)<.5)wreck.rope=Math.max(SHORT,far)
  if(!wreck.rope||far<=wreck.rope)return travelled
  // The eye comes along the rope, and the rest of the car swings in behind it.
  const u=ball.x+(from.x-ball.x)*wreck.rope/far,w=ball.z+(from.z-ball.z)*wreck.rope/far,s=Math.sin(wreck.angle),c=Math.cos(wreck.angle)
  const way=Math.atan2(u-pos.x+AXLE*s,pos.z+AXLE*c-w),a=u-EYE*Math.sin(way),b=w+EYE*Math.cos(way)
  solid()
  if(vehicleHit(a,b,way,{ride},pos.y)){
    stand()
    v.pos.set(x,v.airborne?v.pos.y:y,z);v.angle=angle;v.speed=0
    return 0
  }
  if(depthAt(a,b,pos.y)>.12)press(pos.x,pos.z,a,b,2*ride.box.w,.12)
  pos.x=a;pos.z=b;wreck.angle=way
  stand()
  const slower=(cover(a,b,pos.y)==='road'?ROLLS:STUCK)*dt
  v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),slower)
  return travelled
}
