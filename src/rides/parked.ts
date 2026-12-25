import {InstancedMesh,Matrix4,Vector3} from 'three/webgpu'
import type {Solid} from '../map/collide.js'
import type {Vehicle} from './driving.js'
import {altitude} from '../map/elevation.js'
import {drop} from '../map/levels.js'
import type {RideModel} from './rideModel.js'
import {rides,type RideName} from './rides.js'
import {winter} from '../weather/season.js'
import {movableObstacle} from '../map/surfaces.js'
import {canEnterCar,carOffset,type Walker} from '../people/walking.js'

/**
 * Where the town leaves a vehicle for the player to find, as plain data in the module that draws it. `angle` is as the
 * vehicle's: clockwise from north. One marked `winter` is out only then. Whoever draws it adds to `drawn` what takes that
 * copy out of sight and brings it back.
 */
export type Spot={name:RideName,x:number,z:number,angle:number,scale:number,paint:number,winter?:boolean,drawn:((shown:boolean)=>void)[]}

const flat=new Vector3(0,0,0)
/** For `drawn`: hides one instance of a mesh. */
export const instance=(mesh:InstancedMesh,i:number,matrix:Matrix4)=>(shown:boolean)=>{
  mesh.setMatrixAt(i,shown?matrix:matrix.clone().scale(flat))
  mesh.instanceMatrix.needsUpdate=true
}

/**
 * A vehicle that can stand in the world with nobody in it: one found at a spot, or a ride of the player's own. main.ts
 * keeps its `model` once built. While it stands it is solid and `standing`; the one the player has now is the `vehicle` instead.
 */
export type Parked=ReturnType<typeof parked>
export function parked(name:RideName,spot?:Spot){
  const ride=rides[name],pos=new Vector3(),solid=movableObstacle()
  function stand(there:boolean,home:boolean){
    if(p.home!==home)for(const show of spot?.drawn??[])show(home)
    p.standing=there;p.home=home
    const {w,nose,tail,tall}=ride.box,ahead=(nose-tail)/2
    solid(there?[pos.x+Math.sin(p.angle)*ahead,pos.z-Math.cos(p.angle)*ahead,2*w,nose+tail,tall,p.angle]:undefined,home&&spot?.winter,pos.y)
  }
  const p={
    name,ride,spot,pos,angle:0,standing:false,
    // Standing at its spot, where the town's own copy of it is drawn.
    home:false,
    model:undefined as RideModel|undefined,
    take(){stand(false,false)},
    leave(at:Vector3,angle:number){pos.copy(at);p.angle=angle;stand(true,false)},
    /** Back to its spot, or the garage if it has none. A ride of the player's own has none from then on. */
    putBack(){
      const {spot}=p
      if(!spot){p.take();return}
      pos.set(spot.x,altitude(spot.x,spot.z)-drop.paving,spot.z);p.angle=spot.angle
      stand(true,true)
    },
  }
  return p
}
export const present=(p:Parked)=>p.standing&&(!p.home||!p.spot?.winter||winter)

/** What a walker can get into, the nearest first: a parked vehicle or `v`, the one they left last. */
export function reachable(w:Walker,v:Vehicle,all:readonly Parked[]):Parked|Vehicle|undefined{
  const away=(ride:Parked|Vehicle)=>carOffset(w.pos.x,w.pos.z,ride).d
  return [v,...all.filter(present)].filter(ride=>canEnterCar(w,ride)).sort((a,b)=>away(a)-away(b))[0]
}
