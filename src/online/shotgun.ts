import type {Object3D} from 'three/webgpu'
import type {Input} from '../rides/rides.js'
import type {RideModel} from '../rides/rideModel.js'
import {nearest,type Vehicle} from '../rides/driving.js'
import {wrapAngle} from '../missions/ghost.js'
import {exitCar,type Walker} from '../people/walking.js'

/** What it needs to know of a player in `others.ts`. */
export type Driver={pos:Vehicle['pos'],angle:number,ride?:Vehicle['ride'],takes:boolean,input:Input,track:{readonly pace:readonly [number,number]},guest?:{half:number,head?:readonly number[]},body?:{v:Vehicle,model:RideModel,holder:Object3D}}

/** Riding along in another player's vehicle. As in the tub (`bath.ts`) the player is on foot meanwhile, and their own ride stays where it is. */
export const shotgun={
  /** Whose passenger the player is. */
  driver:undefined as Driver|undefined,
  enter(w:Walker,driver:Driver){
    shotgun.driver=driver
    // The person on foot is hidden and leaves no footprints.
    w.active=true;w.grounded=false;w.view=1;w.speed=w.vy=0;w.sprint=false
  },
  /** Moves the walker along, and returns what they sit in, or nothing if they can't stay there. */
  step(w:Walker){
    const {driver}=shotgun,body=driver?.body
    if(!driver||!body||!driver.takes)return
    const {v}=body,[vx,vz]=driver.track.pace,slip=Math.hypot(vx,vz)>3&&v.speed>0?wrapAngle(v.angle-Math.atan2(vx,-vz)):0
    v.slip=slip;v.skid=v.ride.smokes&&Math.abs(slip)>.24?Math.abs(slip):0
    v.road=nearest(v.pos.x,v.pos.z)
    w.pos.copy(v.pos);w.yaw=w.facing=v.angle
    return body
  },
  /** Puts the walker beside the vehicle. False if there is no room. */
  leave(w:Walker){
    const v=shotgun.driver?.body?.v
    shotgun.driver=undefined;w.active=false
    if(v&&exitCar(w,{...v,speed:0},1))return true
    w.active=true
    return false
  },
}
